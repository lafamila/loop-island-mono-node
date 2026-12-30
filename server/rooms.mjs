import { randomBytes, randomInt } from 'node:crypto'
import { missions } from '../public/game/duo-missions.mjs'
import { apply, shiftCursor, transform, validOperation } from '../public/net/operations.mjs'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const catalog = new Map(missions.map(mission => [mission.id, mission.starter]))
const emptyFiles = ['', '']
const initialSpawns = [{ x: -.86, z: .25, dir: .35 }, { x: .86, z: .25, dir: -.35 }]

export class RoomError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function check(ok, message = '요청 형식을 확인해 주세요.', status = 400) {
  if (!ok) throw new RoomError(status, message)
}

function label(value, limit) {
  check(typeof value === 'string')
  const text = value.trim().normalize('NFC')
  check(text && [...text].length <= limit && !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(text),
    '한 줄로 1~' + limit + '자까지 입력해 주세요.')
  return text
}

function player(name, slot, now) {
  return {
    token: randomBytes(24).toString('base64url'), seen: now, lastChat: -Infinity, edits: new Set(),
    connection: 0, suspended: false, cursorSeq: 0,
    data: { name: label(name, 12), online: true, ready: false, finished: null, cursor: null,
      ...initialSpawns[slot], emote: 0, emoteId: 0 },
  }
}

function stop(room) {
  room.run = null
  for (const member of room.players) if (member) {
    member.data.ready = false
    member.data.finished = null
  }
}

function select(room, mission) {
  check(mission === 0 || catalog.has(mission), '임무를 찾을 수 없어요.')
  if (room.mission === mission) return
  stop(room)
  if (room.mission) room.drafts.set(room.mission, room.docs.map(d => d.source))
  const files = room.drafts.get(mission) ?? catalog.get(mission) ?? emptyFiles
  room.mission = mission
  room.epoch++
  room.docs = files.map(source => ({ source, revision: 0, history: [], historySize: 0 }))
  for (const member of room.players) if (member) member.data.cursor = null
}

function notify(room) {
  room.version++
  for (const pending of room.waiters) pending.wake()
}

// 최근 편집만 보관한다. 기록 이전의 원문에서 보낸 수정은 클라이언트가 사본으로 보관한다.
function changesSince(doc, revision) {
  if (!Number.isInteger(revision) || revision > doc.revision || revision < doc.revision - doc.history.length) return null
  return revision === doc.revision ? [] : doc.history.slice(revision - doc.revision)
}

function documentInfo(room, packet) {
  check(room.mission && (packet.file === 0 || packet.file === 1))
  const doc = room.docs[packet.file]
  const changes = changesSince(doc, packet.revision)
  check(changes, '이전에 편집하던 파일이 바뀌었어요. 보관한 코드를 확인해 주세요.', 409)
  return { doc, changes, before: changes[0]?.before ?? doc.source.length }
}

function readCursor(file, packet, length) {
  const { start, end, seq } = packet
  check(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start <= end && end <= length)
  check(seq === undefined || (Number.isSafeInteger(seq) && seq > 0))
  return { file, start, end }
}

function setCursor(member, cursor, seq = member.cursorSeq + 1) {
  if (seq <= member.cursorSeq) return
  member.cursorSeq = seq
  member.data.cursor = cursor
}

function edit(room, member, slot, packet) {
  const { id, file } = packet
  check(typeof id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(id))
  if (member.edits.has(id)) return
  check(!room.run, '실행을 멈춘 뒤 코드를 편집해 주세요.', 409)
  const { doc, changes, before } = documentInfo(room, packet)
  let op = packet.op
  check(validOperation(op, before) && op.length <= 1024, '편집할 코드의 길이와 위치를 확인해 주세요.')
  // 커서의 좌표는 이 편집을 적용한 직후의 원문 기준이다. 이미 도착한 동료의
  // 수정을 그 원문 위로 옮겨 같은 위치에서 입력한 두 사람의 커서를 구별한다.
  let cursor = null
  if (packet.cursor) {
    const length = op.reduce((n, part) => n + (typeof part === 'string' ? part.length : Math.max(0, part)), 0)
    cursor = readCursor(file, packet.cursor, length)
  }
  for (const entry of changes) {
    const [remote, next] = transform(entry.op, op)
    if (cursor) cursor = shiftCursor(cursor, remote)
    op = next
  }
  check(validOperation(op, doc.source.length), '합친 코드가 최대 길이를 넘어요.', 409)
  stop(room)
  const size = op.reduce((n, part) => n + (typeof part === 'string' ? part.length : 4), 0)
  doc.history.push({ slot, id, op, before: doc.source.length, revision: ++doc.revision, size })
  doc.historySize += size
  while (doc.history.length > 64 || doc.historySize > 65536) doc.historySize -= doc.history.shift().size
  doc.source = apply(doc.source, op)
  member.edits.add(id)
  if (member.edits.size > 128) member.edits.delete(member.edits.values().next().value)
  for (const other of room.players) {
    const previous = other?.data.cursor
    if (previous?.file === file) other.data.cursor = shiftCursor(previous, op, other === member)
  }
  if (cursor) setCursor(member, cursor, packet.cursor.seq)
}

function act(room, member, slot, packet, time) {
  const { type, epoch, text, value, x, z, dir, file } = packet
  const self = member.data
  if (type === 'say') {
    const message = label(text, 140)
    check(time - member.lastChat >= 350, '잠깐 기다렸다가 다시 보내 주세요.', 429)
    member.lastChat = time
    room.chat.push({ id: ++room.sequence, slot, name: self.name, text: message })
    if (room.chat.length > 24) room.chat.shift()
    return
  }
  if (type === 'emote') {
    check(Number.isInteger(value) && value >= 0 && value <= 5)
    self.emote = value
    self.emoteId = ++room.sequence
    return
  }
  check(epoch === room.epoch, '친구가 임무를 변경했어요.', 409)
  switch (type) {
    case 'move':
      check(room.mission === 0, '만남의 섬에서만 자유롭게 이동할 수 있어요.', 409)
      check([x, z, dir].every(Number.isFinite) && Math.abs(x) <= 8 && Math.abs(z) <= 8)
      Object.assign(self, { x, z, dir: Math.atan2(Math.sin(dir), Math.cos(dir)) })
      break
    case 'select':
      select(room, packet.mission)
      break
    case 'cursor': {
      const { changes, before } = documentInfo(room, packet)
      let cursor = readCursor(file, packet, before)
      for (const change of changes) cursor = shiftCursor(cursor, change.op)
      setCursor(member, cursor, packet.seq)
      break
    }
    case 'edit':
      edit(room, member, slot, packet)
      break
    case 'ready':
      check(room.mission && !room.run, '임무 편집 화면에서 준비할 수 있어요.', 409)
      check(typeof value === 'boolean')
      if (value) {
        check(room.players.every(p => p?.data.online), '친구가 입장하면 함께 실행할 수 있어요.', 409)
        check(room.docs.every((d, i) => packet.revisions?.[i] === d.revision), '코드가 바뀌었어요. 확인 후 다시 준비해 주세요.', 409)
      }
      self.ready = value
      if (room.players.every(p => p?.data.ready)) {
        room.run = { id: ++room.sequence, files: room.docs.map(d => d.source), startAt: time + 350 }
      }
      break
    case 'cancel':
      check(packet.runId === (room.run?.id ?? null), '실행 상태가 바뀌었어요.', 409)
      stop(room)
      break
    case 'finish':
      check(room.run && packet.runId === room.run.id, '이미 종료된 실행이에요.', 409)
      check(typeof value === 'boolean')
      if (self.finished === null) self.finished = value
      if (room.players.every(p => p?.data.finished !== null)) {
        if (room.players.every(p => p.data.finished)) {
          room.completed.add(room.mission)
          room.lastWin = { id: room.run.id, mission: room.mission }
        }
        stop(room)
      }
      break
    default:
      throw new RoomError(400, '알 수 없는 요청이에요.')
  }
}

function snapshot(room, slot, packet, now) {
  return {
    version: room.version, now, code: room.code, slot, mission: room.mission, epoch: room.epoch,
    players: room.players.map(p => p?.data ?? null), chat: room.chat, run: room.run, completed: [...room.completed],
    lastWin: room.lastWin,
    files: room.docs.map(d => d.source), revisions: room.docs.map(d => d.revision),
    changes: room.docs.map((d, i) => packet.epoch === room.epoch ? changesSince(d, packet.revisions?.[i]) : null),
  }
}

function waitForChange(room, slot, response, timeout) {
  check([...room.waiters].filter(p => p.slot === slot).length < 2, '이미 연결 중인 탭이 있어요.', 429)
  return new Promise(resolve => {
    const timer = setTimeout(wake, timeout)
    const pending = { slot, wake }
    room.waiters.add(pending)
    response.once('close', wake)
    function wake() {
      clearTimeout(timer)
      room.waiters.delete(pending)
      response.off('close', wake)
      resolve(undefined)
    }
  })
}

export function createRooms({ now = Date.now, maxRooms = 64, onlineMs = 16_000, seatMs = 120_000, pollMs = 5500 } = {}) {
  const rooms = new Map()

  function release(room, slot) {
    room.players[slot] = null
    stop(room)
    if (room.players.every(p => !p)) rooms.delete(room.code)
    notify(room)
  }

  function offline(room, member) {
    if (!member.data.online) return
    member.data.online = false
    member.data.cursor = null
    stop(room)
    notify(room)
  }

  function sweep() {
    const time = now()
    for (const room of rooms.values()) {
      room.players.forEach((p, slot) => {
        if (!p) return
        if (time - p.seen > seatMs) release(room, slot)
        else if (time - p.seen > onlineMs) offline(room, p)
      })
    }
  }

  async function handle(packet, token, response) {
    const { type, name, code } = packet
    const time = now()
    sweep()
    if (type === 'create' || type === 'join') {
      if (type === 'join') check(typeof code === 'string' && /^[A-Z2-9]{6}$/.test(code), '초대 코드는 6자리예요.')
      let room = rooms.get(code)
      if (type === 'create') {
        check(rooms.size < maxRooms, '지금은 새 방을 열 수 없어요. 잠시 후 다시 시도해 주세요.', 503)
        let key
        do { key = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('') } while (rooms.has(key))
        room = { code: key, players: [null, null], version: 0, epoch: 0, sequence: 0, chat: [],
          drafts: new Map(), completed: new Set(), lastWin: null, waiters: new Set() }
        select(room, 0)
      }
      check(room, '초대 코드를 다시 확인해 주세요. 방이 닫혔을 수도 있어요.', 404)
      const slot = room.players.indexOf(null)
      check(slot !== -1, '두 자리가 모두 찼어요.', 409)
      const member = player(name, slot, time)
      room.players[slot] = member
      rooms.set(room.code, room)
      notify(room)
      return { ...snapshot(room, slot, packet, time), token: member.token }
    }

    const room = rooms.get(code)
    const slot = room?.players.findIndex(p => p && p.token === token) ?? -1
    check(slot !== -1, '접속 시간이 만료됐어요. 코드로 다시 입장해 주세요.', 401)
    const member = room.players[slot]
    // 새 문서의 재접속보다 이전 문서의 종료 알림이 늦게 도착할 수 있다.
    // 현재 접속 세대보다 오래된 요청은 접속 시각이나 자리 상태도 바꾸지 않는다.
    const { connection = 0 } = packet
    check(Number.isSafeInteger(connection) && connection >= 0)
    if (type === 'leave' && connection >= member.connection) {
      release(room, slot)
      return { left: true }
    }
    if (type === 'suspend') {
      if (connection < member.connection || (connection === member.connection && member.suspended)) {
        return { suspended: false }
      }
      member.connection = connection
      member.suspended = true
      member.seen = time
      offline(room, member)
      return { suspended: true }
    }
    if (type === 'sync' && connection > member.connection) {
      member.connection = connection
      member.suspended = false
      member.cursorSeq = 0
      // 새 문서의 sync가 이전 문서의 pagehide보다 먼저 온 경우도 같은 결과가 된다.
      if (!room.run || packet.afterHide === true) stop(room)
      member.data.online = true
      notify(room)
    }
    const current = () => check(connection === member.connection && !member.suspended, '이전 연결이 종료됐어요.', 410)
    current()
    member.seen = time
    if (!member.data.online) {
      member.data.online = true
      notify(room)
    }
    if (type === 'poll' && packet.since === room.version) {
      await waitForChange(room, slot, response, pollMs)
      check(room.players[slot] === member, '이미 퇴장한 방이에요.', 401)
      current()
    } else if (type !== 'poll' && type !== 'sync') {
      act(room, member, slot, packet, time)
      notify(room)
    }
    return { ...snapshot(room, slot, packet, now()), receivedAt: time }
  }
  return { handle, sweep }
}

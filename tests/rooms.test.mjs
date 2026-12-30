import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import test from 'node:test'
import { missions } from '../public/game/duo.mjs'
import { RoomClient, MAX_SOURCE } from '../public/net/client.mjs'
import { createServer } from '../server/http.mjs'
import { inviteOrigin } from '../server/network.mjs'

const memory = () => {
  const map = new Map()
  return { getItem: k => map.get(k), setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) }
}

async function until(predicate, timeout = 2500) {
  const end = Date.now() + timeout
  while (!predicate()) {
    if (Date.now() > end) assert.fail('Timed out: ' + predicate)
    await wait(8)
  }
}

async function service(t, options = {}) {
  const server = createServer(undefined, { pollMs: 120, ...options }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseURL = 'http://127.0.0.1:' + server.address().port
  const clients = []
  t.after(async () => {
    for (const client of clients) client.dispose()
    const stopped = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await stopped
  })
  function client(opts = {}) {
    const c = new RoomClient({ baseURL, storage: memory(), ...opts })
    clients.push(c)
    return c
  }
  async function raw(packet, token = '', change = {}) {
    const response = await fetch(baseURL + '/api/room', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(packet), ...change,
    })
    return { status: response.status, payload: await response.json(), headers: response.headers }
  }
  async function pair(opts = {}) {
    const a = client(opts), b = client()
    await a.create('모리')
    await b.join(a.state.code.toLowerCase(), '나리')
    await until(() => a.state.players[1])
    return [a, b]
  }
  return { baseURL, raw, client, pair }
}

test('private seats, presence, coalesced movement, emotes, chat, leave and replacement', async t => {
  const { pair, client } = await service(t)
  const [a, b] = await pair()
  assert.match(a.state.code, /^[A-HJ-NP-Z2-9]{6}$/)
  assert.equal(a.state.invite, null)
  assert.equal(a.state.slot, 0)
  assert.equal(b.state.slot, 1)
  assert.equal(a.state.mission, 0)
  assert.equal(a.state.players[0].x, -.86)
  assert.equal(b.state.players[1].x, .86)
  assert.ok(!JSON.stringify(a.state).includes('token'))
  await assert.rejects(client().join(a.state.code, '세 번째'), { status: 409 })
  assert.equal(a.move(100, 0, 0), false)
  for (let i = 0; i <= 10; i++) assert.ok(a.move(i / 2, -i / 3, .25))
  await until(() => b.state.players[0].x === 5)
  assert.equal(b.state.players[0].z, -10 / 3)
  await b.emote(5)
  await until(() => a.state.players[1].emote === 5)
  assert.ok(a.state.players[1].emoteId > 0)
  await a.say('다음 다리를 건너자!')
  await until(() => b.state.chat.length === 1)
  assert.equal(b.state.chat[0].name, '모리')
  await assert.rejects(a.say('연속 발송'), { status: 429 })
  await assert.rejects(b.say('x'.repeat(141)), { status: 400 })
  await assert.rejects(b.emote(6), { status: 400 })
  await b.leave()
  await until(() => !a.state.players[1])
  const c = client()
  await c.join(a.state.code, '새 친구')
  await until(() => a.state.players[1]?.name === '새 친구')
  const code = c.state.code
  await a.leave()
  await c.leave()
  await assert.rejects(client().join(code, '모리'), { status: 404 })
})

test('mission drafts, readiness changes, one shared run, retries and progression', async t => {
  const { pair } = await service(t)
  const errors = []
  const [a, b] = await pair({ onError: e => errors.push(e) })
  await assert.rejects(a.ready(), { status: 409 })
  await a.select(1)
  await until(() => b.state.mission === 1)
  assert.deepEqual(b.state.files, missions[0].starter)
  assert.equal(b.move(0, 0, 1), false)
  a.edit(0, missions[0].solution[0])
  b.edit(1, missions[0].solution[1])
  await Promise.all([a.flush(), b.flush()])
  await until(() => a.state.files[1] === missions[0].solution[1] && b.state.files[0] === missions[0].solution[0])
  await a.ready()
  await until(() => b.state.players[0].ready)
  b.edit(0, '// 나리의 메모\n' + b.state.files[0])
  await b.flush()
  await until(() => !a.state.players[0].ready)
  const edited = [...a.state.files]
  await Promise.all([a.ready(), b.ready()])
  await until(() => a.state.run && b.state.run)
  const first = a.state.run
  assert.deepEqual(first, b.state.run)
  assert.deepEqual(first.files, edited)
  assert.ok(Math.abs(first.startAt - a.now()) < 1000)
  assert.equal(a.edit(0, 'bad'), false)
  assert.equal(errors.length, 1)
  await b.cancel()
  await until(() => !a.state.run)
  await Promise.all([a.ready(), b.ready()])
  await until(() => a.state.run && b.state.run)
  assert.notEqual(a.state.run.id, first.id)
  await a.finish(false)
  await until(() => b.state.players[0].finished === false)
  await b.finish(true)
  await until(() => !a.state.run)
  assert.deepEqual(a.state.completed, [])
  await Promise.all([a.ready(), b.ready()])
  await until(() => a.state.run && b.state.run)
  await Promise.all([a.finish(true), b.finish(true)])
  await until(() => a.state.completed[0] === 1 && b.state.completed[0] === 1)
  assert.equal(a.state.run, null)
  await a.select(2)
  await until(() => b.state.mission === 2)
  assert.deepEqual(b.state.files, missions[1].starter)
  await b.select(0)
  await until(() => a.state.mission === 0)
  await a.select(1)
  await until(() => b.state.mission === 1)
  assert.deepEqual(b.state.files, edited)
  await assert.rejects(b.select(missions.length + 1), { status: 400 })
})

test('concurrent editing under lag preserves sent and buffered typing, cursor and both files', async t => {
  const { pair } = await service(t)
  const gate = Promise.withResolvers()
  let blocked = false
  const [a, b] = await pair({
    fetch: async (url, init) => {
      if (JSON.parse(init.body).type === 'edit') {
        blocked = true
        await gate.promise
      }
      return fetch(url, init)
    },
  })
  await a.select(1)
  await until(() => b.state.mission === 1)
  const base = a.state.files[0]
  a.edit(0, base + 'a')
  const sent = a.flush()
  await until(() => blocked)
  a.edit(0, base + 'abc')
  b.edit(0, '123' + base, 3)
  await b.flush()
  await until(() => a.state.files[0] === '123' + base + 'abc')
  assert.equal(a.state.players[0].cursor.start, ('123' + base + 'abc').length)
  assert.equal(a.state.pending, true)
  gate.resolve()
  await sent
  await until(() => b.state.files[0] === a.state.files[0])
  assert.equal(a.state.pending, false)
  await until(() => b.state.players[0].cursor?.start === b.state.files[0].length)
  a.cursor(1, 0, 4)
  await until(() => b.state.players[0].cursor?.file === 1)
  assert.equal(b.state.players[0].cursor.end, 4)
  const next = a.state.files[1] + '\nprint(2)'
  a.edit(1, next)
  await a.flush()
  await until(() => b.state.files[1] === next)
  assert.equal(a.edit(1, 'x'.repeat(MAX_SOURCE + 1)), false)
})

test('refresh restores the same seat and rebases unsent edits without creating a second player', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  const base = a.state.files[0]
  a.edit(0, base + 'A')
  a.dispose()
  b.edit(0, 'B' + base)
  await b.flush()
  const resumed = client({ storage })
  assert.equal(await resumed.resume(), true)
  assert.equal(resumed.state.slot, 0)
  assert.equal(resumed.state.files[0], 'B' + base + 'A')
  await until(() => b.state.files[0] === resumed.state.files[0])
  assert.equal(resumed.state.conflict, null)
  await resumed.leave()
  assert.equal(await client({ storage }).resume(), false)
})

test('a pending draft with expired history is kept for explicit conflict resolution', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  a.edit(0, 'never discard')
  a.dispose()
  for (let i = 0; i < 66; i++) {
    b.edit(0, '// ' + i)
    await b.flush()
  }
  const c = client({ storage })
  await c.resume()
  assert.equal(c.state.conflict.text, 'never discard')
  assert.equal(c.state.files[0], '// 65')
  await assert.rejects(c.ready(), { status: 409 })
  assert.ok(c.resolveConflict(true))
  await c.flush()
  await until(() => b.state.files[0] === 'never discard')
  assert.equal(c.state.conflict, null)
})

test('a reload can redeem a server-confirmed finish once, without awarding it to the next occupant', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  await Promise.all([a.ready(), b.ready()])
  await until(() => a.state.run && b.state.run)
  await a.finish(true)
  a.dispose() // simulate losing the final poll response
  await b.finish(true)
  await b.select(2)
  const resumed = client({ storage })
  assert.equal(await resumed.resume(), true)
  assert.equal(resumed.state.recoveredWin, true)
  assert.equal(resumed.state.lastWin.mission, 1)
  assert.equal(resumed.state.mission, 2)
  resumed.dispose()
  const reloaded = client({ storage })
  await reloaded.resume()
  assert.ok(!reloaded.state.recoveredWin)
  await reloaded.leave()
  const other = client({ storage })
  await other.join(b.state.code, '새 친구')
  assert.ok(!other.state.recoveredWin)
})

test('leaving with unsent offline edits keeps a private copy for the same room', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  a.connected = false
  a.edit(0, '// 오프라인에서 작업한 코드')
  await a.leave()
  const again = client({ storage })
  await again.join(b.state.code, '복귀')
  assert.equal(again.state.conflict?.text, '// 오프라인에서 작업한 코드')
  assert.equal(b.state.files[0], missions[0].starter[0])
})

test('strict room boundary, body limits, code validation and stale edits', async t => {
  const { raw } = await service(t)
  const create = { type: 'create', name: '친구' }
  assert.equal((await raw(create, '', { headers: { 'Content-Type': 'application/json', Origin: 'https://unrelated.example' } })).status, 403)
  assert.equal((await raw(create, '', { headers: { 'Content-Type': 'text/plain' } })).status, 415)
  assert.equal((await raw(create, '', { body: '{' })).status, 400)
  assert.equal((await raw(create, '', { body: 'x'.repeat(83000) })).status, 413)
  assert.equal((await raw({ ...create, name: '' })).status, 400)
  assert.equal((await raw({ ...create, name: 'x'.repeat(13) })).status, 400)
  const { payload, headers } = await raw(create)
  assert.equal(headers.get('cache-control'), 'no-store')
  const { token, code, epoch } = payload
  assert.equal((await raw({ type: 'sync', code }, 'a'.repeat(32))).status, 401)
  assert.equal((await raw({ type: 'move', code, epoch, x: 'one', z: 0, dir: 0 }, token)).status, 400)
  const { payload: session } = await raw({ type: 'select', code, epoch, mission: 1 }, token)
  assert.ok(!session.token)
  const edit = { type: 'edit', code, file: 0, id: 'edit-12345', epoch: session.epoch, revision: 0, op: ['a', session.files[0].length] }
  assert.equal((await raw({ ...edit, epoch }, token)).status, 409)
  assert.equal((await raw({ ...edit, file: 7 }, token)).status, 400)
  assert.equal((await raw({ ...edit, op: ['x'.repeat(MAX_SOURCE + 1)] }, token)).status, 400)
  assert.equal((await raw({ ...edit, revision: 1 }, token)).status, 409)
  assert.equal((await raw(edit, token)).status, 200)
  const duplicate = await raw(edit, token)
  assert.equal(duplicate.payload.files[0], 'a' + session.files[0])
  assert.equal(duplicate.payload.revisions[0], 1)
})

test('offline seats can return until expiry, then the slot and empty room are reclaimed', async t => {
  let now = 5000
  const { raw } = await service(t, { now: () => now, onlineMs: 100, seatMs: 400, maxRooms: 1 })
  const create = { type: 'create', name: '모리' }
  const { payload: a } = await raw(create)
  const { code } = a
  const join = { type: 'join', code, name: '나리' }
  const { payload: b } = await raw(join)
  const sync = { type: 'sync', code }
  assert.equal((await raw(create)).status, 503)
  now += 150
  assert.equal((await raw(sync, b.token)).payload.players[0].online, false)
  assert.equal((await raw(join)).status, 409)
  assert.equal((await raw(sync, a.token)).payload.players[0].online, true)
  now += 250
  await raw(sync, b.token)
  now += 200
  assert.equal((await raw(sync, a.token)).status, 401)
  assert.equal((await raw(join)).payload.slot, 0)
  now += 450
  assert.equal((await raw(join)).status, 404)
  assert.equal((await raw(create)).status, 200)
})

test('LAN suggestions require explicit non-loopback binding and a private IPv4 address', () => {
  const list = () => ({ en0: [{ family: 'IPv4', address: '192.168.1.10', internal: false }] })
  assert.equal(inviteOrigin({ address: '127.0.0.1', port: 3056 }, list), null)
  assert.equal(inviteOrigin({ address: '0.0.0.0', port: 3056 }, list), 'http://192.168.1.10:3056')
  assert.equal(inviteOrigin({ address: '10.0.0.4', port: 3056 }, list), 'http://10.0.0.4:3056')
  assert.equal(inviteOrigin({ address: '::', port: 3056 }, () => ({})), null)
})

test('refresh retries interrupted reads, and a stale run cannot finish the next one', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  await Promise.all([a.ready(), b.ready()])
  await until(() => a.state.run && b.state.run)
  const first = a.state.run.id
  a.dispose()
  let interrupts = 1
  const c = client({
    storage, fetch: (url, init) => {
      if (interrupts-- > 0) return Promise.reject(new Error('offline'))
      return fetch(url, init)
    },
  })
  assert.equal(await c.resume(), true)
  assert.equal(c.state.run.id, first)
  await b.cancel()
  await until(() => !c.state.run)
  await Promise.all([b.ready(), c.ready()])
  await until(() => b.state.run && c.state.run)
  await assert.rejects(c.finish(true, first), { status: 409 })
  assert.equal(c.state.players[0].finished, null)
  await c.cancel()
  await until(() => !b.state.run)
  const errors = []
  c.onError = e => errors.push(e)
  await c.leave()
  assert.deepEqual(errors, [])
})

test('a rejoined player can recover unsent offline work after their previous seat expires', async t => {
  let now = 5000
  const { pair, client } = await service(t, { now: () => now, onlineMs: 100, seatMs: 400 })
  const storage = memory(), events = new EventTarget()
  const [a, b] = await pair({ storage, events })
  await a.select(1)
  await until(() => b.state.mission === 1)
  a.edit(1, 'print("나리")')
  events.dispatchEvent(new Event('pagehide'))
  // 이전 요청이 모두 무효화된 뒤 모의 시계를 움직인다.
  await until(() => b.state.players[0]?.online === false)
  a.dispose()
  now += 300
  await b.emote(1)
  now += 200
  const resumed = client({ storage })
  assert.equal(await resumed.resume(), false)
  await resumed.join(b.state.code, '돌아온 모리')
  assert.equal(resumed.state.conflict.file, 1)
  assert.equal(resumed.state.conflict.text, 'print("나리")')
  assert.equal(resumed.resolveConflict(false), true)
  assert.equal(resumed.state.conflict, null)
  assert.equal(resumed.state.files[1], missions[0].starter[1])
})

test('remote mission selection keeps unsent code as a recoverable draft on the correct mission', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  a.edit(0, 'old unsent')
  a.dispose()
  await b.select(2)
  const c = client({ storage })
  await c.resume()
  assert.equal(c.state.conflict.mission, 1)
  assert.equal(c.resolveConflict(true), false)
  assert.deepEqual(c.state.files, missions[1].starter)
  await c.select(1)
  assert.equal(c.resolveConflict(true), true)
  await c.flush()
  await until(() => b.state.files[0] === 'old unsent')
})

test('out of order server replies cannot erase a burst of edits from either player', async t => {
  const { pair } = await service(t)
  let n = 0
  const lag = async (url, init) => {
    const seq = n++
    await wait([7, 2, 5, 0][seq % 4])
    const result = await fetch(url, init)
    await wait([1, 8, 0, 6, 5][seq % 5])
    return result
  }
  const [a, b] = await pair({ fetch: lag })
  b.fetch = lag
  await a.select(1)
  await until(() => b.state.mission === 1)
  const original = a.state.files[0]
  let prefix = '', suffix = ''
  for (let i = 0; i < 25; i++) {
    const x = '모' + i + '-', y = '-나' + i
    prefix = x + prefix
    suffix += y
    a.edit(0, x + a.state.files[0])
    b.edit(0, b.state.files[0] + y)
    if (i % 3 === 0) await Promise.all([a.flush(), b.flush()])
    else await wait(3)
  }
  await Promise.all([a.flush(), b.flush()])
  await until(() => a.state.files[0] === b.state.files[0])
  assert.equal(a.state.files[0], prefix + original + suffix)
  assert.equal(a.state.conflict, null)
  assert.equal(b.state.conflict, null)
})

test('a new tab copied from its opener joins as a second player instead of reusing the original seat', async t => {
  const { client } = await service(t)
  const original = memory(), copy = memory()
  const a = client({ storage: original })
  await a.create('모리')
  const key = 'loop-island.room.v1'
  copy.setItem(key, original.getItem(key))
  await a.select(2)
  const b = client({ storage: copy })
  const opener = Object.getOwnPropertyDescriptor(globalThis, 'opener')
  try {
    Object.defineProperty(globalThis, 'opener', { value: { sessionStorage: original }, configurable: true })
    assert.equal(await b.resume(), false)
  } finally {
    if (opener) Object.defineProperty(globalThis, 'opener', opener)
    else delete globalThis.opener
  }
  await b.join(a.state.code, '나리')
  assert.equal(b.state.slot, 1)
  assert.equal(a.state.slot, 0)
  assert.notEqual(JSON.parse(original.getItem(key)).token, JSON.parse(copy.getItem(key)).token)
})

test('typing across an interrupted poll recovers once, without resending a committed edit', async t => {
  const { pair } = await service(t)
  let dropReply = false, offline = false
  const [a, b] = await pair({
    fetch: async (url, init) => {
      if (offline) throw new Error('offline')
      const reply = await fetch(url, init)
      if (dropReply && JSON.parse(init.body).type === 'edit') {
        dropReply = false
        offline = true
        await reply.text()
        throw new Error('lost ack')
      }
      if (offline) {
        await reply.text()
        throw new Error('offline')
      }
      return reply
    },
  })
  await a.select(1)
  await until(() => b.state.mission === 1)
  const base = a.state.files[0]
  dropReply = true
  a.edit(0, base + ' on the server')
  await a.flush().catch(() => {})
  await until(() => !a.state.connected)
  await until(() => b.state.files[0].endsWith(' on the server'))
  a.edit(0, base + ' on the server and queued')
  b.edit(0, 'friend ' + b.state.files[0])
  await b.flush()
  offline = false
  await until(() => a.state.connected && !a.state.pending)
  await until(() => b.state.files[0] === a.state.files[0])
  assert.equal(a.state.files[0], 'friend ' + base + ' on the server and queued')
  assert.equal(a.state.conflict, null)
})

test('when two valid insertions exceed the merged size limit, the local copy is still usable', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  const base = a.state.files[0]
  const mine = 'a'.repeat(MAX_SOURCE - base.length) + base
  a.edit(0, mine)
  a.dispose()
  b.edit(0, base + 'b')
  await b.flush()
  const c = client({ storage })
  await c.resume()
  assert.equal(c.state.files[0], base + 'b')
  assert.equal(c.state.conflict.text, mine)
  assert.equal(c.resolveConflict(true), true)
  await c.flush()
  await until(() => b.state.files[0] === mine)
})

test('leave cancels the outstanding long poll before releasing the seat', async t => {
  const { client } = await service(t,{pollMs:3000})
  let polling, pendingAtLeave
  const user=client({
    fetch(url,init){
      const {type}=JSON.parse(init.body)
      if(type==='poll')polling=init.signal
      if(type==='leave')pendingAtLeave=!polling?.aborted
      return fetch(url,init)
    },
  })
  await user.create('모리')
  await until(()=>!!polling)
  await user.leave()
  assert.equal(pendingAtLeave,false)
  assert.equal(user.state,null)
})

test('lastWin names only the matching two-person finish and survives retries, mission changes and new peers', async t => {
  const { pair, client } = await service(t)
  const [a, b] = await pair()
  assert.equal(a.state.lastWin, null)
  await a.select(1)
  await until(() => b.state.mission === 1)
  async function start() {
    await Promise.all([a.ready(), b.ready()])
    await until(() => a.state.run && b.state.run)
    return a.state.run.id
  }
  const win = { id: await start(), mission: 1 }
  await a.finish(true)
  assert.equal(a.state.lastWin, null)
  await b.finish(true)
  await until(() => a.state.lastWin?.id === win.id)
  assert.deepEqual(b.state.lastWin, win)
  assert.deepEqual(a.state.completed, [1])
  const canceled = await start()
  await a.finish(true)
  await b.cancel(canceled)
  await until(() => !a.state.run)
  assert.deepEqual(a.state.lastWin, win)
  assert.notEqual(canceled, win.id)
  await start()
  await Promise.all([a.finish(true), b.finish(false)])
  await until(() => !a.state.run && !b.state.run)
  assert.deepEqual(a.state.lastWin, win)
  await a.select(2)
  await b.leave()
  const c = client()
  await c.join(a.state.code, '새 친구')
  assert.equal(c.state.mission, 2)
  assert.deepEqual(c.state.lastWin, win)
  assert.equal(c.state.run, null)
})

test('pagehide uses an authenticated keepalive, clears readiness and preserves the seat and pending edits', async t => {
  const { pair, client } = await service(t)
  const events = new EventTarget()
  const hidden = []
  const [a, b] = await pair({
    events,
    fetch(url, init) {
      if (JSON.parse(init.body).type === 'suspend') hidden.push({ url, init })
      return fetch(url, init)
    },
  })
  await a.select(1)
  await until(() => b.state.mission === 1)
  await b.ready()
  await until(() => a.state.players[1].ready)
  events.dispatchEvent(new Event('blur'))
  events.dispatchEvent(new Event('visibilitychange'))
  assert.equal(hidden.length, 0)
  const source = a.state.files[0]
  a.edit(0, source + '\nstep()')
  events.dispatchEvent(new Event('pagehide'))
  assert.equal(hidden.length, 1)
  const { url, init } = hidden[0]
  assert.equal(new URL(url).pathname, '/api/room')
  assert.equal(new URL(url).search, '')
  assert.equal(init.keepalive, true)
  assert.equal(init.credentials, 'omit')
  assert.ok(init.headers.Authorization.startsWith('Bearer '))
  assert.ok(!init.signal?.aborted)
  assert.ok(!init.body.includes('step()'))
  await until(() => b.state.players[0]?.online === false)
  assert.equal(b.state.players[1].ready, false)
  await assert.rejects(client().join(b.state.code, '빈자리?'), { status: 409 })
  b.edit(0, '// 원격\n' + source)
  await b.flush()
  events.dispatchEvent(new Event('pageshow'))
  await until(() => b.state.players[0]?.online && !a.state.pending && a.state.connected)
  await until(() => b.state.files[0] === '// 원격\n' + source + '\nstep()')
  assert.equal(a.state.slot, 0)
  assert.equal(a.state.mission, 1)
  assert.equal(a.state.conflict, null)
  await a.leave()
  events.dispatchEvent(new Event('pagehide'))
  assert.equal(hidden.length, 1)
  await until(() => !b.state.players[0])
})

test('late pagehide or requests from the old document cannot disconnect, edit or release the resumed seat', async t => {
  const { pair, client, raw } = await service(t)
  const storage = memory(), events = new EventTarget()
  const gate = Promise.withResolvers()
  let suspend, reply
  const [a, b] = await pair({
    events, storage,
    fetch(url, init) {
      const msg = JSON.parse(init.body)
      if (msg.type !== 'suspend') return fetch(url, init)
      suspend = msg
      reply = gate.promise.then(() => fetch(url, init))
      return reply
    },
  })
  const { code, token } = JSON.parse(storage.getItem('loop-island.room.v1'))
  events.dispatchEvent(new Event('pagehide'))
  assert.ok(suspend)
  a.dispose()
  const c = client({ storage })
  assert.ok(await c.resume())
  await b.emote(1)
  await c.select(1)
  await until(() => b.state.mission === 1)
  await b.ready()
  gate.resolve()
  await reply
  for (const type of ['poll', 'say', 'leave']) {
    const result = await raw({ type, code, connection: suspend.connection, text: '이전 페이지' }, token)
    assert.equal(result.status, 410)
  }
  await b.emote(2)
  assert.equal(b.state.players[0].online, true)
  assert.equal(b.state.players[1].ready, true)
  assert.deepEqual(b.state.chat, [])
})

test('two writers at the same insertion point retain their own caret and see both new positions', async t => {
  const { pair } = await service(t)
  const [a, b] = await pair()
  await a.select(1)
  await until(() => b.state.mission === 1)
  const source = a.state.files[0]
  a.cursor(0, 0)
  b.cursor(0, 0)
  await until(() => a.state.players[1].cursor && b.state.players[0].cursor)
  a.edit(0, '모리' + source, 2)
  b.edit(0, '나리' + source, 2)
  await Promise.all([a.flush(), b.flush()])
  await until(() => a.state.files[0] === b.state.files[0])
  const expected = ['모리', '나리'].map(name => a.state.files[0].indexOf(name) + name.length)
  assert.deepEqual(expected.toSorted(), [2, 4])
  await until(() => [a, b].every(c => c.state.players.every((p, i) => p.cursor?.start === expected[i])))
  for (const c of [a, b]) {
    assert.deepEqual(c.state.players.map(p => p.cursor.end), expected)
    assert.equal(c.state.conflict, null)
  }
})

test('an earlier cursor request cannot overwrite the caret carried by the subsequent edit', async t => {
  const { pair } = await service(t)
  const gate = Promise.withResolvers()
  let delayed = false, reply
  const [a, b] = await pair({
    fetch(url, init) {
      if (JSON.parse(init.body).type !== 'cursor' || delayed) return fetch(url, init)
      delayed = true
      reply = gate.promise.then(() => fetch(url, init))
      return reply
    },
  })
  await a.select(1)
  await until(() => b.state.mission === 1)
  const source = a.state.files[0]
  a.cursor(0, 0)
  await until(() => delayed)
  a.edit(0, source + '\nstep()', source.length + 7)
  await a.flush()
  await until(() => b.state.files[0] !== source)
  assert.equal(b.state.players[0].cursor?.start, source.length + 7)
  gate.resolve()
  await reply
  await b.emote(3)
  assert.equal(b.state.players[0].cursor?.start, source.length + 7)
})

test('different-line edits keep both caret positions, including a stationary partner through continued typing', async t => {
  const { pair } = await service(t)
  const [a, b] = await pair()
  await a.select(1)
  await until(() => b.state.mission === 1)
  a.edit(0, 'abc\ndef', 1)
  await a.flush()
  await until(() => b.state.files[0] === 'abc\ndef')
  a.edit(0, 'a가bc\ndef', 2)
  b.edit(0, 'abc\nd나ef', 6)
  await Promise.all([a.flush(), b.flush()])
  await until(() => [a, b].every(c => c.state.files[0] === 'a가bc\nd나ef'))
  for (const c of [a, b]) assert.deepEqual(c.state.players.map(p => p.cursor?.start), [2, 7])
  for (let i = 1; i <= 3; i++) {
    a.edit(0, 'a가' + '가'.repeat(i) + 'bc\nd나ef', 2 + i)
    await a.flush()
    await until(() => b.state.files[0] === a.state.files[0])
    for (const c of [a, b]) assert.deepEqual(c.state.players.map(p => p.cursor?.start), [2 + i, 7 + i])
  }
  await b.emote(4)
  assert.deepEqual(b.state.players.map(p => p.cursor?.start), [5, 10])
})

test('heartbeat recovery restores a stationary cursor even with no new keystrokes', async t => {
  let now = 100, offline = false
  const { pair } = await service(t, { now: () => now, onlineMs: 200, seatMs: 1500 })
  const [a, b] = await pair({
    fetch(url, init) {
      if (offline && JSON.parse(init.body).type === 'poll') return Promise.reject(new Error('offline'))
      return fetch(url, init)
    },
  })
  await a.select(1)
  await until(() => b.state.mission === 1)
  a.cursor(0, 3)
  await until(() => b.state.players[0].cursor?.start === 3)
  offline = true
  await until(() => !a.state.connected)
  now += 250
  await b.emote(1)
  assert.equal(b.state.players[0].online, false)
  assert.equal(b.state.players[0].cursor, null)
  offline = false
  await until(() => b.state.players[0].online && b.state.players[0].cursor?.start === 3)
  assert.equal(a.state.connected, true)
})

test('suspended seats ignore delayed traffic, cancel active runs and only resume on a new page generation', async t => {
  const { raw } = await service(t)
  const { payload: a } = await raw({ type: 'create', name: '모리' })
  const { code } = a
  const { payload: b } = await raw({ type: 'join', code, name: '나리' })
  const { payload: mission } = await raw({ type: 'select', code, epoch: a.epoch, mission: 1 }, a.token)
  const ready = { type: 'ready', code, value: true, epoch: mission.epoch, revisions: mission.revisions }
  await raw(ready, a.token)
  const run = (await raw(ready, b.token)).payload.run
  assert.ok(run)
  const suspend = { type: 'suspend', code, connection: 0 }
  assert.equal((await raw(suspend)).status, 401)
  assert.equal((await raw(suspend, a.token)).payload.suspended, true)
  assert.equal((await raw(suspend, a.token)).payload.suspended, false)
  const sync = { type: 'sync', code }
  for (const type of ['poll', 'sync', 'say']) {
    assert.equal((await raw({ type, code, connection: 0, text: 'late' }, a.token)).status, 410)
  }
  const peer = (await raw(sync, b.token)).payload
  assert.equal(peer.players[0].online, false)
  assert.equal(peer.run, null)
  assert.equal(peer.lastWin, null)
  assert.ok(peer.players.every(p => !p.ready))
  const restored = (await raw({ ...sync, connection: 1 }, a.token)).payload
  assert.equal(restored.players[0].online, true)
  assert.equal(restored.mission, 1)
  assert.equal(restored.slot, 0)
  assert.equal((await raw(suspend, a.token)).payload.suspended, false)
  assert.ok((await raw(sync, b.token)).payload.players[0].online)
})

test('a refresh that beats the old pagehide cancels that run, never a new one', async t => {
  const { pair, client } = await service(t)
  const storage = memory(), events = new EventTarget(), gate = Promise.withResolvers()
  let late
  const [a, b] = await pair({
    storage, events,
    fetch(url, init) {
      if (JSON.parse(init.body).type !== 'suspend') return fetch(url, init)
      late = gate.promise.then(() => fetch(url, init))
      return late
    },
  })
  await a.select(1)
  await until(() => b.state.mission === 1)
  await Promise.all([a.ready(), b.ready()])
  await until(() => a.state.run && b.state.run)
  const first = a.state.run.id
  events.dispatchEvent(new Event('pagehide'))
  const c = client({ storage })
  assert.ok(await c.resume())
  await until(() => !b.state.run && !c.state.run)
  await Promise.all([b.ready(), c.ready()])
  await until(() => b.state.run && c.state.run)
  assert.notEqual(c.state.run.id, first)
  gate.resolve()
  await late
  await b.emote(1)
  assert.equal(b.state.run.id, c.state.run.id)
  assert.equal(b.state.lastWin, null)
})

test('an explicit departure during BFCache recovery releases the seat and never resurrects a stale session', async t => {
  const { pair } = await service(t)
  const events = new EventTarget(), gate = Promise.withResolvers()
  let restore
  const [a, b] = await pair({
    events,
    fetch(url, init) {
      if (JSON.parse(init.body).type !== 'sync') return fetch(url, init)
      restore = gate.promise.then(() => fetch(url, init))
      return restore
    },
  })
  events.dispatchEvent(new Event('pagehide'))
  await until(() => b.state.players[0]?.online === false)
  events.dispatchEvent(new Event('pageshow'))
  assert.equal(a.state.connected, false)
  await a.leave()
  gate.resolve()
  await assert.rejects(restore, { name: 'AbortError' })
  await until(() => b.state.players[0] === null)
  assert.equal(a.state, null)
})

import { compile, runBeats, SeedError } from '../seed/index.mjs'
import { actionLimit, captureTimeline } from './index.mjs'

export { missions } from './duo-missions.mjs'

export const duoCommandHelp = [
  ['wait', '움직이지 않고 한 박자 기다려요.'],
  ['pulse', '한 박자를 써서 친구에게 신호를 보내요.'],
  ['heard', '친구가 바로 전 박자에 신호를 보냈으면 true예요.'],
  ['partnerAhead', '이번 박자가 시작할 때 바로 앞 칸에 친구가 있으면 true예요.'],
  ['onSwitch', '내 로봇이 스위치 위에 서 있으면 true예요.'],
  ['bridgeOpen', '두 사람이 함께 쓰는 다리가 열려 있으면 true예요.'],
].map(([name, description]) => ({ name, description, example: name + '()' }))

const names = ['모리', '나리']
const goals = ['G', 'H']
const actions = ['step', 'left', 'right', 'jump', 'wait', 'pulse']
const dx = [0, 1, 0, -1], dz = [-1, 0, 1, 0]
const same = (a, b) => a.x === b.x && a.z === b.z
const cell = (rows, p) => rows[p.z]?.[p.x]
const walkable = (tile, bridge) => !!tile && tile !== ' ' && (tile !== 'B' || bridge)
const moving = bot => bot.action === 'step' || bot.action === 'jump'

function relative(bot, distance = 1, offset = 0) {
  const direction = (bot.dir + offset + 4) % 4
  return { x: bot.x + dx[direction] * distance, z: bot.z + dz[direction] * distance }
}

export function initialDuo(mission) {
  const { rows, starts } = mission.cases[0]
  const stars = []
  for (const [z, row] of rows.entries()) {
    for (let x = 0; x < row.length; x++) if (row[x] === '*') stars.push({ x, z })
  }
  return {
    bots: starts.map(start => ({ ...start, line: 0, column: 0, action: 'start', variables: {} })),
    stars, collected: 0, bridge: false, beat: 0, signals: [false, false],
  }
}

// 한 박자의 두 프로그램은 같은 프레임만 읽는다. 둘의 행동을 받은 뒤 위치를 함께 바꾼다.
function makePlayer(program, player, rows, frames, output, onLine) {
  const current = () => frames.at(-1)
  const self = () => current().bots[player]
  const other = 1 - player
  const tile = (distance = 1, offset = 0) => cell(rows, relative(self(), distance, offset))
  const open = offset => walkable(tile(1, offset), current().bridge)
  const sensors = {
    ahead: () => open(0),
    leftOpen: () => open(-1),
    rightOpen: () => open(1),
    onGoal: () => tile(0) === goals[player],
    onSwitch: () => tile(0) === 'S',
    bridgeOpen: () => current().bridge,
    heard: () => current().signals[other],
    canJump: () => tile() === ' ' && walkable(tile(2), current().bridge),
    starAhead: () => current().stars.some(star => same(star, relative(self()))),
    starsLeft: () => current().stars.length,
    partnerAhead: () => same(relative(self()), current().bots[other]),
  }
  const builtins = {}
  for (const name of [...actions, ...Object.keys(sensors)]) {
    builtins[name] = (...args) => {
      if (args.length) throw new Error(name + '()의 괄호 안은 비워 두세요.')
      return sensors[name]?.()
    }
  }

  let trace, done
  const vm = runBeats(program, {
    builtins, actions, onLine,
    onTrace(info) { trace = info },
    onPrint(line) { output.push(line) },
  })
  return () => {
    if (!done) {
      const next = vm.next()
      if (next.done === false) return { ...self(), ...trace, action: next.value.name, printed: output.length }
      done = next.value
    }
    return { ...self(), action: 'idle', printed: output.length, line: 0, column: 0, variables: done.variables }
  }
}

function movementError(rows, frame, bot) {
  if (!moving(bot)) return ''
  const front = cell(rows, relative(bot))
  if (bot.action === 'jump' && front !== ' ') return 'jump()는 바로 앞이 한 칸 비었을 때만 쓸 수 있어요.'
  const target = bot.action === 'jump' ? cell(rows, relative(bot, 2)) : front
  if (target === 'B' && !frame.bridge) return '아직 다리가 닫혀 있어요. 스위치를 밟은 다음 박자에 진입하세요.'
  if (walkable(target, frame.bridge)) return ''
  if (bot.action === 'jump') return '두 칸 앞에 착지할 발판이 없어요.'
  if (front === ' ' && walkable(cell(rows, relative(bot, 2)), frame.bridge))
    return '한 칸이 비어 있어요. jump()로 건널 수 있어요.'
  return '앞에 길이 없어요. 멈추거나 방향을 바꿔 보세요.'
}

function advance(bot) {
  if (moving(bot)) return { ...bot, ...relative(bot, bot.action === 'jump' ? 2 : 1) }
  if (bot.action === 'left') return { ...bot, dir: (bot.dir + 3) % 4 }
  if (bot.action === 'right') return { ...bot, dir: (bot.dir + 1) % 4 }
  return bot
}

export function simulateDuo(mission, sources, { memory = false } = {}) {
  const { rows } = mission.cases[0]
  const frames = [initialDuo(mission)]
  const output = [[], []]
  const arrival = [0, 0]
  // 행동 이벤트는 VM이 양보하기 직전에 온다. 센서와 계산은 직전 박자에
  // 남겨 두고, 두 실행기의 행동이 모두 유효한 경우에만 다음 박자와 연결한다.
  const recorders = memory ? names.map(() => captureTimeline(() => frames.length - 1)) : null
  const timelines = recorders?.map(recorder => recorder.trace.timeline)
  const result = (ok, message, error = null) => {
    const outcome = { ok, message, frames, output, error, actions: frames.length - 1 }
    if (!recorders || error?.phase === 'compile') return outcome
    return { ...outcome, timelines, traceLimited: recorders.some(recorder => recorder.trace.traceLimited) }
  }
  const fail = (player, { line, column }, message, phase = 'runtime') => {
    // 충돌이나 닫힌 다리는 VM에서 명령을 받은 뒤에야 알 수 있다.
    const event = timelines?.[player].at(-1)
    if (event?.action && event.line === line && !event.truncated) {
      event.error = message
      event.column = column
    }
    return result(false, message, { player, line, column, message, phase })
  }

  let player = 0
  try {
    const players = []
    for (player = 0; player < 2; player++) {
      const program = compile(sources[player])
      players.push(makePlayer(program, player, rows, frames, output[player], recorders?.[player].onLine))
    }
    while (true) {
      const frame = frames.at(-1)
      const intents = []
      const offsets = timelines?.map(timeline => timeline.length)
      for (player = 0; player < 2; player++) intents.push(players[player]())
      if (intents.every(bot => bot.action === 'idle')) break
      if (frame.beat === actionLimit) {
        const index = intents[0].action === 'idle' ? 1 : 0
        const waiting = intents.every(bot => ['wait', 'idle'].includes(bot.action))
        return fail(index, intents[index], waiting
          ? '기다림이 너무 길어요. 누가 먼저 움직이거나 신호를 보낼지 정해 보세요.'
          : '행동이 ' + actionLimit + '박자를 넘었어요. 반복을 끝낼 조건을 확인하세요.')
      }

      for (const [index, bot] of intents.entries()) {
        const problem = movementError(rows, frame, bot)
        if (problem) return fail(index, bot, problem)
      }
      const bots = intents.map(advance)
      if (same(bots[0], bots[1])) {
        const index = moving(bots[1]) ? 1 : 0
        const message = bots.every(moving)
          ? '둘이 같은 칸에서 부딪쳐요. 한 명만 wait()로 양보해 보세요.'
          : '친구와 같은 칸에 설 수 없어요. 친구가 먼저 비키거나 다른 길을 찾아보세요.'
        return fail(index, bots[index], message)
      }
      if (same(bots[0], frame.bots[1]) && same(bots[1], frame.bots[0]))
        return fail(1, bots[1], '서로 자리를 바로 바꿀 수 없어요. 옆길로 비켜 주세요.')
      if (bots.every(bot => bot.action === 'jump') && same(relative(intents[0]), relative(intents[1])))
        return fail(1, bots[1], '두 점프가 공중에서 겹쳐요. 한 박자씩 번갈아 뛰세요.')

      const tiles = bots.map(bot => cell(rows, bot))
      const bridge = tiles.includes('S') || (mission.switchMode !== 'hold' && frame.bridge)
      if (!bridge && tiles.includes('B')) {
        // 둘 다 스위치 위였다면, 이번에 다리 쪽으로 나온 친구를 위해 기다릴 사람을 가리킨다.
        const keeper = 1 - tiles.indexOf('B')
        const index = cell(rows, frame.bots[keeper]) === 'S' ? keeper : 1 - keeper
        return fail(index, bots[index], '친구가 아직 다리 위에 있어요. 스위치에서 조금 더 기다리세요.')
      }
      const stars = frame.stars.filter(star => !bots.some(bot => same(bot, star)))
      const beat = frame.beat + 1
      for (const [index, tile] of tiles.entries()) {
        if (timelines && timelines[index].length > offsets[index]) {
          const event = timelines[index].at(-1)
          if (event.action === bots[index].action) event.actionIndex = beat
        }
        if (tile === goals[index] && moving(bots[index])) arrival[index] = beat
      }
      frames.push({
        beat, bots, stars, bridge, collected: frames[0].stars.length - stars.length,
        signals: bots.map(bot => bot.action === 'pulse'),
      })
    }
  } catch (error) {
    if (!(error instanceof SeedError)) throw error
    return fail(player, error, error.message, error.phase)
  }

  const last = frames.at(-1)
  if (last.stars.length) return result(false, '아직 별빛 ' + last.stars.length + '개가 남았어요. 함께 모아 보세요.')
  const pending = last.bots.map((bot, i) => cell(rows, bot) !== goals[i])
  if (pending.every(Boolean)) return result(false, '별빛을 다 모았어요! 각자 자기 색의 도착 발판으로 가세요.')
  if (pending.some(Boolean)) return result(false, names[pending.indexOf(true)] + '가 자기 색의 도착 발판까지 가면 돼요.')
  if (mission.finishTogether && arrival[0] !== arrival[1]) {
    const early = arrival[0] < arrival[1] ? 0 : 1
    return result(false, names[early] + '가 ' + Math.abs(arrival[0] - arrival[1]) + '박자 먼저 도착했어요. 마지막 한 걸음을 맞춰 보세요.')
  }
  return result(true, '두 로봇이 별빛을 모두 모으고 도착했어요!')
}

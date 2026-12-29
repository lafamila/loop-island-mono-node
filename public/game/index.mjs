import { run } from '../seed/index.mjs'

export { levels, chapters } from './levels.mjs'

export const featureLabels = {
  let: '변수', const: '상수', type: '타입 지정', operator: '연산자',
  if: '조건문', repeat: '횟수 반복', while: '조건 반복', for: 'for 반복',
  function: '함수 호출', array: '배열', index: '인덱스',
  class: '객체 생성', constructor: '생성자', inheritance: '상속',
  overload: '오버로딩', override: '오버라이딩',
}

export const commandHelp = [
  ['step', '바라보는 쪽으로 한 칸 걸어요. 별빛은 도착하면 자동으로 모아요.'],
  ['left', '제자리에서 모리의 왼쪽으로 90도 돌아요.'],
  ['right', '제자리에서 모리의 오른쪽으로 90도 돌아요.'],
  ['jump', '바로 앞이 한 칸 비었을 때, 그 너머의 발판에 착지해요.'],
  ['ahead', '바로 앞에 걸어갈 수 있는 발판이 있으면 true예요.'],
  ['starAhead', '바로 앞 발판에 아직 별빛이 남아 있으면 true예요.'],
  ['onGoal', '지금 도착 발판에 서 있으면 true예요.'],
  ['leftOpen', '모리의 왼쪽에 걸어갈 수 있는 발판이 있으면 true예요.'],
  ['rightOpen', '모리의 오른쪽에 걸어갈 수 있는 발판이 있으면 true예요.'],
  ['canJump', '한 칸의 빈틈과 그 너머의 착지 발판이 있으면 true예요.'],
  ['starsLeft', '아직 모으지 않은 별빛의 개수를 숫자로 알려 줘요.'],
].map(([name, description]) => ({name, description, example: name + '()'}))

const directions = '^>v<'
const dx = [0, 1, 0, -1]
const dz = [-1, 0, 1, 0]
export const actionLimit = 128

// 지도 하나, 파일 하나마다 기록 예산을 둔다. 이미 모은 기록을 매 줄마다 다시
// 직렬화하지 않고 새 변경분만 센다. 기록이 멈춰도 VM과 게임은 끝까지 실행된다.
export function captureTimeline(currentAction = () => 0) {
  const trace = { timeline: [], traceLimited: false }
  // 마지막 truncated 표시, 협동 박자 갱신과 충돌 안내가 들어갈 공간을 남긴다.
  let units = 256
  function onLine(event) {
    if (trace.traceLimited) return false
    const entry = { ...event, actionIndex: currentAction() }
    const last = trace.timeline.at(-1)
    const cleanup = entry.cleanup && last && last.line === entry.line && last.actionIndex === entry.actionIndex
    units += JSON.stringify(entry).length + 1
    if ((!cleanup && trace.timeline.length >= 2048) || units > 512 * 1024) {
      trace.traceLimited = true
      if (last) last.truncated = true
      return false
    }
    if (cleanup) {
      // 행동에서 양보했던 실행기가 복귀하면서 끝낸 스코프는 같은 줄에 합친다.
      for (const change of entry.changes) last.changes.push(change)
      last.printed = entry.printed
      if (entry.error) last.error = entry.error
      if (entry.truncated) last.truncated = true
    } else {
      entry.changes = [...(entry.changes ?? [])]
      trace.timeline.push(entry)
    }
    if (entry.truncated) trace.traceLimited = true
    return !trace.traceLimited
  }
  return { trace, onLine }
}

/** Every run begins with a new snapshot, including the list of uncollected stars. */
export function initialFrame(level, caseIndex = 0) {
  const { rows } = level.cases[caseIndex]
  const stars = []
  let start
  for (const [z, row] of rows.entries()) {
    for (let x = 0; x < row.length; x++) {
      const dir = directions.indexOf(row[x])
      if (dir >= 0) start = {x, z, dir}
      if (row[x] === '*') stars.push({x, z})
    }
  }
  if (!start) throw new Error('지도에 출발점이 없어요.')
  return {
    ...start, stars, collected: 0, bridge: false,
    action: 'start', line: 0, column: 0, variables: {},
  }
}

/** Simulate exactly one map. Sensors and movement read the same live board. */
export function simulate(level, program, caseIndex = 0, { memory = false } = {}) {
  const { rows } = level.cases[caseIndex]
  let frame = initialFrame(level, caseIndex)
  const frames = [frame]
  const recording = memory ? captureTimeline(() => frames.length - 1) : null
  let trace = {line: 0, column: 0, variables: {}}

  function tile(distance = 1, direction = frame.dir) {
    return rows[frame.z + distance * dz[direction]]?.[frame.x + distance * dx[direction]]
  }
  function walkable(cell) {
    return cell !== undefined && cell !== ' ' && (cell !== 'B' || frame.bridge)
  }
  function record(action, changes) {
    if (frames.length > actionLimit)
      throw new Error('행동이 ' + actionLimit + '번을 넘었어요. 반복을 멈출 조건을 확인해 보세요.')
    frame = {...frame, ...changes, action, ...trace, printed}
    frames.push(frame)
  }
  function turn(offset) {
    return (frame.dir + offset + 4) % 4
  }
  function at(x, z) {
    return frame.stars.some(star => star.x === x && star.z === z)
  }
  function move(distance) {
    const target = tile(distance)
    if (distance === 2 && tile() !== ' ')
      throw new Error('jump()는 바로 앞이 한 칸 비었을 때만 쓸 수 있어요.')
    if (target === 'B' && !frame.bridge)
      throw new Error('다리가 아직 닫혀 있어요. 스위치 발판을 먼저 밟아 보세요.')
    if (!walkable(target)) {
      if (distance === 2) throw new Error('두 칸 앞에 착지할 발판이 없어요. 다른 방향을 살펴보세요.')
      if (canJump()) throw new Error('한 칸이 비어 있어요. jump()로 건널 수 있어요.')
      throw new Error('앞에 길이 없어요. 멈추거나 모리의 방향을 바꿔 보세요.')
    }
    const x = frame.x + distance * dx[frame.dir]
    const z = frame.z + distance * dz[frame.dir]
    const stars = frame.stars.filter(star => star.x !== x || star.z !== z)
    record(distance === 1 ? 'step' : 'jump', {
      x, z, stars, collected: frames[0].stars.length - stars.length,
      bridge: frame.bridge || target === 'S',
    })
  }
  const canJump = () => tile() === ' ' && walkable(tile(2))
  const onGoal = () => tile(0) === 'G'
  const commands = {
    step: () => move(1),
    left: () => record('left', {dir: turn(-1)}),
    right: () => record('right', {dir: turn(1)}),
    jump: () => move(2),
    ahead: () => walkable(tile()),
    starAhead: () => at(frame.x + dx[frame.dir], frame.z + dz[frame.dir]),
    onGoal,
    leftOpen: () => walkable(tile(1, turn(-1))),
    rightOpen: () => walkable(tile(1, turn(1))),
    canJump,
    starsLeft: () => frame.stars.length,
  }
  const builtins = {}
  for (const [name, call] of Object.entries(commands)) {
    builtins[name] = (...args) => {
      if (args.length) throw new Error(name + '()의 괄호 안은 비워 두세요.')
      return call()
    }
  }

  let result, printed = 0
  try {
    result = run(program, {
      builtins,
      onLine: recording?.onLine,
      onPrint() { printed++ },
      onTrace({line, column, variables}) { trace = {line, column, variables} },
    })
  } catch (error) {
    if (!Number.isInteger(error.line)) throw error
    const {line, column, message} = error
    return {
      ok: false, message, frames, actions: frames.length - 1,
      ...recording?.trace,
      error: {line, column, message}, missing: [], output: error.output ?? [], features: error.features ?? [],
    }
  }

  const {output, features} = result
  const missing = level.requires.filter(key => !features.includes(key))
  let message = ''
  if (frame.stars.length) message = '아직 별빛 ' + frame.stars.length + '개가 남았어요. 별빛 위를 지나가 보세요.'
  else if (!onGoal()) message = '별빛을 전부 모았어요! 이제 도착 발판까지 이동해 보세요.'
  else if (missing.length) message = '도착했어요! 이번에는 ' + missing.map(key => featureLabels[key]).join(' · ') + '도 코드에서 실행해 보세요.'
  return {
    ok: !message, message: message || '별빛을 모두 모으고 도착했어요!',
    ...recording?.trace,
    frames, output, features, missing, variables: result.variables, error: null, actions: frames.length - 1,
  }
}

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compile } from '../public/seed/index.mjs'
import { captureTimeline, levels, simulate } from '../public/game/index.mjs'
import { missions, simulateDuo } from '../public/game/duo.mjs'

const memory = { memory: true }
const solo = source => simulate(levels[0], compile(source), 0, memory)
const team = (sources, id = 1) => simulateDuo(missions[id - 1], sources, memory)
const short = timeline => timeline.map(({ line, actionIndex, printed }) => [line, actionIndex, printed])

function checkActions({ timeline, frames, actions }) {
  let previous = 0
  for (const event of timeline) {
    assert.ok(event.actionIndex >= previous && event.actionIndex <= actions)
    for (let i = previous + 1; i <= event.actionIndex; i++) {
      assert.equal(frames[i].line, event.line, 'each movement belongs to the line that triggered it')
    }
    previous = event.actionIndex
  }
  assert.equal(previous, actions)
}

test('Recording does not change gameplay for all 38 maps, including failed starters', () => {
  for (const level of levels) {
    for (const source of [level.starter, level.solution]) {
      const compiled = compile(source)
      for (let i = 0; i < level.cases.length; i++) {
        const recorded = simulate(level, compiled, i, memory)
        const { timeline, traceLimited, ...ordinary } = recorded
        assert.deepEqual(ordinary, simulate(level, compiled, i))
        assert.equal(traceLimited, false)
        assert.ok(timeline.length > 0)
        checkActions(recorded)
      }
    }
  }
})

test('A line can move twice or not at all, with output and variables retained after the last movement', () => {
  const recorded = solo('let n = 2\nstep() step()\nn += 2\nstep() step()\nprint(n)\nn++')
  assert.ok(recorded.ok)
  assert.deepEqual(short(recorded.timeline), [
    [1, 0, 0], [2, 2, 0], [3, 2, 0], [4, 4, 0], [5, 4, 1], [6, 4, 1],
  ])
  const last = recorded.timeline.at(-1).changes.find(change => change.name === 'n')
  assert.deepEqual([last.before, last.value], ['4', '5'])
  assert.deepEqual(recorded.output, ['4'])
  assert.equal(recorded.frames[4].variables.n, '4')
  assert.equal(recorded.variables.n, '5')
})

test('Non-moving programs skip comments, unused functions and inactive branches', () => {
  const recorded = solo([
    '// 첫 줄',
    'fn unused() { step() }',
    '',
    'let n = 1',
    'if (false) {',
    '  step()',
    '}',
    'n = n + 2',
    'print(n)',
  ].join('\n'))
  assert.equal(recorded.actions, 0)
  assert.deepEqual(short(recorded.timeline), [[4, 0, 0], [5, 0, 0], [8, 0, 0], [9, 0, 1]])
  assert.deepEqual(recorded.output, ['3'])
  assert.equal(recorded.timeline[1].condition, false)
  assert.equal(recorded.timeline[2].changes[0].value, '3')
  assert.deepEqual(solo('// 쉬어 가요').timeline, [])
})

test('Nested functions and repeated lines trace the called body, not the call site or closing brace', () => {
  const recorded = solo([
    'fn walk(n) {',
    '  repeat (n) {',
    '    step()',
    '  }',
    '  return n',
    '}',
    'let total = 0',
    'repeat (2) {',
    '  total += walk(2)',
    '}',
    'print(total)',
  ].join('\n'))
  assert.ok(recorded.ok)
  const moves = recorded.timeline.filter(event => event.line === 3)
  assert.deepEqual(moves.map(event => event.actionIndex), [1, 2, 3, 4])
  assert.ok(moves.every(event => event.depth > 0))
  assert.deepEqual(recorded.output, ['4'])
  const changes = recorded.timeline.flatMap(event => event.changes)
  assert.deepEqual(changes.filter(change => change.name === 'total').map(change => change.value), ['0', '2', '4'])
  assert.equal(changes.filter(change => change.name === 'n' && change.value === null).length, 2)
  checkActions(recorded)
})

test('Each loop visit gets its own source event, even for the same physical line', () => {
  const recorded = solo('let first = starAhead()\nrepeat (4) { step() }\nlet last = onGoal()')
  assert.deepEqual(short(recorded.timeline), [
    [1, 0, 0], [2, 1, 0], [2, 2, 0], [2, 3, 0], [2, 4, 0], [3, 4, 0],
  ])
  assert.deepEqual(recorded.timeline.slice(1, 5).map(entry => entry.remaining), [4, 3, 2, 1])
  assert.deepEqual(recorded.variables, { first: 'true', last: 'true' })
})

test('Failed solo actions leave the variable changes, prints and already accepted physical frames intact', () => {
  const recorded = solo('let n = 4\nprint(n)\nstep() step()\nstep() step() step()\nprint(0)')
  assert.equal(recorded.ok, false)
  assert.equal(recorded.error.line, 4)
  assert.equal(recorded.actions, 4)
  assert.deepEqual(recorded.output, ['4'])
  assert.deepEqual(short(recorded.timeline), [[1, 0, 0], [2, 0, 1], [3, 2, 1], [4, 4, 1]])
  assert.equal(recorded.traceLimited, false)
  checkActions(recorded)
})

test('Every cooperative action advances the correct player event, preserving all eight mission results', () => {
  for (const mission of missions) {
    for (const files of [mission.starter, mission.solution]) {
      const replay = simulateDuo(mission, files, memory)
      const { timelines, traceLimited, ...ordinary } = replay
      assert.deepEqual(ordinary, simulateDuo(mission, files))
      assert.deepEqual(replay, simulateDuo(mission, files, memory))
      assert.equal(traceLimited, false)
      for (const [index, events] of timelines.entries()) {
        let previous = 0
        for (const event of events) {
          assert.ok(event.actionIndex >= previous && event.actionIndex <= replay.actions)
          if (event.actionIndex === previous) continue
          assert.equal(event.actionIndex, previous + 1)
          const bot = replay.frames[event.actionIndex].bots[index]
          assert.equal(event.action, bot.action)
          assert.equal(event.line, bot.line)
          previous = event.actionIndex
        }
        assert.equal(previous, replay.frames.filter(f => !['idle', 'start'].includes(f.bots[index].action)).length)
      }
    }
  }
})

test('Shared beats split same-line actions, with independent print tails and no invented idle steps', () => {
  const result = team([
    'let n = 0\nstep() step()\nn++\nstep()\nn++\nprint(n)',
    'print("출발")\nwait()\nrepeat (3) {\n  step()\n}\nprint("끝")',
  ])
  assert.ok(result.ok)
  const [first, second] = result.timelines
  assert.deepEqual(short(first), [[1, 0, 0], [2, 1, 0], [2, 2, 0], [3, 2, 0], [4, 3, 0], [5, 3, 0], [6, 3, 1]])
  assert.deepEqual(second.filter(event => event.action).map(event => event.actionIndex), [1, 2, 3, 4])
  assert.equal(second.at(-1).printed, 2)
  assert.equal(second.at(-1).actionIndex, 4)
  assert.equal(result.frames[4].bots[0].action, 'idle')
  assert.deepEqual(result.output, [['2'], ['출발', '끝']])
})

test('Co-op sensors observe the completed beat on both sides and the last action releases its scope only once', () => {
  const { timelines } = team([
    'let before = heard()\nwait()\nlet after = heard()\nprint(after)',
    '{\n  let signal = 1\n  pulse()\n}',
  ])
  const [listener, sender] = timelines
  assert.deepEqual(short(listener), [[1, 0, 0], [2, 1, 0], [3, 1, 0], [4, 1, 1]])
  assert.deepEqual(listener.flatMap(event => event.changes).map(change => change.value), ['false', 'true'])
  assert.deepEqual(short(sender), [[2, 0, 0], [3, 1, 0]])
  assert.equal(sender[1].action, 'pulse')
  assert.deepEqual(sender.flatMap(event => event.changes).map(change => change.value), ['1', null])
})

test('Collision, invalid command and partner runtime errors cannot advance a failed beat', () => {
  const collision = team(missions[1].starter, 2)
  assert.equal(collision.actions, 1)
  assert.deepEqual(collision.timelines.map(events => events.at(-1).actionIndex), [1, 1])
  assert.equal(collision.timelines[1].at(-1).error, collision.message)
  const rejected = team(['step()\nstep()', 'step()\nprint(1 / 0)'])
  assert.equal(rejected.error.player, 1)
  assert.equal(rejected.actions, 1)
  assert.deepEqual(rejected.timelines.map(events => events.at(-1).actionIndex), [1, 1])
  assert.equal(rejected.timelines[1].at(-1).line, 2)
  const invalid = team(['print(8)\njump()', 'step()'])
  assert.equal(invalid.actions, 0)
  assert.deepEqual(short(invalid.timelines[0]), [[1, 0, 1], [2, 0, 1]])
  assert.equal(invalid.timelines[0].at(-1).error, invalid.message)
  assert.deepEqual(short(invalid.timelines[1]), [[1, 0, 0]])
  const compileError = team(['step()', 'let = 3'])
  assert.equal(compileError.error.phase, 'compile')
  assert.equal('timelines' in compileError, false)
})

const longLoop = 'let n = 0\nrepeat (2500) {\n  n++\n}\n'
test('Trace event and size limits preserve later moves, prints, diagnostics and the other player', () => {
  const code = longLoop + 'repeat (4) { step() }\nprint(n)'
  const recorded = solo(code)
  assert.equal(recorded.traceLimited, true)
  assert.ok(recorded.timeline.length > 0 && recorded.timeline.length <= 2048)
  assert.equal(recorded.timeline.at(-1).truncated, true)
  assert.ok(JSON.stringify(recorded.timeline).length <= 512 * 1024)
  assert.equal(recorded.actions, 4)
  assert.deepEqual(recorded.output, ['2500'])
  assert.ok(recorded.ok)
  const failed = solo(longLoop + 'print(1 / 0)')
  assert.equal(failed.traceLimited, true)
  assert.equal(failed.error.line, 5)
  const files = [longLoop + 'repeat (3) { step() }', 'step() step() step()']
  const together = team(files)
  assert.equal(together.traceLimited, true)
  assert.equal(together.ok, true)
  assert.deepEqual(together.timelines[1].map(event => event.actionIndex), [1, 2, 3])
  assert.equal(together.timelines[0].at(-1).actionIndex, 0)
  const collector = captureTimeline()
  assert.equal(collector.onLine({ line: 1, truncated: true }), false)
  assert.equal(collector.trace.traceLimited, true)
  assert.equal(collector.onLine({ line: 2 }), false)
  assert.equal(collector.trace.timeline.length, 1)
})

test('End-of-prefix marker does not mutate VM events and a single giant delta cannot cross the worker boundary', () => {
  const event = Object.freeze({ line: 1, changes: Object.freeze([]) })
  const byCount = captureTimeline()
  for (let i = 0; i < 2048; i++) assert.equal(byCount.onLine(event), true)
  assert.equal(byCount.onLine(event), false)
  assert.equal(byCount.trace.timeline.length, 2048)
  assert.equal(byCount.trace.timeline.at(-1).truncated, true)
  assert.equal(event.truncated, undefined)
  const bySize = captureTimeline()
  assert.equal(bySize.onLine(event), true)
  assert.equal(bySize.onLine({ line: 2, changes: [{ value: '가'.repeat(512 * 1024) }] }), false)
  assert.equal(bySize.trace.timeline.length, 1)
  assert.equal(bySize.trace.traceLimited, true)
  assert.equal(bySize.trace.timeline[0].truncated, true)
})

test('Trailing scope releases merge into the accepted action without a second stop or mutation', () => {
  let beat = 0
  const recorder = captureTimeline(() => beat)
  const changes = Object.freeze([{ id: 1, value: '1' }])
  recorder.onLine(Object.freeze({ line: 2, action: 'step', changes, printed: 1 }))
  recorder.trace.timeline[0].actionIndex = ++beat
  recorder.onLine({ line: 2, cleanup: true, changes: [{ id: 1, value: null }], printed: 1 })
  assert.equal(changes.length, 1)
  assert.deepEqual(recorder.trace.timeline, [{
    line: 2, actionIndex: 1, action: 'step', printed: 1,
    changes: [{ id: 1, value: '1' }, { id: 1, value: null }],
  }])
  recorder.onLine({ line: 3, cleanup: true, changes: [{ id: 2, value: null }], printed: 1 })
  assert.equal(recorder.trace.timeline.length, 2)
})

// Execute the real message handler with a structured-clone boundary. No DOM or
// other worker globals are needed, and the test restores the process global.
test('Worker records each map separately, co-op files and practice failures, leaving compile errors trace-free', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'self')
  const messages = []
  const host = { postMessage: message => messages.push(structuredClone(message)) }
  Object.defineProperty(globalThis, 'self', { configurable: true, value: host })
  try {
    await import('../public/run-worker.mjs')
  } finally {
    if (original) Object.defineProperty(globalThis, 'self', original)
    else delete globalThis.self
  }
  function send(kind, source, id = 1) {
    host.onmessage({ data: { kind, source, id } })
    assert.equal(messages.length, 1)
    return messages.pop()
  }
  const maps = send('solo', levels[6].solution, 7).results
  assert.equal(maps.length, 2)
  assert.ok(maps.every(result => result.ok && !result.traceLimited))
  assert.deepEqual(maps.map(result => result.timeline.flatMap(event => event.changes).find(c => c.name === 'safe').value), ['true', 'false'])
  const duo = send('duo', missions[0].solution)
  assert.deepEqual(duo.result.timelines.map(events => events.at(-1).actionIndex), [3, 3])
  const experiment = send('practice', 'let n = 2\nprint(n)\nn++')
  assert.deepEqual(short(experiment.result.timeline), [[1, 0, 0], [2, 0, 1], [3, 0, 1]])
  assert.equal(experiment.result.traceLimited, false)
  const runtime = send('practice', 'let n = 0\nprint(n)\nprint(5 / n)')
  assert.equal(runtime.error.phase, 'runtime')
  assert.equal(runtime.result.timeline.at(-1).line, 3)
  assert.equal(runtime.result.traceLimited, false)
  assert.deepEqual(runtime.result.output, ['0'])
  for (const kind of ['solo', 'practice', 'compile']) {
    const invalid = send(kind, 'let =')
    assert.equal(invalid.error.phase, 'compile')
    assert.ok(!invalid.result && !invalid.results && !invalid.timeline)
  }
  const compiled = send('compile', 'print(3)')
  assert.deepEqual(Object.keys(compiled), ['code'])
})

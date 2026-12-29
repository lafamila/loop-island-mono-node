import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { actionLimit, commandHelp } from '../public/game/index.mjs'
import { missions, initialDuo, simulateDuo, duoCommandHelp } from '../public/game/duo.mjs'

function board(rows, starts, config = {}) {
  return { ...config, cases: [{ rows, starts: starts.map(([x, z, dir]) => ({ x, z, dir })) }] }
}

const lanes = board(['.*G', '.*H'], [[0, 0, 1], [0, 1, 1]])
const walk = 'step() step()'

test('Two missions per island with all controls in the guide and valid, distinct boards', () => {
  assert.equal(missions.length, 8)
  assert.equal(new Set(missions.map(m => m.cases[0].rows.join('\n'))).size, missions.length)
  const known = new Set([...commandHelp, ...duoCommandHelp].map(item => item.name))
  for (const [index, mission] of missions.entries()) {
    assert.equal(mission.id, index + 1)
    assert.equal(mission.chapter, Math.floor(index / 2) + 1)
    assert.equal(mission.hints.length, 3)
    assert.equal(mission.cases.length, 1)
    assert.equal(mission.starter.length, 2)
    assert.equal(mission.solution.length, 2)
    for (const command of mission.commands) assert.ok(known.has(command), command)
    const { rows, starts } = mission.cases[0]
    assert.match(rows.join(''), /^[.* BSGH]+$/)
    assert.equal(rows.join('').match(/G/g).length, 1)
    assert.equal(rows.join('').match(/H/g).length, 1)
    assert.ok(rows.join('').includes('*'))
    assert.ok(rows.length <= 7 && rows[0].length <= 8 && rows.every(row => row.length === rows[0].length))
    assert.equal(starts.length, 2)
    for (const bot of starts) {
      assert.equal(rows[bot.z][bot.x], '.')
      assert.ok([0, 1, 2, 3].includes(bot.dir))
    }
    assert.notDeepEqual(starts[0], starts[1])
  }
})

for (const mission of missions) {
  test('Co-op ' + mission.id + ' ' + mission.title + ' • two isolated replays produce identical winning beats', () => {
    const starter = simulateDuo(mission, mission.starter)
    assert.equal(starter.ok, false)
    assert.notEqual(starter.error?.phase, 'compile')
    assert.ok(starter.actions < actionLimit)
    const a = simulateDuo(mission, mission.solution)
    const b = simulateDuo(mission, mission.solution)
    assert.equal(a.ok, true, a.message)
    assert.equal(a.error, null)
    assert.deepEqual(a, b)
    assert.notEqual(a.frames[1].bots[0], b.frames[1].bots[0])
    assert.equal(a.actions, mission.par)
    assert.equal(a.frames.length, a.actions + 1)
    assert.deepEqual(a.frames[0], initialDuo(mission))
    const { rows } = mission.cases[0]
    const last = a.frames.at(-1)
    assert.equal(last.collected, a.frames[0].stars.length)
    assert.deepEqual(last.bots.map(bot => rows[bot.z][bot.x]), ['G', 'H'])
    for (const [i, frame] of a.frames.entries()) {
      assert.equal(frame.beat, i)
      assert.equal(frame.collected + frame.stars.length, last.collected)
      const [first, second] = frame.bots
      assert.ok(first.x !== second.x || first.z !== second.z)
      if (!i) continue
      for (const [player, bot] of frame.bots.entries()) {
        assert.equal(frame.signals[player], bot.action === 'pulse')
        if (rows[bot.z][bot.x] === 'B') assert.ok(frame.bridge && a.frames[i - 1].bridge)
        if (bot.action === 'idle') assert.equal(bot.line, 0)
        else assert.equal(mission.solution[player].split('\n')[bot.line - 1].slice(bot.column - 1).startsWith(bot.action + '('), true)
      }
    }
  })
}

test('Either code can yield at the crossroads, but yielding together leaves the collision', () => {
  const crossroads = missions[1]
  const standard = simulateDuo(crossroads, crossroads.solution)
  const reverse = simulateDuo(crossroads, [...crossroads.solution].reverse())
  assert.equal(reverse.ok, true)
  assert.equal(reverse.actions, standard.actions)
  const crash = simulateDuo(crossroads, Array(2).fill('wait() repeat (4) { step() }'))
  assert.match(crash.message, /부딪/)
  assert.equal(crash.actions, 2)
  assert.equal(crash.frames.at(-1).collected, 2)
  assert.equal(crash.frames.at(-1).stars.length, 3)
})

test('Movement proposals commit together. A failed move rolls back its partner’s valid move.', () => {
  const result = simulateDuo(lanes, ['print("안녕") step()', 'print("어라")\n  jump()'])
  assert.equal(result.error.player, 1)
  assert.equal(result.error.phase, 'runtime')
  assert.equal(result.error.line, 2)
  assert.equal(result.error.column, 3)
  assert.equal(result.actions, 0)
  assert.deepEqual(result.output, [['안녕'], ['어라']])
  assert.deepEqual(result.frames, [initialDuo(lanes)])
})

test('Sensors share the same pre-action board, no matter which file executes first', () => {
  const first = 'print(starsLeft(), starAhead()) step() print(starsLeft()) step() print(onGoal())'
  const result = simulateDuo(lanes, [first, first])
  assert.equal(result.ok, true)
  assert.deepEqual(result.output, Array(2).fill(['2 true', '0', 'true']))
  const switched = board(['.SG', '.BH'], [[0, 0, 1], [0, 1, 1]])
  const early = simulateDuo(switched, ['step()', 'print(bridgeOpen(), ahead()) step()'])
  assert.deepEqual(early.output[1], ['false false'])
  assert.equal(early.error.player, 1)
  assert.equal(early.frames.at(-1).bridge, false)
  const okay = simulateDuo(switched, [walk, 'wait() print(bridgeOpen(), ahead()) step() step()'])
  assert.equal(okay.ok, true)
  assert.deepEqual(okay.output[1], ['true true'])
  assert.equal(okay.frames.at(-1).bridge, true)
})

test('Signals are directional, delayed one beat, readable repeatedly, and expire', () => {
  const reply = 'print(heard()) wait() print(heard(), heard()) pulse() print(heard())'
  const send = 'pulse() print(heard()) wait() print(heard())'
  const a = simulateDuo(lanes, [send, reply])
  const b = simulateDuo(lanes, [reply, send])
  assert.deepEqual(a.output, [['false', 'true'], ['false', 'true true', 'false']])
  assert.deepEqual(a.output, [...b.output].reverse())
  assert.deepEqual(a.frames.map(f => f.signals), [[false, false], [true, false], [false, true]])
  assert.equal(a.actions, 2)
})

test('The signal example in the Korean guide runs as printed', async () => {
  const guide = await readFile(new URL('../docs/duo.md', import.meta.url), 'utf8')
  const files = [...guide.matchAll(/```js\n([\s\S]*?)\n```/g)].map(match => match[1])
  assert.equal(files.length, 2)
  const result = simulateDuo({ ...lanes, finishTogether: true }, files)
  assert.equal(result.ok, true)
  assert.deepEqual(result.frames.map(frame => frame.bots.map(bot => bot.action)), [
    ['start', 'start'], ['step', 'step'], ['pulse', 'wait'], ['step', 'step'],
  ])
})

test('Feedback-driven solutions remain valid when one partner starts later', () => {
  for (const [id, delayedPlayer] of [[3, 0], [4, 1], [7, 0], [8, 0]]) {
    const mission = missions[id - 1]
    const sources = [...mission.solution]
    sources[delayedPlayer] = 'repeat (3) { wait() }\n' + sources[delayedPlayer]
    const delayed = simulateDuo(mission, sources)
    assert.equal(delayed.ok, true, mission.title)
    assert.equal(delayed.actions, mission.par + 3)
  }
})

test('Releasing a hold switch requires a clear bridge on that same beat', () => {
  const bridge = missions[4]
  const early = simulateDuo(bridge, bridge.starter)
  assert.equal(early.error.player, 0)
  assert.equal(early.error.line, 3)
  assert.equal(early.actions, 3)
  assert.match(early.error.message, /스위치/)
  const valid = simulateDuo(bridge, bridge.solution)
  assert.equal(valid.frames[4].bridge, true)
  assert.equal(valid.frames[5].bridge, false)
  // If both stand on switches, the keeper who drops the last one must see the error.
  const exchange = simulateDuo(missions[6], missions[6].starter)
  assert.equal(exchange.error.player, 1)
  assert.equal(exchange.error.line, 5)
})

test('Robots may follow a departing teammate but cannot swap, overlap, or collide in midair', () => {
  const follow = board(['..HG'], [[0, 0, 1], [1, 0, 1]])
  const result = simulateDuo(follow, ['print(ahead(), partnerAhead()) step()', 'step()'])
  assert.deepEqual(result.output[0], ['true true'])
  assert.equal(result.actions, 1)
  const blocked = simulateDuo(follow, ['step()', ''])
  assert.equal(blocked.error.player, 0)
  assert.match(blocked.message, /같은 칸/)
  const facing = board(['H..G'], [[1, 0, 1], [2, 0, 3]])
  const swap = simulateDuo(facing, ['step()', 'step()'])
  assert.equal(swap.actions, 0)
  assert.match(swap.message, /자리/)
  const cross = board([' . ', '. G', ' H '], [[0, 1, 1], [1, 0, 2]])
  const air = simulateDuo(cross, ['jump()', 'jump()'])
  assert.equal(air.actions, 0)
  assert.match(air.message, /공중/)
})

test('Together missions compare goal entry beats, including after re-entry and extra waits', () => {
  const timed = { ...lanes, finishTogether: true }
  assert.equal(simulateDuo(timed, [walk + ' wait()', walk]).ok, true)
  assert.equal(simulateDuo(lanes, [walk, 'wait() ' + walk]).ok, true)
  const missed = simulateDuo(timed, [walk + ' wait()', 'wait() ' + walk])
  assert.equal(missed.ok, false)
  assert.match(missed.message, /모리가 1박자/)
  const lap = walk + ' left() left() step() right() right() step()'
  assert.equal(simulateDuo(timed, [lap, 'repeat(6){wait()} ' + walk]).ok, true)
  assert.equal(simulateDuo(timed, [walk, lap]).ok, false)
})

test('Goals are color-specific and star collection is shared across both players', () => {
  const swapped = board(['.H', '.G'], [[0, 0, 1], [0, 1, 1]])
  const wrong = simulateDuo(swapped, Array(2).fill('step() print(onGoal())'))
  assert.equal(wrong.ok, false)
  assert.deepEqual(wrong.output, [['false'], ['false']])
  const missed = board(['.G*', '.H '], [[0, 0, 1], [0, 1, 1]])
  assert.match(simulateDuo(missed, ['step()', 'step()']).message, /별빛 1개/)
  assert.match(simulateDuo(lanes, [walk, 'step()']).message, /나리/)
})

test('Syntax and runtime failures identify the right file and keep snapshots at command sites', () => {
  const bad = simulateDuo(lanes, ['print("아직") step()', 'step()\nlet = 1'])
  assert.equal(bad.error.player, 1)
  assert.equal(bad.error.phase, 'compile')
  assert.equal(bad.error.line, 2)
  assert.deepEqual(bad.output, [[], []])
  const nested = simulateDuo(lanes, ['fn go(n) {\n  step()\n}\ngo(8)\nprint(1 / 0)', walk])
  assert.equal(nested.error.player, 0)
  assert.equal(nested.error.line, 5)
  assert.equal(nested.frames[1].bots[0].line, 2)
  assert.equal(nested.frames[1].bots[0].variables.n, '8')
  assert.equal(nested.frames[1].bots[1].line, 1)
  const invalid = simulateDuo(lanes, ['jump()', 'step()'])
  assert.equal(invalid.error.player, 0)
  for (const { name } of [...commandHelp, ...duoCommandHelp]) {
    const result = simulateDuo(lanes, ['step()', name + '(1)'])
    assert.match(result.message, /비워/)
    assert.equal(result.error.player, 1)
  }
})

test('Action budget allows 128 beats and interrupts deadlocks and non-yielding code', () => {
  const exact = simulateDuo(lanes, ['repeat (' + actionLimit + ') { wait() }', ''])
  assert.equal(exact.actions, actionLimit)
  assert.equal(exact.error, null)
  const stuck = simulateDuo(lanes, Array(2).fill('while (!heard()) { wait() }'))
  assert.equal(stuck.actions, actionLimit)
  assert.match(stuck.error.message, /기다림/)
  const busy = simulateDuo(lanes, ['', 'while (true) { left() }'])
  assert.equal(busy.error.player, 1)
  assert.match(busy.error.message, /박자/)
  const spinning = simulateDuo(lanes, ['while (!heard()) {}', 'pulse()'])
  assert.equal(spinning.error.player, 0)
  assert.equal(spinning.actions, 0)
  assert.match(spinning.error.message, /반복/)
})

test('each traveler can review their own output at the correct beat',()=>{
  const result=simulateDuo(missions[0],['print(1) step() print(2) step()', 'step() print("na") step()'])
  assert.deepEqual(result.output,[['1','2'],['na']])
  assert.deepEqual(result.frames.slice(1).map(f=>f.bots.map(b=>b.printed)),[[1,0],[2,1]])
})

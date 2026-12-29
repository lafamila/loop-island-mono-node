import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compile } from '../public/seed/index.mjs'
import {
  actionLimit, chapters, commandHelp, featureLabels, initialFrame, levels, simulate,
} from '../public/game/index.mjs'

function play(rows, source, requires = []) {
  return simulate({ cases: [{ rows }], requires }, compile(source))
}

test('All four chapters teach the requested concepts through executable goals', () => {
  assert.equal(chapters.length, 4)
  assert.equal(levels.length, 24)
  const layouts = levels.flatMap(level => level.cases.map(map => map.rows.join('\n')))
  assert.equal(layouts.length, 38)
  assert.equal(new Set(layouts).size, layouts.length)
  assert.deepEqual(new Set(levels.flatMap(level => level.requires)), new Set(Object.keys(featureLabels)))
  assert.equal(new Set(levels.map(level => level.title)).size, levels.length)
  assert.deepEqual(levels[0].cases[0].rows, ['>***G'])
  const commands = new Set(commandHelp.map(command => command.name))
  for (const [index, level] of levels.entries()) {
    assert.equal(level.id, index + 1)
    assert.equal(level.chapter, 1 + Math.floor(index / 6))
    assert.equal(level.hints.length, 3)
    for (const text of [level.concept, level.goal, level.lesson, ...level.hints, level.explanation])
      assert.match(text, /[가-힣]/)
    for (const name of level.commands) assert.ok(commands.has(name), name)
    for (const { rows } of level.cases) {
      assert.ok(rows.length <= 7 && rows[0].length <= 8)
      assert.ok(rows.every(row => row.length === rows[0].length))
      const map = rows.join('')
      assert.match(map, /^[<>^v.*SG B]+$/)
      assert.equal(map.match(/[<>^v]/g).length, 1)
      assert.equal(map.match(/G/g).length, 1)
      assert.ok(map.includes('*'))
      assert.equal(map.includes('S'), map.includes('B'))
    }
  }
})

// Independent breadth-first search over physical actions. It knows no Seed
// syntax or sample solutions, and catches shortcuts across neighboring paths.
function shortest(rows) {
  const width = rows[0].length
  const flat = rows.join('')
  const stars = [...flat].flatMap((ch, index) => ch === '*' ? index : [])
  const start = flat.search(/[<>^v]/)
  const queue = [[start % width, Math.floor(start / width), '^>v<'.indexOf(flat[start]), 0, false, 0]]
  const visited = new Set()
  for (const [x, z, dir, taken, open, cost] of queue) {
    const key = [x, z, dir, taken, open].join(',')
    if (visited.has(key)) continue
    visited.add(key)
    if (rows[z][x] === 'G' && taken === 2 ** stars.length - 1) return cost
    for (const turn of [1, 3]) queue.push([x, z, (dir + turn) % 4, taken, open, cost + 1])
    const dx = [0, 1, 0, -1][dir], dz = [-1, 0, 1, 0][dir]
    const length = rows[z + dz]?.[x + dx] === ' ' ? 2 : 1
    const nx = x + length * dx, nz = z + length * dz
    const next = rows[nz]?.[nx]
    if (!next || next === ' ' || (next === 'B' && !open)) continue
    const star = stars.indexOf(nz * width + nx)
    queue.push([nx, nz, dir, star < 0 ? taken : taken | (1 << star), open || next === 'S', cost + 1])
  }
  return Infinity
}

for (const level of levels) {
  test(level.id + ' ' + level.title + ' • starter needs a change, one program solves every map at minimum cost', () => {
    const starter = compile(level.starter)
    const solution = compile(level.solution)
    const attempts = level.cases.map((_, i) => simulate(level, starter, i))
    assert.ok(attempts.some(attempt => !attempt.ok), 'starter must leave a puzzle')
    for (const attempt of attempts) {
      if (level.id === 22) assert.match(attempt.error.message, /go\(String\)/)
      else if (attempt.error) assert.match(attempt.error.message, /발판|길|점프|jump|비어|다리/)
    }
    let par = 0
    for (const [i, { rows }] of level.cases.entries()) {
      const play = simulate(level, solution, i)
      assert.ok(play.ok, play.message)
      assert.equal(play.error, null)
      assert.deepEqual(play.missing, [])
      assert.equal(play.actions, shortest(rows), 'map ' + (i + 1))
      par = Math.max(par, play.actions)
      const start = initialFrame(level, i)
      assert.deepEqual(play.frames[0], start)
      assert.equal(play.frames.length, play.actions + 1)
      const finish = play.frames.at(-1)
      assert.equal(rows[finish.z][finish.x], 'G')
      assert.equal(finish.collected, start.stars.length)
      for (const [index, frame] of play.frames.entries()) {
        assert.equal(frame.collected + frame.stars.length, start.stars.length)
        if (!index) continue
        const prev = play.frames[index - 1]
        const distance = Math.abs(frame.x - prev.x) + Math.abs(frame.z - prev.z)
        assert.equal(distance, { left: 0, right: 0, step: 1, jump: 2 }[frame.action])
        assert.ok(frame.line >= 1 && frame.column >= 1)
        assert.ok(level.solution.split('\n')[frame.line - 1].includes(frame.action + '('))
        assert.ok(frame.collected >= prev.collected)
        if (prev.bridge) assert.ok(frame.bridge)
        if (rows[frame.z][frame.x] === 'B') assert.ok(prev.bridge)
      }
    }
    assert.equal(par, level.par)
  })
}

test('A successful first map cannot substitute for the second tide', () => {
  const level = levels[6]
  const starter = compile(level.starter)
  assert.equal(simulate(level, starter, 0).ok, true)
  assert.equal(simulate(level, starter, 1).ok, false)
  assert.equal(simulate(level, starter, 0).ok, true)
})

test('Sensors see the current heading, collected stars disappear and turns do not collect', () => {
  const result = play([' . ', '>*G', ' * '], `
    print(ahead(), starAhead(), leftOpen(), rightOpen(), starsLeft())
    step()
    print(ahead(), starAhead(), leftOpen(), rightOpen(), starsLeft())
    right()
    step()
    right()
    right()
    print(starAhead())
    step()
    right()
    step()
    print(starsLeft(), onGoal(), ahead())
  `)
  assert.equal(result.ok, true)
  assert.deepEqual(result.output, ['true true false false 2', 'true false true true 1', 'false', '0 true false'])
  assert.deepEqual(result.frames.map(frame => frame.collected), [0, 1, 1, 2, 2, 2, 2, 2, 2])
})

test('A switch opens all bridges permanently, while an unpowered bridge blocks both moves', () => {
  const board = ['>BBG', 'S   ']
  const blocked = play(board, 'print(ahead(), canJump()) step()')
  assert.deepEqual(blocked.output, ['false false'])
  assert.match(blocked.error.message, /스위치/)
  assert.equal(blocked.actions, 0)
  const crossed = play(board, 'right() step() left() left() step() right() repeat (3) { step() }')
  assert.equal(crossed.ok, true)
  assert.deepEqual(crossed.frames.slice(0, 3).map(frame => frame.bridge), [false, false, true])
  assert.ok(crossed.frames.slice(2).every(frame => frame.bridge))
  assert.match(play(['> BG'], 'jump()').message, /스위치/)
  assert.match(play(board, 'jump()').message, /jump/)
})

test('Jumping needs one empty tile followed by a safe landing', () => {
  assert.equal(play(['> *G'], 'if (canJump()) { jump() } step()').ok, true)
  assert.match(play(['> *G'], 'step()').message, /jump/)
  assert.match(play(['>*G'], 'jump()').message, /jump/)
  assert.match(play(['>  G'], 'jump()').message, /착지/)
  assert.match(play(['<*G'], 'step()').message, /길/)
})

test('A stage needs all stars, the final position and executed concepts, not a literal answer', () => {
  assert.match(play(['>G*'], 'step()').message, /별빛 1개/)
  assert.match(play(['>*G'], 'step()').message, /도착 발판/)
  const noCredit = play(['>*G'], '// repeat (2) { step() }\nfn unused() { repeat (2) { step() } }\nstep() step()', ['repeat'])
  assert.equal(noCredit.ok, false)
  assert.deepEqual(noCredit.missing, ['repeat'])
  assert.match(noCredit.message, /반복/)
  const alternative = simulate(levels[3], compile('repeat (3) { step() step() }'))
  assert.equal(alternative.ok, true)
  assert.equal(alternative.actions, 6)
})

test('Replaying a compiled program resets stars and variables and preserves intermediate values', () => {
  const level = levels[0]
  const program = compile('let 거리 = 4\nwhile (거리 > 0) {\n  step()\n  거리--\n}')
  const result = simulate(level, program)
  assert.deepEqual(result.frames.slice(1).map(frame => frame.variables.거리), ['4', '3', '2', '1'])
  assert.deepEqual(result.frames.slice(1).map(frame => [frame.line, frame.column]), Array(4).fill([3, 3]))
  result.frames[0].stars[0].x = 900
  result.frames[1].variables.거리 = '900'
  const again = simulate(level, program)
  assert.equal(again.frames[0].stars[0].x, 1)
  assert.equal(again.frames[1].variables.거리, '4')
  assert.equal(again.ok, true)
})

test('A failing later command keeps only successful moves, output and its exact source location', () => {
  const result = play(['>*G'], 'print("출발")\nstep()\nstep()\n  step()')
  assert.equal(result.ok, false)
  assert.equal(result.actions, 2)
  assert.equal(result.frames.at(-1).x, 2)
  assert.equal(result.error.line, 4)
  assert.equal(result.error.column, 3)
  assert.deepEqual(result.output, ['출발'])
  for (const { name } of commandHelp)
    assert.match(play(['>G'], name + '(2)').error.message, /비워/)
})

test('Animation budget is bounded independently of the VM execution limit', () => {
  const actionLoop = play(['>G'], 'while (true) { right() }')
  assert.equal(actionLoop.actions, actionLimit)
  assert.match(actionLoop.message, /행동/)
  const sensorLoop = play(['>G'], 'while (ahead()) {}')
  assert.equal(sensorLoop.actions, 0)
  assert.match(sensorLoop.message, /반복/)
})

test('debug snapshots place print output before each movement and keep final values',()=>{
  const program=compile('let n = 1\nprint(n)\nstep()\nn += 1\nprint(n)\nstep()\nn += 1\nprint(n)')
  const result=simulate(levels[0],program)
  assert.deepEqual(result.output,['1','2','3'])
  assert.deepEqual(result.frames.slice(1).map(f=>f.printed),[1,2])
  assert.equal(result.variables.n,'3')
})

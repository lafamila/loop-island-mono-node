import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, run, runBeats, SeedError } from '../public/seed/index.mjs'

const beat = (name, ...args) => ({ done: false, value: { name, args } })

test('ordinary run remains synchronous and ignores co-op actions', () => {
  const calls = []
  const result = run(compile('let n = 2 repeat(n) { step() } print(n)'), {
    builtins: { step() { calls.push('walk') } },
    actions: ['step'],
  })
  assert.deepEqual(calls, ['walk', 'walk'])
  assert.deepEqual(result.output, ['2'])
  assert.deepEqual(result.variables, { n: '2' })
  assert.deepEqual(result.features, ['let', 'repeat'])
})

test('two independent programs pause after successful actions and see the next board only on resume', () => {
  const program = compile('let n = 0 while (!onGoal()) { n++ if (open()) { step() } else { wait() } } print(n)')
  let open = false
  function pilot(goal) {
    const calls = []
    let x = 0
    const builtins = {
      onGoal() { calls.push('sensor'); return x === goal },
      open: () => open,
      step() { calls.push('step'); x++ },
      wait() { calls.push('wait') },
    }
    return { calls, robot: runBeats(program, { actions: ['step', 'wait'], builtins }) }
  }
  const a = pilot(1), b = pilot(2)
  assert.deepEqual(a.calls, [])
  assert.deepEqual(a.robot.next(), beat('wait'))
  assert.deepEqual(a.calls, ['sensor', 'wait'])
  assert.deepEqual(b.calls, [])
  assert.deepEqual(b.robot.next(), beat('wait'))
  open = true
  assert.deepEqual(a.robot.next(), beat('step'))
  assert.deepEqual(b.robot.next(), beat('step'))
  const end = a.robot.next()
  assert.ok(end.done)
  assert.deepEqual(end.value.output, ['2'])
  assert.deepEqual(b.robot.next(), beat('step'))
  assert.deepEqual(b.robot.next().value.output, ['3'])
  assert.deepEqual(a.robot.next(), { done: true, value: undefined })
})

test('class construction, super, nested calls, recursion and return values retain frames between beats', () => {
  const program = compile([
    'class Base {',
    '  constructor(n) { this.n = mark(n) }',
    '  fn go() { return travel(this.n) }',
    '}',
    'class Jet extends Base {',
    '  constructor() { super(3) }',
    '  fn go() { return 100 + super.go() }',
    '}',
    'fn travel(n) {',
    '  if (n == 0) { return 0 }',
    '  return mark(n) + travel(n - 1)',
    '}',
    'let result = new Jet().go()',
    'print(result)',
  ].join('\n'))
  const calls = [], traces = []
  const builtins = { mark(n) { calls.push(n); return n } }
  const iterator = runBeats(program, { actions: ['mark'], builtins, onTrace: t => traces.push(t) })
  for (const n of [3, 3, 2, 1]) {
    assert.deepEqual(iterator.next(), beat('mark', n))
    assert.equal(calls.at(-1), n)
    assert.equal(traces.at(-1).line, calls.length === 1 ? 2 : 11)
    assert.equal(traces.at(-1).variables.n, String(n))
  }
  assert.deepEqual(calls, [3, 3, 2, 1])
  const end = iterator.next()
  assert.equal(end.done, true)
  assert.deepEqual(end.value.output, ['106'])
  const normalTraces = []
  assert.deepEqual(end.value, run(program, { builtins, onTrace: t => normalTraces.push(t) }))
  assert.deepEqual(traces, normalTraces)
})

test('only actual host calls yield, with isolated argument and return-value snapshots', () => {
  const program = compile([
    'fn step() { send("wait") }',
    'let a = [[1]]',
    'let b = send(a)',
    'print(a, b)',
    'step()',
  ].join('\n'))
  const received = [[2]]
  const actions = ['send', 'step']
  const builtins = { send(v) {
    if (Array.isArray(v)) v[0][0] = 100
    return received
  } }
  const robot = runBeats(program, { builtins, actions })
  const first = robot.next()
  assert.deepEqual(first, beat('send', [[1]]))
  first.value.args[0][0][0] = -1
  actions.pop()
  actions.pop()
  received[0][0] = 3
  assert.deepEqual(robot.next(), beat('send', 'wait'))
  const end = robot.next()
  assert.ok(end.done)
  assert.deepEqual(end.value.output, ['[[1]] [[2]]'])
  assert.deepEqual(runBeats(program, { builtins }).next(), { done: true, value: run(program, { builtins }) })
})

test('invalid host actions never produce a beat and report the failing line with prior output', () => {
  const program = compile('step()\nprint("기록")\nfn bad() {\n  pulse(1)\n}\nbad()')
  const robot = runBeats(program, {
    actions: ['step', 'pulse'],
    builtins: { step() {}, pulse() { throw new Error('신호 오류') } },
  })
  assert.deepEqual(robot.next(), beat('step'))
  assert.throws(() => robot.next(), e => {
    assert.ok(e instanceof SeedError)
    assert.deepEqual([e.line, e.column, e.phase, e.message], [4, 3, 'runtime', '신호 오류'])
    assert.deepEqual(e.output, ['기록'])
    return true
  })
  assert.equal(robot.next().done, true)
  const invalid = runBeats(compile('step()'), {
    builtins: { step: () => ({ unexpected: true }) }, actions: ['step'],
  })
  assert.throws(() => invalid.next(), SeedError)
  assert.throws(() => runBeats({ code: program.code }).next(), SeedError)
})

test('partial print output is bounded and visible even when the partner stops the run', () => {
  const program = compile('print("준비", 1) step() print("' + '별'.repeat(540) + '")')
  const lines = []
  const options = { builtins: { step() {} }, actions: ['step'], onPrint: line => lines.push(line) }
  const paused = runBeats(program, options)
  assert.deepEqual(paused.next(), beat('step'))
  assert.deepEqual(lines, ['준비 1'])
  paused.return()
  assert.deepEqual(lines, ['준비 1'])
  lines.length = 0
  const complete = runBeats(program, options)
  complete.next()
  assert.deepEqual(complete.next().value.output, lines)
  assert.equal(lines[1].length, 512)
  assert.ok(lines[1].endsWith('…'))
})

test('call depth, VM instruction and array budgets are cumulative across beats', () => {
  const walk = code => runBeats(compile(code), { builtins: { step() {} }, actions: ['step'] })
  const recursive = walk('fn again() { step() again() } again()')
  for (let i = 0; i < 64; i++) assert.deepEqual(recursive.next(), beat('step'))
  assert.throws(() => recursive.next(), /깊이/)
  const infinite = walk('while (true) { step() }')
  assert.throws(() => {
    for (let i = 0; i < 10000; i++) infinite.next()
  }, /40,000/)
  const growing = walk('let a = [] repeat (3) { step() repeat (1000) { push(a, 1) } }')
  for (let i = 0; i < 3; i++) assert.deepEqual(growing.next(), beat('step'))
  assert.throws(() => growing.next(), /2,048/)
})

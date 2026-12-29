import test from 'node:test'
import assert from 'node:assert/strict'
import { compile, run, runBeats, SeedError } from '../public/seed/index.mjs'

function trace(source, options = {}) {
  const events = []
  const result = run(compile(source), { ...options, onLine: event => events.push(event) })
  return { events, result }
}

function replay(events) {
  const slots = new Map()
  const seen = new Set()
  for (const event of events) {
    for (const change of event.changes) {
      const old = slots.get(change.slot)
      assert.equal(change.before, old?.value ?? null, 'previous value at line ' + event.line)
      assert.equal(change.beforeRef, old?.ref ?? null, 'previous reference at line ' + event.line)
      if (old) assert.equal(change.id, old.id)
      else {
        assert.ok(!seen.has(change.id), 'an allocation ID must not be recycled')
        seen.add(change.id)
      }
      if (change.value === null) slots.delete(change.slot)
      else slots.set(change.slot, change)
    }
  }
  return [...slots.values()].map(cell => [cell.name, cell.value])
}

test('line events show typed storage after each statement, including the final assignment', () => {
  const { events, result } = trace([
    '// 시작', 'const 걸음: Number = 2', '', 'let n = 걸음 + 1',
    'n += 3', 'print(걸음, n)', 'n = 5', '// 끝',
  ].join('\n'))
  assert.deepEqual(events.map(e => e.line), [2, 4, 5, 6, 7])
  assert.deepEqual(events.map(e => e.printed), [0, 0, 0, 1, 1])
  assert.deepEqual(events.map(e => e.reads), [[], [0], [1], [0, 1], []])
  assert.deepEqual(events.flatMap(e => e.changes.map(c =>
    [c.slot, c.id, c.name, c.type, c.constant, c.before, c.value])), [
    [0, 1, '걸음', 'Number', true, null, '2'],
    [1, 2, 'n', 'Number', false, null, '3'],
    [1, 2, 'n', 'Number', false, '3', '6'],
    [1, 2, 'n', 'Number', false, '6', '5'],
  ])
  assert.equal(events[0].scope, '전역')
  assert.equal(events[0].depth, 0)
  assert.deepEqual(result.output, ['2 6'])
  assert.deepEqual(replay(events), [['걸음', '2'], ['n', '5']])
  assert.ok(Object.isFrozen(events[0]) && Object.isFrozen(events[0].reads))
  assert.ok(Object.isFrozen(events[0].changes) && Object.isFrozen(events[0].changes[0]))
})

test('single-line edits keep every write and group actions, with counts captured before the next action', () => {
  let actions = 0
  const moments = []
  const program = compile('let n=1; n++; n += 3\nstep() step()\nprint(n)\nstep()\nn--')
  run(program, {
    builtins: { step() { actions++ } },
    onLine(event) { moments.push([event.line, actions, event.printed, event.changes.map(c => c.value)]) },
  })
  assert.deepEqual(moments, [
    [1, 0, 0, ['1', '2', '5']], [2, 2, 0, []], [3, 2, 1, []], [4, 3, 1, []], [5, 3, 1, ['4']],
  ])
})

test('loop back edges create fresh steps, dead branches and unused functions do not', () => {
  const { events } = trace([
    'fn never() { print("dead") }',
    'let n = 0',
    'while (n < 2) {',
    '  n++',
    '}',
    'if (false) {',
    '  n = 99',
    '}',
    'repeat (3) { n++ }',
    'for (let i = 0; i < 2; i++) {',
    '  n += i',
    '}',
    'print(n)',
  ].join('\n'))
  assert.deepEqual(events.map(e => e.line), [2, 3, 4, 3, 4, 3, 6, 9, 9, 9, 10, 11, 10, 11, 10, 13])
  assert.deepEqual(events.filter(e => e.line === 3).map(e => e.condition), [true, true, false])
  assert.deepEqual(events.filter(e => e.line === 9).map(e => e.remaining), [3, 2, 1])
  assert.deepEqual(events.filter(e => e.line === 10).map(e => e.condition), [true, true, false])
  assert.equal(events.find(e => e.line === 6).condition, false)
  assert.deepEqual(replay(events), [['n', '6']])
  assert.deepEqual(trace('// only\n/* comments */').events, [])
})

test('block release is visible on the next real line, then the slot is reused with a new id', () => {
  const { events } = trace('let x=1\nif (true) {\n  let x = 3\n}\nlet y=4\nprint(x,y)')
  assert.deepEqual(events.map(e => e.line), [1, 2, 3, 5, 6])
  const local = events[2].changes[0]
  assert.notEqual(local.scope, '전역')
  assert.deepEqual([local.name, local.slot, local.value], ['x', 1, '3'])
  const [released, reused] = events[3].changes
  assert.deepEqual([released.slot, released.id, released.value], [1, local.id, null])
  assert.equal(reused.slot, 1)
  assert.notEqual(reused.id, local.id)
  assert.deepEqual(replay(events), [['x', '1'], ['y', '4']])
  const terminal = trace('{\n let x=2\n}').events
  assert.deepEqual(terminal.map(e => e.line), [2])
  assert.deepEqual(terminal[0].changes.map(c => c.value), ['2', null])
  assert.deepEqual(replay(terminal), [])
})

test('recursive calls bind real parameter cells, retain callers, and free all locals on return', () => {
  const { events, result } = trace([
    'fn sum(n: Number): Number {', '  if (n <= 1) { return n }',
    '  let smaller = sum(n-1)', '  return n + smaller', '}',
    'let n = 10', 'let total = sum(3)', 'print(n, total)',
  ].join('\n'))
  const entries = events.filter(e => e.line === 1)
  assert.deepEqual(entries.map(e => [e.scope, e.depth, e.changes.at(-1).slot, e.changes.at(-1).value]),
    [['sum', 1, 1, '3'], ['sum', 2, 2, '2'], ['sum', 3, 3, '1']])
  assert.ok(events.every(e => e.line !== 5))
  assert.deepEqual(result.output, ['10 6'])
  assert.deepEqual(replay(events), [['n', '10'], ['total', '6']])
})

test('mutations update aliases and enclosing objects, shared refs survive parameter calls and rebinds', () => {
  const { events } = trace([
    'class Box {', '  constructor(a) { this.items = a }', '  fn add() { push(this.items, 4) }', '}',
    'let a = [1, 2]', 'let b = a', 'const box = new Box(a)', 'box.add()',
    'b[0] = 7', 'let removed = pop(a)', 'b = [8]', 'a[1] = 6',
  ].join('\n'))
  const first = events[0].changes[0]
  assert.equal(first.ref, events[1].changes[0].ref)
  assert.ok(first.ref > 0)
  const mutations = events.find(e => e.line === 9).changes.filter(c => c.value !== null)
  assert.deepEqual(mutations.map(c => c.name).sort(), ['a', 'b', 'box'])
  assert.equal(mutations.find(c => c.name === 'box').value, 'Box{items: [7, 2, 4]}')
  const details = line => events.filter(e => e.line === line).flatMap(e => e.changes)
    .filter(c => c.path).map(c => [c.name + c.path, c.from, c.to])
  assert.deepEqual(details(2), [['this.items', null, '[1, 2]']])
  assert.deepEqual(details(3), [
    ['a[2]', null, '4'], ['b[2]', null, '4'], ['box.items[2]', null, '4'], ['this.items[2]', null, '4'],
  ])
  assert.deepEqual(details(9), [['a[0]', '1', '7'], ['b[0]', '1', '7'], ['box.items[0]', '1', '7']])
  assert.deepEqual(details(10), [['a[2]', '4', null], ['b[2]', '4', null], ['box.items[2]', '4', null]])
  const rebind = events.find(e => e.line === 11).changes.at(-1)
  assert.equal(rebind.beforeRef, first.ref)
  assert.notEqual(rebind.ref, first.ref)
  assert.deepEqual(replay(events), [
    ['a', '[7, 6]'], ['b', '[8]'], ['box', 'Box{items: [7, 6]}'], ['removed', '4'],
  ])
})

test('field paths extend beyond the displayed prefix, and replacing a nested reference detaches the old one', () => {
  const { events } = trace([
    'class Bot { constructor(n) { this.n = n } }',
    'let box = []',
    'repeat(45) { push(box,0) }',
    'let first = new Bot(3)',
    'push(box,first)',
    'box[45].n = 4',
    'let second = new Bot(5)',
    'box[45] = second',
    'first.n = 6',
    'second.n = 7',
  ].join('\n'))
  const detail = line => events.find(e => e.line === line).changes.map(c => [c.name + c.path, c.from, c.to])
  assert.deepEqual(detail(6), [['first.n', '3', '4'], ['box[45].n', '3', '4']])
  assert.deepEqual(detail(8), [['box[45]', 'Bot{n: 4}', 'Bot{n: 5}']])
  assert.deepEqual(detail(9), [['first.n', '4', '6']])
  assert.deepEqual(detail(10), [['second.n', '5', '7'], ['box[45].n', '5', '7']])
  replay(events)
})

test('cyclic mutable values are recorded safely and retain the pre-edit field value', () => {
  const { events } = trace('let a = []\npush(a,a)\na[0] = 2\nprint(a)')
  const replaced = events[2].changes[0]
  assert.deepEqual([replaced.path, replaced.from, replaced.to], ['[0]', '[…]', '2'])
  assert.deepEqual(replay(events), [['a', '[2]']])
})

test('returning directly from another function frees each recursive frame at its own continuation', () => {
  const { events } = trace('fn f(n) {\n if(n == 0) { return n }\n return f(n-1)\n}\nlet last = f(2)')
  const returns = events.filter(e => e.changes.some(c => c.value === null))
  assert.deepEqual(returns.map(e => e.depth), [2, 1, 0])
  assert.deepEqual(replay(events), [['last', '0']])
})

test('a missing return value never moves a previous assignment onto a closing brace', () => {
  const events = []
  assert.throws(() => run(compile('fn broken(): Number {\n  let n=1\n}\nbroken()'), {
    onLine: e => events.push(e),
  }), SeedError)
  assert.equal(events.find(e => e.changes.length).line, 2)
  assert.equal(events.at(-1).line, 3)
  assert.match(events.at(-1).error, /return/)
})

test('scope unwinding by break, continue and early return cannot leak or overwrite outer cells', () => {
  const source = [
    'fn check(limit) {', '  for (let i=0; i<limit; i++) {', '    let x = i',
    '    if (i == 0) { continue }', '    if (i == 1) { break }', '  }',
    '  repeat(2) {', '    let y=limit', '    return y', '  }', '}',
    'let a=8', 'let b=check(3)', 'let c=9',
  ].join('\n')
  const { events, result } = trace(source)
  assert.deepEqual(result, run(compile(source)))
  assert.deepEqual(replay(events), [['a', '8'], ['b', '3'], ['c', '9']])
})

test('a failed line is published once with the last valid memory and the original diagnostic', () => {
  const source = 'let x=3\nfn fail(n) {\n  n++\n  n = n / 0\n}\nfail(x)'
  const events = []
  assert.throws(() => run(compile(source), { onLine: event => events.push(event) }), error => {
    assert.ok(error instanceof SeedError)
    const terminal = events.at(-1)
    assert.deepEqual([terminal.line, terminal.column, terminal.error], [error.line, error.column, error.message])
    assert.equal(terminal.line, 4)
    assert.equal(events.filter(e => e.error).length, 1)
    return true
  })
  assert.deepEqual(replay(events), [['x', '3'], ['n', '4']])
})

test('a command on its own expression line keeps its true movement line before a failed assignment', () => {
  let moves = 0
  const records = []
  const builtins = { step() { moves++ } }
  assert.throws(() => run(compile('let wrong =\n  step()'), {
    builtins, onLine(event) { records.push([event.line, moves, Boolean(event.error)]) },
  }), SeedError)
  assert.deepEqual(records, [[1, 0, false], [2, 1, false], [1, 1, true]])
  const sensor = compile('let safe =\n  ahead()')
  const flags = []
  const result = run(sensor, {
    builtins: { ahead: () => true },
    onLine(event) { flags.push(event.line); return event.line !== 2 },
  })
  assert.deepEqual(flags, [1, 2])
  assert.deepEqual(result.variables, { safe: 'true' })
})

test('co-op flushes before each yield and records the next sensor reading only after resume', () => {
  const events = []
  let open = false
  const robot = runBeats(compile('let a = 1\nwait() step()\nlet next = ahead()'), {
    builtins: { wait() {}, step() {}, ahead: () => open },
    actions: ['step', 'wait'], onLine: event => events.push(event),
  })
  assert.equal(robot.next().value.name, 'wait')
  assert.deepEqual(events.map(e => [e.line, e.action]), [[1, undefined], [2, 'wait']])
  assert.equal(robot.next().value.name, 'step')
  assert.equal(events.at(-1).action, 'step')
  open = true
  assert.equal(robot.next().done, true)
  assert.deepEqual(replay(events), [['a', '1'], ['next', 'true']])
})

test('opting out or reaching the trace cap never changes ordinary output, actions or instruction count', () => {
  let calls = 0
  const p = compile('let x=1\nrepeat (50) { x++ }\nprint(x)')
  assert.deepEqual(run(p, { onLine() { calls++; return false } }), run(p))
  assert.equal(calls, 1)
  const aliases = Array.from({ length: 100 }, (_, i) => 'let a' + i + '=a').join('\n')
  const large = compile('let a=[0]\n' + aliases + '\nrepeat(140) { a[0] = a[0]+1 }\nprint(a)')
  const events = []
  assert.deepEqual(run(large, { onLine: e => events.push(e) }), run(large))
  assert.equal(events.at(-1).truncated, true)
  assert.ok(events.reduce((n, e) => n + e.changes.length, 0) <= 12000)
})

test('the displayed calculation uses VM operands, including comparisons, without evaluating code twice',()=>{
  let calls=0
  const {events,result}=trace('let n = sense()\nn += 4\nif (n > 5) {\n n = -n\n}\nprint(n)',{
    builtins:{sense:()=>{calls++;return 3}},
  })
  assert.equal(calls,1)
  assert.deepEqual(result.output,['-7'])
  assert.deepEqual(events.map(e=>e.calculation),[undefined,'3 + 4 → 7','7 > 5 → true','-(7) → -7',undefined])
})

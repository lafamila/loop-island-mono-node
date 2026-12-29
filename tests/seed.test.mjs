import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, run, SeedError } from '../public/seed/index.mjs'

const execute = (source, options = {}) => run(compile(source), options)
const output = source => execute(source).output

function diagnostic(source, phase, message, line = null, column = null) {
  assert.throws(() => execute(source), error => {
    assert.ok(error instanceof SeedError, String(error))
    assert.equal(error.phase, phase, source)
    assert.match(error.message, message, source)
    assert.ok(error.line >= 1 && error.column >= 1)
    if (line !== null) assert.equal(error.line, line)
    if (column !== null) assert.equal(error.column, column)
    return true
  })
}

test('program exposes immutable bytecode, source positions and linked jump addresses', () => {
  const program = compile('fn walk(n) { while (n > 0) { step() n-- } }\nwalk(2)')
  const code = program.code
  const end = code.findIndex(i => i.op === 'HALT')
  assert.equal(code[end + 1].op, 'FN')
  assert.ok(code.some(i => i.op === 'CALL' && i.args[0] === 'walk' && i.line === 2))
  assert.ok(code.some(i => i.op === 'CALL' && i.args[0] === 'step' && i.line === 1))
  const jump = code.find(i => i.op === 'JUMP_FALSE')
  assert.ok(jump.args[0] > end && jump.args[0] < code.length)
  assert.ok(Object.isFrozen(program) && Object.isFrozen(code) && Object.isFrozen(jump) && Object.isFrozen(jump.args))
  assert.throws(() => run({ code }), SeedError)
  assert.throws(() => run(JSON.parse(JSON.stringify(program))), SeedError)
  assert.deepEqual(output('// 빈 코드도 돌릴 수 있어요'), [])
})

test('numbers, Korean identifiers, strings, comments and precedence', () => {
  const { output, features } = execute([
    '/* 두 줄에 걸친',
    '주석 */ const 걸음: Number = 1.5 * 2',
    'let 값 = 2e1 + 3 % 2 - 2 * (4 + 2) // 9',
    'let 이름: String = "모리" + "!"',
    'let 가능: Bool = !false && 걸음 >= 3 && 값 != 8 || false',
    String.raw`print(이름, 값, 가능, '한 줄\n두 줄', "\"")`,
  ].join('\r\n'))
  assert.deepEqual(output, ['모리! 9 true 한 줄\n두 줄 "'])
  for (const flag of ['const', 'let', 'type', 'operator']) assert.ok(features.includes(flag))
})

test('short-circuit operators and branch selection skip side effects', () => {
  const result = execute(
    'if (false && missing()) { let a = [] } else if (true || missing()) { print(2) } else { print(3) }',
  )
  assert.deepEqual(result.output, ['2'])
  assert.deepEqual(new Set(result.features), new Set(['if', 'operator']))
  diagnostic('print(false || 1)', 'runtime', /Bool/)
  diagnostic('if (3) { step() }', 'runtime', /Bool/)
})

test('for, while and repeat unwind only the innermost loop and keep block scopes', () => {
  const { output, features } = execute([
    'let result = []',
    'for (let i = 0; i < 4; i++) {',
    '  if (i == 1) { continue }',
    '  let j = 0',
    '  while (j < 4) {',
    '    j += 1',
    '    if (j == 3) { break }',
    '    repeat (3) {',
    '      let k = i * 10 + j',
    '      if (k == 22) { continue }',
    '      push(result, k)',
    '      break',
    '    }',
    '  }',
    '}',
    'repeat (0) { print("건너뜀") }',
    'print(result)',
  ].join('\n'))
  assert.deepEqual(output, ['[1, 2, 21, 31, 32]'])
  for (const flag of ['while', 'repeat', 'for', 'if']) assert.ok(features.includes(flag))
  assert.deepEqual(execute('let n = 0; for (;;) { n++ if (n > 2) { break } } print(n)').output, ['3'])
  diagnostic('for (let i = 0; i < 2; i++) {}\nprint(i)', 'compile', /변수/, 2, 7)
})

test('functions allow recursion, early return, statically scoped globals and shadowing', () => {
  assert.deepEqual(output([
    'fn fib(n: Number): Number {',
    '  if (n < 2) { return n }',
    '  return fib(n - 1) + fib(n - 2)',
    '}',
    'fn read() { return value }',
    'fn change() { value = 7 }',
    'let value = 2',
    'fn local(value) { print(value, read()) }',
    'local(9)',
    'change()',
    '{ let value = 3; print(value) }',
    'print(value, fib(10))',
  ].join('\n')), ['9 2', '3', '7 55'])
  diagnostic('fn f(): Bool { return 1 } f()', 'runtime', /Bool/)
  diagnostic('fn f(x) { return x } f()', 'runtime', /매개변수/)
  diagnostic('fn f() { return x } f() let x = 1', 'runtime', /먼저/)
})

test('arrays are zero-based reference values, with len, push, pop and indexed assignment', () => {
  const result = execute([
    'const path: Array = [[1,2], "끝"]',
    'fn extend(row) { row[0] = row[1] * 2; push(row, 3) }',
    'extend(path[0])',
    'print(len(path), path[0].length, path[0][0], pop(path))',
    'print(path, len("별빛"))',
  ].join('\n'))
  assert.deepEqual(result.output, ['2 3 4 끝', '[[4, 2, 3]] 2'])
  assert.ok(result.features.includes('array') && result.features.includes('index'))
  diagnostic('let a = [1, 2]\nprint(a[-1])', 'runtime', /범위/, 2, 8)
  diagnostic('let a = [1]; a[1] = 4', 'runtime', /범위/)
  diagnostic('let a = [1]; a["0"] = 4', 'runtime', /범위/)
  diagnostic('let a = [] print(pop(a))', 'runtime', /빈 배열/)
})

test('overloading resolves arity, parameter types and the most specific class', () => {
  const result = execute([
    'class Bot {} class Fast extends Bot {}',
    'fn move() { return "정지" }',
    'fn move(n: Number) { return n + 1 }',
    'fn move(s: String) { return s + "!" }',
    'fn move(bot: Bot) { return "기본" }',
    'fn move(bot: Fast) { return "빠르게" }',
    'fn move(x, y) { return x * y }',
    'fn move(other) { return "기타" }',
    'print(move(), move(3), move("별"), move(new Bot()), move(new Fast()), move(3, 4), move(true))',
  ].join('\n'))
  assert.deepEqual(result.output, ['정지 4 별! 기본 빠르게 12 기타'])
  assert.ok(result.features.includes('overload'))
  diagnostic('fn a(x) {} fn a(y) {}', 'compile', /오버로딩/)
  diagnostic('fn a(x, y: Number) {} fn a(x: Number, y) {} a(1, 2)', 'runtime', /여러 개/)
})

test('constructors, inherited fields, overriding, super, and polymorphic method calls', () => {
  const result = execute([
    'class Bot {',
    '  constructor(n: Number) { this.n = n }',
    '  fn act() { return this.n }',
    '  fn act(k: Number) { return k * this.act() }',
    '}',
    'class Fast extends Bot { fn act() { return super.act() * 2 } }',
    'class Jet extends Fast { constructor() { super(3) } }',
    'fn visit(robot: Bot) { print(robot.act(), robot.act(3)) }',
    'let unit: Bot = new Fast(2)',
    'visit(unit)',
    'unit = new Jet()',
    'visit(unit)',
    'visit(new Bot(1))',
  ].join('\n'))
  assert.deepEqual(result.output, ['4 12', '6 18', '1 3'])
  for (const flag of ['class', 'constructor', 'inheritance', 'override', 'overload', 'function']) {
    assert.ok(result.features.includes(flag), flag)
  }
  diagnostic('class A extends B {} class B extends A {}', 'compile', /상속/)
  diagnostic('class A extends Missing {}', 'compile', /부모 클래스/)
  diagnostic('class A {} new A(4)', 'runtime', /생성자/)
  diagnostic('class A {} class B extends A { constructor(){ super() super() } } new B()', 'runtime', /한 번만/)
  diagnostic('class A {} print(new A().bad)', 'runtime', /필드/)
  diagnostic('class A {} new A().bad()', 'runtime', /메서드/)
  diagnostic('class A { constructor(){ return 42 } }', 'compile', /생성자/)
})

test('declared, dead and merely inherited methods earn no spurious feature flags', () => {
  const source = [
    'class A { fn run() { print(1) } }',
    'class B extends A { fn run(n) { print(n) } }',
    'fn unused(n: Number) { while (true) { let v: Number = n + 1 } }',
    'if (false) { new B().run(2) }',
  ].join('\n')
  assert.deepEqual(execute(source).features, ['if'])
  const result = execute(source + '\nnew B().run()')
  assert.deepEqual(result.output, ['1'])
  assert.ok(result.features.includes('overload'))
  assert.ok(!result.features.includes('override'))
  assert.ok(!result.features.includes('constructor'))
})

test('trace records the actual host command, variables and original diagnostic position', () => {
  const program = compile([
    'fn walk(n) {',
    '  repeat (n) {',
    '    step()',
    '  }',
    '}',
    'let x = 1',
    'print("시작")',
    'walk(x + 1)',
  ].join('\n'))
  let current
  const actions = []
  assert.throws(() => run(program, {
    onTrace(trace) { current = trace },
    builtins: { step() {
      actions.push(current)
      if (actions.length === 2) throw new Error('섬의 끝!')
    } },
  }), e => {
    assert.ok(e instanceof SeedError)
    assert.deepEqual([e.message, e.line, e.column, e.phase], ['섬의 끝!', 3, 5, 'runtime'])
    assert.deepEqual(e.output, ['시작'])
    assert.ok(e.features.includes('repeat'))
    return true
  })
  assert.equal(actions.length, 2)
  assert.deepEqual(actions[0], { line: 3, column: 5, variables: { n: '2', x: '1' } })
  assert.deepEqual(run(program, { builtins: { step() {} } }).variables, { x: '1' })
})

test('single-step traces do not repeat a direct command and retain prior array states', () => {
  const traces = []
  const program = compile('let route = [1]\nstep()\nroute[0] = 2\nstep()')
  run(program, { builtins: { step() {} }, onTrace: t => traces.push(t) })
  assert.deepEqual(traces.map(t => t.line), [1, 2, 3, 4])
  assert.equal(traces.at(1).variables.route, '[1]')
  assert.equal(traces.at(-1).variables.route, '[2]')
})

test('common first edits point to the missing parentheses and comparison operator', () => {
  diagnostic('step', 'compile', /step\(\)/, 1, 1)
  diagnostic('step(', 'compile', /\)/, 1, 6)
  diagnostic('let n = 1\nif (n = 2) {}', 'compile', /==/, 2, 7)
})

test('syntax errors report source locations, constant mistakes and inferred type errors', () => {
  diagnostic('let x = 2\nconst y = 1\ny = 2', 'compile', /const/, 3, 1)
  diagnostic('const x = 1\nfn f() { x++ }', 'compile', /const/, 2, 10)
  diagnostic('let x = 1; let x = 2', 'compile', /두 번/)
  diagnostic('let x: Float = 1', 'compile', /타입/)
  diagnostic('let x = 1\nx = false', 'runtime', /Number/, 2, 3)
  diagnostic('let x: Number = "1"', 'runtime', /Number/)
  diagnostic('let x = 1\nif (x = 1) {}', 'compile', /==/, 2, 7)
  diagnostic('let x = 1\nprint(x / 0)', 'runtime', /0으로/, 2, 9)
  diagnostic('print(1e400)', 'compile', /범위/)
  diagnostic('print(1e300 * 1e300)', 'runtime', /범위/)
  diagnostic('print("x" + 1)', 'runtime', /Number/)
  diagnostic('print("끝', 'compile', /따옴표/, 1, 7)
  diagnostic('/* 끝', 'compile', /주석/, 1, 1)
  diagnostic('repeat (3) {\n  step()', 'compile', /닫아/, 2, 9)
  diagnostic('repeat (1.2) {}', 'runtime', /정수/)
  diagnostic('break', 'compile', /반복문/)
  diagnostic('return 2', 'compile', /함수/)
  diagnostic('let x = print(3)', 'runtime', /return/)
})

test('sandbox only exposes named builtins and passes copies across the VM boundary', () => {
  diagnostic('window.alert(1)', 'compile', /변수/)
  diagnostic('eval("alert(1)")', 'runtime', /함수를/)
  diagnostic('toString()', 'runtime', /함수를/)
  diagnostic('let a = [] print(a.__proto__)', 'runtime', /필드/)
  diagnostic('class A {} new A().toString()', 'runtime', /메서드/)
  assert.deepEqual(output('let __proto__ = "길"; print(__proto__)'), ['길'])
  const external = [[1]]
  const program = compile('let a = get() a[0][0] = 9 set(a) print(a)')
  const result = run(program, { builtins: {
    get: () => external,
    set: v => { v[0][0] = 99 },
  } })
  assert.deepEqual(external, [[1]])
  assert.deepEqual(result.output, ['[[9]]'])
  assert.throws(() => execute('call(new A()) class A {}', { builtins: { call() {} } }), SeedError)
  assert.throws(() => execute('let x = get()', { builtins: { get: () => ({}) } }), SeedError)
})

test('finite budgets stop runaway loops, recursion, cyclic arrays and expanding output', () => {
  diagnostic('while (true) {}', 'runtime', /40,000/)
  diagnostic('fn f() { f() } f()', 'runtime', /깊이/)
  diagnostic('repeat (2099) { print(1) }', 'runtime', /128/)
  diagnostic('let a = [] repeat(2050){ push(a, 1) }', 'runtime', /2,048/)
  diagnostic('let s = "x" repeat (20) { s = s + s }', 'runtime', /문자열/)
  diagnostic('let n = ' + '('.repeat(500) + '1' + ')'.repeat(500), 'compile', /깊게/)
  diagnostic(' '.repeat(24001), 'compile', /24,000/)
  assert.deepEqual(output('let a = [] push(a, a) print(a)'), ['[…]'])
  assert.throws(() => execute('let a = [] push(a, a) call(a)', { builtins: { call() {} } }), SeedError)
})

test('Korean guide examples run as printed on a three-tile route', () => {
  const guide = readFileSync(new URL('../docs/seed.md', import.meta.url), 'utf8')
  const examples = [...guide.matchAll(/```seed\n([\s\S]*?)\n```/g)]
  const results = examples.map(([, code]) => {
    let steps = 0
    const { output } = execute(code, {
      builtins: {
        step() { steps++ },
        ahead: () => steps < 3,
        onGoal: () => steps === 3,
      },
    })
    return [steps, output]
  })
  assert.deepEqual(results, [
    [2, []], [0, ['모리 3 true']], [1, []], [0, ['3', '2', '1']], [3, []],
    [0, ['9']], [0, ['5', '9']], [0, ['2', '4']], [0, ['출발 3 북쪽 방향']],
  ])
})

test('a partial edit at any offset yields a valid program or a located Seed diagnostic', () => {
  const source = [
    'class Runner {',
    '  constructor(n: Number) { this.n = n }',
    '  fn go() { repeat (this.n) { step() } }',
    '}',
    'let route = [new Runner(2), new Runner(3)]',
    'for (let i = 0; i < len(route); i++) { route[i].go() }',
  ].join('\n')
  for (let end = 0; end <= source.length; end++) {
    try {
      execute(source.slice(0, end), { builtins: { step() {} } })
    } catch (error) {
      assert.ok(error instanceof SeedError && error.line >= 1 && error.column >= 1, String(error))
    }
  }
})

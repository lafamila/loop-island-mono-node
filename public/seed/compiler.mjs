import { syntax, tokenize } from './source.mjs'
import { link } from './dispatch.mjs'

const precedence = new Map([
  ['||', 1], ['&&', 2], ['==', 3], ['!=', 3], ['<', 4], ['<=', 4], ['>', 4], ['>=', 4],
  ['+', 5], ['-', 5], ['*', 6], ['/', 6], ['%', 6],
])
const updates = new Set(['=', '+=', '-=', '*=', '/=', '%=', '++', '--'])
const assignments = { LOAD: 'STORE', GET: 'SET', INDEX: 'SET_INDEX' }
const branches = new Set(['JUMP', 'JUMP_FALSE', 'AND', 'OR', 'REPEAT', 'NEXT'])
const callable = new Set(['CALL', 'METHOD', 'SUPER', 'SUPER_METHOD', 'NEW'])

class Compiler {
  constructor(source) {
    this.tokens = tokenize(source)
    this.cursor = 0
    this.depth = 0
    this.code = []
    this.functions = []
    this.classes = []
    this.scopes = [new Map()]
    this.loops = []
    this.current = null
    this.globals = []
    this.types = []
  }

  get token() { return this.tokens[this.cursor] }
  get pc() { return this.code.length }
  take() { return this.tokens[this.cursor++] }

  match(text) {
    if (this.token.text !== text) return false
    this.take()
    return true
  }

  expect(text, tip = '') {
    if (this.match(text)) return
    if (this.token.text === '=' && text === ')') syntax(this.token, '같은 값인지 비교할 때는 ==를 써요.')
    syntax(this.token, tip || '여기에 ' + text + ' 기호가 필요해요.')
  }

  name(what) {
    if (this.token.kind !== 'name') syntax(this.token, what + ' 이름을 적어 주세요. 숫자로 시작하거나 예약어를 쓸 수 없어요.')
    return this.take()
  }

  annotation() {
    if (!this.match(':')) return ''
    const type = this.name('타입')
    this.types.push(type)
    return type.text
  }

  descend() {
    if (++this.depth > 80) syntax(this.token, '코드가 너무 깊게 중첩됐어요. 여러 함수나 변수로 나눠 보세요.')
  }

  emit(at, op, ...args) {
    const instruction = { op, args, line: at.line, column: at.column }
    this.code.push(instruction)
    return instruction
  }

  patch(instruction, target = this.pc) {
    instruction.args[0] = target
  }

  build() {
    while (this.token.kind !== 'end') {
      if (this.match('fn')) this.fn('', false)
      else if (this.match('class')) this.classDeclaration()
      else this.statement()
    }
    this.emit(this.token, 'HALT')
    // 함수가 선언된 다음 줄에 정의되는 전역 변수도 참조할 수 있다.
    for (const at of this.globals) this.checkVariable(at, at.written)
    for (const fn of this.functions) {
      fn.start = this.pc
      for (const instruction of fn.body) {
        if (branches.has(instruction.op)) instruction.args[0] += fn.start
        this.code.push(instruction)
      }
      delete fn.body
    }
    return { code: this.code, dispatch: link(this.classes, this.functions, this.types) }
  }

  classDeclaration() {
    const at = this.name('클래스')
    const parent = this.match('extends') ? this.name('부모 클래스') : null
    this.classes.push({ ...at, parent: parent?.text || '' })
    this.expect('{')
    while (!this.match('}')) {
      if (this.token.kind === 'end') syntax(this.token, '클래스 끝에 }를 붙여 주세요.')
      if (this.match('fn')) this.fn(at.text, false)
      else if (this.token.text === 'constructor') this.fn(at.text, true)
      else syntax(this.token, '클래스 안에는 constructor(...) 또는 fn 이름(...)을 적어요.')
    }
  }

  fn(owner, isConstructor) {
    const at = isConstructor ? this.take() : this.name('함수')
    const label = (owner ? owner + '.' : '') + at.text
    this.expect('(')
    this.scopes.push(new Map())
    const params = []
    if (!this.match(')')) {
      do {
        if (params.length >= 24) syntax(this.token, '매개변수는 24개까지 받을 수 있어요.')
        const param = this.name('매개변수')
        this.register(param, false)
        params.push({ name: param.text, type: this.annotation() })
      } while (this.match(','))
      this.expect(')')
    }
    const result = isConstructor ? '' : this.annotation()
    const main = this.code
    this.code = []
    this.current = { ...at, owner, isConstructor, params, result, body: this.code }
    this.functions.push(this.current)
    this.emit(at, 'FN', label, ...params.map(p => p.name + (p.type ? ': ' + p.type : '')))
    const end = this.block(false)
    this.emit(end, 'RETURN', 0)
    this.current = null
    this.scopes.pop()
    this.code = main
  }

  checkVariable(at, written = false) {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const scope = this.scopes[i]
      if (scope.has(at.text)) {
        if (written && scope.get(at.text)) syntax(at, at.text + '은(는) const로 만든 상수라 바꿀 수 없어요. 바꾸려면 let을 쓰세요.')
        return
      }
    }
    if (this.current) this.globals.push({ ...at, written })
    else syntax(at, at.text + ' 변수를 찾지 못했어요. 명령이라면 ' + at.text + '()로 쓰고, 변수라면 let이나 const로 먼저 만들어 주세요.')
  }

  register(at, constant) {
    const scope = this.scopes.at(-1)
    if (scope.has(at.text)) syntax(at, at.text + ' 이름을 같은 블록에서 두 번 쓰고 있어요.')
    scope.set(at.text, constant)
  }

  enter(at) {
    this.scopes.push(new Map())
    this.emit(at, 'ENTER')
  }

  leave(at) {
    this.scopes.pop()
    this.emit(at, 'LEAVE')
  }

  block(scoped = true) {
    this.descend()
    const at = this.token
    this.expect('{', '실행할 코드를 { } 안에 적어 주세요.')
    if (scoped) this.enter(at)
    while (this.token.text !== '}') {
      if (this.token.kind === 'end') syntax(this.token, at.line + '줄에서 연 블록을 }로 닫아 주세요.')
      this.statement()
    }
    const end = this.take()
    if (scoped) this.leave(end)
    this.depth--
    return end
  }

  statement() {
    const at = this.token
    if (this.match(';')) return
    if (this.match('if')) this.branch(at)
    else if (this.match('repeat')) this.repeatLoop(at)
    else if (this.match('while')) this.whileLoop(at)
    else if (this.match('for')) this.forLoop(at)
    else if (this.match('continue') || this.match('break')) {
      const loop = this.loops.at(-1)
      if (!loop) syntax(at, at.text + '는 반복문 안에서만 쓸 수 있어요.')
      this.emit(at, 'LINE')
      loop[at.text].push(this.emit(at, 'JUMP', 0, this.scopes.length - loop.depth))
    } else if (this.match('return')) {
      if (!this.current) syntax(at, 'return은 함수 안에서만 쓸 수 있어요.')
      this.emit(at, 'LINE')
      const hasValue = this.token.line === at.line && ![';', '}', ''].includes(this.token.text)
      if (hasValue && this.current.isConstructor) syntax(at, '생성자는 값을 따로 반환하지 않아요.')
      if (hasValue) this.expression()
      this.emit(at, 'RETURN', Number(hasValue))
    } else if (this.token.text === '{') this.block()
    else if (at.text === 'class' || at.text === 'fn') syntax(at, '함수와 클래스는 블록 밖에서 선언해 주세요.')
    else if (at.text === 'else') syntax(at, 'else 앞에는 if 조건이 필요해요.')
    else this.simple(true)
    this.match(';')
  }

  simple(allowDeclaration) {
    const at = this.token
    this.emit(at, 'LINE')
    if (allowDeclaration && (this.match('let') || this.match('const'))) {
      const variable = this.name('변수')
      const type = this.annotation()
      this.expect('=', '변수 이름 뒤에 =와 처음 값을 적어 주세요.')
      this.expression()
      this.register(variable, at.text === 'const')
      this.emit(at, at.text === 'const' ? 'CONST' : 'LET', variable.text, type)
      return
    }
    this.expression()
    const target = this.code.at(-1)
    if (updates.has(this.token.text)) {
      const operator = this.take()
      const op = assignments[target.op]
      if (!op || (target.op === 'LOAD' && target.args[0] === 'this')) syntax(operator, '등호 왼쪽에는 변수, 배열 칸 또는 필드를 적어 주세요.')
      if (target.op === 'LOAD') this.checkVariable({ ...target, text: target.args[0] }, true)
      if (operator.text === '=') this.code.pop()
      else if (op !== 'STORE') syntax(operator, '배열 칸과 필드는 =로 값을 바꿔 주세요.')
      if (operator.text === '++' || operator.text === '--') this.emit(operator, 'PUSH', 1)
      else this.expression()
      if (operator.text !== '=') this.emit(operator, 'BINARY', operator.text[0])
      this.emit(operator, op, ...target.args)
    } else {
      if (!callable.has(target.op)) syntax(at, '값은 변수에 담거나 print(...)로 확인하세요. 명령은 이름 뒤에 ()를 붙여요.')
      this.emit(at, 'DROP')
    }
  }

  condition() {
    this.expect('(', '조건이나 반복 횟수는 ( ) 안에 적어 주세요.')
    this.expression()
    this.expect(')')
  }

  branch(at) {
    this.descend()
    this.emit(at, 'LINE', 'if')
    this.condition()
    const skip = this.emit(at, 'JUMP_FALSE', 0)
    this.block()
    if (this.match('else')) {
      const finish = this.emit(at, 'JUMP', 0)
      this.patch(skip)
      const next = this.token
      if (this.match('if')) this.branch(next)
      else this.block()
      this.patch(finish)
    } else this.patch(skip)
    this.depth--
  }

  startLoop() {
    this.loops.push({ depth: this.scopes.length, break: [], continue: [] })
  }

  endLoop(exit, next) {
    const loop = this.loops.pop()
    if (exit) this.patch(exit)
    for (const jump of loop.break) this.patch(jump)
    for (const jump of loop.continue) this.patch(jump, next)
  }

  repeatLoop(at) {
    this.emit(at, 'LINE', 'repeat')
    this.condition()
    this.enter(at)
    const exit = this.emit(at, 'REPEAT', 0)
    const start = this.pc
    this.startLoop()
    this.block()
    const next = this.pc
    this.emit(at, 'NEXT', start)
    this.endLoop(exit, next)
    this.leave(at)
  }

  whileLoop(at) {
    const start = this.pc
    this.emit(at, 'LINE', 'while')
    this.condition()
    const exit = this.emit(at, 'JUMP_FALSE', 0)
    this.startLoop()
    this.block()
    this.emit(at, 'JUMP', start)
    this.endLoop(exit, start)
  }

  forLoop(at) {
    this.enter(at)
    this.expect('(')
    if (this.token.text !== ';') this.simple(true)
    this.expect(';', 'for에서 처음 값과 조건을 ;로 구분해 주세요.')
    const start = this.pc
    this.emit(at, 'LINE', 'for')
    let exit
    if (this.token.text !== ';') {
      this.expression()
      exit = this.emit(at, 'JUMP_FALSE', 0)
    }
    this.expect(';', 'for에서 조건과 증감식을 ;로 구분해 주세요.')
    const body = this.emit(at, 'JUMP', 0)
    const update = this.pc
    if (this.token.text !== ')') this.simple(false)
    this.expect(')')
    this.emit(at, 'JUMP', start)
    this.patch(body)
    this.startLoop()
    this.block()
    this.emit(at, 'JUMP', update)
    this.endLoop(exit, update)
    this.leave(at)
  }

  expression(min = 1) {
    this.descend()
    this.prefix()
    while (precedence.get(this.token.text) >= min) {
      const at = this.take()
      const short = at.text === '&&' || at.text === '||'
      const jump = short ? this.emit(at, at.text === '&&' ? 'AND' : 'OR', 0) : null
      this.expression(precedence.get(at.text) + 1)
      if (short) {
        this.emit(at, 'BOOL')
        this.patch(jump)
      } else this.emit(at, 'BINARY', at.text)
    }
    this.depth--
  }

  prefix() {
    const at = this.token
    if (this.match('!') || this.match('-') || this.match('+')) {
      this.expression(7)
      this.emit(at, 'UNARY', at.text)
      return
    }
    if (this.match('(')) {
      this.expression()
      this.expect(')')
    } else if (this.match('[')) {
      this.emit(at, 'ARRAY', this.list(']', 2048))
    } else if (this.match('true') || this.match('false')) this.emit(at, 'PUSH', at.text === 'true')
    else if ('value' in at) {
      this.take()
      this.emit(at, 'PUSH', at.value)
    }
    else if (this.match('new')) {
      const name = this.name('클래스')
      this.types.push({ ...name, mustBeClass: true })
      this.emit(at, 'NEW', name.text, this.arguments())
    } else if (this.match('this')) {
      if (!this.current?.owner) syntax(at, 'this는 클래스 안에서 자신의 객체를 가리켜요.')
      this.emit(at, 'LOAD', 'this')
    } else if (this.match('super')) {
      if (!this.current?.owner || !this.classes.at(-1)?.parent) syntax(at, 'super는 부모 클래스가 있을 때만 쓸 수 있어요.')
      if (this.match('.')) {
        const method = this.name('부모 메서드')
        this.emit(at, 'SUPER_METHOD', method.text, this.arguments())
      } else {
        if (!this.current.isConstructor) syntax(at, 'super(...)는 자식 생성자 안에서만 쓸 수 있어요.')
        this.emit(at, 'SUPER', 'constructor', this.arguments())
      }
    } else if (at.kind === 'name') {
      this.take()
      if (this.token.text === '(') this.emit(at, 'CALL', at.text, this.arguments())
      else {
        this.checkVariable(at)
        this.emit(at, 'LOAD', at.text)
      }
    } else syntax(at, '여기에 값이나 명령이 필요해요.' + (at.text ? ' ' + at.text + ' 앞을 확인해 보세요.' : ''))
    while (true) {
      const key = this.token
      if (this.match('[')) {
        this.expression()
        this.expect(']')
        this.emit(key, 'INDEX')
      } else if (this.match('.')) {
        const name = this.name('필드나 메서드')
        if (this.token.text === '(') this.emit(name, 'METHOD', name.text, this.arguments())
        else this.emit(name, 'GET', name.text)
      } else break
    }
  }

  arguments() {
    this.expect('(', '호출할 때는 이름 뒤에 ( )를 붙여 주세요.')
    return this.list(')', 24)
  }

  list(close, max) {
    if (this.match(close)) return 0
    let size = 0
    do {
      if (this.token.kind === 'end' || this.token.text === '}') syntax(this.token, close + ' 기호로 닫아 주세요.')
      if (++size > max) syntax(this.token, '한 번에 ' + max + '개까지만 담을 수 있어요.')
      this.expression()
    } while (this.match(',') && this.token.text !== close)
    this.expect(close, '값 사이에 쉼표를 넣고 마지막에 ' + close + ' 기호를 붙여 주세요.')
    return size
  }
}

export function build(source) {
  return new Compiler(source).build()
}

import { SeedError } from './source.mjs'
import { Instance, typeOf } from './dispatch.mjs'
import { display, snapshot, checkBool, checkNumber, arrayIndex, binary } from './values.mjs'

const scope = () => ({ bindings: new Map(), remaining: 0 })

export class VM {
  constructor(code, dispatch, { builtins, onTrace, actions, onPrint }) {
    this.code = code
    this.dispatch = dispatch
    this.builtins = builtins
    this.onTrace = onTrace
    this.onPrint = onPrint
    this.actions = new Set(actions)
    this.global = scope()
    this.features = new Set()
    this.output = []
    this.steps = 0
    this.cells = 0
    this.characters = 0
    this.at = code[0]
  }

  /** @returns {never} */
  fail = message => {
    const error = new SeedError('runtime', this.at, message)
    error.output = this.output
    error.features = [...this.features]
    throw error
  }

  *run() {
    yield* this.execute(null, [], null, 0)
    return {
      output: this.output, features: [...this.features], steps: this.steps,
      variables: snapshot([this.global]),
    }
  }

  trace(scopes) {
    if (!this.onTrace) return
    const { line, column } = this.at
    this.onTrace({ line, column, variables: snapshot(scopes) })
  }

  value(v) {
    if (v === undefined) this.fail('값을 돌려주지 않는 명령이에요. 값이 필요하면 함수에서 return으로 돌려주세요.')
    return v
  }

  text(s) {
    this.characters += s.length
    if (s.length > 8192 || this.characters > 262144) this.fail('문자열이 너무 길어요. 한 문자열은 8,192자 이하로 만들어 주세요.')
    return s
  }

  reserve(n) {
    this.cells += n
    if (n > 2048 || this.cells > 16384) this.fail('배열이 너무 커요. 한 배열은 2,048칸까지 쓸 수 있어요.')
  }

  // 호스트와의 경계에서는 값만 복사한다. 객체, 메서드, 전역 환경은 전달되지 않는다.
  copy(v, depth = 0) {
    if (typeof v === 'string') return this.text(v)
    if (typeof v === 'number') return checkNumber(v, this.fail)
    if (typeof v === 'boolean') return v
    if (!Array.isArray(v)) this.fail('게임 명령에는 숫자, 문자열, Bool, 배열만 전달할 수 있어요.')
    if (depth > 12) this.fail('게임 명령에 전달할 배열은 중첩을 줄여 주세요. 순환 참조도 확인해 보세요.')
    this.reserve(v.length)
    const copied = []
    for (const item of v) copied.push(this.copy(item, depth + 1))
    return copied
  }

  checkType(name, type, v) {
    this.value(v)
    if (this.dispatch.distance(v, type) < 0) {
      this.fail(name + '에는 ' + type + ' 값이 필요해요. 지금 값의 타입은 ' + typeOf(v) + '예요.')
    }
  }

  define(bindings, name, type, value, constant = false) {
    if (type) this.features.add('type')
    type ||= typeOf(value)
    this.checkType(name, type, value)
    bindings.set(name, { type, value, constant })
  }

  lookup(scopes, name) {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const binding = scopes[i].bindings.get(name)
      if (binding) return binding
    }
    this.fail(name + '을(를) 사용하기 전에 변수를 먼저 만들어 주세요.')
  }

  assign(binding, name, value) {
    if (binding.constant) this.fail(name + '은(는) 상수라 바꿀 수 없어요.')
    this.checkType(name, binding.type, value)
    binding.value = value
  }

  *invoke(group, args, self, depth) {
    if (depth >= 64) this.fail('함수가 너무 깊이 호출됐어요. 재귀를 멈출 조건을 확인해 주세요.')
    const fn = this.dispatch.choose(group, args, this.fail)
    this.features.add(fn.isConstructor ? 'constructor' : 'function')
    if (fn.result) this.features.add('type')
    if (group.length > 1) this.features.add('overload')
    if (fn.overrides) this.features.add('override')
    return yield* this.execute(fn, args, self, depth + 1)
  }

  *construct(name, args, instance, depth) {
    const group = this.dispatch.classes.get(name).methods.get('constructor')
    if (group) yield* this.invoke(group, args, instance, depth)
    else if (args.length) this.fail(name + '에는 인자를 받는 생성자가 없어요. 괄호를 비워 주세요.')
  }

  *call(name, args, scopes, depth) {
    const group = this.dispatch.globals.get(name)
    if (group) return yield* this.invoke(group, args, null, depth)
    this.trace(scopes)
    const first = args[0]
    if (name === 'print') {
      if (this.output.length >= 128) this.fail('출력은 128줄까지 볼 수 있어요. 반복문 안의 print를 확인해 주세요.')
      const line = args.map(v => display(this.value(v), 512, false)).join(' ')
      this.output.push(line.length > 512 ? line.slice(0, 511) + '…' : line)
      this.onPrint?.(this.output.at(-1))
      return
    }
    if (name === 'len') {
      if (args.length !== 1 || !(Array.isArray(first) || typeof first === 'string')) this.fail('len에는 배열이나 문자열 하나를 넣어 주세요.')
      return first.length
    }
    if (name === 'push') {
      if (args.length !== 2 || !Array.isArray(first)) this.fail('push(배열, 값)처럼 적어 주세요.')
      if (first.length >= 2048) this.fail('한 배열은 2,048칸까지 쓸 수 있어요.')
      this.reserve(1)
      return first.push(this.value(args[1]))
    }
    if (name === 'pop') {
      if (args.length !== 1 || !Array.isArray(first)) this.fail('pop(배열)처럼 적어 주세요.')
      if (!first.length) this.fail('빈 배열에서 꺼낼 값이 없어요.')
      return first.pop()
    }
    if (!Object.hasOwn(this.builtins, name) || typeof this.builtins[name] !== 'function') {
      this.fail(name + ' 함수를 찾지 못했어요. 철자와 대소문자를 확인해 주세요.')
    }
    const incoming = args.map(v => this.copy(v))
    const action = this.actions.has(name) ? { name, args: structuredClone(incoming) } : null
    let result
    try {
      result = this.builtins[name](...incoming)
    } catch (error) {
      this.fail(error?.message || name + ' 명령을 실행하지 못했어요.')
    }
    // 인자와 반환값을 먼저 분리한다. 다음 박자에서만 이후 명령이 새 지도를 본다.
    if (result !== undefined) result = this.copy(result)
    if (action) yield action
    return result
  }

  *execute(fn, params, self, depth) {
    const scopes = [this.global]
    const stack = []
    let pc = fn ? fn.start : 0
    let calledSuper = false
    if (fn) {
      const local = scope()
      scopes.push(local)
      if (self) this.define(local.bindings, 'this', '', self, true)
      for (const [i, p] of fn.params.entries()) this.define(local.bindings, p.name, p.type, params[i])
    }
    while (true) {
      const instruction = this.code[pc++]
      this.at = instruction
      const { op, args: [arg, count] } = instruction
      if (++this.steps > 40000) this.fail('명령이 40,000개를 넘었어요. 반복문을 멈출 조건을 확인해 보세요.')
      switch (op) {
        case 'FN': break
        case 'HALT': return
        case 'LINE': {
          if (arg) this.features.add(arg)
          // step()처럼 문장 전체가 기본 명령인 경우 실제 CALL 지점만 한 번 기록한다.
          const next = this.code[pc]
          if (next.op !== 'CALL' || next.line !== instruction.line || next.column !== instruction.column ||
            this.dispatch.globals.has(next.args[0])) this.trace(scopes)
          break
        }
        case 'PUSH':
          stack.push(typeof arg === 'string' ? this.text(arg) : arg)
          break
        case 'DROP': stack.pop(); break
        case 'ENTER': scopes.push(scope()); break
        case 'LEAVE': scopes.pop(); break
        case 'LOAD': stack.push(this.lookup(scopes, arg).value); break
        case 'LET': case 'CONST':
          this.define(scopes.at(-1).bindings, arg, count, stack.pop(), op === 'CONST')
          this.features.add(op === 'LET' ? 'let' : 'const')
          break
        case 'STORE':
          this.assign(this.lookup(scopes, arg), arg, stack.pop())
          break
        case 'UNARY': {
          this.features.add('operator')
          const a = stack.pop()
          stack.push(arg === '!' ? !checkBool(a, this.fail) : checkNumber(a, this.fail) * (arg === '-' ? -1 : 1))
          break
        }
        case 'BINARY': {
          this.features.add('operator')
          const b = stack.pop()
          const result = binary(arg, stack.pop(), b, this.fail)
          stack.push(typeof result === 'string' ? this.text(result) : result)
          break
        }
        case 'AND': case 'OR':
          this.features.add('operator')
          if (checkBool(stack.at(-1), this.fail) === (op === 'OR')) pc = arg
          else stack.pop()
          break
        case 'BOOL': checkBool(stack.at(-1), this.fail); break
        case 'JUMP':
          if (count) scopes.length -= count
          pc = arg
          break
        case 'JUMP_FALSE':
          if (!checkBool(stack.pop(), this.fail)) pc = arg
          break
        case 'REPEAT': {
          const n = stack.pop()
          if (!Number.isSafeInteger(n) || n < 0) this.fail('repeat 횟수는 0 이상의 정수여야 해요.')
          scopes.at(-1).remaining = n
          if (!n) pc = arg
          break
        }
        case 'NEXT':
          if (--scopes.at(-1).remaining > 0) pc = arg
          break
        case 'ARRAY': {
          this.features.add('array')
          this.reserve(arg)
          const items = stack.splice(stack.length - arg, arg)
          for (const item of items) this.value(item)
          stack.push(items)
          break
        }
        case 'INDEX': case 'SET_INDEX': {
          this.features.add('index')
          const value = op === 'SET_INDEX' ? this.value(stack.pop()) : null
          const index = stack.pop()
          const array = stack.pop()
          arrayIndex(array, index, this.fail)
          if (op === 'SET_INDEX') array[index] = value
          else stack.push(array[index])
          break
        }
        case 'GET': case 'SET': {
          const value = op === 'SET' ? this.value(stack.pop()) : null
          const object = stack.pop()
          if (op === 'GET' && arg === 'length' && (Array.isArray(object) || typeof object === 'string')) {
            stack.push(object.length)
            break
          }
          if (!(object instanceof Instance)) this.fail('객체의 필드만 점으로 읽거나 바꿀 수 있어요.')
          const field = object.fields.get(arg)
          if (op === 'GET') {
            if (!field) this.fail(object.name + ' 객체에 ' + arg + ' 필드가 없어요. 생성자를 확인해 보세요.')
            stack.push(field.value)
          } else if (field) this.assign(field, arg, value)
          else this.define(object.fields, arg, '', value)
          break
        }
        case 'CALL': case 'NEW': case 'METHOD': case 'SUPER': case 'SUPER_METHOD': {
          const args = stack.splice(stack.length - count, count)
          if (op === 'CALL') stack.push(yield* this.call(arg, args, scopes, depth))
          else if (op === 'NEW') {
            this.features.add('class')
            if (this.dispatch.classes.get(arg).parent) this.features.add('inheritance')
            const instance = new Instance(arg)
            yield* this.construct(arg, args, instance, depth)
            stack.push(instance)
          } else if (op === 'SUPER') {
            if (calledSuper) this.fail('부모 생성자는 한 번만 호출할 수 있어요.')
            calledSuper = true
            yield* this.construct(this.dispatch.classes.get(fn.owner).parent, args, self, depth)
            stack.push(undefined)
          } else {
            const obj = op === 'METHOD' ? stack.pop() : self
            if (!(obj instanceof Instance)) this.fail('메서드를 실행하려면 먼저 객체를 만들어 주세요.')
            const owner = op === 'METHOD' ? obj.name : this.dispatch.classes.get(fn.owner).parent
            const group = this.dispatch.classes.get(owner).methods.get(arg)
            if (!group) this.fail(owner + '에 ' + arg + ' 메서드가 없어요.')
            stack.push(yield* this.invoke(group, args, obj, depth))
          }
          break
        }
        case 'RETURN': {
          const value = arg ? stack.pop() : undefined
          if (fn.result) this.checkType(fn.text + '의 반환값', fn.result, value)
          return value
        }
        default: this.fail('읽을 수 없는 명령이에요. 코드를 다시 컴파일해 주세요.')
      }
    }
  }
}

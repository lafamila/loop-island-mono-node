// 모든 위치는 편집기에 보이는 1부터 시작하는 줄과 UTF-16 열이다.
export class SeedError extends Error {
  constructor(phase, { line = 1, column = 1 }, message) {
    super(message)
    this.name = 'SeedError'
    this.phase = phase
    this.line = line
    this.column = column
    this.output = []
    this.features = []
  }
}

/** @returns {never} */
export function syntax(where, message) {
  throw new SeedError('compile', where, message)
}

const words = new Set([
  'let', 'const', 'if', 'else', 'while', 'repeat', 'for', 'continue', 'break',
  'fn', 'return', 'class', 'constructor', 'extends', 'this', 'super', 'new', 'true', 'false',
])
const escapes = { n: '\n', t: '\t', r: '\r', '"': '"', "'": "'", '\\': '\\' }
const pairs = new Set(['==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '++', '--'])

export function tokenize(input) {
  if (typeof input !== 'string') syntax({}, '편집기에 코드를 입력해 주세요.')
  if (input.length > 24000) syntax({}, '코드가 너무 길어요. 24,000자 이내로 줄여 주세요.')
  const source = input.replace(/\r\n?/g, '\n')
  const number = /\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y
  const name = /[\p{L}_][\p{L}\p{M}\p{N}_]*/uy
  const tokens = []
  let i = 0, line = 1, start = 0
  const location = () => ({ line, column: i - start + 1 })
  const advance = () => {
    if (source[i++] === '\n') {
      line++
      start = i
    }
  }

  while (i < source.length) {
    const c = source[i]
    if (/\s/.test(c)) {
      advance()
      continue
    }
    if (source.startsWith('//', i)) {
      while (i < source.length && source[i] !== '\n') i++
      continue
    }
    const at = location()
    if (source.startsWith('/*', i)) {
      i += 2
      while (i < source.length && !source.startsWith('*/', i)) advance()
      if (i === source.length) syntax(at, '여러 줄 주석 끝에 */를 붙여 주세요.')
      i += 2
      continue
    }
    if (tokens.length >= 8000) syntax(at, '코드 조각이 8,000개를 넘었어요. 반복문과 함수로 줄여 보세요.')
    if (c === '"' || c === "'") {
      const begin = i++
      let value = ''
      while (i < source.length && source[i] !== c && source[i] !== '\n') {
        if (source[i] === '\\') {
          i++
          if (!Object.hasOwn(escapes, source[i])) syntax(location(), '따옴표, 역슬래시, n, t, r 앞에만 역슬래시를 쓸 수 있어요.')
          value += escapes[source[i++]]
        } else value += source[i++]
      }
      if (source[i] !== c) syntax(at, '문자열의 끝에 시작과 같은 따옴표를 붙여 주세요.')
      tokens.push({ ...at, kind: 'string', text: source.slice(begin, ++i), value })
      continue
    }
    name.lastIndex = number.lastIndex = i
    const identifier = name.exec(source)?.[0]
    if (identifier) {
      if (identifier.length > 80) syntax(at, '이름을 80자 이내로 줄여 주세요.')
      i += identifier.length
      tokens.push({ ...at, kind: words.has(identifier) ? 'keyword' : 'name', text: identifier })
      continue
    }
    const literal = number.exec(source)?.[0]
    if (literal) {
      i += literal.length
      if (!Number.isFinite(Number(literal))) syntax(at, '표현할 수 있는 범위를 넘은 숫자예요.')
      tokens.push({ ...at, kind: 'number', text: literal, value: Number(literal) })
      continue
    }
    const pair = source.slice(i, i + 2)
    const text = pairs.has(pair) ? pair : c
    if (text.length === 1 && !'(){}[],.;:+-*/%!=<>'.includes(c)) {
      const hint = c === '&' || c === '|' ? ' 논리 연산은 && 또는 ||로 적어요.' : ''
      syntax(at, 'Seed에서 쓸 수 없는 문자예요. ' + c + hint)
    }
    tokens.push({ ...at, kind: 'symbol', text })
    i += text.length
  }
  tokens.push({ ...location(), kind: 'end', text: '' })
  return tokens
}

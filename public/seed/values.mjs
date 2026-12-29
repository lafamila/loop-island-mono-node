import { Instance, typeOf } from './dispatch.mjs'

export function display(value, limit = 96, quoted = true) {
  // 순환 참조와 공유 부분 배열이 있어도 표시 길이와 탐색 깊이를 제한한다.
  let text = ''
  const path = new Set()
  function append(v, depth) {
    if (typeof v === 'string') {
      const s = v.slice(0, limit + 1)
      text += quoted || depth ? JSON.stringify(s) : s
    } else if (Array.isArray(v) || v instanceof Instance) {
      if (path.has(v) || depth >= 3) { text += '…'; return }
      path.add(v)
      const array = Array.isArray(v)
      text += array ? '[' : v.name + '{'
      let count = 0
      for (const [name, item] of array ? v.entries() : v.fields) {
        if (text.length >= limit) { text += '…'; break }
        if (count++) text += ', '
        if (!array) text += name + ': '
        append(array ? item : item.value, depth + 1)
      }
      text += array ? ']' : '}'
      path.delete(v)
    } else text += String(v)
  }
  append(value, 0)
  return text.length > limit ? text.slice(0, limit - 1) + '…' : text
}

export function snapshot(scopes, slots) {
  const visible = new Map()
  for (let i = scopes.length - 1; i >= 0 && visible.size < 12; i--) {
    for (const [name, slot] of scopes[i].bindings) {
      if (!visible.has(name)) visible.set(name, display(slots[slot].value))
      if (visible.size === 12) break
    }
  }
  return Object.fromEntries(visible)
}

export function checkBool(v, fail) {
  if (typeof v !== 'boolean') fail('조건은 Bool 값이어야 해요. true, false 또는 비교식을 써 보세요.')
  return v
}

export function checkNumber(v, fail) {
  if (typeof v !== 'number') fail('숫자 연산에는 Number가 필요해요. 받은 타입은 ' + typeOf(v) + '예요.')
  if (!Number.isFinite(v)) fail('계산 결과가 숫자 범위를 넘었어요.')
  return v
}

export function arrayIndex(array, index, fail) {
  if (!Array.isArray(array)) fail('대괄호로 값을 찾으려면 배열이 필요해요.')
  if (!Number.isInteger(index) || index < 0 || index >= array.length) {
    if (!array.length) fail('빈 배열에는 읽거나 바꿀 칸이 없어요. push로 값을 먼저 넣어 주세요.')
    fail('배열 번호 ' + display(index, 32) + '은(는) 범위 밖이에요. 0부터 ' + (array.length - 1) + '까지의 정수를 써 주세요.')
  }
}

export function binary(op, a, b, fail) {
  if (a === undefined || b === undefined) fail('값을 돌려주지 않는 명령은 연산에 쓸 수 없어요.')
  if (op === '==') return a === b
  if (op === '!=') return a !== b
  if (op === '+' && typeof a === 'string' && typeof b === 'string') return a + b
  checkNumber(a, fail)
  checkNumber(b, fail)
  if ((op === '/' || op === '%') && b === 0) fail('0으로 나눌 수 없어요. 나누기 전에 값을 확인해 보세요.')
  switch (op) {
    case '+': return checkNumber(a + b, fail)
    case '-': return checkNumber(a - b, fail)
    case '*': return checkNumber(a * b, fail)
    case '/': return checkNumber(a / b, fail)
    case '%': return a % b
    case '<': return a < b
    case '>': return a > b
    case '<=': return a <= b
    case '>=': return a >= b
  }
}

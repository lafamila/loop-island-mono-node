// 편집기와 같은 UTF-16 좌표. 양수는 유지 길이, 음수는 삭제 길이, 문자열은 삽입이다.
export const MAX_SOURCE = 8192

export function validOperation(op, before) {
  if (!Array.isArray(op) || op.length > 2 * MAX_SOURCE + 1) return false
  let read = 0, written = 0
  for (const part of op) {
    if (typeof part === 'string' && part.length) written += part.length
    else if (Number.isInteger(part) && part !== 0) {
      read += Math.abs(part)
      written += Math.max(0, part)
    } else return false
    if (read > before || written > MAX_SOURCE) return false
  }
  return read === before
}

function add(op, part) {
  if (!part) return
  const last = op.at(-1)
  if (typeof last === typeof part && (typeof part === 'string' || Math.sign(last) === Math.sign(part))) {
    op[op.length - 1] += part
  } else op.push(part)
}

export function difference(before, after, caret = undefined) {
  let start = 0, end = 0
  const limit = Math.min(before.length, after.length)
  while (start < limit && before[start] === after[start]) start++
  while (end < limit - start && before.at(-1 - end) === after.at(-1 - end)) end++
  // 같은 글자가 연속되면 공통 접두사만으로는 어느 칸에 입력했는지 모른다.
  // 최소 변경 길이를 그대로 유지할 수 있을 때만 실제 입력 위치를 우선한다.
  if (Number.isInteger(caret)) {
    const inserted = after.length - start - end
    const removed = before.length - start - end
    const at = caret - inserted
    if (at >= 0 && at < start && before.slice(at + removed) === after.slice(caret)) {
      end += start - at
      start = at
    }
  }
  const op = []
  add(op, start)
  add(op, after.slice(start, after.length - end))
  add(op, start + end - before.length)
  add(op, end)
  return op
}

export function apply(source, op) {
  let at = 0, next = ''
  for (const part of op) {
    if (typeof part === 'string') next += part
    else {
      if (part > 0) next += source.slice(at, at + part)
      at += Math.abs(part)
    }
  }
  return next
}

export function shift(position, op, afterInsertion = true) {
  let read = 0, written = 0
  for (const part of op) {
    if (typeof part === 'string') {
      if (!afterInsertion && read === position) return written
      written += part.length
    } else {
      if (read + Math.abs(part) > position) return written + (part > 0 ? position - read : 0)
      read += Math.abs(part)
      if (part > 0) written += part
    }
  }
  return written
}

export function shiftCursor(cursor, op, own = false) {
  // 내 커서와 같은 위치에 친구가 입력하면 내 커서는 그 글자 앞에 남는다.
  // 선택 범위는 양쪽 끝에 새로 붙는 글자를 포함하지 않는다.
  const start = shift(cursor.start, op, own || cursor.start !== cursor.end)
  return { file: cursor.file, start, end: Math.max(start, shift(cursor.end, op, own)) }
}

const size = part => typeof part === 'string' ? part.length : Math.abs(part)
function reader(op) {
  let index = 0
  return {
    part: op[0],
    take(n = size(this.part)) {
      const current = this.part
      if (current === undefined || !Number.isInteger(n) || n < 1 || n > size(current)) {
        throw new Error('편집 좌표가 맞지 않아요.')
      }
      const value = typeof current === 'string' ? current.slice(0, n) : Math.sign(current) * n
      if (n === size(current)) this.part = op[++index]
      else this.part = typeof current === 'string' ? current.slice(n) : current - Math.sign(current) * n
      return value
    },
  }
}

// 같은 원문에 들어온 두 변경을 서로의 결과 위에 적용할 수 있도록 옮긴다.
// 동시 삽입은 서버가 먼저 받은 쪽부터 놓는다. 다른 사람이 추가한 글자는 삭제하지 않는다.
export function transform(first, second) {
  const a = reader(first), b = reader(second)
  const left = [], right = []
  while (a.part !== undefined || b.part !== undefined) {
    if (typeof a.part === 'string') {
      add(right, a.part.length)
      add(left, a.take())
    } else if (typeof b.part === 'string') {
      add(left, b.part.length)
      add(right, b.take())
    } else {
      const n = Math.min(size(a.part), size(b.part))
      const x = a.take(n), y = b.take(n)
      if (typeof y === 'number' && y > 0) add(left, x)
      if (typeof x === 'number' && x > 0) add(right, y)
    }
  }
  return [left, right]
}

// 전송을 기다리는 동안 누적된 타이핑을 하나의 편집으로 합친다.
export function compose(first, second) {
  const a = reader(first), b = reader(second), op = []
  while (a.part !== undefined || b.part !== undefined) {
    if (typeof a.part === 'number' && a.part < 0) add(op, a.take())
    else if (typeof b.part === 'string') add(op, b.take())
    else {
      const n = Math.min(size(a.part), size(b.part))
      const x = a.take(n), y = b.take(n)
      if (typeof y === 'number' && y > 0) add(op, x)
      else if (typeof x === 'number') add(op, -n)
    }
  }
  return op
}

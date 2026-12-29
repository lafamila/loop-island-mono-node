import { display } from './values.mjs'

// 이름표는 주소만 저장한다. 스코프를 벗어나면 그 스코프의 꼬리 칸을 반납한다.
// 함수 호출 중에도 호출자의 칸은 남아 있고, 반환 뒤에는 같은 주소를 다시 쓸 수 있다.
export class Memory {
  constructor(onLine) {
    this.slots = []
    this.serial = 0
    this.trace = onLine ? new LineTrace(onLine, () => { this.trace = null }) : null
  }

  allocate(scope, name, binding) {
    const slot = this.slots.length
    const cell = { ...binding, slot, id: ++this.serial, name, scope: scope.label, depth: scope.depth }
    scope.bindings.set(name, slot)
    this.slots.push(cell)
    this.trace?.write(cell)
  }

  unwind(scopes, keep) {
    while (scopes.length > keep) {
      const count = scopes.pop().bindings.size
      for (let i = 0; i < count; i++) {
        const cell = this.slots.pop()
        this.trace?.release(cell)
      }
    }
  }
}

const maxChanges = 12000
const maxCharacters = 1048576
const maxLinks = 32768
const maxVisits = 1048576
const reference = value => value !== null && typeof value === 'object'
const suffix = key => typeof key === 'number' ? '[' + key + ']' : '.' + key
const fieldValue = value => value === undefined ? null : display(value)

class LineTrace {
  constructor(emit, stop) {
    this.emit = emit
    this.stop = stop
    this.current = null
    this.last = null
    this.pending = []
    this.printed = 0
    this.count = 0
    this.characters = 0
    this.truncated = false
    this.references = new WeakMap()
    this.refSerial = 0
    this.watchers = new WeakMap()
    this.shown = new Map()
    this.links = 0
    this.visits = 0
  }

  begin(at, scope, force = false) {
    if (this.current && (force || at.line !== this.current.line || scope.depth !== this.current.depth)) {
      if (!this.flush()) return
    }
    if (!this.current) {
      const { line, column } = at
      this.current = { line, column, scope: scope.label, depth: scope.depth, changes: [], reads: new Set() }
    }
    this.attachReleases()
  }

  attachReleases() {
    if (this.pending.length) {
      this.current.changes.push(...this.pending)
      this.pending.length = 0
    }
  }

  read(slot) {
    this.current?.reads.add(slot)
  }

  // 현재 줄의 마지막 연산을 이미 계산한 값으로 설명한다. 센서와 함수를 다시 호출하지 않는다.
  calculate(op, result, left, right = undefined) {
    if (!this.current || this.truncated) return
    const format = v => reference(v) ? '#' + this.ref(v) : display(v, 24)
    const expression = right === undefined
      ? op + '(' + format(left) + ')'
      : format(left) + ' ' + op + ' ' + format(right)
    this.current.calculation = expression + ' → ' + format(result)
    this.characters += this.current.calculation.length
    if (this.characters > maxCharacters) this.truncated = true
  }

  condition(value, remaining = undefined) {
    if (!this.current) return
    this.current.condition = value
    if (remaining !== undefined) this.current.remaining = remaining
  }

  ref(value) {
    if (!reference(value)) return null
    if (!this.references.has(value)) this.references.set(value, ++this.refSerial)
    return this.references.get(value)
  }

  detach(cell) {
    const old = this.shown.get(cell.slot)
    if (old) {
      for (const object of old.links) this.watchers.get(object).delete(cell)
      this.links -= old.links.size
      this.shown.delete(cell.slot)
    }
    return old
  }

  // 참조가 바뀐 칸만 다시 연결한다. 화면에서 생략된 배열 뒷부분의 필드도
  // 추적하되, 순환 경로는 한 번만 방문하고 같은 대상까지는 짧은 경로를 쓴다.
  observe(cell) {
    const links = new Set()
    if (!reference(cell.value)) return links
    const queue = [[cell.value, '']]
    links.add(cell.value)
    for (const [object, path] of queue) {
      if (this.links >= maxLinks) {
        this.truncated = true
        return links
      }
      if (!this.watchers.has(object)) this.watchers.set(object, new Map())
      this.watchers.get(object).set(cell, path)
      this.links++
      const array = Array.isArray(object)
      for (const [key, item] of array ? object.entries() : object.fields) {
        if (++this.visits > maxVisits) {
          this.truncated = true
          return links
        }
        const child = array ? item : item.value
        if (!reference(child) || links.has(child)) continue
        links.add(child)
        const next = path + suffix(key)
        queue.push([child, next.length > 160 ? '…' + next.slice(-159) : next])
      }
    }
    return links
  }

  // 쓰기 직후에 영향을 받는 칸만 기록한다. 이전 값은 직전 쓰기 때 보존했다.
  write(cell, edit = null, relink = true) {
    if (this.truncated) return
    const old = relink ? this.detach(cell) : this.shown.get(cell.slot)
    const links = relink ? this.observe(cell) : old.links
    if (this.truncated) return
    const next = { value: display(cell.value), ref: this.ref(cell.value), links }
    this.shown.set(cell.slot, next)
    this.change(cell, old, next, edit)
  }

  beforeMutation(object, key, previous = undefined) {
    const cells = this.watchers.get(object)
    if (!cells?.size || this.truncated) return null
    return { cells, key: suffix(key), from: fieldValue(previous), relink: reference(previous) }
  }

  mutate(edit, value = undefined) {
    if (!edit) return
    const to = fieldValue(value)
    // write 갱신 중 같은 객체의 구독 목록이 달라질 수 있다.
    for (const [cell, prefix] of [...edit.cells]) {
      this.write(cell, { path: prefix + edit.key, from: edit.from, to }, edit.relink || reference(value))
      if (this.truncated) break
    }
  }

  release(cell) {
    if (!this.truncated) this.change(cell, this.detach(cell), null)
  }

  change(cell, old, next, edit = null) {
    const { slot, id, name, type, constant, scope, depth } = cell
    const before = old?.value ?? null, value = next?.value ?? null
    this.characters += name.length + type.length + scope.length + (before?.length || 0) + (value?.length || 0)
    if (edit) this.characters += edit.path.length + (edit.from?.length || 0) + (edit.to?.length || 0)
    if (++this.count > maxChanges || this.characters > maxCharacters) {
      this.truncated = true
      return
    }
    const change = Object.freeze({
      slot, id, name, type, constant, scope, depth, before, value,
      beforeRef: old?.ref ?? null, ref: next?.ref ?? null, ...edit,
    })
    // 방금 쓴 지역 변수는 이번 줄에서 보여 주고 다음 실행 줄에 반납을 표시한다.
    if (next) this.current.changes.push(change)
    else this.pending.push(change)
  }

  flush(action = '') {
    const current = this.current
    if (!current) return true
    const { line, column, scope, depth } = current
    this.last = { line, column, scope, depth }
    this.current = null
    current.reads = Object.freeze([...current.reads])
    Object.freeze(current.changes)
    current.printed = this.printed
    if (action) current.action = action
    if (this.truncated) current.truncated = true
    if (this.emit(Object.freeze(current)) === false || this.truncated) {
      this.stop()
      return false
    }
    return true
  }

  finish(error = null) {
    if (!this.current && !this.pending.length && !this.truncated && !error) return
    if (error && this.current && this.current.line !== error.line && !this.flush()) return
    if (!this.current) {
      this.current = { ...this.last, changes: [], reads: new Set() }
      if (!error) this.current.cleanup = true
    }
    this.attachReleases()
    if (error) {
      this.current.line = error.line
      this.current.column = error.column
      this.current.error = error.message
    }
    this.flush()
  }
}

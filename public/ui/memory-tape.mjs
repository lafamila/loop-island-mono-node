// Only the post-line deltas cross the worker boundary. Keep a link to the
// previous occupant for each write so a rewind also undoes slot reuse.
export class MemoryTape {
  constructor(events = [], limited = false) {
    this.position = 0
    this.limited = limited
    this.live = new Map()
    this.writes = new Map()
    this.byAction = new Map([[0, 0]])
    const previous = new Map()
    let action = 0
    this.events = events.map((event, index) => {
      const position = index + 1
      while (action < event.actionIndex) this.byAction.set(++action, position)
      const changes = event.changes.map((change) => {
        const { slot, id, value } = change
        const write = { ...change, position, line: event.line, previous: previous.get(slot) }
        if (!this.writes.has(id)) this.writes.set(id, [])
        this.writes.get(id).push(write)
        if (value === null) previous.delete(slot)
        else previous.set(slot, write)
        return write
      })
      return { ...event, changes }
    })
  }

  get length() {
    return this.events.length
  }
  get event() {
    return this.events[this.position - 1]
  }
  get actionIndex() {
    return this.event?.actionIndex ?? 0
  }
  get ended() {
    return this.position === this.length
  }
  get variables() {
    // The memory view keeps callers on the stack. Only the current
    // function and the global scope are visible to its variable lookup.
    const visible = new Map()
    const depth = this.event?.depth ?? 0
    for (const cell of [...this.live.values()].reverse()) {
      if (cell.scope !== '전역' && (cell.depth ?? 0) !== depth) continue
      if (!visible.has(cell.name)) visible.set(cell.name, cell.value)
      if (visible.size === 12) break
    }
    return Object.fromEntries(visible)
  }

  history(id) {
    return (this.writes.get(id) ?? []).filter((change) => change.position <= this.position)
  }
  positionForAction(action) {
    return this.byAction.get(action) ?? this.length
  }
  seek(target) {
    const end = Math.max(0, Math.min(this.length, Math.trunc(target)))
    while (this.position < end) {
      for (const change of this.events[this.position++].changes) {
        if (change.value === null) this.live.delete(change.slot)
        else this.live.set(change.slot, change)
      }
    }
    while (this.position > end) {
      const changes = this.events[--this.position].changes
      for (let i = changes.length - 1; i >= 0; i--) {
        const { slot, previous } = changes[i]
        if (previous) this.live.set(slot, previous)
        else this.live.delete(slot)
      }
    }
    return this.event
  }
}

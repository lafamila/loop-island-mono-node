import { MAX_SOURCE, apply, compose, difference, shiftCursor, transform, validOperation } from './operations.mjs'

// The browser owns the textarea until compositionend. Rebase each IME edit
// onto the changes the other player made while the DOM could not be replaced.
export class ComposingInput {
  constructor(text) {
    this.local = this.shared = text
    this.deferred = difference(text, text)
  }

  receive(text, edits = []) {
    if (text === this.shared) return
    // A single prefix/suffix diff could replace the whole composition if
    // the peer edited both before and after it between two polls.
    for (const op of edits.length ? edits : [difference(this.shared, text)]) {
      this.deferred = compose(this.deferred, op)
    }
    this.shared = text
  }

  edit(text, start, end) {
    const change = difference(this.local, text, start === end ? start : undefined)
    this.deferred = transform(this.deferred, change)[0]
    this.local = text
    this.shared = apply(text, this.deferred)
    const cursor = shiftCursor({ start, end }, this.deferred)
    return { text: this.shared, start: cursor.start, end: cursor.end }
  }

  peer(cursor) {
    return cursor && this.local !== this.shared
      ? shiftCursor(cursor, difference(this.shared, this.local))
      : cursor
  }
}

// 한 파일당 서버가 확인한 원문, 전송 중인 편집 하나와 다음에 보낼 누적 편집 하나.
export class SharedDocument {
  constructor(source, revision = 0) {
    this.source = source
    this.revision = revision
    this.sent = null
    this.buffer = null
  }

  get pending() { return this.sent !== null || this.buffer !== null }

  get text() {
    const first = this.sent ? apply(this.source, this.sent.op) : this.source
    return this.buffer ? apply(first, this.buffer) : first
  }

  localCursor(cursor) {
    if (this.sent) cursor = shiftCursor(cursor, this.sent.op)
    if (this.buffer) cursor = shiftCursor(cursor, this.buffer)
    return cursor
  }

  write(next, caret) {
    const prev = this.text
    if (prev === next) return
    const op = difference(prev, next, caret)
    this.buffer = this.buffer ? compose(this.buffer, op) : op
  }

  send() {
    if (!this.sent && this.buffer) {
      const id = crypto.getRandomValues(new Uint32Array(3)).join('-')
      this.sent = { id: 'doc-' + id, op: this.buffer }
      this.buffer = null
    }
    return { revision: this.revision, ...this.sent }
  }

  receive(source, revision, changes, slot, cursor, remoteEdits = null) {
    const updates = changes?.filter(item => item.revision > this.revision)
    if (revision === this.revision && source === this.source) return cursor
    if (updates?.[0]?.revision !== this.revision + 1) {
      if (this.pending && this.text !== source) throw new Error('편집 기록이 만료됐어요.')
      const patch = difference(this.text, source)
      if (cursor) cursor = shiftCursor(cursor, patch)
      remoteEdits?.push(patch)
      Object.assign(this, new SharedDocument(source, revision))
      return cursor
    }
    for (const entry of updates) {
      let remote = entry.op
      if (entry.slot === slot && entry.id === this.sent?.id) {
        if (apply(this.source, this.sent.op) !== apply(this.source, remote)) throw new Error('변경이 엇갈렸어요.')
        this.sent = null
      } else {
        if (this.sent) [remote, this.sent.op] = transform(remote, this.sent.op)
        if (this.buffer) [remote, this.buffer] = transform(remote, this.buffer)
        if (cursor) cursor = shiftCursor(cursor, remote)
        remoteEdits?.push(remote)
      }
      this.source = apply(this.source, entry.op)
      this.revision = entry.revision
    }
    if (this.source !== source || this.revision !== revision) throw new Error('원문을 다시 불러와야 해요.')
    if (this.text.length > MAX_SOURCE) throw new Error('합친 파일이 최대 길이를 넘었어요.')
    return cursor
  }

  static restore(data) {
    const doc = new SharedDocument(data.source, data.revision)
    if (data.sent && validOperation(data.sent.op, doc.source.length)) doc.sent = data.sent
    if (data.buffer && validOperation(data.buffer, doc.text.length)) doc.buffer = data.buffer
    return doc
  }
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_SOURCE, apply, compose, difference, shift, shiftCursor, transform, validOperation } from '../public/net/operations.mjs'
import { ComposingInput, SharedDocument } from '../public/net/document.mjs'

test('updating a Korean syllable cannot erase a second writer while the IME owns the textarea', () => {
  const input = new ComposingInput('둘\n\n셋')
  assert.equal(input.edit('둘\nㄱ\n셋', 3, 3).text, '둘\nㄱ\n셋')
  input.receive('둘\nㄱ\n셋!')
  input.receive('A둘\nㄱ\n셋!')
  const next = input.edit('둘\n가\n셋', 3, 3)
  assert.deepEqual(next, { text: 'A둘\n가\n셋!', start: 4, end: 4 })
  input.receive(next.text)
  input.receive('A둘\n가B\n셋!')
  assert.deepEqual(input.edit('둘\n강\n셋', 3, 3), { text: 'A둘\n강B\n셋!', start: 4, end: 4 })
})

test('cancelled IME composition removes only the provisional character', () => {
  const input = new ComposingInput('ab')
  input.edit('aㄲb', 2, 2)
  input.receive('aㄲbx')
  assert.deepEqual(input.edit('ab', 1, 1), { text: 'abx', start: 1, end: 1 })
})

test('one server reply with edits on both sides of a pending syllable preserves the middle', () => {
  const input = new ComposingInput('AB')
  const doc = new SharedDocument('AB')
  doc.write(input.edit('AㅎB', 2, 2).text, 2)
  const mine = doc.send()
  const edits = []
  const changes = [
    { ...mine, slot: 0, revision: 1 },
    { slot: 1, revision: 2, op: ['X', 3] },
    { slot: 1, revision: 3, op: [4, 'Y'] },
  ]
  doc.receive('XAㅎBY', 3, changes, 0, null, edits)
  assert.deepEqual(edits, [['X', 3], [4, 'Y']])
  input.receive(doc.text, edits)
  assert.deepEqual(input.edit('A한B', 2, 2), { text: 'XA한BY', start: 3, end: 3 })
})

test('a remote insertion keeps the stationary caret and excludes new text from an adjacent selection', () => {
  const caret = { file: 0, start: 3, end: 3 }
  const insertion = [3, '글자', 2]
  assert.deepEqual(shiftCursor(caret, insertion), caret)
  assert.deepEqual(shiftCursor(caret, insertion, true), { file: 0, start: 5, end: 5 })
  assert.deepEqual(shiftCursor({ file: 1, start: 1, end: 3 }, insertion), { file: 1, start: 1, end: 3 })
  assert.deepEqual(shiftCursor({ file: 1, start: 3, end: 4 }, insertion), { file: 1, start: 5, end: 6 })
})

test('a caret hint places identical characters at the edited offset without expanding unrelated changes', () => {
  assert.deepEqual(difference('aaaa', 'aaaaa', 2), [1, 'a', 3])
  assert.deepEqual(difference('aaaa', 'aaa', 1), [1, -1, 2])
  assert.deepEqual(difference('text', 'xtext', 5), ['x', 4])
})

test('simultaneous typing at one caret keeps both full insertions in server order', () => {
  const base = 'step()'
  const a = difference(base, 'left()\nstep()')
  const b = difference(base, 'right()\nstep()')
  const [a2, b2] = transform(a, b)
  const expected = 'left()\nright()\nstep()'
  assert.equal(apply(apply(base, a), b2), expected)
  assert.equal(apply(apply(base, b), a2), expected)
  assert.equal(shift(0, a), 7)
  assert.equal(shift(12, a2), 19)
})

test('concurrent replace and delete preserve inserted text and rebase selections', () => {
  const base = 'abcde'
  const a = difference(base, 'a나리e'), b = difference(base, 'ab')
  const [a2, b2] = transform(a, b)
  assert.equal(apply('ab', a2), 'a나리')
  assert.equal(apply('a나리e', b2), 'a나리')
  assert.equal(shift(3, a), 3)
  assert.equal(shift(5, a), 4)
  assert.equal(shift(4, b), 2)
})

test('operation lengths, representation and output size are bounded', () => {
  assert.ok(validOperation([], 0))
  assert.ok(validOperation([1, '🌱', -1], 2))
  for (const op of [null, 0, [0], [1.01], [1, ''], [false], ['ok', []], [-2], [1, 'x'.repeat(MAX_SOURCE)]]) {
    assert.equal(validOperation(op, 1), false)
  }
  assert.throws(() => transform([1], [3]))
  assert.throws(() => compose([2], []))
})

test('seeded collaborative typing converges even across interrupted compound edits', () => {
  let seed = 17529
  const rand = n => {
    seed = seed * 16807 % 2147483647
    return seed % n
  }
  const change = text => {
    const a = rand(text.length + 1), b = a + rand(text.length + 1 - a)
    return text.slice(0, a) + ['x', '한', '글', '', '  ', '🌱\n', 'if (ok) {'][rand(7)] + text.slice(b)
  }
  function edits(text) {
    let op = difference(text, text)
    for (let i = 0; i < 4; i++) {
      const next = change(text)
      op = compose(op, difference(text, next))
      text = next
    }
    return { text, op }
  }
  for (let i = 0; i < 2500; i++) {
    const source = change('fn go() {\n  step()\n}')
    const a = edits(source), b = edits(source)
    assert.equal(apply(source, a.op), a.text)
    assert.equal(apply(source, b.op), b.text)
    const [x, y] = transform(a.op, b.op)
    assert.ok(validOperation(x, b.text.length))
    assert.ok(validOperation(y, a.text.length))
    assert.equal(apply(a.text, y), apply(b.text, x))
  }
})

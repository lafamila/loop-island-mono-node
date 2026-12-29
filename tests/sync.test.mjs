import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_SOURCE, apply, compose, difference, shift, transform, validOperation } from '../public/net/operations.mjs'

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

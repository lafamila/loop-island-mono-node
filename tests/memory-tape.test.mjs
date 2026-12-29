import test from 'node:test'
import assert from 'node:assert/strict'
import { MemoryTape } from '../public/ui/memory-tape.mjs'

const write = (slot, id, name, before, value) => ({
  slot,
  id,
  name,
  before,
  value,
  type: 'Number',
  scope: '전역',
  constant: false,
})
const line = (line, changes = [], actionIndex = 0, extra = {}) => ({
  line,
  changes,
  actionIndex,
  printed: 0,
  scope: '전역',
  depth: 0,
  ...extra,
})
const events = [
  line(1, [write(0, 1, 'n', null, '1')]),
  line(2, [write(1, 2, 'sum', null, '0')]),
  line(3, [write(1, 2, 'sum', '0', '1')], 0, { reads: [0, 1] }),
  line(4, [], 1),
  line(3, [write(1, 2, 'sum', '1', '2')], 1),
  line(5, [write(1, 2, 'sum', '2', null), write(1, 3, 'k', null, '9')], 1),
]
test('the tape starts empty and only exposes values that have already been assigned', () => {
  const t = new MemoryTape(events)
  assert.equal(t.position, 0)
  assert.equal(t.live.size, 0)
  t.seek(1)
  assert.equal(t.live.get(0).value, '1')
  assert.equal(t.live.has(1), false)
  t.seek(3)
  assert.equal(t.event.line, 3)
  assert.deepEqual(
    t.history(2).map((c) => c.value),
    ['0', '1'],
  )
  assert.equal(t.live.get(1).before, '0')
  t.seek(4)
  assert.equal(t.event.actionIndex, 1)
  assert.equal(t.live.get(1).value, '1')
  t.seek(5)
  assert.deepEqual(
    t.history(2).map((c) => c.value),
    ['0', '1', '2'],
  )
})
test('rewinding across released/reused slots restores the exact old allocation, not just its name', () => {
  const t = new MemoryTape(events)
  t.seek(6)
  assert.equal(t.live.get(1).id, 3)
  assert.deepEqual(
    t.history(3).map((c) => c.value),
    ['9'],
  )
  t.seek(5)
  assert.equal(t.live.get(1).name, 'sum')
  assert.equal(t.live.get(1).value, '2')
  assert.equal(t.history(3).length, 0)
  t.seek(0)
  assert.equal(t.live.size, 0)
  t.seek(200)
  assert.equal(t.position, 6)
  assert.equal(t.live.get(1).value, '9')
  t.seek(-1)
  assert.equal(t.position, 0)
})
test('multiple changes and shadowed locals remain distinct at each source position', () => {
  const t = new MemoryTape([
    line(1, [write(0, 1, 'i', null, '1')]),
    line(2, [{ ...write(1, 2, 'i', null, '2'), scope: 'walk' }]),
    line(3, [write(1, 2, 'i', '2', '3'), write(1, 2, 'i', '3', '4')]),
    line(4, [write(1, 2, 'i', '4', null)]),
  ])
  t.seek(3)
  assert.equal(t.live.size, 2)
  assert.equal(t.variables.i, '4')
  assert.deepEqual(
    t.history(2).map((c) => c.line),
    [2, 3, 3],
  )
  t.seek(4)
  assert.equal(t.variables.i, '1')
  t.seek(2)
  assert.equal(t.live.get(1).scope, 'walk')
  assert.equal(t.variables.i, '2')
})
test('physical action lookup maps all the moves on one line to a single source position', () => {
  const t = new MemoryTape([line(1), line(2, [], 2), line(4, [], 2), line(5, [], 3), line(7, [], 3)])
  assert.deepEqual(
    [0, 1, 2, 3].map((n) => t.positionForAction(n)),
    [0, 2, 2, 4],
  )
})

test('a paused caller is visible in memory but cannot shadow a global in its callee’s watch list', () => {
  const t = new MemoryTape([
    line(1, [{ ...write(0, 1, 'n', null, '1'), depth: 0 }]),
    line(5, [{ ...write(1, 2, 'n', null, '2'), depth: 1, scope: 'call' }], 0, { depth: 1, scope: 'call' }),
    line(3, [], 0, { depth: 2, scope: 'look', reads: [0] }),
  ])
  t.seek(2)
  assert.equal(t.variables.n, '2')
  t.seek(3)
  assert.equal(t.live.size, 2)
  assert.equal(t.variables.n, '1')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openProgress, validProgress } from '../server/progress.mjs'
import { missions } from '../public/game/duo-missions.mjs'

const sample = { current: 1, drafts: { 1: 'step()' }, best: { 1: 4 }, badges: { 1: 3 }, hints: { 2: 1 }, hat: '', duo: [1] }

test('account progress excludes local preferences and enforces the campaign bounds', () => {
  assert.ok(validProgress(sample))
  assert.ok(validProgress({ ...sample, duo: missions.map(m => m.id) }))
  assert.ok(validProgress({ ...sample, duo: [8, 1, 4] }))
  assert.ok(validProgress({ ...sample, current: 24, drafts: { 17: '가'.repeat(24000) }, hat: 'crown' }))
  for (const extra of [
    { current: 0 }, { current: 25 }, { settings: {} }, { name: 'nickname' }, { duo: [2, 2] },
    { duo: [missions.length + 1] }, { duo: [0] }, { duo: ['1'] },
    { best: { 25: 1 } }, { best: { 1: 129 } }, { hints: [] }, { hat: 'other' }, { badges: { 1: -1 } },
    { drafts: { 1: '가'.repeat(24001) } }, { drafts: { '02': 'bad' } }, { drafts: { 1: {} } },
    { drafts: JSON.parse('{"__proto__":"bad"}') },
  ]) assert.equal(validProgress({ ...sample, ...extra }), false)
  for (const value of [null, [], {}, true]) assert.equal(validProgress(value), false)
})

test('save revisions persist across restart and separate identities, even across issuers', t => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-island-progress-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const a = openProgress(dir, 'https://auth.example')
  const b = openProgress(dir, 'https://auth.example')
  try {
    assert.deepEqual(a.read('one'), { revision: 0, progress: null })
    assert.ok(a.write('one', 0, sample))
    assert.equal(b.write('one', 0, { ...sample, current: 3 }), false)
    assert.deepEqual(b.read('one'), { revision: 1, progress: sample })
    assert.equal(b.write('one', 5, sample), false)
    assert.equal(a.write('two', 1, sample), false)
    assert.deepEqual(a.read('two'), { revision: 0, progress: null })
    assert.ok(b.write('one', 1, { ...sample, current: 4 }))
  } finally { a.close(); b.close() }
  const restored = openProgress(dir, 'https://auth.example')
  const other = openProgress(dir, 'https://provider.example')
  try {
    assert.deepEqual(restored.read('one'), { revision: 2, progress: { ...sample, current: 4 } })
    assert.deepEqual(other.read('one'), { revision: 0, progress: null })
  } finally { restored.close(); other.close() }
})

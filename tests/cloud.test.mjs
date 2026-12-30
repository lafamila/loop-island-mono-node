import assert from 'node:assert/strict'
import test from 'node:test'
import { clearedMissions, emptyProgress, mergeProgress, makeCloud, progress } from '../public/ui/progress.mjs'
import { missions } from '../public/game/duo-missions.mjs'
import { compile, run } from '../public/seed/index.mjs'
import { lessons } from '../public/ui/lessons.mjs'

test('all eleven handbook experiments compile independently of an island', () => {
  assert.equal(lessons.length, 11)
  for (const chapter of lessons) {
    const result = run(compile(chapter.code))
    assert.ok(result.output.length > 0, chapter.id)
    if (chapter.id === 'inherit') {
      assert.ok(result.features.includes('override'))
      assert.deepEqual(result.output, ['걷기', '비행'])
    }
    if (chapter.id === 'overload') assert.ok(result.features.includes('overload'))
  }
})

test('merge independent code edits while keeping best records and both sets of medals', () => {
  const base = emptyProgress()
  const a = {
    ...emptyProgress(),
    drafts: { 1: 'step()' },
    best: { 1: 4 },
    badges: { 1: 3 },
    duo: [4],
    current: 2,
  }
  const b = {
    ...emptyProgress(),
    drafts: { 2: 'right()' },
    best: { 1: 6 },
    badges: { 1: 2, 2: 3 },
    duo: [1, 3],
  }
  const { merged, conflicts } = mergeProgress(base, a, b)
  assert.deepEqual(conflicts, [])
  assert.deepEqual(merged.drafts, { 1: 'step()', 2: 'right()' })
  assert.deepEqual(merged.best, { 1: 4 })
  assert.deepEqual(merged.badges, { 1: 3, 2: 3 })
  assert.equal(merged.current, 2)
  assert.deepEqual(new Set(merged.duo), new Set([1, 3, 4]))
  assert.equal(b.best[1], 6)
  assert.equal('settings' in progress({ ...a, settings: { muted: true } }), false)
})

function reply(status, body) {
  return { ok: status < 300, status, json: async () => body }
}
function account() {
  return { account: { id: 'account-A' }, progress: emptyProgress(), revision: 0 }
}

test('old guest saves keep unique clears, including the newest mission and records from a second tab', () => {
  const last = missions.at(-1).id
  assert.deepEqual(clearedMissions([3, 1, 3, '2', 0, -1, last + 1], [last, 1]), [3, 1, last])
  for (const bad of [null, '1', {}, undefined]) assert.deepEqual(clearedMissions(bad), [])
})

test('different pairs solving missions for the same signed-in player merge both sets of clears', async () => {
  const player = emptyProgress()
  const last = missions.at(-1).id
  const writes = []
  const cloud = makeCloud(account(), player, async (_, init) => {
    writes.push(JSON.parse(init.body))
    if (writes.length === 1) return reply(409, { revision: 1, progress: { ...emptyProgress(), duo: [1] } })
    return reply(200, { revision: 2 })
  }, () => {})
  player.duo.push(last)
  cloud.write()
  assert.equal(await cloud.flush(), true)
  assert.deepEqual(new Set(writes[1].progress.duo), new Set([1, last]))
  assert.equal(writes[1].accountId, 'account-A')
  assert.deepEqual(player.duo, writes[1].progress.duo)
})

test('account saving serializes changes received while the first write is in flight', async () => {
  const data = emptyProgress()
  const calls = []
  const gate = Promise.withResolvers()
  const store = makeCloud(
    account(),
    data,
    async (url, init) => {
      assert.equal(url, '/api/progress')
      const msg = JSON.parse(init.body)
      calls.push(msg)
      if (calls.length === 1) await gate.promise
      return reply(200, { revision: calls.length })
    },
    () => {},
  )
  data.drafts[1] = 'one'
  store.write()
  const p = store.flush()
  data.drafts[1] = 'two'
  store.write()
  gate.resolve()
  assert.equal(await p, true)
  assert.deepEqual(
    calls.map((v) => [v.accountId, v.revision, v.progress.drafts[1]]),
    [
      ['account-A', 0, 'one'],
      ['account-A', 1, 'two'],
    ],
  )
  assert.equal(store.status().dirty, false)
  await store.flush()
})

test('concurrent edits to the same level require a visible selection before retry', async () => {
  for (const mine of [true, false]) {
    const data = emptyProgress(),
      other = emptyProgress()
    other.drafts[1] = 'server'
    const calls = []
    const store = makeCloud(
      account(),
      data,
      async (_, init) => {
        calls.push(JSON.parse(init.body))
        if (calls.length === 1) return reply(409, { revision: 3, progress: other })
        return reply(200, { revision: 4 })
      },
      () => {},
    )
    data.drafts[1] = 'my draft'
    store.write()
    assert.equal(await store.flush(), false)
    assert.deepEqual(store.status().conflict.conflicts, [1])
    assert.equal(data.drafts[1], 'my draft')
    assert.equal(await store.flush(), false)
    await store.resolve(mine)
    assert.equal(data.drafts[1], mine ? 'my draft' : 'server')
    assert.equal(calls.length, mine ? 2 : 1)
    if (mine) assert.equal(calls[1].revision, 3)
    assert.equal(store.status().dirty, false)
  }
})

test('failed account saves keep a local unsent draft and never change the requested owner', async () => {
  const data = emptyProgress()
  let calls = 0
  const store = makeCloud(
    account(),
    data,
    async (_, init) => {
      const { accountId } = JSON.parse(init.body)
      assert.equal(accountId, 'account-A')
      calls++
      return calls === 1 ? reply(403, { error: '계정이 변경됐어요.' }) : reply(200, { revision: 1 })
    },
    () => {},
  )
  data.drafts[1] = 'keep me'
  store.write()
  assert.equal(await store.flush(), false)
  assert.match(store.status().failure, /계정/)
  assert.equal(data.drafts[1], 'keep me')
  assert.equal(await store.flush(), true)
  assert.equal(store.status().failure, '')
})

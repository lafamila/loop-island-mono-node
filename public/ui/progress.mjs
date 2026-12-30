import { missions } from '../game/duo-missions.mjs'

export function clearedMissions(...lists) {
  const valid = lists.filter(Array.isArray).flat().filter(id => Number.isInteger(id) && id >= 1 && id <= missions.length)
  return [...new Set(valid)]
}

// Never put account drafts in the guest storage area. A full snapshot has a
// server revision and an owner, so switching accounts cannot redirect a save.
export function progress(data) {
  const { current, drafts, best, badges, hints, hat, duo } = data
  return { current, drafts, best, badges, hints, hat, duo }
}

export function emptyProgress() {
  return { current: 1, drafts: {}, best: {}, badges: {}, hints: {}, hat: '', duo: [] }
}

// Three-way merge for a second tab. A same-stage edit on both sides is always
// resolved explicitly, even if the late request started before the overwrite.
export function mergeProgress(base, mine, other) {
  const merged = structuredClone(other)
  const conflicts = []
  for (const key of ['current', 'hat']) if (base[key] !== mine[key]) merged[key] = mine[key]
  for (const key of ['badges', 'hints', 'best']) {
    for (const [id, n] of Object.entries(mine[key])) {
      const old = merged[key][id] ?? n
      merged[key][id] = key === 'best' ? Math.min(n, old) : Math.max(n, old)
    }
  }
  merged.duo = clearedMissions(mine.duo, other.duo)
  for (const [id, value] of Object.entries(mine.drafts)) {
    if (value === base.drafts[id]) continue
    const remote = other.drafts[id]
    if (remote !== base.drafts[id] && remote !== value) conflicts.push(Number(id))
    merged.drafts[id] = value
  }
  return { merged, conflicts }
}

export function makeCloud(remote, data, request, notify) {
  const user = remote.account.id
  let base = structuredClone(remote.progress ?? emptyProgress())
  let revision = remote.revision
  let timer,
    pending,
    dirty = false,
    conflict = null,
    failure = ''
  function status() {
    return { dirty, sending: !!pending, conflict, failure, revision }
  }
  async function sync(keepalive = false) {
    while (dirty && !conflict) {
      const copy = structuredClone(progress(data))
      if (JSON.stringify(copy) === JSON.stringify(base)) {
        dirty = false
        break
      }
      const response = await request('/api/progress', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: user, revision, progress: copy }),
        keepalive,
        signal: AbortSignal.timeout(12000),
      })
      const saved = await response.json()
      if (response.status === 409 && saved.progress) {
        const mine = structuredClone(progress(data))
        const { merged, conflicts } = mergeProgress(base, mine, saved.progress)
        if (conflicts.length || mine.drafts[mine.current] !== merged.drafts[mine.current]) {
          conflict = {
            revision: saved.revision,
            other: saved.progress,
            conflicts: conflicts.length ? conflicts : [mine.current],
          }
          break
        }
        revision = saved.revision
        base = saved.progress
        Object.assign(data, merged, { current: mine.current })
        continue
      }
      if (!response.ok) throw Error(saved.error || '계정이 바뀌었거나 로그인 시간이 지났어요.')
      revision = saved.revision
      base = copy
      dirty = JSON.stringify(progress(data)) !== JSON.stringify(copy)
    }
  }
  async function flush(keepalive = false) {
    clearTimeout(timer)
    if (pending) {
      await pending
      return !dirty
    }
    if (!dirty || conflict) return !dirty
    failure = ''
    pending = sync(keepalive)
      .catch((error) => {
        failure =
          error.message.includes('계정') || error.message.includes('로그인')
            ? error.message
            : '계정 저장에 실패했어요. 연결을 확인해 주세요.'
      })
      .finally(() => {
        pending = null
        notify(status())
      })
    notify(status())
    await pending
    return !dirty
  }
  function write() {
    dirty = true
    clearTimeout(timer)
    timer = setTimeout(() => flush(), 360)
    notify(status())
  }
  async function resolve(useMine) {
    if (!conflict) return
    const { merged } = mergeProgress(base, progress(data), conflict.other)
    if (!useMine)
      for (const id of conflict.conflicts) {
        if (Object.hasOwn(conflict.other.drafts, id)) merged.drafts[id] = conflict.other.drafts[id]
        else delete merged.drafts[id]
      }
    revision = conflict.revision
    base = conflict.other
    conflict = null
    Object.assign(data, merged)
    await flush()
  }
  return { write, flush, status, resolve }
}

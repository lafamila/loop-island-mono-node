import { clearedMissions, makeCloud, emptyProgress } from './progress.mjs'
const key = 'loopisland.v1'
export async function openSave() {
  let remote
  try {
    const r = await fetch('/api/account', { cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw Error()
    remote = await r.json()
  } catch {
    remote = { configured: false, account: null, error: '계정 연결이 끊겨 손님으로 시작해요.' }
  }
  let raw
  try {
    raw = JSON.parse(localStorage.getItem(key))
  } catch {}
  const data = {
    current: 1,
    drafts: {},
    best: {},
    badges: {},
    hints: {},
    name: '',
    hat: '',
    duo: [],
    settings: {
      muted: false,
      music: true,
      effects: true,
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      font: 16,
      speed: 1,
    },
  }
  if (raw && typeof raw === 'object') {
    if (Number.isInteger(raw.current) && raw.current > 0 && raw.current <= 24) data.current = raw.current
    if (typeof raw.name === 'string') data.name = raw.name.slice(0, 12)
    if (['sailor', 'forest', 'crown'].includes(raw.hat)) data.hat = raw.hat
    data.duo = clearedMissions(raw.duo)
    for (const k of ['drafts', 'best', 'badges', 'hints']) {
      if (!raw[k] || typeof raw[k] !== 'object') continue
      for (let i = 1; i <= 24; i++) {
        const value = raw[k][i]
        if (
          k === 'drafts'
            ? typeof value === 'string' && value.length <= 24000
            : Number.isInteger(value) && value >= 0 && value <= 128
        )
          data[k][i] = value
      }
    }
    for (const k of ['muted', 'music', 'effects', 'reduced']) {
      if (typeof raw.settings?.[k] === 'boolean') data.settings[k] = raw.settings[k]
    }
    if ([14, 16, 18, 20].includes(raw.settings?.font)) data.settings.font = raw.settings.font
    if ([0.5, 1, 2, 4].includes(raw.settings?.speed)) data.settings.speed = raw.settings.speed
  }
  const listeners = new Set()
  const notify = () => {
    for (const fn of listeners) fn()
  }
  const guest = { ...data }
  if (remote.account) {
    Object.assign(data, remote.progress ?? emptyProgress())
    data.name = remote.account.name.slice(0, 12)
  }
  const cloud = remote.account ? makeCloud(remote, data, fetch.bind(window), notify) : null
  // Two tabs can explore different rooms. Only the guest snapshot is shared locally.
  const local = cloud ? guest : data
  window.addEventListener('storage', event => {
    if (event.key !== key || !event.newValue) return
    let latest
    try { latest = JSON.parse(event.newValue) } catch { return }
    const union = clearedMissions(local.duo, latest?.duo)
    if (union.length !== local.duo.length) {
      local.duo = union
      if (!cloud) notify()
    }
  })
  if (cloud) {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cloud.flush(true)
    })
    window.addEventListener('pagehide', () => cloud.flush(true))
    window.addEventListener('online', () => cloud.flush())
  }
  function write() {
    if (cloud) cloud.write()
    try {
      localStorage.setItem(key, JSON.stringify(local))
      return true
    } catch {
      return !!cloud
    }
  }
  return {
    data,
    remote,
    cloud,
    write,
    listen(fn) {
      listeners.add(fn)
    },
  }
}

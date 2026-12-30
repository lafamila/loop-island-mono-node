import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { missions } from '../public/game/duo-missions.mjs'

const object = value => !!value && typeof value === 'object' && !Array.isArray(value)
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max

export function validProgress(value) {
  if (!object(value) || Object.keys(value).length !== 7 || !integer(value.current, 1, 24)) return false
  if (!['', 'sailor', 'forest', 'crown'].includes(value.hat)) return false
  if (!Array.isArray(value.duo) || value.duo.length > missions.length || new Set(value.duo).size !== value.duo.length ||
    !value.duo.every(id => integer(id, 1, missions.length))) return false
  for (const key of ['drafts', 'best', 'badges', 'hints']) {
    if (!object(value[key])) return false
    for (const [id, item] of Object.entries(value[key])) {
      if (!integer(Number(id), 1, 24) || String(Number(id)) !== id) return false
      if (key === 'drafts' ? typeof item !== 'string' || item.length > 24000 : !integer(item, 0, 128)) return false
    }
  }
  return true
}

export function openProgress(dataDir, issuer) {
  // 손님 전용 서버는 디스크와 SQLite를 사용하지 않는다.
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dataDir, 'progress.sqlite'), { timeout: 3000 })
  db.exec(
    'PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;' +
    'CREATE TABLE IF NOT EXISTS saves (' +
    'issuer TEXT NOT NULL, subject TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL,' +
    'PRIMARY KEY(issuer,subject)) STRICT'
  )
  const find = db.prepare('SELECT revision, payload FROM saves WHERE issuer=? AND subject=?')
  const first = db.prepare('INSERT INTO saves(payload,issuer,subject,revision) VALUES(?,?,?,1) ON CONFLICT DO NOTHING')
  const update = db.prepare('UPDATE saves SET payload=?, revision=revision+1 WHERE issuer=? AND subject=? AND revision=?')
  return {
    read(subject) {
      const row = find.get(issuer, subject)
      return row ? { revision: row.revision, progress: JSON.parse(row.payload) } : { revision: 0, progress: null }
    },
    write(subject, revision, progress) {
      // 한 SQL 문에서 버전을 비교하고 업데이트해 탭 사이의 덮어쓰기를 막는다.
      const json = JSON.stringify(progress)
      const result = revision === 0 ? first.run(json, issuer, subject) : update.run(json, issuer, subject, revision)
      return result.changes === 1
    },
    close() { db.close() },
  }
}

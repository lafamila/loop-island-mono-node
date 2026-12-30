import { accessSync, constants, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readConfig } from './oidc-config.mjs'
import { openProgress } from './progress.mjs'

// 기존 서버가 실행 중이어도 실사용 progress.sqlite를 열지 않는다.
export function preflight(env) {
  const config = readConfig(env)
  if (!config.enabled || env.NODE_ENV !== 'production') throw new Error('Production OhAuth settings required')
  for (const asset of ['index.html', 'app.mjs', 'run-worker.mjs', 'models/island.bin']) {
    accessSync(new URL('../public/' + asset, import.meta.url), constants.R_OK)
  }

  const scratch = mkdtempSync(join(config.dataDir, '.preflight-'))
  try {
    const db = openProgress(scratch, config.issuer)
    try {
      if (!db.write('probe', 0, { current: 1 }) || db.read('probe').revision !== 1) {
        throw new Error('Could not persist a test save')
      }
    } finally {
      db.close()
    }
  } finally {
    rmSync(scratch, { recursive: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) preflight(process.env)

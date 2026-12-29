import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

let count = 0
for (const directory of ['public', 'server', 'tests', 'scripts']) {
  for (const name of readdirSync(directory, { recursive: true, encoding: 'utf8' })) {
    if (!/\.m?js$/.test(name)) continue
    const file = resolve(directory, name)
    const check = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' })
    assert.equal(check.status, 0, file)
    const source = readFileSync(file, 'utf8')
    assert(!/[ \t]+$/m.test(source), 'Trailing whitespace in ' + file)
    for (const [, ref] of source.matchAll(/^(?:import|export)\s+(?:[^'";]*?\sfrom\s+)?['"](\.[^'"]+)['"]/gm)) {
      assert(existsSync(resolve(dirname(file), ref)), file + ' cannot resolve ' + ref)
    }
    count++
  }
}
console.log('Checked', count, 'modules.')

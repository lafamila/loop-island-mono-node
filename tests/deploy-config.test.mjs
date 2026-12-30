import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { onboarding } from '../scripts/auth-onboarding.mjs'
import { createServer } from '../server/http.mjs'
import { readConfig } from '../server/oidc-config.mjs'
import { preflight } from '../server/preflight.mjs'

const file = name => fileURLToPath(new URL('../' + name, import.meta.url))
const template = readFileSync(file('docs/deploy/production.env.example'), 'utf8')
const secret = 'synthetic-setting-with-equals=='
const configured = template.replace('CLIENT_SECRET=', 'CLIENT_SECRET=' + secret)
const origin = 'https://code.lafamila.xyz'

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'island deployment '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('production, development and the OhAuth request describe the same client', () => {
  const prod = parseEnv(template)
  const local = parseEnv(readFileSync(file('.env.example'), 'utf8'))
  assert.deepEqual(Object.keys(prod).sort(), Object.keys(local).sort())
  assert.equal(prod.LOOP_ISLAND_OIDC_CLIENT_SECRET, '')
  assert.equal(local.LOOP_ISLAND_OIDC_CLIENT_SECRET, '')
  const request = JSON.parse(readFileSync(file('docs/deploy/loop-island-onboarding.json'), 'utf8'))
  assert.deepEqual(request, onboarding(origin))
  const config = readConfig(parseEnv(configured))
  assert.equal(config.publicOrigin, origin)
  assert.equal(config.redirectUri, request.oidcClients[0].redirectUris[0])
  assert.equal(config.issuer, 'https://auth.lafamila.xyz')
  assert.equal(config.jwks.href, config.issuer + '/oauth/jwks')
  assert.equal(config.tokenUrl, config.issuer + '/oauth/token')
  assert.equal(config.dataDir, '/app/.data')
  assert.equal(prod.HOST, '0.0.0.0')
  assert.equal(prod.PORT, '3056')
})

test('deployment plan validates the env file offline without evaluating it or exposing secrets', t => {
  const dir = temp(t)
  const envFile = join(dir, 'test.env')
  const script = file('scripts/deploy-loop-island-prod.sh')
  function plan(content, overrides = {}, arg = '--dry-run') {
    writeFileSync(envFile, content)
    const result = spawnSync('bash', [script, arg], {
      cwd: dir, encoding: 'utf8', timeout: 5000,
      env: { PATH: process.env.PATH, LOOP_ISLAND_ENV_FILE: envFile, ...overrides },
    })
    assert.ifError(result.error)
    const output = result.stdout + result.stderr
    assert(!output.includes(secret))
    return { status: result.status, output }
  }
  const ok = plan(configured.replaceAll('\n', '\r\n'))
  assert.equal(ok.status, 0, ok.output)
  assert.match(ok.output, /127\.0\.0\.1:3056:3056/)
  assert.match(ok.output, /loop-island-saves:\/app\/\.data/)
  assert.match(plan(configured, { LOOP_ISLAND_HOST_PORT: '4321' }).output, /127\.0\.0\.1:4321:3056/)
  for (const bad of [
    template, configured.replace(origin, origin + '/'), configured.replace('/auth/callback', '/wrong'),
    configured.replace('PORT=3056', 'PORT=3055'), configured.replace('DATA_DIR=/app/.data', 'DATA_DIR=.data'),
    configured.replace('=300\n', '=601\n'), configured.replace('=5000\n', '=0\n'),
    configured.replace('AUTH_SERVICE_KEY=loop-island', ''), configured.replace(secret, '"' + secret + '"'),
    configured + '\nPUBLIC_ORIGIN=' + origin, configured + '\nNODE_OPTIONS=--inspect',
    configured + '\ntouch unwanted',
  ]) assert.equal(plan(bad).status, 1)
  assert.equal(plan(configured, { LOOP_ISLAND_HOST_PORT: '65536' }).status, 1)
  assert.equal(plan(configured, { LOOP_ISLAND_READY_TIMEOUT: '0' }).status, 1)
  assert.equal(plan(configured, { LOOP_ISLAND_VOLUME: '../data' }).status, 1)
  assert.equal(plan(configured, { LOOP_ISLAND_DOCKER_NETWORK: 'host' }).status, 1)
  assert.equal(plan(configured, {}, '--unknown').status, 2)
  assert.deepEqual(readdirSync(dir), ['test.env'])
})

test('SQLite preflight leaves existing saves alone and requires production login', t => {
  const dir = temp(t)
  const sentinel = join(dir, 'progress.sqlite')
  writeFileSync(sentinel, 'untouched')
  const env = { ...parseEnv(configured), DATA_DIR: dir }
  preflight(env)
  assert.throws(() => preflight({ ...env, LOOP_ISLAND_OIDC_CLIENT_SECRET: '' }), /OhAuth/)
  assert.throws(() => preflight({ ...env, NODE_ENV: 'development' }), /OhAuth/)
  assert.deepEqual(readdirSync(dir), ['progress.sqlite'])
  assert.equal(readFileSync(sentinel, 'utf8'), 'untouched')
})

test('production Host reaches game and starts PKCE on a loopback server without contacting OhAuth', async t => {
  const env = { ...parseEnv(configured), DATA_DIR: temp(t) }
  const server = createServer(undefined, {}, env).listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const visit = path => new Promise((resolve, reject) => {
      get({ host: '127.0.0.1', port: server.address().port, path, headers: { Host: 'code.lafamila.xyz' } },
        async res => {
          let body = ''
          for await (const chunk of res) body += chunk
          resolve({ status: res.statusCode, headers: res.headers, body })
        }).on('error', reject)
    })
    assert.equal((await visit('/healthz')).body, '{"ok":true}')
    const account = JSON.parse((await visit('/api/account')).body)
    assert.equal(account.configured, true)
    assert.equal(account.loginUrl, origin + '/auth/login')
    const login = await visit('/auth/login')
    assert.equal(login.status, 303)
    assert.match(login.headers['set-cookie'][0], /^__Host-loopIsland=.*HttpOnly.*Secure/)
    const url = new URL(login.headers.location)
    assert.equal(url.origin + url.pathname, 'https://auth.lafamila.xyz/oauth/authorize')
    assert.equal(url.searchParams.get('client_id'), 'loop-island-web')
    assert.equal(url.searchParams.get('redirect_uri'), origin + '/auth/callback')
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
    assert(!url.href.includes(secret))
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
})

#!/usr/bin/env node
// 부모의 DB 주소, 로그인 정보, 서비스 시크릿, .env를 사용하지 않는 격리 실행기.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'
import { onboarding } from './auth-onboarding.mjs'

const play = process.argv.includes('--play')
const root = fileURLToPath(new URL('..', import.meta.url))
const auth = fileURLToPath(new URL('../../auth-api-nest/', import.meta.url))
if (!existsSync(join(auth, 'node_modules/pg')) || !existsSync(join(auth, 'dist/app.module.js'))) {
  throw new Error('격리 체험에는 ../auth-api-nest의 설치된 패키지와 npm run build 결과가 필요해요.')
}
const fromAuth = createRequire(join(auth, 'package.json'))
const { Pool } = fromAuth('pg')
const { TotpService } = fromAuth('./dist/common/crypto/totp.service.js')
const host = '127.0.0.1'
const token = () => randomBytes(32).toString('base64url')
const secret = () => 'Demo-' + randomBytes(11).toString('base64url') + '!a7Z'
const login = label => label + '-' + randomBytes(4).toString('hex')
const children = []
const fixture = await mkdtemp(join(tmpdir(), 'loop-island-auth-'))
const shutdown = new AbortController()
const { signal } = shutdown
let pool, authBase, gameBase

// A terminal can notify the whole process group while npm forwards a second
// interrupt. Keep handlers installed until teardown has removed the fixture.
for (const event of ['SIGINT', 'SIGTERM', 'SIGHUP', 'disconnect']) {
  process.on(event, () => shutdown.abort())
}

function env(overrides) {
  return { PATH: process.env.PATH, TMPDIR: fixture, LANG: 'C', TZ: 'Asia/Seoul', ...overrides }
}

async function ports() {
  const servers = Array.from({ length: 3 }, () => createServer())
  try {
    return await Promise.all(servers.map(server => new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, host, () => resolve(server.address().port))
    })))
  } finally {
    for (const server of servers) if (server.listening) server.close()
  }
}

function launch(name, cmd, args, options) {
  signal.throwIfAborted()
  const proc = spawn(cmd, args, {
    cwd: fixture, env: env(options), stdio: ['ignore', 'pipe', 'pipe'],
  })
  const job = { name, proc, logs: '', closed: false }
  children.push(job)
  // 테스트 모드 OhAuth는 SMTP로 보내는 대신 가입 코드를 로컬 로그에 남긴다.
  // 해당 프로세스의 출력만 짧게 메모리에 보관하고 외부에는 인쇄하지 않는다.
  for (const stream of [proc.stdout, proc.stderr]) {
    stream.setEncoding('utf8')
    stream.on('data', text => { job.logs = (job.logs + stripVTControlCharacters(text)).slice(-16000) })
  }
  proc.on('error', e => { job.failure = e })
  job.end = new Promise(resolve => proc.once('close', () => { job.closed = true; resolve() }))
  return job
}

async function cleanup() {
  if (pool) await pool.end().catch(() => {})
  for (const job of children.reverse()) {
    if (!job.closed) {
      job.proc.kill(job.name === 'postgres' ? 'SIGINT' : 'SIGTERM')
      await Promise.race([job.end, delay(4500, null, { ref: false })])
      if (!job.closed) {
        job.proc.kill('SIGKILL')
        await job.end
      }
    }
  }
  assert.ok(fixture.startsWith(join(tmpdir(), 'loop-island-auth-')))
  await rm(fixture, { recursive: true, force: true, maxRetries: 3 })
}

function assertAlive() {
  signal.throwIfAborted()
  for (const job of children) {
    if (job.failure) throw job.failure
    if (job.closed) throw new Error(job.name + ' 프로세스가 예기치 않게 종료됐어요.')
  }
}

async function poll(label, predicate) {
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    assertAlive()
    if (await predicate()) return
    await delay(100, undefined, { signal })
  }
  throw new Error(label + ' 응답 대기 시간이 초과됐어요.')
}

async function startProvider() {
  const [dbPort, authPort, gamePort] = await ports()
  authBase = 'http://' + host + ':' + authPort
  gameBase = 'http://' + host + ':' + gamePort
  const dbPath = join(fixture, 'pg')
  const dbPass = token()
  const passfile = join(fixture, 'pg-pass')
  await writeFile(passfile, dbPass + '\n', { mode: 0o600 })
  execFileSync('initdb', [
    '-D', dbPath, '--auth=scram-sha-256', '--username=loop_fixture',
    '--pwfile=' + passfile, '--no-locale', '--encoding=UTF8', '--no-sync',
  ], { cwd: fixture, stdio: 'ignore', timeout: 30000, env: env() })
  await unlink(passfile)
  launch('postgres', 'postgres', ['-D', dbPath, '-k', '', '-h', host, '-p', String(dbPort)])
  const database = 'postgres://loop_fixture:' + dbPass + '@' + host + ':' + dbPort + '/postgres'
  pool = new Pool({ connectionString: database, max: 1, connectionTimeoutMillis: 1500 })
  pool.on('error', () => {})
  await poll('임시 PostgreSQL', () => pool.query('SELECT 1').then(() => true, () => false))
  await symlink(join(auth, 'public'), join(fixture, 'public'), 'dir')
  const provider = launch('OhAuth', process.execPath, [join(root, 'scripts/auth-fixture-server.mjs')], {
    NODE_ENV: 'test', HOST: host, PORT: String(authPort), ISSUER_URL: authBase,
    DATABASE_URL: database, RUN_MIGRATIONS: 'false', COOKIE_SECRET: token(),
    ADMIN_OTP_ENCRYPTION_KEY: token(), SIGNUP_EMAIL_CODE_PEPPER: token(), CORS_ORIGINS: gameBase,
    SMTP_HOST: '', SMTP_USER: '', SMTP_PASSWORD: '',
  })
  await ready(authBase + '/.well-known/openid-configuration')
  const discovery = await request(authBase + '/.well-known/openid-configuration')
  assert.equal(discovery.data.issuer, authBase)
  assert.equal(discovery.data.jwks_uri, authBase + '/oauth/jwks')
  return provider
}

async function ready(url) {
  await poll(url, async () => {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(2000) }).catch(() => null)
    if (response) await response.body?.cancel()
    return response?.ok
  })
}

// 리다이렉트·쿠키를 자동으로 따라가지 않고 생성한 두 서버만 허용한다.
async function request(input, { jar, body, method, expected, origin } = {}) {
  assertAlive()
  const url = new URL(input)
  assert.ok([authBase, gameBase].includes(url.origin), '격리 환경 밖으로 요청할 수 없어요.')
  const headers = new Headers()
  if (origin) headers.set('Origin', origin)
  if (jar?.size) headers.set('Cookie', [...jar.entries()].map(([key, value]) => key + '=' + value).join('; '))
  if (body && !(body instanceof URLSearchParams)) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(body)
  }
  const response = await fetch(url, {
    method: method ?? (body ? 'POST' : 'GET'), redirect: 'manual', body, headers,
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  })
  const text = await response.text()
  if (!(expected ? expected.includes(response.status) : response.ok)) {
    throw new Error(url.pathname + ' 응답 ' + response.status)
  }
  for (const raw of response.headers.getSetCookie()) {
    const pair = raw.split(';', 1)[0]
    const split = pair.indexOf('=')
    const name = pair.slice(0, split), value = pair.slice(split + 1)
    if (value) jar?.set(name, value)
    else jar?.delete(name)
  }
  const data = response.headers.get('Content-Type')?.includes('json') ? JSON.parse(text) : text
  return { data, headers: response.headers, status: response.status }
}

async function register() {
  const jar = new Map()
  const email = login('admin') + '@fixture.invalid'
  const { data } = await request(authBase + '/api/admin/bootstrap/start', {
    body: { loginId: login('admin'), name: '테스트 관리자', email, password: secret() },
  })
  const otpCode = new TotpService().generateCode(data.otpSecret, Date.now())
  await request(authBase + '/api/admin/bootstrap/complete', {
    jar, body: { challengeId: data.challengeId, otpCode },
  })
  const spec = onboarding(gameBase)
  assert.equal(spec.serviceKey, 'loop-island')
  assert.equal(spec.category, 'game')
  assert.equal(spec.oidcClients.length, 1)
  assert.equal(spec.oidcClients[0].clientId, 'loop-island-web')
  assert.equal(spec.oidcClients[0].requirePkce, true)
  assert.ok(!spec.permissions.some(item => item.key === 'visitor'))
  const payload = { ...spec, requesterName: 'Loop Island fixture', requesterEmail: 'loop@fixture.invalid' }
  if (!play) payload.oidcClients[0].accessTokenTtlSeconds = 45
  const created = await request(authBase + '/api/service-onboarding-requests', { body: payload })
  const route = '/api/admin/service-onboarding-requests/' + created.data.request.id + '/approve'
  const approval = await request(authBase + route, { jar, body: {} })
  const client = approval.data.secrets.find(item => item.kind === 'oidc_client')
  assert.ok(client?.clientSecret, '임시 OIDC 클라이언트를 발급하지 못했어요.')
  return client.clientSecret
}

async function signUp(provider, label, name) {
  const loginId = login(label), password = secret(), email = loginId + '@fixture.invalid'
  await request(authBase + '/api/signup/start', { body: { email } })
  const prefix = 'Signup email verification code for ' + email + ': '
  await poll('임시 이메일', () => provider.logs.includes(prefix) && provider.logs.split(prefix).pop().length >= 6)
  const code = provider.logs.split(prefix).pop().slice(0, 6)
  const { data: policies } = await request(authBase + '/api/public/policies')
  const { data } = await request(authBase + '/api/signup/complete', {
    body: {
      loginId, name, email, code, password, termsAccepted: true, privacyAccepted: true,
      termsVersion: policies.termsVersion, privacyVersion: policies.privacyVersion, policyDigest: policies.policyDigest,
    },
  })
  return { loginId, name, password, id: data.account.id }
}

async function startGame(clientSecret) {
  launch('Loop Island', process.execPath, [join(root, 'server/index.mjs')], {
    NODE_ENV: 'test', HOST: host, PORT: new URL(gameBase).port, PUBLIC_ORIGIN: gameBase,
    AUTH_ISSUER_URL: authBase, AUTH_PUBLIC_BASE_URL: authBase, AUTH_API_BASE_URL: authBase,
    AUTH_JWKS_URL: authBase + '/oauth/jwks', AUTH_SERVICE_KEY: 'loop-island',
    LOOP_ISLAND_OIDC_CLIENT_ID: 'loop-island-web', LOOP_ISLAND_OIDC_CLIENT_SECRET: clientSecret,
    LOOP_ISLAND_OIDC_REDIRECT_URI: gameBase + '/auth/callback', DATA_DIR: join(fixture, 'progress'),
  })
  await ready(gameBase + '/healthz')
  const guest = await request(gameBase + '/api/account')
  assert.ok(guest.data.configured && guest.data.account === null)
  assert.equal(guest.data.progress, null)
  assert.equal(guest.data.loginUrl, gameBase + '/auth/login')
}

async function loginGame(player) {
  const jar = new Map(), hosted = new Map()
  const start = await request(gameBase + '/auth/login', { jar, expected: [302, 303] })
  const redirect = new URL(start.headers.get('location'))
  const query = redirect.searchParams
  assert.equal(redirect.origin, authBase)
  assert.equal(redirect.pathname, '/oauth/authorize')
  assert.equal(query.get('client_id'), 'loop-island-web')
  assert.equal(query.get('redirect_uri'), gameBase + '/auth/callback')
  assert.equal(query.get('prompt'), 'select_account')
  assert.equal(query.get('code_challenge_method'), 'S256')
  assert.ok(query.get('nonce') && query.get('state') && query.get('code_challenge'))
  assert.ok(!query.has('client_secret'))
  const page = await request(redirect, { jar: hosted })
  const transaction = page.data.match(/name="login_transaction"[^>]*value="([^"]+)"/)?.[1]
  assert.ok(transaction, 'OhAuth 로그인 화면에 거래 식별자가 없어요.')
  const body = new URLSearchParams({ loginId: player.loginId, password: player.password, login_transaction: transaction })
  body.set('account_selection', 'other')
  const login = await request(authBase + '/oauth/login', { body, jar: hosted, expected: [200, 302] })
  const location = login.headers.get('location') ??
    login.data.match(/id="authorization-redirect"[^>]*href="([^"]+)"/)?.[1]?.replaceAll('&amp;', '&')
  assert.ok(location, 'OhAuth 로그인 후 콜백 링크가 없어요.')
  const callback = new URL(location)
  assert.ok(callback.origin === gameBase && callback.pathname === '/auth/callback')
  assert.ok(callback.searchParams.get('state') === query.get('state') && callback.searchParams.has('code'))
  const cookies = [...jar.values()]
  const result = await request(callback, { jar, expected: [302, 303] })
  assert.equal(result.headers.get('location'), '/')
  assert.ok(result.headers.getSetCookie().some(raw => /HttpOnly/i.test(raw)))
  assert.ok([...jar.values()].some(value => !cookies.includes(value)), '게임 세션이 전환되지 않았어요.')
  const get = async () => {
    const response = await request(gameBase + '/api/account', { jar })
    assert.ok(!/access_token|refresh_token|client_secret|@fixture\.invalid/i.test(JSON.stringify(response.data)))
    return response.data
  }
  const state = await get()
  assert.equal(state.account?.id, player.id)
  assert.equal(state.account?.name, player.name)
  assert.equal(state.account?.role, 'visitor')
  return {
    get, state,
    put: (accountId, revision, progress, expected = [200]) => request(gameBase + '/api/progress', {
      method: 'PUT', jar, origin: gameBase, body: { accountId, revision, progress }, expected,
    }),
    logout: () => request(gameBase + '/auth/logout', { jar, origin: gameBase, body: {} }),
  }
}

// 토큰 값은 읽지 않는다. 테스트용 임시 DB에서 해당 계정의 갱신 기록 상태만 비교한다.
async function statuses(player) {
  const records = await pool.query(
    "SELECT status FROM token_records WHERE type = 'refresh_token' AND client_id = 'loop-island-web' AND account_id = $1",
    [player.id],
  )
  return records.rows.map(row => row.status)
}

async function verify(players) {
  const [mori, nari] = players
  const [a, b] = await Promise.all([loginGame(mori), loginGame(nari)])
  assert.equal(a.state.progress, null)
  assert.equal(b.state.progress, null)
  const initialTokens = await statuses(mori)
  assert.ok(initialTokens.includes('active') && initialTokens.includes('used'), '갱신 토큰이 교체되지 않았어요.')
  console.log('ok - OhAuth 로그인 두 건, PKCE S256, visitor 권한, 토큰 갱신')

  const progress = {
    current: 2, drafts: { 1: '// 첫 등대\nrepeat (4) { step() }' },
    best: { 1: 4 }, badges: { 1: 3 }, hints: { 1: 1 }, hat: '', duo: [1, 9, 20],
  }
  const saved = await a.put(mori.id, a.state.revision, progress)
  assert.equal(saved.data.revision, a.state.revision + 1)
  const conflict = await a.put(mori.id, a.state.revision, { ...progress, current: 3 }, [409])
  assert.equal(conflict.data.revision, saved.data.revision)
  assert.deepEqual(conflict.data.progress, progress)
  assert.deepEqual((await a.get()).progress, progress)
  assert.equal((await b.get()).progress, null)
  const rejected = await b.put(mori.id, saved.data.revision, progress, [403])
  assert.equal(rejected.data.progress, undefined)
  assert.equal((await b.get()).progress, null)
  const second = { ...progress, current: 3, drafts: { 2: 'step()\nright()' }, duo: [3] }
  await b.put(nari.id, b.state.revision, second)
  assert.deepEqual((await a.get()).progress, progress)
  assert.deepEqual((await b.get()).progress, second)
  console.log('ok - 계정별 진행도와 소스 저장, 오래된 탭·다른 계정의 덮어쓰기 방지')

  await a.logout()
  assert.equal((await a.get()).account, null)
  await a.put(mori.id, saved.data.revision, second, [401])
  await poll('OhAuth 로그아웃', async () => {
    const after = await statuses(mori)
    return after.includes('revoked') && !after.includes('active')
  })
  assert.ok((await statuses(nari)).includes('active'))
  const again = await loginGame(mori)
  assert.deepEqual((await again.get()).progress, progress)
  await again.logout()
  await b.logout()
  console.log('ok - 해당 게임 세션만 폐기, 재로그인 후 초안 및 진행도 복구')
}

async function playground(players) {
  assertAlive()
  if (process.send) {
    process.send({ gameBase, authBase, players: players.map(({ name, loginId, password }) => ({ name, loginId, password })) })
  } else {
    console.log('\n루프 아일랜드 · 임시 OhAuth 체험')
    console.log('게임 주소  ' + gameBase)
    for (const p of players) console.log(p.name + '  아이디 ' + p.loginId + '  비밀번호 ' + p.password)
    console.log('로그인을 눌러 임시 계정을 사용하세요. 두 명이 동시에 로그인하려면 서로 다른 브라우저 프로필이 필요해요.')
    console.log('종료 시 Ctrl+C를 누르면 임시 계정과 저장한 내용을 모두 정리해요.\n')
  }
  await Promise.race([
    new Promise(resolve => signal.addEventListener('abort', resolve, { once: true })),
    ...children.map(job => job.end),
  ])
  assertAlive()
}

try {
  console.log('루프백 전용 임시 PostgreSQL과 OhAuth를 시작해요…')
  const provider = await startProvider()
  const client = await register()
  const players = [await signUp(provider, 'mori', '모리'), await signUp(provider, 'nari', '나리')]
  console.log('ok - 격리 PostgreSQL, 실제 OhAuth 관리자 OTP, 서비스 신청과 승인, 이메일 확인 회원가입')
  await startGame(client)
  if (play) await playground(players)
  else await verify(players)
} catch (error) {
  if (!signal.aborted) {
    // 응답 본문, 쿠키와 쿼리 문자열은 진단에 포함하지 않는다.
    const reason = error.message.split('\n')[0].split('?')[0].replace(/postgres:\/\/[^ ]+/g, 'postgres')
    console.error('OhAuth 검증 실패 · ' + reason)
    console.error(error.stack?.split('\n').find(line => line.includes('test-workspace-auth.mjs')) ?? '')
    process.exitCode = 1
  }
} finally {
  await cleanup()
  console.log('ok - 테스트 전용 서버와 임시 디렉터리 정리')
  // fork()의 disconnect 리스너가 남아 있어도 상위 브라우저 검사가 종료를 기다리지 않게 한다.
  if (process.connected) process.disconnect()
}

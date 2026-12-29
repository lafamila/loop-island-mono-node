import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer as httpServer } from 'node:http'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from '../server/http.mjs'

const method = 'https://lafamila.xyz/claims/authentication_method'
const category = 'https://lafamila.xyz/claims/service_category'
const service = 'https://lafamila.xyz/claims/service'
const client = 'loop-island-web'
const kakao = '카카오로 로그인한 경우 정책상 게임서비스는 이용할 수 없습니다. 다른 방식으로 로그인해주세요.'
const progress = { current: 4, drafts: { 2: 'jump()' }, hints: {}, best: { 1: 4 }, badges: { 1: 3 }, duo: [1], hat: 'sailor' }
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'local-test', alg: 'RS256', use: 'sig' }

function token(payload) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const body = encode({ kid: jwk.kid, alg: jwk.alg }) + '.' + encode(payload)
  return body + '.' + sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')
}

async function bind(server, port = 0) {
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}

async function close(server) {
  const done = once(server, 'close')
  server.close()
  server.closeAllConnections()
  await done
}

async function app(t, enabled = true) {
  const dir = mkdtempSync(join(tmpdir(), 'loop-island-session-'))
  let game
  t.after(async () => {
    if (game?.listening) await close(game)
    if (fixture.listening) await close(fixture)
    rmSync(dir, { recursive: true })
  })
  const auth = {
    grants: [], revoked: [], sub: 'account-a', role: 'visitor', ttl: 300, next: {}, id: {}, nonce: '',
    refreshError: null, pauseRefresh: null, pauseLogin: null, keys: [jwk],
  }
  const fixture = httpServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    if (req.url === '/oauth/jwks') return res.end(JSON.stringify({ keys: auth.keys }))
    let raw = ''
    for await (const chunk of req) raw += chunk
    const request = JSON.parse(raw)
    if (req.url === '/oauth/revoke') {
      auth.revoked.push(request.token)
      return res.end('{}')
    }
    if (req.url !== '/oauth/token') return res.writeHead(404).end()
    auth.grants.push(request)
    const refresh = request.grant_type === 'refresh_token'
    if (refresh) {
      if (auth.pauseRefresh) await auth.pauseRefresh
      if (auth.refreshError) return res.writeHead(403).end(JSON.stringify({ code: auth.refreshError }))
    } else if (auth.pauseLogin) await auth.pauseLogin
    const iat = Math.floor(Date.now() / 1000)
    const common = { iss: issuer, sub: auth.sub, name: '새싹', iat, exp: iat + auth.ttl, [method]: 'local', [category]: 'game' }
    const id = token({ ...common, aud: client, nonce: refresh ? undefined : auth.nonce, ...auth.id })
    const access = token({
      ...common, aud: 'service:loop-island', scope: 'openid profile email service.permission',
      [service]: { key: 'loop-island', permission: auth.role, permissionSchemaVersion: 5 }, ...auth.next,
    })
    res.end(JSON.stringify({
      token_type: 'Bearer', expires_in: auth.ttl, id_token: id, access_token: access, refresh_token: 'refresh-' + auth.grants.length,
    }))
  })
  const issuer = await bind(fixture)
  const reserve = httpServer()
  const origin = await bind(reserve)
  const port = reserve.address().port
  await close(reserve)
  const env = {
    DATA_DIR: dir, PUBLIC_ORIGIN: origin, AUTH_ISSUER_URL: issuer,
    LOOP_ISLAND_OIDC_CLIENT_SECRET: enabled ? 'test-only' : '',
  }
  game = createServer(undefined, {}, env)
  await bind(game, port)
  function browser() {
    let cookie = ''
    async function send(path, options = {}) {
      const result = await fetch(origin + path, {
        ...options, redirect: 'manual', headers: { Cookie: cookie, ...options.headers },
      })
      const next = result.headers.get('set-cookie')
      if (next) cookie = next.split(';')[0]
      return result
    }
    const get = async () => (await send('/api/account')).json()
    const write = (body, path = '/api/progress', originHeader = origin) => send(path, {
      method: path === '/auth/logout' ? 'POST' : 'PUT',
      headers: { Origin: originHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    async function start() {
      const login = await send('/auth/login')
      assert.equal(login.status, 303)
      const url = new URL(login.headers.get('location'))
      assert.equal(url.origin, issuer)
      auth.nonce = url.searchParams.get('nonce')
      return url.searchParams
    }
    async function complete(query, params = { code: 'new-code' }) {
      const callback = '/auth/callback?' + new URLSearchParams({ state: query.get('state'), ...params })
      const reply = await send(callback)
      assert.equal(reply.status, 303)
      assert.equal(reply.headers.get('location'), '/')
      return reply
    }
    return { get, send, start, complete, write, cookie: () => cookie }
  }
  return { auth, issuer, origin, browser }
}

test('guest-only mode needs no credentials and never creates an authenticated session', async t => {
  const { browser } = await app(t, false)
  const a = browser()
  assert.deepEqual(await a.get(), { configured: false, account: null, loginUrl: null, revision: 0, progress: null })
  assert.equal((await a.write({ accountId: 'x', revision: 0, progress })).status, 401)
  assert.equal(a.cookie(), '')
})

test('confidential PKCE, cookie rotation, nonce, replay prevention and app-only logout', async t => {
  const { auth, browser, origin } = await app(t)
  const a = browser()
  const start = await a.start()
  const before = a.cookie()
  assert.equal(start.get('prompt'), 'select_account')
  assert.equal(start.get('client_id'), client)
  assert.equal(start.get('redirect_uri'), origin + '/auth/callback')
  assert.equal(start.get('code_challenge_method'), 'S256')
  assert.ok(!start.has('client_secret'))
  assert.ok(start.get('nonce') && start.get('state'))
  const reply = await a.complete(start)
  assert.match(reply.headers.get('set-cookie'), /HttpOnly/)
  assert.match(reply.headers.get('set-cookie'), /SameSite=Lax/)
  assert.notEqual(before, a.cookie())
  const [grant] = auth.grants
  assert.equal(grant.client_secret, 'test-only')
  assert.equal(start.get('code_challenge'), createHash('sha256').update(grant.code_verifier).digest('base64url'))
  const safe = await a.get()
  assert.deepEqual(safe.account, { id: 'account-a', name: '새싹', role: 'visitor' })
  assert.equal(safe.revision, 0)
  assert.doesNotMatch(JSON.stringify(safe), /refresh-|test-only|access_token|id_token/)
  await a.complete(start)
  assert.equal(auth.grants.length, 1)
  assert.ok((await a.get()).error)
  assert.equal((await a.get()).error, undefined)
  assert.equal((await a.get()).account.id, 'account-a')
  assert.equal((await a.write({}, '/auth/logout')).status, 200)
  assert.deepEqual(auth.revoked, ['refresh-1'])
  assert.equal((await a.get()).account, null)
})

test('a failed attempt leaves a previous accepted session untouched and validates state before policy errors', async t => {
  const { browser, auth } = await app(t)
  const a = browser()
  await a.complete(await a.start())
  const denial = { error: 'access_denied', error_code: 'AUTHENTICATION_METHOD_NOT_ALLOWED' }
  const request = await a.start()
  await a.complete(request, { ...denial, state: 'wrong' })
  assert.notEqual((await a.get()).error, kakao)
  await a.complete(request, denial)
  const result = await a.get()
  assert.equal(result.error, kakao)
  assert.equal(result.account.id, 'account-a')
  assert.equal(auth.grants.length, 1)
  assert.deepEqual(auth.revoked, [])
})

test('permission and identity checks reject untrusted claims before saving', async t => {
  const { browser, auth } = await app(t)
  const a = browser()
  for (const [id, next] of [
    [{ nonce: 'wrong' }, {}], [{ sub: 'unrelated' }, {}], [{ aud: 'other' }, {}],
    [{}, { aud: 'service:other' }], [{}, { iss: 'https://different.example' }],
    [{}, { exp: 1 }], [{}, { nbf: Math.floor(Date.now() / 1000) + 500 }],
    [{}, { [method]: 'kakao' }], [{}, { [method]: 'legacy' }], [{}, { [category]: 'other' }],
    [{}, { scope: 'openid' }], [{}, { [service]: { key: 'loop-island', permission: 'staff' } }],
  ]) {
    auth.id = id
    auth.next = next
    await a.complete(await a.start())
    const state = await a.get()
    assert.equal(state.account, null)
    assert.ok(state.error)
    if (next[method] === 'kakao') assert.equal(state.error, kakao)
  }
  assert.equal(auth.revoked.length, auth.grants.length)
})

const waitFor = async predicate => {
  const end = Date.now() + 3000
  while (!predicate()) {
    assert.ok(Date.now() < end, 'Timed out waiting for test provider')
    await new Promise(resolve => setTimeout(resolve, 10))
  }
}

test('two concurrent saves use one revision, and a previous account can neither write nor log out a replacement', async t => {
  const { auth, browser } = await app(t)
  const a = browser()
  await a.complete(await a.start())
  const packet = { accountId: 'account-a', revision: 0, progress }
  const [one, two] = await Promise.all([a.write(packet), a.write({ ...packet, progress: { ...progress, current: 8 } })])
  assert.deepEqual([one.status, two.status].sort(), [200, 409])
  const conflict = await (one.status === 409 ? one : two).json()
  assert.equal(conflict.revision, 1)
  assert.deepEqual(conflict.progress, (await a.get()).progress)
  const old = a.cookie()
  auth.sub = 'account-b'
  auth.role = 'superadmin'
  await a.complete(await a.start())
  assert.equal((await a.get()).account.role, 'superadmin')
  assert.equal((await a.get()).progress, null)
  const stale = await a.write(packet)
  assert.equal(stale.status, 403)
  assert.ok(!('progress' in await stale.json()))
  assert.equal((await a.write({ accountId: 'account-a' }, '/auth/logout')).status, 403)
  assert.equal((await a.get()).account.id, 'account-b')
  assert.equal((await a.write({ ...packet, accountId: 'account-b' })).status, 200)
  assert.equal((await (await a.send('/api/account', { headers: { Cookie: old } })).json()).account, null)
  assert.equal((await a.write({ accountId: 'account-b' }, '/auth/logout')).status, 200)
  auth.sub = 'account-a'
  auth.role = 'visitor'
  await a.complete(await a.start())
  assert.deepEqual((await a.get()).progress, conflict.progress)
})

test('mutations require a matching origin, same-origin fetch context, JSON and bounded progress', async t => {
  const { origin, browser } = await app(t)
  const a = browser()
  await a.complete(await a.start())
  const packet = { accountId: 'account-a', revision: 0, progress }
  assert.equal((await a.write(packet, '/api/progress', 'https://other.example')).status, 403)
  assert.equal((await a.write({}, '/auth/logout', 'null')).status, 403)
  assert.equal((await a.send('/auth/logout')).status, 405)
  const put = (headers, body = JSON.stringify(packet)) => a.send('/api/progress', { method: 'PUT', headers, body })
  assert.equal((await put({ Origin: origin, 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'application/json' })).status, 403)
  assert.equal((await put({ 'Content-Type': 'application/json' })).status, 403)
  assert.equal((await put({ Origin: origin, 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await put({ Origin: origin, 'Content-Type': 'application/json' }, '[')).status, 400)
  assert.equal((await a.write({ ...packet, revision: -1 })).status, 400)
  assert.equal((await a.write({ ...packet, progress: { ...progress, settings: {} } })).status, 400)
  assert.equal((await a.write({ ...packet, progress: { ...progress, drafts: { 1: 'text'.repeat(6001) } } })).status, 400)
  assert.equal((await a.get()).revision, 0)
})

test('one refresh serves concurrent requests and only the rotated token is revoked on logout', async t => {
  const { auth, browser } = await app(t)
  const a = browser()
  auth.ttl = 45
  await a.complete(await a.start())
  const gate = Promise.withResolvers()
  auth.pauseRefresh = gate.promise
  const sessions = Promise.all([a.get(), a.get(), a.get()])
  await waitFor(() => auth.grants.length > 1)
  gate.resolve()
  for (const result of await sessions) assert.equal(result.account.id, 'account-a')
  assert.equal(auth.grants.length, 2)
  assert.equal(auth.grants[1].refresh_token, 'refresh-1')
  await a.write({}, '/auth/logout')
  assert.deepEqual(auth.revoked, ['refresh-2'])
})

test('a revoked or policy-blocked refresh removes just this login and refuses changed subjects', async t => {
  const { auth, browser } = await app(t)
  const peer = browser()
  await peer.complete(await peer.start())
  const a = browser()
  auth.ttl = 45
  await a.complete(await a.start())
  auth.refreshError = 'AUTHENTICATION_METHOD_NOT_ALLOWED'
  const blocked = await a.get()
  assert.equal(blocked.account, null)
  assert.equal(blocked.error, kakao)
  assert.equal((await peer.get()).account.id, 'account-a')
  auth.refreshError = null
  await a.complete(await a.start())
  auth.sub = 'account-b'
  const swapped = await a.get()
  assert.equal(swapped.account, null)
  assert.ok(swapped.error)
  assert.equal((await a.get()).error, undefined)
  assert.equal((await peer.get()).account.id, 'account-a')
})

test('logout during token rotation blocks the pending write and revokes the successor', async t => {
  const { auth, browser } = await app(t)
  const a = browser()
  auth.ttl = 45
  await a.complete(await a.start())
  const gate = Promise.withResolvers()
  auth.pauseRefresh = gate.promise
  const pending = a.write({ accountId: 'account-a', revision: 0, progress })
  await waitFor(() => auth.grants.length === 2)
  assert.equal((await a.write({}, '/auth/logout')).status, 200)
  gate.resolve()
  assert.equal((await pending).status, 401)
  assert.deepEqual(auth.revoked.sort(), ['refresh-1', 'refresh-2'])
  auth.ttl = 300
  await a.complete(await a.start())
  assert.equal((await a.get()).progress, null)
})

test('logout during login cannot resurrect a cookie after delayed token exchange', async t => {
  const { auth, browser } = await app(t)
  const a = browser()
  const gate = Promise.withResolvers()
  auth.pauseLogin = gate.promise
  const login = a.complete(await a.start())
  await waitFor(() => auth.grants.length === 1)
  assert.equal((await a.write({}, '/auth/logout')).status, 200)
  gate.resolve()
  const result = await login
  assert.equal(result.headers.get('set-cookie'), null)
  assert.equal((await a.get()).account, null)
  assert.deepEqual(auth.revoked, ['refresh-1'])
})

test('a callback is scoped to its initiating browser and an expired attempt leaves only a one-shot notice', async t => {
  const { browser, auth } = await app(t)
  const a = browser(), b = browser()
  const tx = await a.start()
  const foreign = await b.complete(tx)
  assert.match(foreign.headers.get('set-cookie'), /_expired=1;/)
  assert.ok((await b.get()).error)
  assert.equal((await b.get()).error, undefined)
  assert.equal(auth.grants.length, 0)
  await a.complete(tx)
  assert.equal((await a.get()).account.id, 'account-a')
  assert.equal((await b.get()).account, null)
})

test('an unavailable signing key cannot grant access, then a valid key can be fetched', async t => {
  const { browser, auth } = await app(t)
  const a = browser()
  auth.keys = []
  await a.complete(await a.start())
  const failure = await a.get()
  assert.equal(failure.account, null)
  assert.ok(failure.error)
  assert.deepEqual(auth.revoked, ['refresh-1'])
  auth.keys = [jwk]
  await a.complete(await a.start())
  assert.equal((await a.get()).account.id, 'account-a')
})

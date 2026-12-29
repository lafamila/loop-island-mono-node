import { randomBytes } from 'node:crypto'
import { readConfig } from './oidc-config.mjs'
import { AuthError, createOhAuth, requireAuth } from './oidc.mjs'
import { openProgress, validProgress } from './progress.mjs'

const routes = new Map([
  ['/auth/login', 'GET'], ['/auth/callback', 'GET'], ['/auth/logout', 'POST'],
  ['/api/account', 'GET'], ['/api/progress', 'PUT'],
])
const sessionMs = 12 * 60 * 60 * 1000

async function readJson(req, limit) {
  requireAuth(req.headers['content-type']?.split(';')[0].trim().toLowerCase() === 'application/json', 'JSON만 전송할 수 있어요.', 415)
  const chunks = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    requireAuth(bytes <= limit, '저장할 데이터가 너무 커요.', 413)
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {}
  throw new AuthError(400, '요청 형식을 확인해 주세요.')
}

export function attachAccounts(server, env) {
  const config = readConfig(env)
  const { enabled, publicOrigin } = config
  const origin = new URL(publicOrigin)
  const loginUrl = enabled ? publicOrigin + '/auth/login' : null
  const guest = { configured: enabled, account: null, loginUrl, revision: 0, progress: null }
  const secure = origin.protocol === 'https:'
  const name = secure ? '__Host-loopIsland' : 'loopIsland_' + origin.port
  const notice = name + '_expired'
  const auth = createOhAuth(config)
  const store = enabled ? openProgress(config.dataDir, config.issuer) : null
  const sessions = new Map()

  function destroy(session) {
    if (!session || !sessions.delete(session.id)) return
    return auth.logout(session.identity)
  }
  function sweep() {
    const time = Date.now()
    for (const session of sessions.values()) if (session.expires <= time) void destroy(session)
  }
  const timer = enabled ? setInterval(sweep, 60_000).unref() : null
  server.once('close', () => {
    clearInterval(timer)
    store?.close()
    sessions.clear()
  })

  function cookie(res, id, lifetime, key = name) {
    res.setHeader('Set-Cookie', key + '=' + id + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
      Math.ceil(lifetime / 1000) + (secure ? '; Secure' : ''))
  }

  function issue(res, identity = null) {
    requireAuth(sessions.size < 1024, '지금은 로그인을 시작할 수 없어요. 잠시 후 다시 시도해 주세요.', 503)
    const id = randomBytes(32).toString('base64url')
    const ttl = identity ? sessionMs : config.transactionMs
    const session = { id, identity, expires: Date.now() + ttl, flow: null, attempt: 0, error: null }
    sessions.set(id, session)
    cookie(res, id, ttl)
    return session
  }

  async function handle(req, res, path) {
    const send = (value, status = 200) => res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      .end(JSON.stringify(value))
    const redirect = location => res.writeHead(303, { Location: location }).end()
    if (routes.get(path) !== req.method) {
      res.setHeader('Allow', routes.get(path))
      return send({ error: '요청 방식을 확인해 주세요.' }, 405)
    }
    const canonical = req.headers.host === origin.host
    if (path === '/api/account' && (!canonical || !enabled)) return send(guest)
    if (!enabled) return send({ error: 'OhAuth 로그인이 설정되지 않았어요.' }, path === '/api/progress' ? 401 : 503)
    if (!canonical && path === '/auth/login') return redirect(loginUrl)
    if (!canonical) return send({ error: '로그인한 게임 주소에서 다시 접속해 주세요.' }, 403)

    const cookies = req.headers.cookie?.split(';').map(c => c.trim()) ?? []
    const read = key => cookies.find(c => c.startsWith(key + '='))?.slice(key.length + 1)
    let session = sessions.get(read(name))
    const active = () => session && sessions.get(session.id) === session && session.expires > Date.now()
    if (session && !active()) {
      void destroy(session)
      session = null
    }
    try {
      if (path === '/auth/login') {
        if (!session?.identity) {
          void destroy(session)
          session = issue(res)
        }
        session.attempt++
        session.error = null
        return redirect(auth.login(session))
      }
      if (path === '/auth/callback') {
        if (!session) {
          // 지연된 콜백이 다른 탭에서 방금 발급한 로그인 쿠키를 덮어쓰지 않게 한다.
          cookie(res, '1', 60_000, notice)
          return redirect('/')
        }
        const attempt = session.attempt
        try {
          const next = await auth.callback(session, new URL(req.url, origin).searchParams)
          if (!active() || session.attempt !== attempt) await auth.logout(next)
          else {
            void destroy(session)
            issue(res, next)
          }
        } catch (error) {
          if (active() && session.attempt === attempt) {
            session.error = error instanceof AuthError ? error.message : '로그인을 완료하지 못했어요.'
          }
        }
        return redirect('/')
      }
      const site = req.headers['sec-fetch-site']
      requireAuth(!site || site === 'same-origin' || site === 'none', '게임을 연 주소에서 접속해 주세요.', 403)
      if (req.method !== 'GET' || req.headers.origin) {
        requireAuth(req.headers.origin === publicOrigin, '게임을 연 주소에서 접속해 주세요.', 403)
      }
      const identity = session?.identity
      if (path === '/auth/logout') {
        const body = await readJson(req, 1024)
        if (Object.hasOwn(body, 'accountId')) {
          requireAuth(active() && identity && body.accountId === identity.profile.id, '로그인 계정이 바뀌었어요.', 403)
        }
        if (active()) {
          cookie(res, '', 0)
          await destroy(session)
        }
        return send({ ok: true })
      }
      const writing = path === '/api/progress'
      if (writing) requireAuth(identity, '계정에 저장하려면 로그인해 주세요.')
      const body = writing ? await readJson(req, 4 * 1024 * 1024) : null
      if (identity) {
        requireAuth(active() && session.identity === identity)
        try {
          await auth.refresh(identity)
        } catch (error) {
          if (active() && session.identity === identity && [401, 403].includes(error.status)) {
            cookie(res, '', 0)
            void destroy(session)
            if (!writing) return send({ ...guest, error: error.message })
          }
          throw error
        }
        requireAuth(active() && session.identity === identity && !identity.closed, '로그인 상태가 바뀌었어요.')
      }
      if (writing) {
        const subject = identity.profile.id
        requireAuth(body.accountId === subject, '로그인 계정이 바뀌었어요. 페이지를 다시 열어 주세요.', 403)
        requireAuth(Number.isSafeInteger(body.revision) && body.revision >= 0 &&
          body.revision < Number.MAX_SAFE_INTEGER && validProgress(body.progress), '진행도 형식이나 크기를 확인해 주세요.', 400)
        if (!store.write(subject, body.revision, body.progress)) {
          return send({ ...store.read(subject), error: '다른 창에서 진행도를 먼저 저장했어요.' }, 409)
        }
        return send({ revision: body.revision + 1 })
      }
      const expired = read(notice) === '1'
      if (expired) cookie(res, '', 0, notice)
      const error = session?.error ?? (expired ? '로그인 요청이 만료되었어요. 다시 로그인해 주세요.' : undefined)
      if (session) session.error = null
      if (!identity) return send({ ...guest, error })
      return send({ configured: true, account: identity.profile, loginUrl, ...store.read(identity.profile.id), error })
    } catch (error) {
      if (error instanceof AuthError) return send({ error: error.message }, error.status)
      return send({ error: '계정 데이터를 처리하지 못했어요.' }, 500)
    }
  }

  return { routes, handle }
}

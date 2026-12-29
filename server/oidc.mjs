import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto'
import { clientId, scopes, serviceKey } from './oidc-config.mjs'

const claim = 'https://lafamila.xyz/claims/'
const method = claim + 'authentication_method'
const category = claim + 'service_category'
const kakao = '카카오로 로그인한 경우 정책상 게임서비스는 이용할 수 없습니다. 다른 방식으로 로그인해주세요.'
const reauthenticate = '로그인 방식을 확인할 수 없습니다. 다시 로그인해주세요.'

export class AuthError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function requireAuth(ok, message = '로그인 정보를 다시 확인해 주세요.', status = 401) {
  if (!ok) throw new AuthError(status, message)
}

function policy(code, fallback) {
  if (code === 'AUTHENTICATION_METHOD_NOT_ALLOWED') return kakao
  if (code === 'AUTHENTICATION_METHOD_REAUTHENTICATION_REQUIRED') return reauthenticate
  return fallback
}

const random = n => randomBytes(n).toString('base64url')
const matches = (value, expected) => typeof value === 'string' &&
  Buffer.byteLength(value) === Buffer.byteLength(expected) && timingSafeEqual(Buffer.from(value), Buffer.from(expected))

export function createOhAuth(config) {
  let keys = new Map(), fetched = 0, loading

  async function request(url, data = null) {
    const init = data === null ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    }
    try {
      const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(config.timeoutMs) })
      const body = await response.json().catch(() => null)
      if ([400, 401, 403].includes(response.status)) {
        throw new AuthError(401, policy(body?.code ?? body?.errorCode, 'OhAuth 로그인을 다시 진행해 주세요.'))
      }
      if (!response.ok || !body) throw new Error()
      return body
    } catch (error) {
      if (error instanceof AuthError) throw error
      throw new AuthError(503, 'OhAuth에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.')
    }
  }

  async function fetchKeys() {
    const result = await request(config.jwks)
    requireAuth(Array.isArray(result?.keys), 'OhAuth 서명 키를 불러오지 못했어요.', 503)
    keys = new Map(result.keys.filter(jwk => jwk?.kty === 'RSA' && jwk.kid &&
      (!jwk.alg || jwk.alg === 'RS256') && (!jwk.use || jwk.use === 'sig')).map(jwk => [jwk.kid, jwk]))
    fetched = Date.now()
  }

  async function verifyJwt(jwt, audience) {
    const parts = typeof jwt === 'string' ? jwt.split('.') : []
    requireAuth(parts.length === 3 && parts.every(part => /^[a-zA-Z0-9_-]+$/.test(part)))
    let header, claims
    try {
      header = JSON.parse(Buffer.from(parts[0], 'base64url').toString())
      claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString())
    } catch { throw new AuthError(401, '로그인 응답 형식이 올바르지 않아요.') }
    requireAuth(header?.alg === 'RS256' && typeof header.kid === 'string' && header.kid && !header.crit)
    if (Date.now() - fetched >= 300_000 || !keys.has(header.kid)) {
      loading ??= fetchKeys().finally(() => { loading = null })
      await loading
    }
    let valid = false
    try {
      const key = createPublicKey({ key: keys.get(header.kid), format: 'jwk' })
      valid = verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, Buffer.from(parts[2], 'base64url'))
    } catch {}
    requireAuth(valid, 'OhAuth 서명을 확인하지 못했어요.')
    const now = Math.floor(Date.now() / 1000)
    requireAuth(claims?.iss === config.issuer && claims.aud === audience)
    requireAuth(Number.isSafeInteger(claims.exp) && claims.exp > now &&
      Number.isSafeInteger(claims.iat) && claims.iat <= now + 60 && claims.iat < claims.exp)
    requireAuth(claims.nbf === undefined || (Number.isSafeInteger(claims.nbf) && claims.nbf <= now + 5))
    requireAuth(typeof claims.sub === 'string' && claims.sub.trim() && claims.sub.length <= 255)
    requireAuth(claims[category] === 'game', reauthenticate)
    requireAuth(claims[method] !== 'kakao', kakao)
    requireAuth(['local', 'google', 'naver'].includes(claims[method]), reauthenticate)
    return claims
  }

  async function revoke(token) {
    if (!token) return
    try { await request(config.revokeUrl, { token }) } catch {}
  }

  async function exchange(fields, nonce = null, previous = null) {
    const grant = await request(config.tokenUrl, { ...fields, client_id: clientId, client_secret: config.secret })
    try {
      requireAuth(grant.token_type === 'Bearer' && typeof grant.refresh_token === 'string' && grant.refresh_token &&
        Number.isSafeInteger(grant.expires_in) && grant.expires_in > 0)
      const access = await verifyJwt(grant.access_token, 'service:' + serviceKey)
      const service = access[claim + 'service']
      requireAuth(service?.key === serviceKey && ['visitor', 'superadmin'].includes(service.permission),
        '이 계정에는 루프 아일랜드 이용 권한이 없어요.', 403)
      const granted = new Set(typeof access.scope === 'string' ? access.scope.split(/\s+/) : [])
      requireAuth(scopes.every(scope => granted.has(scope)))
      requireAuth(typeof access.name === 'string' && access.name.trim())
      if (nonce || grant.id_token) {
        const id = await verifyJwt(grant.id_token, clientId)
        if (nonce) requireAuth(matches(id.nonce, nonce), '로그인 응답 식별값이 일치하지 않아요.')
        requireAuth(id.sub === access.sub && id[method] === access[method])
      }
      if (previous) requireAuth(!previous.closed && access.sub === previous.profile.id && access[method] === previous.method)
      const now = Date.now()
      const expiry = Math.min(access.exp * 1000, now + grant.expires_in * 1000)
      requireAuth(expiry > now)
      return {
        profile: { id: access.sub, name: access.name.trim(), role: service.permission },
        method: access[method], refreshToken: grant.refresh_token,
        refreshAt: expiry - (previous ? Math.min(60_000, (expiry - now) / 3) : 60_000),
      }
    } catch (error) {
      if (typeof grant.refresh_token === 'string') await revoke(grant.refresh_token)
      throw error
    }
  }

  function login(session) {
    const verifier = random(48), state = random(32), nonce = random(32)
    session.flow = { state, nonce, verifier, expires: Date.now() + config.transactionMs }
    const url = new URL(config.authorizeUrl)
    url.search = new URLSearchParams({
      client_id: clientId, redirect_uri: config.redirectUri, response_type: 'code', prompt: 'select_account',
      scope: scopes.join(' '), state, nonce, code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    }).toString()
    return url.href
  }

  async function callback(session, params) {
    const tx = session.flow
    requireAuth(tx && tx.expires > Date.now(), '로그인 요청이 만료되었어요. 다시 로그인해 주세요.')
    requireAuth(params.getAll('state').length === 1 && matches(params.get('state'), tx.state), '로그인 요청이 일치하지 않아요.')
    session.flow = null
    if (params.has('error')) {
      throw new AuthError(401, policy(params.get('error_code'), '로그인이 취소되었거나 승인되지 않았어요.'))
    }
    const code = params.get('code')
    requireAuth(params.getAll('code').length === 1 && code && code.length <= 4096, '로그인 승인 코드가 없어요.')
    return exchange({
      grant_type: 'authorization_code', redirect_uri: config.redirectUri, code, code_verifier: tx.verifier,
    }, tx.nonce)
  }

  async function refresh(account) {
    requireAuth(!account.closed)
    if (account.refreshAt > Date.now()) return
    if (!account.refreshing) {
      account.refreshing = exchange({ grant_type: 'refresh_token', refresh_token: account.refreshToken }, null, account)
        .then(async updated => {
          if (account.closed) {
            await revoke(updated.refreshToken)
            throw new AuthError(401, '이미 로그아웃한 계정이에요.')
          }
          Object.assign(account, updated)
        }).finally(() => { account.refreshing = null })
    }
    await account.refreshing
  }

  async function logout(account) {
    if (!account || account.closed) return
    account.closed = true
    const token = account.refreshToken
    account.refreshToken = ''
    await revoke(token)
  }

  return { login, callback, refresh, logout }
}

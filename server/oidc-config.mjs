export const clientId = 'loop-island-web'
export const serviceKey = 'loop-island'
export const scopes = ['openid', 'profile', 'email', 'service.permission']
export const defaultOrigin = 'http://127.0.0.1:3056'

function trustedUrl(value, name, production) {
  const url = new URL(value)
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:' && (production || !local))) {
    throw new Error(name + ' requires HTTPS or a development HTTP loopback URL')
  }
  return url
}

export function origin(value, name = 'PUBLIC_ORIGIN', production = false) {
  const url = trustedUrl(value, name, production)
  if (url.origin !== value) throw new Error(name + ' must be an origin without path or trailing slash')
  return url.origin
}

function seconds(value, fallback, max) {
  const n = Number(value)
  return Number.isSafeInteger(n) && n > 0 && n <= max ? n : fallback
}

export function readConfig(env) {
  const secret = env.LOOP_ISLAND_OIDC_CLIENT_SECRET?.trim() ?? ''
  const production = !!secret && env.NODE_ENV === 'production'
  const publicOrigin = origin(env.PUBLIC_ORIGIN || defaultOrigin, 'PUBLIC_ORIGIN', production)
  const issuer = origin(env.AUTH_ISSUER_URL || 'http://localhost:3032', 'AUTH_ISSUER_URL', production)
  const front = origin(env.AUTH_PUBLIC_BASE_URL || issuer, 'AUTH_PUBLIC_BASE_URL', production)
  const api = origin(env.AUTH_API_BASE_URL || issuer, 'AUTH_API_BASE_URL', production)
  const jwks = trustedUrl(env.AUTH_JWKS_URL || api + '/oauth/jwks', 'AUTH_JWKS_URL', production)
  const redirectUri = publicOrigin + '/auth/callback'
  if (env.LOOP_ISLAND_OIDC_REDIRECT_URI && env.LOOP_ISLAND_OIDC_REDIRECT_URI !== redirectUri) {
    throw new Error('LOOP_ISLAND_OIDC_REDIRECT_URI must equal PUBLIC_ORIGIN + /auth/callback')
  }
  if (env.LOOP_ISLAND_OIDC_CLIENT_ID && env.LOOP_ISLAND_OIDC_CLIENT_ID !== clientId) throw new Error('Expected ' + clientId)
  if (env.AUTH_SERVICE_KEY && env.AUTH_SERVICE_KEY !== serviceKey) throw new Error('Expected ' + serviceKey)
  return {
    enabled: !!secret, publicOrigin, redirectUri, issuer, secret, jwks,
    authorizeUrl: front + '/oauth/authorize', tokenUrl: api + '/oauth/token', revokeUrl: api + '/oauth/revoke',
    transactionMs: seconds(env.LOOP_ISLAND_OIDC_TRANSACTION_TTL_SECONDS, 300, 600) * 1000,
    timeoutMs: seconds(env.AUTH_HTTP_TIMEOUT_MS, 5000, 30000), dataDir: env.DATA_DIR || '.data',
  }
}

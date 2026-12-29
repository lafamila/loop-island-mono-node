import test from 'node:test'
import assert from 'node:assert/strict'
import { onboarding } from '../scripts/auth-onboarding.mjs'
import { readConfig } from '../server/oidc-config.mjs'

test('OhAuth application and server agree without exposing credentials', () => {
  const origin = 'https://islands.example'
  const spec = onboarding(origin)
  const env = { PUBLIC_ORIGIN: origin, LOOP_ISLAND_OIDC_CLIENT_SECRET: 'test-secret-only' }
  const config = readConfig(env)
  assert.equal(config.enabled, true)
  assert.equal(readConfig({}).enabled, false)
  assert.equal(spec.category, 'game')
  assert.equal(spec.serviceKey, 'loop-island')
  assert.deepEqual(spec.permissions, [])
  assert.deepEqual(spec.serviceCredentials, [])
  assert.equal(JSON.stringify(spec).includes('test-secret-only'), false)
  assert.deepEqual(spec.oidcClients, [{
    clientId: 'loop-island-web', clientType: 'confidential', requirePkce: true,
    redirectUris: [origin + '/auth/callback'], postLogoutRedirectUris: [origin + '/'],
    allowedScopes: ['openid', 'profile', 'email', 'service.permission'],
  }])
  assert.equal(config.redirectUri, spec.oidcClients[0].redirectUris[0])
  assert.equal(onboarding().oidcClients[0].redirectUris[0], readConfig({}).redirectUri)
})

test('login configuration rejects noncanonical callbacks and identities', () => {
  for (const origin of ['javascript:123', 'http://island.example', 'https://a:x@game.example', 'https://game.example/path', 'https://game.example/']) {
    assert.throws(() => onboarding(origin))
  }
  for (const override of [
    { AUTH_SERVICE_KEY: 'another-game' },
    { LOOP_ISLAND_OIDC_CLIENT_ID: 'another-client' },
    { LOOP_ISLAND_OIDC_REDIRECT_URI: 'https://others.example/auth/callback' },
    { AUTH_JWKS_URL: 'file:///untrusted' },
    { AUTH_PUBLIC_BASE_URL: 'http://login.example' },
    { NODE_ENV: 'production' },
  ]) assert.throws(() => readConfig({ ...override, LOOP_ISLAND_OIDC_CLIENT_SECRET: 'test-secret-only' }))
})

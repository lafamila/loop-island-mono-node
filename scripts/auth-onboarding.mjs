import { pathToFileURL } from 'node:url'
import { clientId, defaultOrigin, origin as validateOrigin, scopes, serviceKey } from '../server/oidc-config.mjs'

// OhAuth /service에서 가져올 승인 신청서만 출력한다. 네트워크로 제출하지 않는다.
export function onboarding(origin = defaultOrigin) {
  validateOrigin(origin)
  return {
    serviceKey, category: 'game', name: '루프 아일랜드',
    description: 'Seed 코드를 실행해 탐험하는 3D 코딩 게임과 계정별 진행도 저장',
    permissions: [],
    oidcClients: [{
      clientId, clientType: 'confidential', requirePkce: true,
      redirectUris: [origin + '/auth/callback'], postLogoutRedirectUris: [origin + '/'],
      allowedScopes: [...scopes],
    }],
    serviceCredentials: [],
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(onboarding(process.env.PUBLIC_ORIGIN), null, 2))
}

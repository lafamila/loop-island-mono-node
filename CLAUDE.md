# loop-island-web-node

- **Lifecycle**: STANDALONE_DEPLOY
- **Status**: draft
- **Port**: 3056
- **Auth**: serviceKey `loop-island`

[워크스페이스 원칙](../CLAUDE.md)을 따른다. 코드 · 레벨 · 모델 · 화면 · QA는 각 담당 범위를 지킨다. 외부 런타임 패키지를 추가하지 않는다.

## 인증 결정표

| 항목 | 결정 |
|---|---|
| serviceKey · 분류 | loop-island, game |
| 권한등급 | 손님은 로컬 플레이와 초대 코드 협동 가능. 로그인하면 계정 전용 저장소 사용 |
| visitor · superadmin | 기본 visitor와 OhAuth가 부여한 superadmin 모두 자신의 진행도에만 접근 |
| OIDC · 콜백 | loop-island-web confidential, code + PKCE S256, PUBLIC_ORIGIN/auth/callback |
| 로그인 진입 | GET /auth/login 에서 OhAuth로 이동 |
| 토큰 · 세션 · 갱신 | 서버가 서명, 발급자, 대상, 유효 기간, nonce, 권한과 게임 정책 확인 및 갱신. HttpOnly 세션 |
| 권한 분기 · 거부 | 계정별 저장소 접근 차단 후 안내. 현재 로그인 방식이 카카오이면 게임 정책 적용 |
| 서비스 자격 증명 · scope | 별도 자격 증명 없음. openid profile email service.permission |
| 로컬 · 배포 환경 | .env.example 참고. 운영은 승인된 HTTPS 주소와 client secret 필요 |
| 비밀 보호 | 클라이언트 시크릿과 토큰은 서버에만 둔다. 방에 계정 식별자나 이메일을 공개하지 않는다 |

## 검토

[계획](.idea/LOOP_ISLAND.md)에 따라 기능별로 검증한다. Node 24, WebGL 2. npm run lint, npm run typecheck, npm test, npm run test:browser.

## Build Artifact Retention

[.build-artifacts.json](.build-artifacts.json)을 따른다. 소스 직접 실행이라 별도 번들이 없다. 편집 가능한 Blender 원본과 게임에 쓰이는 모델은 함께 관리한다.

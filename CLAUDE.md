# loop-island-web-node

- **Lifecycle**: STANDALONE_DEPLOY
- **Status**: draft
- **Port**: 3056
- **Auth**: NO_AUTH (브라우저 한 대에서 혼자 플레이)

[워크스페이스 원칙](../CLAUDE.md)을 따른다. 코드 · 레벨 · 모델 · 화면 · QA는 각 담당 범위를 지킨다. 외부 런타임 패키지를 추가하지 않는다.

## 인증 결정표

| 항목 | 결정 |
|---|---|
| serviceKey · 분류 | 미등록, game |
| 권한등급 | 없음 |
| visitor · superadmin | 인증 연동이 없어 구분 없음 |
| OIDC · 콜백 | 사용하지 않음 |
| 로그인 진입 | 없이 바로 플레이 |
| 토큰 · 세션 · 갱신 | 없음. 코드는 브라우저 안에서 실행 |
| 권한 분기 · 거부 | 없음. 서버는 공개 정적 파일과 상태 확인만 처리 |
| 서비스 자격 증명 · scope | 필요 없음 |
| 로컬 · 배포 환경 | .env.example의 HOST, PORT |
| 비밀 보호 | 클라이언트 시크릿 및 자격 증명 없음. 브라우저로 환경 파일 전송 금지 |

## 검토

[계획](.idea/LOOP_ISLAND.md)에 따라 기능별로 검증한다. Node 24, WebGL 2. npm run lint, npm run typecheck, npm test, npm run test:browser.

## Build Artifact Retention

[.build-artifacts.json](.build-artifacts.json)을 따른다. 소스 직접 실행이라 별도 번들이 없다. 편집 가능한 Blender 원본과 게임에 쓰이는 모델은 함께 관리한다.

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
| 로컬 · 배포 환경 | 개발은 .env.example. 운영은 docs/deploy/production.env.example과 승인된 loop-island-web 시크릿 사용 |
| 비밀 보호 | 클라이언트 시크릿과 토큰은 서버에만 둔다. 방에 계정 식별자나 이메일을 공개하지 않는다 |

## 검토

[계획](.idea/completed/LOOP_ISLAND.md)에 따라 기능별로 검증한다. Node 24, WebGL 2. npm run lint, npm run typecheck, npm test, npm run test:browser.

## 주요 경로

- `public/seed`와 `public/run-worker.mjs`에서 컴파일러와 VM을 관리한다. 플레이어 소스를 JavaScript로 평가하지 않는다.
- `public/game`은 임무와 판정, `public/scene`은 3D 투영과 애니메이션, `public/ui`는 편집과 실행 화면을 소유한다.
- `server/rooms.mjs`와 `public/net`은 방과 공동 편집 프로토콜을 함께 변경하고 두 클라이언트로 검증한다.
- `server/accounts.mjs`, `oidc.mjs`, `progress.mjs`는 로그인, 토큰과 SQLite 저장을 처리한다. `.env`와 `.data/`는 추적하지 않는다.
- `npm run dev:auth`는 자체 임시 데이터만 사용한다. 재현과 종료 방법은 [로컬 체험 문서](docs/auth-local.md)를 따른다. 실제 서비스 신청은 [온보딩 문서](docs/auth.md)를 따른다.

## 메모리 시각화

[구현 검토](.idea/completed/SEED_MEMORY.md) · [표시 규칙과 VM 인터페이스](docs/seed-memory.md)

- `public/seed/memory.mjs`는 현재 실행의 변수 칸과 줄별 변경을 관리한다. 기존 `onTrace`의 행동 직전 요약과 `onLine`의 줄 실행 후 변경을 구분한다.
- `public/game/index.mjs`와 `duo.mjs`에서 코드 실행 순서와 실제 이동 번호를 연결한다. 싱글 채점과 협동 동기화는 기존 행동 수와 박자를 기준으로 한다.
- `public/ui/memory-tape.mjs`는 값을 되감고 `public/ui/memory.mjs`는 칸과 이름표, 이력을 표시한다. 코드 또는 협동 파일이 바뀌면 이전 편집본의 재생을 중지한다.
- 기능을 수정한 뒤 `npm test`, `npm run typecheck`, `npm run lint`, `npm run test:browser:memory`, `npm run test:browser:all`로 검증한다. 브라우저 실행 도구는 [검증 문서](docs/verification.md)를 참조한다.

## 운영 배포

GitHub의 `lafamila/loop-island-mono-node` main과 연결한다. [NAS 배포 안내](docs/deployment.md)와 `scripts/deploy-loop-island-prod.sh`가 기준이다. `code.lafamila.xyz`에서 원래 Host를 유지해 `127.0.0.1:3056`으로 전달한다. 계정 저장 볼륨은 `loop-island-saves`이며 재배포 시 보존한다.

배포 변경 시 `bash -n scripts/deploy-loop-island-prod.sh`, `./scripts/deploy-loop-island-prod.sh --dry-run`, `node --test tests/deploy*.test.mjs`로 검사한다. 실제 배포와 운영 서비스 신청은 별도다.

## 협동 월드

[협동 개선 검토 기록](.idea/completed/COOP_UPGRADE.md)

- [미션 20개](docs/duo.md)의 기존 번호를 바꾸지 않는다. 새 미션은 배열 끝에 추가하고 양쪽 초안과 예제, 힌트 세 단계, 해설, 박자 수를 함께 검증한다. 손님과 로그인 기록의 허용 범위는 동일한 목록에서 가져온다.
- [공동 편집과 방 상태](docs/rooms.md)는 방의 완료 목록, 현재 플레이어의 실제 성공과 개인 기록을 구별한다. 편집과 함께 커서 순번을 전송하며 조합 중인 글자와 비활성 파일의 위치에도 상대의 수정 순서를 반영한다.
- `npm run test:browser:coop`으로 대화, 동시 입력과 화면 복귀, 새 팀원의 기록 구분을 확인한다. `npm run test:browser:auth`는 별도 로그인 세션 두 개와 손님 저장소를 대조한다.

## Build Artifact Retention

[.build-artifacts.json](.build-artifacts.json)을 따른다. 소스 직접 실행이라 별도 번들이 없다. 편집 가능한 Blender 원본과 게임에 쓰이는 모델은 함께 관리한다.

소스 배포본은 `scripts/package.py`로 `dist/Loop-Island.zip` 하나를 생성한다. Git에 등록한 배포 대상 파일만 담으며 전용 임시 디렉터리에서 압축 해제 후 다시 검사한다. 루트 build-artifacts의 `game-source-zip` 그룹으로 예약한 번호를 `LOOP_ISLAND_BUILD_ID`에 전달한다. ZIP 주석에서 번호를 대조한 뒤 워크스페이스의 output에 게시한다.

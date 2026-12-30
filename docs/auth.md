# OhAuth 로그인과 계정별 저장

바로 로그인해 보려면 게임 폴더에서 `npm run dev:auth`를 실행한다. 기존 계정이나 운영 시크릿을 쓰지 않고 임시 OhAuth와 테스트 계정을 만든다. 실행 조건과 정리 방법은 [임시 계정으로 플레이하기](auth-local.md)에 있다.

`npm run dev`의 기본값은 손님 모드다. 시크릿이 비어 있어도 모든 싱글 스테이지와 [협동 월드](rooms.md)를 플레이할 수 있다. 손님 기록은 이 브라우저의 게임 주소에 저장된다. 로그인하면 계정별 기록을 읽고, 로그아웃하면 원래 손님 기록으로 돌아온다.

## 등록된 서비스로 실행하기

운영 주소 `https://code.lafamila.xyz`에서는 [준비된 신청 JSON](deploy/loop-island-onboarding.json)과 [NAS 환경 설정](deployment.md)을 사용한다. 다음은 다른 주소에 맞춰 직접 신청서를 생성할 때의 절차다.

1. `.env.example`을 참고해 서버 전용 `.env`를 준비한다. 실제 게임 주소를 `PUBLIC_ORIGIN`에 경로나 마지막 슬래시 없이 입력한다. `LOOP_ISLAND_OIDC_REDIRECT_URI`는 그 주소 뒤에 `/auth/callback`을 붙인 값이다.
2. `npm run --silent onboarding`으로 신청서를 확인한다. 파일이 필요하면 `npm run --silent onboarding > loop-island-request.json`을 실행한다. 이 명령은 JSON을 출력하며 외부로 신청서를 전송하지 않는다.
3. OhAuth 관리자가 `/login`에서 로그인하고 OTP를 확인한 뒤 `/service`에서 신청서를 가져와 제출한다. 기존 승인 내역을 바꾸려면 갱신 신청을 사용한다. 신청서 수정용 시크릿은 서비스 운영 시크릿과 구분해 보관한다.
4. 승인 때 한 번 표시되는 confidential client 시크릿을 게임 서버의 `LOOP_ISLAND_OIDC_CLIENT_SECRET`에 저장한다. 환경 파일을 공개 디렉터리나 Git에 두지 않는다.
5. `npm start`로 실행하고 등록한 게임 주소에서 로그인한다. 같은 기기에서 서로 다른 계정으로 협동하려면 브라우저 프로필을 분리한다. 같은 프로필의 탭은 계정 쿠키를 공유한다.

일반 HTTP 로그인을 허용하는 주소는 개발용 루프백뿐이다. 다른 기기에서 계정으로 접속하려면 등록한 HTTPS 주소를 사용한다. HTTPS 프록시가 게임으로 전달하는 Host를 등록 주소와 동일하게 유지한다. 원본 계정과 저장 데이터는 등록한 게임 주소에서만 읽고 쓸 수 있다.

| 환경 변수 | 용도 |
|---|---|
| HOST, PORT | Node 수신 주소와 포트. 기본 127.0.0.1, 3056 |
| PUBLIC_ORIGIN | 게임의 공개 주소. 개발 기본값은 http://127.0.0.1:3056 |
| AUTH_ISSUER_URL | 서명된 토큰에서 기대하는 OhAuth 발급자 |
| AUTH_PUBLIC_BASE_URL | 브라우저가 인가 화면을 열 주소 |
| AUTH_API_BASE_URL | 서버가 토큰 교환과 폐기에 사용할 주소 |
| AUTH_JWKS_URL | 신뢰할 공개 키 주소. 생략 시 API 주소 아래 /oauth/jwks |
| AUTH_SERVICE_KEY | loop-island, 서비스 카테고리는 game |
| LOOP_ISLAND_OIDC_CLIENT_ID | loop-island-web |
| LOOP_ISLAND_OIDC_CLIENT_SECRET | 서버 전용 시크릿. 비어 있으면 손님 모드 |
| LOOP_ISLAND_OIDC_REDIRECT_URI | 정확히 등록한 콜백 주소 |
| LOOP_ISLAND_OIDC_TRANSACTION_TTL_SECONDS | 로그인 요청 유효 시간. 기본 300초, 최대 600초 |
| AUTH_HTTP_TIMEOUT_MS | OhAuth 요청 제한 시간. 기본 5,000ms, 최대 30,000ms |
| DATA_DIR | SQLite 계정 저장소 디렉터리. 기본 .data, 컨테이너 /app/.data |
| NODE_ENV | 컨테이너 기본 production. 로그인 설정 시 모든 인증 주소에 HTTPS 요구 |

## 세션과 저장 규칙

- 게임은 `GET /auth/login`에서 OhAuth 계정 선택 화면으로 보낸다. `prompt=select_account`, 인가 코드, S256 PKCE와 일회용 state 및 nonce를 쓴다. 비밀번호는 OhAuth 화면에서만 입력한다.
- 게임 서버가 토큰의 RS256 서명, 발급자, 대상, 시간, 계정, 로그인 방식과 서비스 권한을 확인한다. 범위는 `openid profile email service.permission`이다. OhAuth가 관리하는 visitor와 superadmin 모두 본인 기록만 읽고 쓸 수 있다. 별도 서비스 자격 증명은 사용하지 않는다.
- 게임 정책은 현재 세션에 서명된 로그인 방식을 따른다. 카카오로 로그인한 세션은 거절하고 다른 방식의 로그인을 안내한다. 로그인 방식이 확인되지 않으면 재인증을 요청한다. 새 로그인 취소나 거절로 기존의 유효한 다른 계정 세션을 폐기하지 않는다.
- 브라우저에는 로그인 후 교체한 임의의 HttpOnly 쿠키를 보낸다. HTTPS에서는 Secure와 __Host- 접두사를 적용한다. 세션 수명은 12시간이다. 서버 메모리에 회전용 토큰을 보관하고 같은 세션의 동시 갱신을 한 번으로 합친다. `POST /auth/logout`으로 해당 게임 세션의 갱신 토큰을 폐기한다. 다른 서비스의 중앙 로그인은 유지한다.
- Node 단일 프로세스를 기준으로 한다. 서버를 재시작하면 다시 로그인해야 하며 `DATA_DIR/progress.sqlite`의 기록은 유지된다. 컨테이너 사용 시 /app/.data 전체에 node 사용자가 쓸 수 있는 영구 볼륨을 연결한다. SQLite WAL을 사용하므로 실행 중 파일 하나만 복사해 백업하지 않는다.
- 저장 키는 검증한 발급자와 계정 식별자의 쌍이다. 현재 단계, 싱글 코드 초안, 최소 행동 수, 메달, 힌트, 모자와 완료한 협동 임무 번호만 저장한다. 기기 설정과 협동 방의 코드, 대화는 계정 저장 대상에서 제외한다.
- `GET /api/account`가 로그인 상태와 최신 진행도, revision을 돌려준다. 첫 revision은 0이다. `PUT /api/progress`에 accountId, revision, progress를 보낸다. 다른 계정의 요청은 403으로 거절한다. 이미 다른 탭이 저장했다면 409로 최신 revision과 진행도를 반환해 양쪽 편집을 비교할 수 있게 한다. 쓰기와 로그아웃은 같은 출처의 JSON만 허용한다.

## 검증

```sh
node --test tests/auth*.test.mjs
npm run test:auth
```

첫 명령은 임시 서명 키와 로컬 테스트 서버로 토큰 검증, 접속 취소, 동시 갱신, 지연된 콜백, 저장 충돌, 재시작 복구를 검사한다. 둘째 명령은 [실제 OhAuth를 격리 실행](auth-local.md)해 서비스 신청부터 두 계정의 로그인·저장·로그아웃까지 검증한다.

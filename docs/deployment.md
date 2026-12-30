# 루프 아일랜드 운영 배포

게임 주소는 `https://code.lafamila.xyz`다. NAS의 HTTPS 리버스 프록시가 단일 Node 컨테이너로 요청을 보낸다. [배포 스크립트](../scripts/deploy-loop-island-prod.sh)는 저장소에 포함되어 있다. NAS에는 Git, Bash, awk, Docker, curl과 GitHub 저장소 읽기 권한이 필요하다. Node 24는 이미지에 포함된다.

## 1. OhAuth 서비스 등록

[운영 신청 JSON](deploy/loop-island-onboarding.json)을 받아 [OhAuth 서비스 관리](https://auth.lafamila.xyz/service)에서 가져온다. 관리자 로그인과 OTP 확인 후 신청자 정보를 입력하고 제출한다. 이미 등록된 서비스라면 기존 신청 내역의 주소를 확인하고 필요한 경우 갱신한다.

| 항목 | 등록값 |
|---|---|
| 서비스 / 분류 | `loop-island` / `game` |
| 클라이언트 | `loop-island-web`, confidential, PKCE S256 |
| 콜백 | `https://code.lafamila.xyz/auth/callback` |
| 로그아웃 후 복귀 | `https://code.lafamila.xyz/` |
| 요청 범위 | `openid profile email service.permission` |

승인 때 한 번 표시되는 **클라이언트 시크릿**을 안전하게 보관한다. 신청서 수정용 시크릿과 용도가 다르다. 별도 서비스 자격 증명이나 추가 권한 등급은 필요 없다. [로그인과 저장 규칙](auth.md)에 인증 방식별 정책이 있다.

## 2. NAS에 게임과 환경 파일 준비

최초 설치 시 아래 명령을 실행한다. NAS의 기존 `teddy-infra` 네트워크를 사용한다. 별도 데이터베이스 서버, Redis, 마이그레이션, 시드나 `.env.build`는 필요 없다. NAS가 GitHub와 이미지 레지스트리에 접근할 수 있어야 하고, 컨테이너에서 `https://auth.lafamila.xyz`로 접속할 수 있어야 한다.

```sh
cd /volume1/www/_System
git clone https://github.com/lafamila/loop-island-mono-node.git
cd loop-island-mono-node
test -e .env || (umask 077 && cp docs/deploy/production.env.example .env)
chmod 600 .env
vi .env
```

[운영 환경 예시](deploy/production.env.example)의 **`LOOP_ISLAND_OIDC_CLIENT_SECRET=` 뒤에 발급값만** 입력한다. 따옴표, `export`, 끝 주석은 붙이지 않는다. 저장소와 `.env`가 웹 서버의 정적 파일 경로에 노출되지 않도록 한다. 운영 값은 NAS에서만 관리한다. 개발용 [루트 예시](../.env.example)는 로컬 손님 플레이에 사용한다.

| 환경 변수 | 운영값 |
|---|---|
| `NODE_ENV` / `HOST` / `PORT` | `production` / `0.0.0.0` / `3056` |
| `DATA_DIR` | `/app/.data` |
| `PUBLIC_ORIGIN` | `https://code.lafamila.xyz` (끝 슬래시 없음) |
| `AUTH_ISSUER_URL`, `AUTH_PUBLIC_BASE_URL`, `AUTH_API_BASE_URL` | 모두 `https://auth.lafamila.xyz` |
| `AUTH_JWKS_URL` | `https://auth.lafamila.xyz/oauth/jwks` |
| `AUTH_SERVICE_KEY` / `LOOP_ISLAND_OIDC_CLIENT_ID` | `loop-island` / `loop-island-web` |
| `LOOP_ISLAND_OIDC_REDIRECT_URI` | `https://code.lafamila.xyz/auth/callback` |
| `LOOP_ISLAND_OIDC_TRANSACTION_TTL_SECONDS` / `AUTH_HTTP_TIMEOUT_MS` | `300`초 / `5000`ms |

## 3. DNS와 리버스 프록시

- DNS의 `code.lafamila.xyz`를 NAS의 공개 진입점으로 연결하고 해당 이름이 포함된 TLS 인증서를 적용한다.
- NAS에서 수신하는 `HTTPS code.lafamila.xyz:443`의 모든 경로를 같은 기기의 `HTTP 127.0.0.1:3056`으로 전달한다. 3056 포트는 루프백에만 연다.
- 원래 `Host: code.lafamila.xyz`, `Origin`, `Cookie`, `Authorization`과 응답의 `Set-Cookie`를 유지한다. 로그인 콜백의 경로와 쿼리를 그대로 전달한다. `/api/`와 `/auth/`에 프록시 캐시를 적용하지 않는다.
- 협동 월드의 `/api/room`은 HTTP 롱 폴링을 사용한다. 읽기 제한은 30초, 계정별 저장 요청 크기 제한은 5 MiB를 권장한다.

Nginx를 직접 관리한다면 HTTPS 서버 블록 안에 아래 구성을 적용할 수 있다.

```nginx
location / {
    proxy_pass http://127.0.0.1:3056;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 30s;
    client_max_body_size 5m;
    proxy_cache off;
}
```

## 4. 설치와 업데이트

처음 설치할 때와 이후 업데이트할 때 같은 명령을 사용한다.

```sh
cd /volume1/www/_System/loop-island-mono-node
docker network inspect teddy-infra >/dev/null
./scripts/deploy-loop-island-prod.sh --dry-run
./scripts/deploy-loop-island-prod.sh
```

`--dry-run`은 로컬 파일만 읽는다. 새 클론에 `.env`가 없으면 준비할 파일을 안내한다. 파일이 있으면 필수 키와 중복, 서비스 주소, 시크릿 입력 여부를 검사한다. 이 단계에서는 GitHub, Docker, OhAuth에 접속하지 않는다.

실제 실행은 다음 순서로 진행된다.

1. 로컬 수정이 없는 `main`에서 `git pull --ff-only origin main`을 실행하고 받은 커밋과 현재 HEAD를 대조한다.
2. `git archive`로 해당 커밋의 Dockerfile, .dockerignore, package.json, public, server만 추려 `docker build`에 보낸다. 런타임 설정은 `--env-file`로만 전달한다.
3. 기존 컨테이너 소유자와 저장 볼륨, 다른 쓰기 프로세스를 검사한다. 네트워크를 차단한 일회용 컨테이너에서 설정과 필수 게임 파일을 검사하고 별도 임시 디렉터리에서 SQLite 읽기·쓰기를 확인한다.
4. 새 컨테이너를 생성한 뒤 기존 컨테이너를 멈추고 이름을 바꾼다. 신규 컨테이너가 `/healthz`와 `/api/account` 검사를 통과하면 `loop-island:latest` 태그를 붙이고 기존 컨테이너만 제거한다. 교체 중에는 잠깐 연결이 끊긴다.
5. 전환 실패 시 새 컨테이너를 제거한 뒤 기존 이름과 실행 상태를 복원한다. 새 컨테이너 제거 여부가 불확실하면 중복 쓰기를 막기 위해 자동 재시작을 보류한다. 초기 설치 실패 시 복원할 이전 컨테이너는 없다.

워크스페이스의 `.scripts/deploy-loop-island-prod.sh`도 같은 실행 파일을 호출한다. 기본 경로는 `/volume1/www/_System/loop-island-mono-node`이고 로컬 폴더명 `loop-island-web-node`도 인식한다. 게임 저장소만 클론한 경우에는 위 명령으로 충분하다.

배포 도구의 옵션은 **호출 셸**에서 설정한다. 기본값을 유지하면 별도 설정이 필요 없다.

| 옵션 | 기본값과 용도 |
|---|---|
| `LOOP_ISLAND_ENV_FILE` | 게임 저장소의 `.env`. 저장소 밖의 환경 파일을 쓸 때 경로 지정 |
| `LOOP_ISLAND_DOCKER_NETWORK` | `teddy-infra` |
| `LOOP_ISLAND_HOST_PORT` | `3056`. 변경 시 프록시 대상 포트도 수정 |
| `LOOP_ISLAND_VOLUME` | `loop-island-saves`. 기존 데이터가 있는 볼륨명을 유지 |
| `LOOP_ISLAND_READY_TIMEOUT` | `90`초 |
| `LOOP_ISLAND_REPO` / `LOOP_ISLAND_DEPLOY_ROOT` | 워크스페이스 실행 파일 전용. 게임 폴더 또는 그 상위 경로 |

## 5. 배포 후 확인과 복구

```sh
docker ps --filter 'name=^/loop-island$'
curl -fsS http://127.0.0.1:3056/healthz
curl -fsS https://code.lafamila.xyz/healthz
curl -fsS https://code.lafamila.xyz/api/account
```

두 상태 요청은 `{"ok":true}`를 반환해야 한다. 마지막 요청에는 `"configured":true`와 `"loginUrl":"https://code.lafamila.xyz/auth/login"`이 있어야 한다. 이 값은 로그인 설정이 로드됐다는 뜻이다. 실제 승인과 시크릿은 브라우저에서 로그인하고 한 단계 저장 후 다시 로그인해 확인한다. 다른 브라우저에서 초대 링크로 협동 방에 들어가 공동 편집도 확인한다.

- 로그인 시작 화면이 반복되면 프록시의 원래 Host 전달과 콜백 등록 주소를 확인한다. 승인 후 토큰 교환이 실패하면 클라이언트 시크릿과 컨테이너에서 인증 서버로 가는 HTTPS 연결을 점검한다.
- 실패 시 `docker ps -a --filter name=loop-island`과 스크립트에 표시된 ID를 확인한다. `.previous`나 `.candidate`가 남았다면 저장 볼륨을 사용하는 컨테이너가 한 개 이하인지 먼저 확인한다. 동시에 두 버전을 실행하지 않는다.
- 계정 진행도는 `loop-island-saves:/app/.data`의 SQLite에 남는다. WAL을 포함한 전체 볼륨을 백업하려면 점검 시간에 `docker stop loop-island`로 쓰기를 멈추고 백업 후 `docker start loop-island`로 재개한다. 자동 복구는 컨테이너만 되돌린다. 데이터베이스나 볼륨을 삭제하거나 이전 상태로 덮어쓰지 않는다.
- 서버를 재시작하면 메모리에 있던 로그인 세션과 협동 방은 종료된다. 손님 기록은 접속한 브라우저와 주소에 귀속된다.

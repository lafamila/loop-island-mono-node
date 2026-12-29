# 둘이서 플레이하기

Node 24에서 `npm run dev`를 실행하고 두 탭에서 같은 서버를 연다. 기본 주소는 `http://127.0.0.1:3056`이다. 한 사람이 닉네임으로 방을 만들고, 다른 사람이 6자리 초대 코드를 입력한다. 각자에게 모리와 나리 중 한 자리와 기본 파일이 배정된다. 두 파일 모두 함께 수정할 수 있다.

다른 기기와 플레이하려면 신뢰하는 같은 네트워크에서 실행한다. 호스트의 사설 IPv4 주소로 서버를 열고 두 기기에서 그 주소에 접속한다. 예를 들어 호스트 주소가 192.168.1.20이라면 프로젝트 경로에서 다음과 같이 실행한다.

```sh
HOST=192.168.1.20 PORT=3056 npm start
```

이때 친구가 열 주소는 `http://192.168.1.20:3056`이다. 이 설정을 계속 쓰려면 `.env.example`을 바탕으로 `.env`를 작성한다. 기본 루프백 모드에서는 다른 기기가 접속할 수 없다. 여러 네트워크가 연결된 기기는 친구와 공유하는 어댑터의 주소를 직접 고르는 편이 정확하다. 브라우저가 열리는 주소에 따라 싱글 진행도 저장 영역이 달라진다.

## 함께 실행하는 방법

1. 만남의 섬에서 이동하고 표정과 짧은 메시지로 서로의 접속을 확인한다.
2. 한 사람이 임무를 선택하면 두 사람이 같은 퍼즐을 연다. 친구의 파일을 열어서 입력하거나 커서 위치를 볼 수 있다.
3. 두 사람이 준비하면 두 브라우저가 같은 코드 사본을 각자 컴파일한다. 한 사람이 수정하면 두 사람의 준비가 풀린다. 실행 중에는 먼저 실행을 중지해야 편집할 수 있다.
4. 두 사람이 모두 성공 결과를 보내면 방의 완료 목록에 기록한다. 임무를 옮겨도 이 방에서 작성한 파일이 유지된다. 협동 규칙은 [임무 안내](duo.md)를 참고한다.

## 보관과 연결

- 동일한 Node 프로세스 한 대가 최대 64개 방을 메모리에서 관리한다. 두 자리가 모두 비거나 프로세스가 종료되면 방이 사라진다. 임무별 코드와 최근 메시지 24개는 방이 유지되는 동안 새로 합류한 사람에게도 보인다. 비밀값이나 개인정보를 넣지 않는다.
- 탭별 `sessionStorage`에 방과 재접속 토큰을 저장한다. 입력 중이면 미전송 편집도 함께 저장한다. 새로고침하면 같은 자리로 돌아온다. 사용자가 퇴장하면 해당 자리는 즉시 해제된다. 브라우저가 탭 저장을 차단하면 새로고침 복구가 제한된다.
- 통신이 약 16초간 없으면 접속 끊김으로 표시하고 준비와 실행을 해제한다. 마지막 요청 후 약 2분까지 자리를 보관한다. 연결이 복구되면 미전송 편집을 다시 합친다. 기록이 만료되거나 임무가 바뀌면 코드 사본을 남기고 어느 쪽을 쓸지 고를 수 있게 한다. 자리 만료 후에는 같은 탭에서 같은 방에 다시 입장할 때 사본을 불러온다.
- 닉네임 1~12자, 채팅 한 줄 1~140자, 파일별 UTF-16 코드 단위 8,192개가 상한이다. 두 사람이 같은 위치에 동시에 글을 넣으면 서버 접수 순으로 두 입력이 모두 남는다. 겹친 문장은 실행 전에 다시 읽어 본다.
- 같은 출처의 `POST /api/room`만 사용한다. 방을 만들거나 참가할 때 서버가 자리별 토큰을 발급한다. 이후 토큰은 Authorization 헤더로만 보낸다. 서버는 사용자의 Seed 코드를 실행하지 않는다. 양쪽 브라우저가 보고한 결과는 친구와의 플레이를 위한 기록이다. 공개 점수 경쟁용 검증은 제공하지 않는다.
- 기본 제공 서버는 HTTP를 쓴다. 신뢰하는 로컬 네트워크에서만 열고 초대 코드는 참가자끼리 공유한다. 인터넷 공개나 포트 전달을 전제로 구성하지 않았다.

## RoomClient 연결

`public/net/client.mjs`에서 `RoomClient`, `MAX_SOURCE`를 내보낸다. 브라우저에서는 현재 출처와 탭 저장소를 기본으로 사용한다. Node 테스트에서는 `baseURL`, `storage`, `fetch`를 주입한다.

```js
import { RoomClient } from './net/client.mjs'

const room = new RoomClient({
  onChange(state, previous) {
    if (!state) return showSolo()
    if (state.run && state.run.id !== previous?.run?.id) {
      playTogether(state.run.files, state.run.startAt - room.now(), state.run.id)
    }
    updateRoom(state, previous)
  },
  onError(error) {
    showNotice(error.message)
  },
})
if (!await room.resume()) showRoomEntry()
```

`state`는 입장 전과 퇴장 후에 null이다. 각 변경 때 받는 상태는 읽기 전용으로 다룬다. 닉네임, 메시지와 코드는 DOM의 textContent 또는 value로 넣는다.

| 필드 | 의미 |
|---|---|
| code, slot, invite | 방 코드, 내 자리 0 또는 1, LAN 주소 후보 또는 null |
| mission, epoch, version | 0은 만남의 섬, 1~8은 임무. epoch는 임무 교체마다, version은 방 갱신마다 증가 |
| files, revisions | 미전송 편집을 포함한 두 문자열과 서버가 확인한 두 버전 |
| players | 자리별 null 또는 이름 name, online, ready, finished, x, z, dir, emote, emoteId, cursor |
| cursor | null 또는 file, start, end. 브라우저 textarea와 같은 UTF-16 위치 |
| run | null 또는 id, files, startAt. startAt은 서버 기준 Unix 밀리초 |
| chat, completed | 메시지의 id, slot, name, text와 완료한 임무 번호 목록 |
| connected, pending | 연결 상태와 미전송 편집 여부 |
| conflict | null 또는 사본의 file, text, mission. 여러 개면 하나씩 처리 |

| 호출 | 동작 |
|---|---|
| await create(name), await join(code, name) | 새 방 개설 또는 참가 |
| await resume(), await leave() | 탭 복구 성공 여부 반환 또는 자리 해제 |
| move(x, z, dir), cursor(file, start, end) | 이동과 선택 범위를 약 85ms 간격으로 합쳐 보냄. x와 z는 ±8 이내, dir은 라디안 |
| await emote(0~5), await say(text) | 표정과 짧은 채팅 |
| await select(id) | 0~8로 임무 변경. 입력 대기분을 먼저 전송 |
| edit(file, text, start, end) | 0 또는 1번 파일에 즉시 반영. 실패 시 false 반환. 선택 범위를 생략하면 문서 끝 |
| await flush() | 대기 중인 코드 전송이 끝날 때까지 기다림 |
| resolveConflict(useLocal) | true이면 해당 임무에서 사본 적용, false이면 사본을 버리고 공유본 유지 |
| await ready(value = true) | 준비 또는 준비 취소. 둘 다 준비하면 공통 실행 시작 |
| await cancel(runId), await finish(ok, runId) | 공동 실행 중지 또는 내 결과 보고. 지연된 결과에는 시작 시 받은 id를 명시 |
| now(), dispose() | 서버 시각 추정, 또는 자리 해제 없이 통신과 타이머 중지 |

비동기 호출의 오류는 호출부에서 처리한다. 자동 전송과 접속 복구 관련 안내는 `onError`로 받는다. 실행은 `run.id`가 바뀔 때 한 번만 시작하고 `run`이 사라지면 해당 재생을 종료한다. 위치, 커서, 접속 갱신도 `onChange`를 부르므로 편집기 내용이 바뀔 때만 텍스트를 교체한다. 한글 조합 중에는 조합을 끝낸 다음 화면에 반영한다.

## 검증

```sh
node --test tests/rooms.test.mjs tests/sync.test.mjs tests/server.test.mjs
```

임시 루프백 서버 두 자리에서 동시 편집, 응답 순서 역전, 응답 유실, 탭 복구와 만료, 초대 및 인원 제한, 함께 실행과 중지, 임무 전환과 접근 제한을 확인한다. 편집 연산은 고정 시드로 만든 2,500쌍의 복합 변경이 같은 결과로 합쳐지는지 검사한다.

## 같은 네트워크에서 바로 열기

`npm run dev:lan`은 실제 기기에 연결된 사설 IPv4 주소 하나로만 실행하는 손님 모드다. 호스트와 친구가 터미널에 나온 동일한 주소로 접속한다. 이 명령은 OhAuth 설정과 계정 저장소를 사용하지 않는다. 여러 네트워크가 있다면 `HOST`로 사용할 주소를 지정한다. 실행 대상 네트워크의 다른 기기도 사이트를 열 수 있으므로 신뢰하는 Wi-Fi에서만 사용한다. 로그인한 채 다른 기기와 플레이하려면 [OhAuth 등록 환경](auth.md)을 사용한다.

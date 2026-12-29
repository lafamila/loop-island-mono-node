# Blender에서 루프 아일랜드 만들기

![편집용 미니어처 장면](studio.png)

[편집 가능한 원본](LoopIsland.blend)을 열면 모리와 첫 등대가 배치된 스튜디오가 보인다. Outliner에서 숨겨진 `Kit` 컬렉션을 켜면 두 캐릭터의 부품, 모자와 지역별 소품 65종을 각각 편집할 수 있다. Blender를 설치하지 않아도 브라우저에서 바로 플레이할 수 있다.

## 제작 과정

- [mori.py](mori.py)는 몸체, 얼굴, 눈, 새싹과 나리의 토끼 귀, 나비넥타이, 장화와 모자를 만든다. 눈과 팔다리를 분리해 걸음, 점프, 인사와 승리 자세에 재사용한다.
- [meadow.py](meadow.py)와 [biomes.py](biomes.py)는 층이 있는 부유섬, 풀과 덩굴, 단풍나무와 그네, 작은 게와 여우, 등불 나무와 황동 천문대를 만든다.
- [signals.py](signals.py)와 [harbor.py](harbor.py)는 별빛, 스위치, 다리와 등대, 만남의 섬의 문, 우편함과 회전하는 풍차를 만든다.
- [geometry.py](geometry.py)는 Blender의 bmesh로 형태를 구성한다. 경계와 색이 다른 정점을 분리하고 BVH 교차 검사로 주변 물체가 가리는 빛을 정점마다 굽는다.
- [build.py](build.py)는 장면과 조명, 카메라를 배치하고 Cycles로 초상화 두 장, 스테이지 선택용 섬 네 장과 스튜디오를 렌더링한다. 원본 파일은 공용 모델을 함께 배치한 카탈로그다. 실행 시의 섬 배치는 [island.mjs](../public/scene/island.mjs)와 [hub.mjs](../public/scene/hub.mjs)가 담당한다.

## 재생성하기

Blender 5.0.1과 Python 3.13 환경의 MCP for Blender 2.7.0으로 제작했다. 워크스페이스에서 사용한 명령은 다음과 같다.

```sh
cd /Users/lafamila/work/teddy/loop-island-web-node
../.dev/puff-rush/mcp-env/bin/python modeling/mcp_build.py
node --test tests/models.test.mjs
```

다른 환경에서는 `mcp-for-blender`가 준비된 Python으로 같은 진입점을 실행한다. 실행 파일이 기본 위치에 없으면 `BLENDER_BIN`으로 지정한다. macOS에서 GPU 초기화가 제한된 환경은 피한다. 기존 창에 연결하지 않고 임시 설정으로 별도의 헤드리스 Blender를 시작한다.

[mcp_build.py](mcp_build.py)가 stdio MCP 클라이언트로 서버의 도구 목록을 확인하고 `execute_blender_code`로 제작 스크립트를 실행한다. [headless_addon.py](headless_addon.py)는 서버에 포함된 애드온의 처리기를 Blender 메인 스레드에서 호출한다. 임시 루프백 포트에서 이 프로젝트의 지정된 제작 스크립트와 상태 확인 요청만 받는다. 내보내기가 끝나면 임시 서버와 Blender는 종료된다. 게임을 플레이할 때 이 경로는 실행되지 않는다.

제작 스크립트를 다시 실행하면 원본과 모델 파일, 초상화가 바뀐다. 직접 편집한 원본은 다른 이름으로 저장한 후 재생성한다.

## 웹 모델 형식

`public/models/island.bin`은 길이를 앞에 붙인 JSON 헤더와 정점, 인덱스 순이다. 각 부품의 시작 인덱스와 인덱스 수는 헤더의 parts에서 찾는다. 정점 하나는 20바이트다. 위치는 Float32 3개, 법선과 주변광은 Int8 4개, sRGB와 발광량은 Uint8 4개다. 삼각형 인덱스는 Uint32다. 수치 데이터는 리틀엔디언이며 브라우저 좌표계의 +Y가 위쪽, +Z가 정면이다. 브라우저에서 WebGL 2가 꺼져 있어도 같은 정점을 소프트웨어로 투영한다.

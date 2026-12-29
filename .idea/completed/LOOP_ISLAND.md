---
status: COMPLETED
summary: "Seed 컴파일러, 3D 퍼즐, 실시간 공동 편집과 OhAuth 로그인"
repos: [loop-island-web-node]
---
# 루프 아일랜드 구현과 검토

[워크스페이스 계획](../../../.idea/completed/LOOP_ISLAND.md)에 따라 제작했다.

1. `public/seed`에서 입력을 토큰화하고 바이트코드로 컴파일한다. 내장 함수 경계, 타입, 호출 깊이, 자료구조 크기와 실행 예산은 Node 테스트로 검증한다.
2. `public/game`에서 24단계의 38개 지도, 협동 미션 8개를 판정한다. 싱글 예제의 이동 수는 별도 너비 우선 탐색으로 검산한다. 두 로봇은 같은 박자의 정보를 읽고 함께 이동한다.
3. `modeling`에서 Blender MCP를 통해 65개 메시와 원본, 초상화, 지역 썸네일을 제작한다. `public/scene`은 WebGL 2와 소프트웨어 모드에서 이 데이터를 사용한다.
4. `public/ui`와 `public/net`, `server`에서 코드 편집, 디버깅, 두 사용자의 편집 병합, 접속 복구, OhAuth와 계정별 저장을 연결한다.
5. Node, TypeScript, Biome, 전용 Chromium 헤드리스 셸에서 확인한다. 격리한 실제 OhAuth 서버로 두 명의 가입부터 로그인·공동 해결·저장·로그아웃까지 확인한다.

[실행 및 검증 안내](../../README.md) · [테스트 기록](../../docs/verification.md) · [로그인 설정](../../docs/auth.md)

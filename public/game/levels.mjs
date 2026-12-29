export const chapters = ['푸른 초원', '산호 해안', '단풍 숲', '별빛 군도']

// 각 스테이지의 예제는 시작 코드에서 한 부분을 고친 풀이 중 하나다.
// 채점은 이 문자열과 비교하지 않고 실제 동작과 사용한 문법으로 한다.
function example(starter, before, after) {
  if (!starter.includes(before) || starter.indexOf(before) !== starter.lastIndexOf(before))
    throw new Error('예제에서 고칠 부분을 정확히 한 곳 지정하세요. ' + before)
  return {starter, solution: starter.replace(before, after)}
}

const meadows = [
  {
    title: '첫 번째 별빛',
    concept: '명령과 순서',
    goal: '별빛 3개를 모아 도착 발판까지 가세요.',
    lesson: '모리는 위에서 아래로 한 줄씩 읽어요. step() 한 번에 한 칸을 걷고, 별빛은 밟으면 모아요.',
    commands: ['step'],
    requires: [], par: 4,
    maps: [['>***G']],
    hints: [
      '출발한 칸은 빼고, 도착할 칸까지 세어 보세요.',
      '지금 코드를 실행하면 두 번째 별빛에서 멈춰요. 그 앞에 두 칸이 더 있네요.',
      '맨 아래에 step()을 두 줄 더 적어 보세요. 괄호도 한 쌍씩 붙여요.',
    ],
    ...example(`// 한 번에 한 칸씩 걸어요
step()
step()`, 'step()\nstep()', 'step()\nstep()\nstep()\nstep()'),
    explanation: '별빛 3칸과 도착 발판 1칸을 합쳐 네 걸음이에요. // 뒤는 설명이라 모리가 건너뛰어요.',
  },
  {
    title: '바람이 꺾이는 곳',
    concept: '방향 전환',
    goal: '모리의 오른쪽으로 돌아 굽은 길을 따라가세요.',
    lesson: 'right()는 모리가 바라보는 쪽을 기준으로 오른쪽으로 90도 돌아요. 발은 지금 칸에 그대로 있어요.',
    commands: ['step', 'right', 'left'],
    requires: [], par: 5,
    maps: [['>**', '  *', '  G']],
    hints: [
      '화면의 오른쪽과 모리의 오른쪽은 다를 수 있어요. 모리가 보는 쪽을 따라가 보세요.',
      '두 걸음 뒤가 모퉁이예요. 다음 발을 떼기 전에 몸을 돌려요.',
      '두 번째 step() 다음에 right()를 넣고, 남은 두 걸음을 걸어요.',
    ],
    ...example(`step()
step()
// 여기서 방향을 바꿔요
step()
step()`, '// 여기서 방향을 바꿔요', 'right()'),
    explanation: '먼저 두 칸 걷고, 제자리에서 오른쪽으로 돌고, 다시 두 칸을 걸어요. 같은 step()도 방향에 따라 목적지가 달라져요.',
  },
  {
    title: '민들레 점프',
    concept: '동작 조합',
    goal: '빈틈을 뛰어넘은 뒤 왼쪽 길을 따라가세요.',
    lesson: 'jump()는 바로 앞의 빈 한 칸을 뛰어넘어 두 칸 앞에 착지해요. left()는 제자리에서 왼쪽으로 돌아요.',
    commands: ['step', 'jump', 'left', 'right'],
    requires: [], par: 5,
    maps: [['   G', '   *', '>* *']],
    hints: [
      '모리의 바로 앞에는 아직 발판이 있어요. 먼저 걸어서 틈 가까이 가세요.',
      '도약 한 번이 두 칸을 이동해요. 착지하고 왼쪽으로 돌면 도착 발판이 보여요.',
      '첫 번째 step() 다음에 jump()를 한 줄 넣어 보세요.',
    ],
    ...example(`step()
// 한 칸이 비었어요
left()
step()
step()`, '// 한 칸이 비었어요', 'jump()'),
    explanation: '걷기 한 번과 점프 한 번으로 세 칸 앞으로 가요. 착지할 칸을 먼저 확인하는 습관이 앞으로의 길찾기에 유용해요.',
  },
  {
    title: '여섯 걸음의 리듬',
    concept: '횟수 반복',
    goal: 'repeat로 여섯 걸음을 한 번에 보내세요.',
    lesson: 'repeat (횟수) { 명령 }은 중괄호 안을 정해진 횟수만큼 실행해요. 한 블록에 여러 명령을 담아도 돼요.',
    commands: ['step'],
    requires: ['repeat'], par: 6,
    maps: [['v', '*', '.', '*', '*', '*', 'G']],
    hints: [
      '별빛이 없는 발판도 한 걸음이에요.',
      '지금 블록에는 step() 한 개가 있어요. 반복한 횟수와 걸음 수가 같아요.',
      'repeat 옆의 3을 6으로 바꿔 보세요.',
    ],
    ...example(`repeat (3) {
  step()
}`, '(3)', '(6)'),
    explanation: '한 걸음을 여섯 번 반복했어요. 두 걸음을 넣고 세 번 반복해도 같은 자리에서 끝나요.',
  },
  {
    title: '길이를 기억하는 씨앗',
    concept: '변수와 대입',
    goal: '변수에 첫 길과 둘째 길의 길이를 차례로 담으세요.',
    lesson: 'let n = 3은 n이라는 이름으로 3을 기억해요. 그 뒤에 n = 2라고 쓰면 같은 이름에 새 값을 넣어요.',
    commands: ['step', 'right'],
    requires: ['let', 'repeat'], par: 6,
    maps: [['**G', '*  ', '.  ', '^  ']],
    hints: [
      '오른쪽으로 돌기 전에는 세 걸음, 돈 뒤에는 두 걸음이 필요해요.',
      '첫 repeat가 끝난 뒤에 n을 고쳐도 이미 걸은 세 칸은 바뀌지 않아요.',
      'right() 아래의 n = 1을 n = 2로 바꿔 보세요.',
    ],
    ...example(`let n = 3
repeat (n) { step() }
right()
n = 1
repeat (n) { step() }`, 'n = 1', 'n = 2'),
    explanation: '첫 반복이 n을 읽을 때는 3, 두 번째로 읽을 때는 2예요. 값을 다시 넣을 때는 let을 붙이지 않아요.',
  },
  {
    title: '잠에서 깬 다리',
    concept: '상수 · 타입 · 연산',
    goal: '상수로 거리를 계산하고 스위치를 밟아 다리를 여세요.',
    lesson: 'const는 값을 바꿀 수 없는 상수예요. Number는 숫자 타입이고 +는 두 수를 더해요. 스위치를 밟으면 다리가 계속 열려 있어요.',
    commands: ['step', 'right'],
    requires: ['const', 'type', 'operator'], par: 7,
    maps: [['>**S', '   B', '   *', '   G']],
    hints: [
      '첫 직선에는 별빛 두 개와 그 너머의 스위치 한 개가 있어요.',
      '스위치까지의 거리와, 거기서 다리를 건너 도착하기까지의 거리가 같아요.',
      'let n = lights + 1로 계산하세요. 두 repeat가 같은 n을 읽어요.',
    ],
    ...example(`const lights: Number = 2
let n = lights
repeat (n) { step() }
right()
repeat (n) { step() }`, 'let n = lights', 'let n = lights + 1'),
    explanation: '바뀌지 않는 별빛 개수 2에 스위치 한 칸을 더해 3을 만들었어요. 같은 거리를 두 번 써서 첫 등대에 빛이 돌아왔어요.',
  },
]

const coast = [
  {
    title: '두 갈래 조수',
    concept: '조건문과 참·거짓',
    goal: '첫 칸에 길이 있으면 걷고, 비었으면 뛰세요.',
    lesson: 'ahead()는 앞에 발판이 있으면 true, 없으면 false를 돌려줘요. 이 두 값의 타입은 Bool이에요. if는 참일 때, else는 거짓일 때 실행돼요.',
    commands: ['ahead', 'step', 'jump'],
    requires: ['if'], par: 3,
    maps: [['>**G'], ['> **G']],
    hints: [
      '두 지도를 비교해 보세요. 뒤쪽 두 걸음은 같고, 출발 직후의 길만 달라요.',
      '첫 지도에서는 if 블록이 실행돼요. 두 번째 지도에서는 어느 블록이 실행될까요?',
      'else 안의 step()을 jump()로 바꾸세요. 뒤의 두 걸음은 공통이니 밖에 둬요.',
    ],
    ...example(`const safe: Bool = ahead()
if (safe) {
  step()
} else {
  step()
}
step()
step()`, 'else {\n  step()', 'else {\n  jump()'),
    explanation: '하나의 코드가 서로 다른 첫 칸에 맞춰 동작을 골라요. 둘 다 똑같이 할 일은 조건문 밖에 한 번만 적어요.',
  },
  {
    title: '길어지는 모래톱',
    concept: '조건 반복',
    goal: '길이가 달라도 도착 발판에 서면 멈추세요.',
    lesson: 'while은 매번 조건을 검사해 참일 때만 반복해요. starAhead()는 바로 앞의 별빛을, onGoal()은 지금 도착했는지를 확인해요. !는 참과 거짓을 뒤집어요.',
    commands: ['onGoal', 'starAhead', 'step'],
    requires: ['while'], par: 6,
    maps: [['>*.G'], ['G*..**<'], ['v', '*', 'S', 'B', '*', 'G']],
    hints: [
      '앞에 별빛이 없어도 아직 갈 길이 남을 수 있어요.',
      '도착했다는 조건을 뒤집으면, 아직 걸어야 한다는 조건이 돼요.',
      'while (!onGoal())을 써 보세요. 도착 후에는 조건이 false가 돼요.',
    ],
    ...example(`while (starAhead()) {
  step()
}`, 'starAhead()', '!onGoal()'),
    explanation: '몸통에서 걸을 때마다 위치가 바뀌어요. 그래서 도착할 때 검사 결과가 바뀌고 반복이 끝나요.',
  },
  {
    title: '파도 타기',
    concept: '반복 속의 분기',
    goal: '매번 앞을 살피고 틈이 있을 때만 뛰세요.',
    lesson: 'canJump()는 한 칸이 비고 그 뒤에 착지할 발판이 있는지 확인해요. 위치에 따라 결과가 바뀌니 반복 안에서 물어보세요.',
    commands: ['onGoal', 'ahead', 'canJump', 'step', 'jump'],
    requires: ['while', 'if'], par: 5,
    maps: [['>* * *G'], ['> **. *G'], ['G * * *<']],
    hints: [
      '첫 지도는 걷기로 시작하지만 두 번째는 점프로 시작해요.',
      '조건이 참이면 jump(), 거짓이면 step()이 실행되어야 해요.',
      'if의 조건을 canJump()로 바꾸세요. while 조건은 그대로 둬요.',
    ],
    ...example(`while (!onGoal()) {
  if (ahead()) {
    jump()
  } else {
    step()
  }
}`, 'ahead()', 'canJump()'),
    explanation: '한 번 검사한 값을 계속 쓰면 길이 바뀌는 순간 실패해요. 매번 새 위치에서 다음 한 동작을 고르면 돼요.',
  },
  {
    title: '게의 짝수 걸음',
    concept: 'for와 나머지',
    goal: '네 번 행동해요. 0과 2에서는 걷고 1과 3에서는 뛰세요.',
    lesson: 'for (시작; 조건; 갱신)은 매 회차 번호를 기억해요. %는 나눈 나머지, ==는 두 값이 같은지 묻는 연산자예요.',
    commands: ['step', 'jump'],
    requires: ['for', 'if'], par: 4,
    maps: [['>* ** G']],
    hints: [
      'i는 0부터 시작해요. i가 4가 되면 조건이 거짓이 되어 끝나요.',
      '0, 1, 2, 3을 각각 2로 나눈 나머지는 0, 1, 0, 1이에요.',
      '걷는 쪽의 조건을 i % 2 == 0으로 맞춰 보세요.',
    ],
    ...example(`for (let i = 0; i < 4; i = i + 1) {
  if (i % 2 == 1) { step() }
  else { jump() }
}`, '== 1', '== 0'),
    explanation: '짝수 차례와 홀수 차례를 나눠 걷기와 뛰기를 번갈아 했어요. 행동은 네 번, 이동한 거리는 여섯 칸이에요.',
  },
  {
    title: '자라는 산호',
    concept: '중첩 반복',
    goal: '한 칸, 두 칸, 세 칸씩 자라는 길의 규칙을 찾으세요.',
    lesson: '바깥 반복은 몇 번째 길인지 세고, 안쪽 반복은 그 길의 걸음 수를 세요. 안쪽에서도 바깥 변수의 값을 읽을 수 있어요.',
    commands: ['step', 'right'],
    requires: ['for', 'repeat'], par: 8,
    maps: [['  >*', '   *', 'G***'], ['***G', '*   ', '*<  ']],
    hints: [
      '첫 직선은 한 칸이에요. 오른쪽으로 돌 때마다 직선이 한 칸씩 길어져요.',
      '바깥 반복의 n은 이미 1, 2, 3으로 바뀌고 있어요.',
      '안쪽을 repeat (n)으로 바꿔 보세요. 마지막에는 더 돌지 않아도 돼요.',
    ],
    ...example(`for (let n = 1; n <= 3; n = n + 1) {
  repeat (1) { step() }
  if (n < 3) { right() }
}`, 'repeat (1)', 'repeat (n)'),
    explanation: '바깥 반복 세 번 동안 안쪽 step()은 1 + 2 + 3번 실행돼요. 회전 두 번을 더하면 총 여덟 번이에요.',
  },
  {
    title: '해류의 길잡이',
    concept: '센서로 길 찾기',
    goal: '세 해안에서 같은 코드로 모퉁이를 돌아 등대를 밝히세요.',
    lesson: '앞이 막힐 때만 양옆을 확인해요. rightOpen()은 오른쪽 발판, leftOpen()은 왼쪽 발판을 봐요. 센서 자체는 몸을 돌리지 않아요.',
    commands: ['step', 'left', 'right', 'ahead', 'rightOpen', 'leftOpen', 'onGoal'],
    requires: ['while', 'if'], par: 11,
    maps: [
      ['>*S  ', '  B  ', '  *.*', '    G'],
      ['  *.G', '  *  ', '  B  ', '>*S  '],
      ['v    ', '*    ', '**S  ', '  B  ', '  **G'],
    ],
    hints: [
      '여기는 끊긴 길이 없어요. 다리가 나오기 전에는 스위치를 밟게 돼요.',
      'if (!ahead()) 안에서 오른쪽이 열렸는지 확인하고 어느 쪽으로 돌지 정해 보세요.',
      '앞이 막혔을 때 if (rightOpen()) { right() } else { left() }로 옆길을 골라요.',
    ],
    ...example(`while (!onGoal()) {
  // 앞이 막혔을 때 방향을 정해요
  step()
}`, '  // 앞이 막혔을 때 방향을 정해요', `  if (!ahead()) {
    if (rightOpen()) { right() }
    else { left() }
  }`),
    explanation: '어느 지도든 모퉁이에서는 갈 수 있는 옆길이 하나예요. 이 성질 덕분에 모양을 외우지 않고도 두 번째 등대를 찾았어요.',
  },
]

const grove = [
  {
    title: '메아리 계단',
    concept: '함수와 매개변수',
    goal: '걸음 수를 받아 걷는 함수를 세 번 불러 보세요.',
    lesson: 'fn walk(n)으로 새 명령을 만들어요. walk(2)를 부르면 함수 안에서 n은 2가 돼요. 부를 때마다 다른 값을 줄 수 있어요.',
    commands: ['step', 'left', 'right'],
    requires: ['function'], par: 9,
    maps: [['  **G', '  *  ', '  *  ', '>**  ']],
    hints: [
      '계단의 세 직선은 각각 두 칸, 세 칸, 두 칸이에요.',
      'walk(3)을 불러도 두 칸만 걷네요. 함수 안에서 어떤 수를 반복하고 있나요?',
      '고정된 2 대신 매개변수를 넣어 repeat (n)으로 바꿔 보세요.',
    ],
    ...example(`fn walk(n) {
  repeat (2) { step() }
}
walk(2)
left()
walk(3)
right()
walk(2)`, 'repeat (2)', 'repeat (n)'),
    explanation: '걸음을 묶어 walk라는 이름을 붙였어요. 함수 하나를 제대로 고치면 그 함수를 쓰는 세 곳에 모두 반영돼요.',
  },
  {
    title: '다람쥐의 거리계',
    concept: '함수의 반환값',
    goal: '남은 별빛으로 걸음 수를 계산해 돌려주세요.',
    lesson: 'return은 함수를 끝내고 부른 곳으로 값을 돌려줘요. 이 길에는 별빛이 없는 발판이 도착 지점 한 칸뿐이에요.',
    commands: ['starsLeft', 'step'],
    requires: ['function', 'operator'], par: 6,
    maps: [['G**<'], ['G*****<'], ['v', '*', '*', '*', 'G']],
    hints: [
      'starsLeft()는 앞으로 모아야 할 별빛의 개수예요. 지도마다 값이 달라요.',
      '별빛이 두 개라면 도착 발판까지는 세 걸음을 가야 해요.',
      '함수 안에서 return starsLeft() + 1로 한 걸음을 더 돌려주세요.',
    ],
    ...example(`fn distance() {
  return starsLeft()
}
let n = distance()
repeat (n) { step() }`, 'return starsLeft()', 'return starsLeft() + 1'),
    explanation: '함수는 출발할 때 셈을 한 번만 해요. 그 뒤 별빛이 줄어도 계산해 둔 n은 그대로라서 마지막 한 칸까지 걸어요.',
  },
  {
    title: '세 장의 여행표',
    concept: '배열과 인덱스',
    goal: '여행표 세 장에서 각 구간의 걸음 수를 꺼내세요.',
    lesson: '배열은 값들을 차례로 담아요. 첫 번째 자리는 0번이에요. [3, 1, 2]의 0번은 3, 1번은 1, 2번은 2예요.',
    commands: ['step', 'right', 'left'],
    requires: ['array', 'index'], par: 8,
    maps: [['>**S  ', '   B*G']],
    hints: [
      '스위치까지 세 걸음, 다리 위까지 한 걸음이에요. 거기서 왼쪽으로 돌아요.',
      '지금 코드는 두 번째 표를 두 번 읽고 있어요.',
      '마지막 반복에서 세 번째 표를 읽도록 legs[2]를 써 보세요.',
    ],
    ...example(`let legs = [3, 1, 2]
repeat (legs[0]) { step() }
right()
repeat (legs[1]) { step() }
left()
repeat (legs[1]) { step() }`, 'left()\nrepeat (legs[1])', 'left()\nrepeat (legs[2])'),
    explanation: '0번부터 차례로 3, 1, 2를 꺼냈어요. 배열의 길이가 3일 때 마지막 인덱스는 2예요.',
  },
  {
    title: '단풍길 우체국',
    concept: '문자열과 배열 순회',
    goal: '두 걸음마다 편지의 L 또는 R을 읽고 방향을 정하세요.',
    lesson: '따옴표로 감싼 "L"과 "R"은 String 타입의 글자예요. len(배열)은 원소 개수예요. i++로 번호를 1씩 늘리며 모든 글자를 읽어요.',
    commands: ['step', 'left', 'right'],
    requires: ['array', 'index', 'for'], par: 11,
    maps: [['  ***', '  * *', '>** G']],
    hints: [
      '처음 두 칸을 걸은 뒤 왼쪽으로 한 번, 오른쪽으로 두 번 꺾어요.',
      '첫 글자와 둘째 글자는 맞아요. 마지막 글자는 어느 방향이어야 할까요?',
      'turns를 ["L", "R", "R"]로 고쳐 보세요.',
    ],
    ...example(`let turns = ["L", "R", "L"]
step()
step()
for (let i = 0; i < len(turns); i++) {
  if (turns[i] == "R") { right() }
  else { left() }
  step()
  step()
}`, '["L", "R", "L"]', '["L", "R", "R"]'),
    explanation: 'i++는 i를 1 늘려요. 편지 세 글자를 하나씩 읽어, 방향이 달라도 똑같이 두 걸음씩 걸었어요.',
  },
  {
    title: '거꾸로 읽는 지도',
    concept: '배열 수정과 역순 탐색',
    goal: '지도 한 칸을 복구하고 맨 끝부터 거꾸로 읽으세요.',
    lesson: 'legs[i] = 값은 i번 자리만 바꿔요. 마지막 인덱스는 len(legs) - 1이에요. i--로 1씩 줄이며 0번까지 읽어요.',
    commands: ['step', 'right'],
    requires: ['array', 'index', 'for'], par: 9,
    maps: [['>**S', '   B', ' G**']],
    hints: [
      '스위치까지 세 걸음, 다리를 지나 모퉁이까지 두 걸음, 그 뒤 두 걸음이에요.',
      '지도를 거꾸로 읽으니 2번, 1번, 0번 순서예요. 가운데 수 하나만 틀려요.',
      'legs[1] = 2로 바꿔요. 같은 거리인 legs[0]을 대입해도 돼요.',
    ],
    ...example(`let legs = [2, 0, 3]
legs[1] = 1
for (let i = len(legs) - 1; i >= 0; i--) {
  repeat (legs[i]) { step() }
  if (i > 0) { right() }
}`, 'legs[1] = 1', 'legs[1] = legs[0]'),
    explanation: '배열은 [2, 2, 3]이 되고 읽는 순서는 3, 2, 2예요. 배열을 새로 만들지 않고 읽는 방향만 바꿨어요.',
  },
  {
    title: '돌아오는 숲길',
    concept: '스택과 되짚기',
    goal: '모든 별빛을 모은 뒤 온 길을 되짚어 출발점 뒤로 가세요.',
    lesson: 'push는 배열 끝에 하나를 넣고, pop은 끝에서 하나를 꺼내요. 마지막에 넣은 것이 먼저 나오는 스택에 돌아올 때의 회전을 쌓아요.',
    commands: ['step', 'left', 'right', 'ahead', 'rightOpen', 'onGoal', 'starsLeft'],
    requires: ['array', 'while', 'if'], par: 27,
    maps: [
      ['G>**  ', '   *  ', '   ***'],
      ['   ***S', '   *  B', 'G>**  *'],
    ],
    hints: [
      '도착 발판은 등 뒤에 있어요. 우선 앞으로 진행하다가 마지막 별빛에서 두 번 돌아요.',
      '갈 때 오른쪽으로 돌았던 모퉁이는 올 때 왼쪽으로 돌아야 해요. 반대도 마찬가지예요.',
      '돌아올 때 왼쪽으로만 도는 줄을 if (pop(back) == "R") { right() } else { left() }로 바꿔 보세요.',
    ],
    ...example(`let back = []
while (starsLeft() > 0) {
  if (!ahead()) {
    if (rightOpen()) {
      right()
      push(back, "L")
    } else {
      left()
      push(back, "R")
    }
  }
  step()
}
left()
left()
while (!onGoal()) {
  if (!ahead()) {
    // 기록에서 방향을 꺼내요
    left()
  }
  step()
}`, '    // 기록에서 방향을 꺼내요\n    left()', `    if (pop(back) == "R") { right() }
    else { left() }`),
    explanation: '마지막에 만났던 모퉁이가 돌아올 때는 첫 모퉁이예요. 반대 방향을 쌓았다가 역순으로 꺼내 세 번째 등대에 도착했어요.',
  },
]

const night = [
  {
    title: '별지기의 설계도',
    concept: '클래스와 객체',
    goal: '두 걸음을 걷는 객체를 만들어 별빛 길을 건너세요.',
    lesson: 'class는 설계도예요. new로 설계도에서 실제 객체를 만들어요. 객체에 속한 함수인 메서드는 bot.walk()처럼 점을 찍어 불러요.',
    commands: ['step', 'right', 'left'],
    requires: ['class'], par: 8,
    maps: [['>**  ', '  *  ', '  **G']],
    hints: [
      '계단 세 구간은 모두 두 칸씩이에요.',
      '설계도 안의 walk() 하나로 세 구간을 모두 걸을 수 있어요.',
      'walk() 메서드 안에 step()을 한 줄 더 적어 보세요.',
    ],
    ...example(`class Buddy {
  fn walk() {
    step()
  }
}
let bot = new Buddy()
bot.walk()
right()
bot.walk()
left()
bot.walk()`, '    step()', '    step()\n    step()'),
    explanation: 'Buddy는 설계도 이름이고 bot은 그 설계도로 만든 객체예요. 같은 객체에 walk()를 세 번 부탁했어요.',
  },
  {
    title: '쌍둥이 나침반',
    concept: '생성자와 속성',
    goal: '짧은 길은 스위치까지 왕복하고 긴 길은 다리를 건너세요.',
    lesson: 'constructor는 new로 객체를 만들 때 실행돼요. this는 지금 다루는 객체예요. this.n에 저장한 수는 각 객체가 따로 기억해요.',
    commands: ['step', 'left'],
    requires: ['class', 'constructor'], par: 14,
    maps: [['  S    ', '  *    ', '>**B**G']],
    hints: [
      '먼저 두 걸음 걷고 왼쪽 스위치까지 두 칸을 왕복해요. 다리가 열리면 도착 발판까지 네 칸이에요.',
      'new Sail(2)와 new Sail(4)는 서로 다른 값을 보내요. 생성자가 그 값을 쓰고 있나요?',
      '생성자 안을 this.n = distance로 바꿔 보세요.',
    ],
    ...example(`class Sail {
  constructor(distance) {
    this.n = 2
  }
  fn go() {
    repeat (this.n) { step() }
  }
}
let small = new Sail(2)
let big = new Sail(4)
small.go()
left()
small.go()
left()
left()
small.go()
left()
big.go()`, 'this.n = 2', 'this.n = distance'),
    explanation: '두 객체 모두 go()를 쓰지만 small은 2, big은 4를 기억해요. small을 여러 번 불러도 big의 거리는 그대로예요.',
  },
  {
    title: '날개를 물려받다',
    concept: '상속',
    goal: '부모의 걷기에 점프를 더해 스위치까지 날아가세요.',
    lesson: 'class Kite extends Sail은 Sail의 기능을 이어받아요. Kite의 메서드 안에서도 this.walk()로 물려받은 동작을 부를 수 있어요.',
    commands: ['step', 'jump', 'right'],
    requires: ['inheritance'], par: 8,
    maps: [['>** **S', '      B', '      G']],
    hints: [
      '두 칸을 걷고 틈을 넘으면 스위치까지 두 걸음이 남아요.',
      'Kite에 walk()를 다시 적지 않아도 Sail이 가진 두 걸음을 쓸 수 있어요.',
      'fly() 안의 jump() 다음 줄에 this.walk()를 넣어 보세요.',
    ],
    ...example(`class Sail {
  fn walk() {
    step()
    step()
  }
}
class Kite extends Sail {
  fn fly() {
    jump()
  }
}
let kite = new Kite()
kite.walk()
kite.fly()
right()
kite.walk()`, '    jump()', '    jump()\n    this.walk()'),
    explanation: 'Kite는 부모의 walk()를 그대로 쓰면서 fly()도 할 수 있어요. 부모에게서 가져온 기능을 조합해 더 긴 동작을 만들었어요.',
  },
  {
    title: '한 이름, 두 항로',
    concept: '다형성 · 오버로딩',
    goal: 'go에 숫자를 주면 걷고, 글자를 주면 돌게 하세요.',
    lesson: '한 클래스에 이름이 같고 매개변수의 타입이나 개수가 다른 메서드를 만들 수 있어요. 어떤 값을 보냈는지로 맞는 메서드를 고르는 게 오버로딩이에요.',
    commands: ['step', 'right', 'left'],
    requires: ['overload'], par: 10,
    maps: [['>**   ', '  *   ', '  S   ', '  B**G']],
    hints: [
      '첫 길은 두 칸이에요. 그다음에는 오른쪽으로 꺾어 세 칸을 가요.',
      'go("R")이 보낸 값은 글자예요. 두 메서드의 매개변수에 적은 타입을 살펴보세요.',
      '두 번째 go의 선언을 fn go(side: String)으로 바꾸면 "R"과 "L"을 받을 수 있어요.',
    ],
    ...example(`class Pilot {
  fn go(n: Number) {
    repeat (n) { step() }
  }
  fn go(side: Bool) {
    if (side == "R") { right() }
    else { left() }
  }
}
let p = new Pilot()
p.go(2)
p.go("R")
p.go(3)
p.go("L")
p.go(3)`, 'side: Bool', 'side: String'),
    explanation: 'p.go(2)는 숫자용 메서드를, p.go("R")은 글자용 메서드를 불러요. 같은 이름을 여러 방식으로 쓸 수 있어요.',
  },
  {
    title: '종이배와 하늘배',
    concept: '다형성 · 오버라이딩',
    goal: '똑같은 go() 신호에 하늘배만 점프하도록 바꾸세요.',
    lesson: '자식 클래스가 부모의 메서드를 같은 이름과 매개변수로 다시 정의하면 오버라이딩이에요. 같은 호출이라도 실제 객체에 따라 동작이 달라져요.',
    commands: ['step', 'jump'],
    requires: ['override', 'index'], par: 4,
    maps: [['>* S BG'], ['v', '*', ' ', '*', ' ', '*', 'G']],
    hints: [
      '모리는 걷고, 뛰고, 뛰고, 걸어야 해요. 배열에는 이미 그 순서대로 배가 있어요.',
      'Pilot의 go()는 걷기 그대로 두세요. Wing의 go()는 무엇을 해야 할까요?',
      'class Wing extends Pilot 안에 fn go() { jump() }를 적어 보세요.',
    ],
    ...example(`class Pilot {
  fn go() { step() }
}
class Wing extends Pilot {
  // 하늘배만의 go()를 만들어요
}
let crew = [
  new Pilot(), new Wing(),
  new Wing(), new Pilot()
]
for (let i = 0; i < len(crew); i++) {
  crew[i].go()
}`, '// 하늘배만의 go()를 만들어요', 'fn go() { jump() }'),
    explanation: '반복문에는 go() 한 종류만 있어요. 배열에서 Pilot을 꺼냈을 때는 걷고, Wing을 꺼냈을 때는 점프했어요.',
  },
  {
    title: '마지막 등대',
    concept: '종합 모험 · 경로 탐색',
    goal: '하나의 탐색기로 세 길을 건너 마지막 등대를 밝히세요.',
    lesson: '&&는 양쪽이 모두 참일 때만 참이에요. 걷지도 뛰지도 못할 때 옆길을 찾고, 막다른 곳에서는 유턴해요. 방향을 정한 뒤에 배를 골라요.',
    commands: ['step', 'jump', 'left', 'right', 'onGoal', 'ahead', 'canJump', 'rightOpen', 'leftOpen'],
    requires: ['while', 'if', 'index', 'override'], par: 13,
    maps: [
      ['>**B* G', '  *    ', '  S    '],
      ['G**B   ', '   S   ', '   * **', '      *', '      ^'],
      ['v       ', '*       ', '** S    ', '   B    ', '   ** *G'],
    ],
    hints: [
      '첫 지도에서는 막다른 스위치를 밟고 돌아와요. 갈림길에서 오른쪽을 먼저 보면 열린 다리를 찾을 수 있어요.',
      'crew[0]은 걷는 배, crew[1]은 뛰는 배예요. canJump()의 결과에 따라 골라 보세요.',
      '마지막 crew[0].go()를 if (canJump()) { crew[1].go() } else { crew[0].go() }로 바꿔 보세요.',
    ],
    ...example(`class Pilot {
  fn go() { step() }
}
class Wing extends Pilot {
  fn go() { jump() }
}
let crew = [new Pilot(), new Wing()]
while (!onGoal()) {
  if (!ahead() && !canJump()) {
    if (rightOpen()) { right() }
    else if (leftOpen()) { left() }
    else { right() right() }
  }
  // 길에 맞는 배를 골라요
  crew[0].go()
}`, '  crew[0].go()', '  if (canJump()) { crew[1].go() }\n  else { crew[0].go() }'),
    explanation: '모리가 길을 읽고, 방향을 고르고, 배에 동작을 맡겨요. 세 번 다른 길을 같은 규칙으로 건너 네 섬의 등대를 모두 깨웠어요!',
  },
]

export const levels = [meadows, coast, grove, night].flatMap((stages, chapter) =>
  stages.map(({maps, ...stage}, index) => ({
    id: chapter * 6 + index + 1,
    chapter: chapter + 1,
    ...stage,
    cases: maps.map(rows => ({rows})),
  })),
)

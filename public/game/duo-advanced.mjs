// 각 파일에서 학습자가 완성할 부분만 초안과 예제로 나눈다.
// 채점은 두 파일을 실제로 돌려서 한다. 아래 예제의 문법이나 순서는 강제하지 않는다.
function files(mori, nari) {
  return {
    starter: [mori(false), nari(false)],
    solution: [mori(true), nari(true)],
  }
}

const walk = `fn walk(n) {
  repeat (n) { step() }
}`
const listen = `fn listen() {
  while (!heard()) { wait() }
}`
const turn = `fn turn(r) {
  if (r) { right() }
  else { left() }
}`

const tower = `class Tower {
  constructor(h) { this.h = h }
  fn atTop() {}
  fn visit() {
    left()
    repeat (this.h) { step() }
    this.atTop()
    right()
    right()
    repeat (this.h) { step() }
    left()
  }
}`

const follow = `fn follow(legs, turns) {
  for (let i = 0; i < len(legs); i++) {
    if (i > 0) {
      if (turns[i - 1] == "R") { right() }
      else { left() }
    }
    repeat (legs[i]) { step() }
  }
}`

export const advancedRoutes = [
  {
    chapter: 1,
    title: '풀잎으로 엮은 매듭',
    concept: '네 교차점과 시차',
    goal: '두 갈래 U자 길이 만나는 네 곳을 지나 같은 박자에 도착하세요.',
    lesson: '길이를 배열에 넣고 각 직선 사이에서 돌아요. 먼저 도착할 쪽은 여유가 두 박자예요. 언제 쉴지에 따라 부딪치는 곳이 달라져요.',
    commands: ['step', 'wait', 'left', 'right'],
    par: 16,
    finishTogether: true,
    rows: [
      '  . H  ',
      '  * .  ',
      '.*.*.*.',
      '  . * *',
      'G*.*.*.',
      '  .*.  ',
    ],
    starts: [[0, 2, 1], [2, 0, 2]],
    hints: [
      '모리는 가로로 긴 U자, 나리는 세로로 긴 U자를 그려요. 두 번째 박자부터 길이 겹쳐요.',
      '나리가 처음에 두 번 다 쉬면 열두 번째 박자에 다시 만나요. 한 번은 마지막 교차점을 지난 뒤에 쉬어 보세요.',
      '모리는 둘째·셋째 구간 전에 right()를 불러요. 나리는 출발 전과 도착 한 걸음 전에 wait()를 한 번씩 넣어요.',
    ],
    ...files(
      solved => `let legs = [6, 2, 6]
for (let i = 0; i < 3; i++) {
  ${solved ? 'if (i > 0) { right() }' : '// 어느 구간 앞에서 돌까요?'}
  repeat (legs[i]) { step() }
}`,
      solved => `let legs = [5, 2, 4]
${solved ? 'wait()' : '// 첫 교차점의 순서를 정해요'}
for (let i = 0; i < 3; i++) {
  if (i > 0) { left() }
  repeat (legs[i]) { step() }
}
${solved ? 'wait()' : '// 마지막 한 걸음을 맞춰요'}
step()`,
    ),
    explanation: '모리가 가로로 지나간 길을 나리가 세로로 가로질렀어요. 나리는 두 번의 기다림을 양 끝에 나눠 가운데 길을 딱 한 박자 차로 통과했어요.',
  },
  {
    chapter: 2,
    title: '갈매기의 공중 곡예',
    concept: '착지 신호와 교차 점프',
    goal: '같은 빈칸을 번갈아 뛰어넘고 두 발판에 동시에 착지하세요.',
    lesson: '착지할 곳이 달라도 두 점프가 같은 빈칸 위를 지나면 충돌해요. 모리가 안전하게 건넌 뒤 다음 차례를 나리에게 넘겨 보세요.',
    commands: ['jump', 'pulse', 'heard', 'wait', 'step', 'left', 'right'],
    par: 13,
    finishTogether: true,
    rows: [
      ' .    G',
      'H..*  *',
      ' * *  .',
      ' .* *..',
      '   *   ',
      '   .*..',
    ],
    starts: [[1, 0, 2], [6, 5, 3]],
    hints: [
      '두 로봇이 다섯 번 행동하면 같은 빈칸의 왼쪽과 아래에 서요. 제일 먼저 건널 로봇을 정하세요.',
      '점프 전에 신호를 보내면 다음 박자에 두 로봇이 함께 뛰어요. 신호가 도착하는 때를 한 박자 늦춰 보세요.',
      '모리는 jump() 다음에 pulse()를 보내세요. 나리는 jump() 바로 전에 while (!heard()) { wait() }로 착지 소식을 기다려요.',
    ],
    ...files(
      solved => `${walk}
walk(3)
left()
step()
${solved ? 'jump()\npulse()' : 'pulse()\njump()'}
walk(2)
left()
walk(3)`,
      solved => `${walk}
walk(3)
right()
step()
${solved ? 'while (!heard()) { wait() }' : '// 모리가 건넜는지 확인해요'}
jump()
step()
left()
walk(3)`,
    ),
    explanation: '모리는 6박자에 뛰고 7박자에 신호를 보냈어요. 나리는 그 신호를 듣는 8박자에 뛰어올랐어요. 남은 길의 차이가 기다린 시간과 맞아떨어져요.',
  },
  {
    chapter: 2,
    title: '산호초의 네 음표',
    concept: '신호를 배열에 담기',
    goal: '네 박자로 나리의 회전 순서를 전하고 두 길 끝에 함께 도착하세요.',
    lesson: '신호는 오른쪽, 쉼은 왼쪽이라고 약속해요. 나리는 한 박자 늦게 듣기 시작해서 참과 거짓을 모두 배열에 저장해요.',
    commands: ['pulse', 'wait', 'heard', 'ahead', 'onGoal', 'left', 'right', 'step'],
    par: 16,
    finishTogether: true,
    rows: [
      '..*.*.*',
      '      *',
      '..    .',
      ' *.*  .',
      '   .*H*',
      '      G',
    ],
    starts: [[0, 0, 1], [0, 2, 1]],
    hints: [
      '나리는 한 칸 걸은 뒤 오른쪽, 왼쪽, 오른쪽, 왼쪽으로 돌면 돼요. 방향을 네 박자에 하나씩 전해요.',
      '거짓도 한 자리를 차지해요. 모리가 아무 행동도 하지 않으면 두 신호가 바로 붙어 버려요.',
      '모리는 if 뒤에 else { wait() }를 붙여요. 나리는 녹음 전에 wait() 한 번, 녹음 중에는 push(notes, heard()) 다음에 매번 wait()를 써요.',
    ],
    ...files(
      solved => `let song = [true, false, true, false]
for (let i = 0; i < len(song); i++) {
  if (song[i]) { pulse() }
  ${solved ? 'else { wait() }' : '// 쉼표도 한 박자로 만들어요'}
}
while (!onGoal()) {
  if (ahead()) { step() }
  else { right() }
}`,
      solved => `${turn}
let notes = []
${solved ? 'wait()' : '// 첫 음표가 올 때까지'}
repeat (4) {
  push(notes, heard())
  wait()
}
let legs = [1, 2, 1, 2]
step()
for (let i = 0; i < 4; i++) {
  turn(notes[i])
  repeat (legs[i]) { step() }
}`,
    ),
    explanation: '나리의 notes에 [true, false, true, false]가 남았어요. 모리가 연주하는 동안 들은 네 박자가 나중에 갈 길을 알려 주는 악보가 됐어요.',
  },
  {
    chapter: 3,
    title: '단풍길의 회송 열차',
    concept: '스택으로 길 되짚기',
    goal: '모리는 스위치를 찍고 되돌아오세요. 나리는 열린 다리를 건너세요.',
    lesson: '스위치는 한 번 밟으면 계속 켜져요. 갈 때마다 반대 방향을 push로 쌓아 두면, 돌아올 때 pop으로 마지막 모퉁이부터 되짚을 수 있어요.',
    commands: ['bridgeOpen', 'wait', 'step', 'left', 'right'],
    par: 19,
    rows: [
      '   **S ',
      '   *   ',
      'G.*..*.',
      '  B   *',
      '  *   .',
      '.*.   H',
    ],
    starts: [[1, 2, 1], [0, 5, 1]],
    hints: [
      '모리는 두 걸음씩 가며 왼쪽, 오른쪽으로 꺾어 스위치를 밟아요. 나리는 그때까지 다리 앞을 지켜요.',
      '돌아오는 길의 첫 회전은 갈 때 마지막 회전의 반대예요. true가 오른쪽이면 !true는 왼쪽이에요.',
      '모리는 push(back, !out[i])로 반대 회전을 저장해요. 나리는 다리 앞의 if를 while로 바꿔서 열릴 때까지 기다려요.',
    ],
    ...files(
      solved => `${turn}
fn pair() { step() step() }
let out = [false, true]
let back = []
pair()
for (let i = 0; i < len(out); i++) {
  turn(out[i])
  ${solved ? 'push(back, !out[i])' : 'push(back, out[i])'}
  pair()
}
right()
right()
pair()
while (len(back) > 0) {
  turn(pop(back))
  pair()
}
step()`,
      solved => `${walk}
walk(2)
left()
step()
${solved ? 'while' : 'if'} (!bridgeOpen()) { wait() }
walk(2)
right()
walk(4)
right()
walk(3)`,
    ),
    explanation: '모리가 여덟 번째 박자에 스위치를 밟아 둔 덕분에 나리가 먼저 교차로를 지났어요. 모리는 마지막에 기록한 회전부터 꺼내고, 출발점을 한 칸 더 지나 초록 발판에 닿았어요.',
  },
  {
    chapter: 3,
    title: '반딧불이 두 정거장',
    concept: '두 번의 다리 개폐',
    goal: '두 스위치를 차례로 지키며 나리를 건너보내고 함께 도착하세요.',
    lesson: '스위치를 떠나면 다리가 닫혀요. 한 구간이 끝날 때마다 건넌 쪽이 신호를 보내요. 반복해서 쓸 규칙에 함수 이름을 붙여 보세요.',
    commands: ['wait', 'pulse', 'heard', 'bridgeOpen', 'step', 'left', 'right'],
    par: 17,
    switchMode: 'hold',
    finishTogether: true,
    rows: [
      '.S*.   ',
      '   *   ',
      '   S*G ',
      '   *BB*',
      '   *  .',
      '.BB*  H',
    ],
    starts: [[0, 0, 1], [0, 5, 1]],
    hints: [
      '모리의 첫 스위치가 열리면 나리는 다리 두 칸과 안전한 발판 한 칸을 걸어요. 두 번째 구간도 같은 모양이에요.',
      '신호를 첫 다리 칸에서 보내면 모리가 너무 빨리 떠나요. 나리는 안전한 땅에서 신호를 보내고 모리는 그때까지 기다려요.',
      '모리의 guard는 while (!heard()) { wait() }로 만들어요. 나리의 cross는 다리가 열리면 세 번 걸은 뒤 pulse()를 보내요.',
    ],
    ...files(
      solved => `fn guard() {
  ${solved ? 'while' : 'if'} (!heard()) { wait() }
}
step()
guard()
step()
step()
right()
step()
step()
guard()
left()
step()
step()`,
      solved => `fn cross() {
  while (!bridgeOpen()) { wait() }
  ${solved ? 'repeat (3) { step() }\n  pulse()' : 'step()\n  pulse()\n  step()\n  step()'}
}
cross()
left()
step()
step()
right()
cross()
right()
step()
step()`,
    ),
    explanation: '스위치가 꺼진 동안 나리는 다음 다리 입구로 이동했어요. 두 사람이 guard와 cross를 한 번씩 더 불러 두 번째 구간도 같은 방법으로 통과했어요.',
  },
  {
    chapter: 4,
    title: '별빛을 세는 두 시계',
    concept: '공유 상태와 동시 도착',
    goal: '갈림길에서 남은 별빛을 나눠 모으고 마지막 한 걸음을 맞추세요.',
    lesson: '앞사람이 비운 길을 따라가다 갈림길에서 흩어져요. 두 파일은 서로의 변수를 읽을 수 없지만 starsLeft()로 같은 남은 개수를 볼 수 있어요.',
    commands: ['starsLeft', 'wait', 'partnerAhead', 'step', 'left', 'right'],
    par: 16,
    finishTogether: true,
    rows: [
      '   *.*',
      '   * .',
      '   . *',
      '..** G',
      '   *  ',
      '.*.*  ',
      '.*H   ',
    ],
    starts: [[1, 3, 1], [0, 3, 1]],
    hints: [
      '갈림길에서 모리는 왼쪽, 나리는 오른쪽으로 갈라져요. 모퉁이마다 어느 쪽으로 도는지 배열에 적으세요.',
      '둘 다 도착 발판 바로 전 칸에 별빛이 있어요. 먼저 온 쪽은 마지막 별빛이 사라질 때까지 기다려요.',
      '모리는 마지막 step() 앞에 while (starsLeft() > 0) { wait() }를 넣어요. 나리의 회전 배열은 ["R", "R", "L", "L"]이에요.',
    ],
    ...files(
      solved => `${follow}
follow([2, 3, 2, 2], ["L", "R", "R"])
${solved ? 'while (starsLeft() > 0) { wait() }' : '// 친구 쪽 별빛이 남았을 때는?'}
step()`,
      solved => `${follow}
while (partnerAhead()) { wait() }
let turns = ${solved ? '["R", "R", "L", "L"]' : '["R", "L", "L", "L"]'}
follow([3, 2, 3, 1, 1], turns)
while (starsLeft() > 0) { wait() }
step()`,
    ),
    explanation: '두 로봇이 각자의 마지막 별빛을 모으자 공통 카운터가 0이 됐어요. 친구가 몇 걸음을 걸었는지 세지 않고도 마지막 한 걸음을 맞출 수 있었어요.',
  },
  {
    chapter: 1,
    title: '네 잎 클로버',
    concept: '재귀로 가지 왕복하기',
    goal: '중앙에서 각자 왼쪽 길의 두 잎을 훑고 반대편으로 건너가세요.',
    lesson: 'petal은 한 걸음 나갈 때마다 자기 자신을 다시 불러요. 끝에서 반 바퀴 돌고, 함수를 한 번씩 빠져나오며 한 걸음씩 돌아오세요.',
    commands: ['step', 'left', 'right', 'wait', 'pulse', 'heard'],
    par: 34,
    rows: [
      ' *.*.* ',
      '   *   ',
      '   .  G',
      '.*...*.',
      'H  .   ',
      '   *   ',
      ' *.*.* ',
    ],
    starts: [[0, 3, 1], [6, 3, 3]],
    hints: [
      '중앙에 들어가 방향을 바꾸는 데에도 한 박자가 필요해요. 모리가 중앙을 벗어났다는 신호를 보낸 뒤 나리가 들어가세요.',
      'petal(2)는 두 칸을 나갔다가 두 칸을 되짚어야 해요. 출발한 곳으로 돌아오면 몸은 반대쪽 잎을 향해 있어요.',
      '나리는 if 대신 while (!heard()) { wait() }로 기다려요. 모리는 petal(n - 1) 다음 줄에 돌아올 step()을 넣으세요.',
    ],
    ...files(
      solved => `${walk}
walk(3)
left()
step()
pulse()
walk(2)
${petals(solved)}`,
      solved => `${walk}
walk(2)
${solved ? 'while' : 'if'} (!heard()) { wait() }
step()
left()
walk(3)
${petals(true)}`,
    ),
    explanation: '갈 때의 step()과 돌아올 때의 step()을 재귀 호출 양쪽에 하나씩 놓았어요. 그 사이에 나리가 중앙을 통과해 두 로봇이 서로 다른 두 잎씩 맡았어요.',
  },
  {
    chapter: 1,
    title: '풍차역 환승표',
    concept: '타입으로 경로 읽기',
    goal: '두 열차가 번갈아 스위치를 지키고 두 번씩 뛰어 같은 박자에 도착하세요.',
    lesson: '표의 숫자는 걸음 수, 글자는 방향이나 점프예요. 이름이 같은 go 두 개가 값의 타입에 맞춰 일해요. 나리는 모리가 다리를 떠나는 박자에 출발할 수 있어요.',
    commands: ['step', 'left', 'right', 'jump', 'pulse', 'heard', 'wait', 'bridgeOpen'],
    par: 18,
    switchMode: 'hold',
    finishTogether: true,
    rows: [
      'H      ',
      '* .SB.*',
      '  .    ',
      '.** **.',
      '    *  ',
      '*.SB. *',
      '      G',
    ],
    starts: [[0, 3, 1], [6, 3, 3]],
    hints: [
      '두 파일의 마지막 표를 나란히 보세요. J는 빈틈 하나를 건너는 표예요. 글자를 받는 go가 이 표도 읽어야 해요.',
      '나리는 두 번째 스위치에 서서 모리의 답신을 기다려요. 신호를 보낸 박자의 다음 박자에 나리가 출발해요.',
      '모리는 첫 스위치에서 한 칸만 걸어 다리 위에서 pulse()를 보내세요. 이후 두 걸음이 남아요. 나리는 글자용 go에서 J면 jump()를 불러요.',
    ],
    ...files(
      solved => `${ticket(true)}
ride([2, "L", 2, "R", 1])
while (!heard()) { wait() }
go(1)
${solved ? 'pulse()\ngo(1)' : 'go(1)\npulse()'}
ride([1, "R", "J", "J", 1])`,
      solved => `${ticket(solved)}
ride([2, "L", 2, "R"])
while (!bridgeOpen()) { wait() }
go(2)
pulse()
while (!heard()) { wait() }
ride([2, "R", "J", "J", 1])`,
    ),
    explanation: '모리가 다리 위에서 신호를 보내자 두 로봇이 다음 박자에 나란히 다리와 스위치를 떠났어요. 숫자와 글자가 섞인 표도 go의 오버로딩으로 차례대로 읽었어요.',
  },
  {
    chapter: 2,
    title: '소라 전신국',
    concept: '두 비트로 거리 보내기',
    goal: '별빛 네 칸을 읽어 두 거리를 전하고 나리가 두 다리를 건널 때까지 길을 지키세요.',
    lesson: '별빛이 있으면 신호 1, 없으면 쉼 0이에요. 두 칸씩 묶어 첫 값의 두 배에 둘째 값과 1을 더하면 길이가 돼요. 신호 사이에는 걷는 박자가 있어요.',
    commands: ['starAhead', 'pulse', 'wait', 'heard', 'step', 'left', 'right', 'jump', 'canJump', 'onGoal'],
    par: 28,
    switchMode: 'hold',
    rows: [
      '.**.*.S',
      '       ',
      'H     *',
      '*     .',
      '.*B.* *',
      '    . .',
      '.*B.* G',
    ],
    starts: [[0, 0, 1], [0, 6, 1]],
    hints: [
      '모리의 출발점 바로 앞부터 네 발판만 읽으세요. 첫 두 칸은 모두 별빛, 다음 두 칸은 빈 발판과 별빛이에요.',
      '모리는 신호나 쉼 다음에 반드시 한 번 걸어요. 나리는 2, 4, 6, 8박자에만 들어야 해요. 메모리에서 legs를 확인하세요.',
      '모리는 starAhead()일 때만 신호를 보내요. 나리는 bit 안에서 wait()를 두 번 불러요. 2 * high + low + 1로 계산하면 legs가 [4, 2]예요.',
    ],
    ...files(
      solved => `repeat (4) {
  ${solved ? 'if (starAhead()) { pulse() }\n  else { wait() }' : 'pulse() // 별빛 없는 칸은 어떻게 전할까요?'}
  step()
}
step()
step()
while (!heard()) { wait() }
right()
while (!onGoal()) {
  if (canJump()) { jump() }
  else { step() }
}`,
      solved => `${walk}
fn bit() {
  let b = 0
  if (heard()) { b = 1 }
  wait()
  ${solved ? 'wait()' : '// 친구가 걷는 박자를 건너뛰어요'}
  return b
}
wait()
let legs = []
repeat (2) {
  let high = bit()
  let low = bit()
  push(legs, ${solved ? '2 * high' : 'high'} + low + 1)
}
walk(legs[0])
left()
walk(legs[1])
left()
walk(legs[0])
pulse()
right()
walk(legs[1])`,
    ),
    explanation: '처음 두 값 11은 네 칸, 다음 두 값 01은 두 칸을 뜻했어요. 나리가 두 다리를 다 건너고 답신을 보냈을 때 모리가 스위치에서 내려왔어요.',
  },
  {
    chapter: 3,
    title: '다섯 개의 봉화',
    concept: '교대 신호와 반복',
    goal: '스위치 다섯 곳을 번갈아 밟으며 마지막 나무다리까지 지키세요.',
    lesson: '이동하는 사람은 다음 스위치까지 가서 신호를 보내요. 지키는 사람은 신호를 듣고 출발해요. 출발할 때 이미 스위치에 서 있는지도 생각해 보세요.',
    commands: ['onSwitch', 'bridgeOpen', 'pulse', 'heard', 'wait', 'step', 'right', 'left'],
    par: 30,
    switchMode: 'hold',
    rows: [
      '.SB.SBBS',
      '       *',
      '    *..*',
      '   HG   ',
      ' *.*    ',
      ' B      ',
      ' SB*SBB.',
    ],
    starts: [[0, 0, 1], [7, 6, 3]],
    hints: [
      '모리가 첫 스위치에 서면 나리, 모리, 나리, 모리 순서로 한 구간씩 이동해요. 마지막 다리는 나리가 건너요.',
      '스위치 위에서 while (!onSwitch())로 시작하면 한 발도 움직이지 않아요. 옆 스위치로 출발하는 첫 걸음을 따로 떼세요.',
      '모리의 relay 맨 앞에 step()을 넣어요. 나리는 두 번 반복하는 블록 안에서 relay() 다음에 listen()으로 모리의 신호를 기다려요.',
    ],
    ...files(
      solved => `${relay(solved)}
step()
repeat (2) {
  listen()
  relay()
}
listen()
right()
repeat (2) { step() }
right()
repeat (3) { step() }
left()
step()`,
      solved => `${relay(true)}
while (!bridgeOpen()) { wait() }
repeat (2) {
  relay()
  ${solved ? 'listen()' : '// 다음 구간의 출발 허가를 받아요'}
}
right()
step()
step()
pulse()
right()
step()
step()
left()
step()`,
    ),
    explanation: '한 명이 스위치에 도착한 다음에 다른 한 명이 움직였어요. 마지막에는 스위치가 없는 짧은 다리도 안전하게 건넌 뒤 별도 신호로 교대를 마쳤어요.',
  },
  {
    chapter: 4,
    title: '별지기의 네 탑',
    concept: '상속과 역할 분담',
    goal: '네 탑을 방문하고 좁은 다리를 교대로 건너 같은 박자에 도착하세요.',
    lesson: '세 칸짜리 샛길 네 개가 탑이에요. 끝에서 할 일만 달라요. 자식 클래스의 atTop()을 바꾸면 같은 visit()이 다른 임무를 수행해요.',
    commands: ['step', 'left', 'right', 'pulse', 'wait', 'heard', 'bridgeOpen'],
    par: 41,
    switchMode: 'hold',
    finishTogether: true,
    rows: [
      '  S  *  ',
      '  *  .  ',
      '  .  *  ',
      'H.*BB*.G',
      '  *  .  ',
      '  .  *  ',
      '  S  *  ',
    ],
    starts: [[1, 3, 1], [6, 3, 3]],
    hints: [
      '각자 가까운 탑까지 왕복하고 다리를 건너서 반대편 탑까지 왕복해요. 스위치 두 개는 다리의 같은 쪽에 있어요.',
      '모리는 첫 탑에서 나리의 교대 신호를 기다려요. 나리는 두 번째 탑에 도착했다고 알리고 모리가 마지막 탑에 도착할 때까지 지켜야 해요.',
      '모리는 첫 번째에 new Watch(3), 다음에 new Bell(3)을 만들어요. 나리의 Relay.atTop()은 pulse() 다음에 while (!heard()) { wait() }로 답을 기다려요.',
    ],
    ...files(
      solved => `${tower}
class Watch extends Tower {
  fn atTop() {
    while (!heard()) { wait() }
  }
}
class Bell extends Tower {
  fn atTop() { pulse() }
}
step()
${solved ? 'new Watch(3).visit()' : 'new Tower(3).visit() // 첫 스위치를 지킬 탑'}
repeat (3) { step() }
${solved ? 'new Bell(3).visit()' : 'new Tower(3).visit() // 귀환을 알릴 탑'}
step()
step()`,
      solved => `${tower}
class Relay extends Tower {
  fn atTop() {
    pulse()
    ${solved ? 'while (!heard()) { wait() }' : '// 다음 신호가 올 때까지 지켜요'}
  }
}
step()
new Tower(3).visit()
while (!bridgeOpen()) { wait() }
repeat (3) { step() }
new Relay(3).visit()
step()
step()`,
    ),
    explanation: '상속한 visit()이 this.atTop()을 부를 때마다 실제 객체가 할 일을 정했어요. 마지막에 서로 다른 탑에서 동시에 내려온 두 로봇에게 정확히 여덟 행동씩 남았어요.',
  },
  {
    chapter: 4,
    title: '은하수의 마지막 매듭',
    concept: '왕복 교대와 경로 분할',
    goal: '오갈 때 순서를 바꿔 중앙 다리를 건너고 마지막 별빛을 나눠 동시에 도착하세요.',
    lesson: '갈 때는 나리, 돌아올 때는 모리가 먼저 뛰어요. 중앙에 도착한 친구가 스위치까지 빠져나가야 다음 사람이 출발할 수 있어요. 점프 거리는 두 칸이에요.',
    commands: ['jump', 'canJump', 'step', 'left', 'right', 'wait', 'pulse', 'heard', 'starsLeft'],
    par: 30,
    switchMode: 'hold',
    finishTogether: true,
    rows: [
      '*G*.   ',
      'H* S **',
      '*    * ',
      '.S B S*',
      '       ',
      ' * S   ',
      ' ***   ',
    ],
    starts: [[0, 3, 1], [3, 0, 2]],
    hints: [
      '중앙을 뛰어넘은 뒤 양쪽에 있는 작은 고리를 돌아 스위치로 복귀하세요. 먼저 건넌 사람은 신호를 보내고 답을 기다리면 두 고리를 동시에 출발할 수 있어요.',
      '고리의 변 길이는 1, 2, 1, 2예요. 점프로 건너면 남은 길이에서 2를 빼세요. 마지막에는 서로의 도착 발판을 잠깐 밟고 모리는 바깥, 나리는 안쪽 별빛을 맡아요.',
      '모리의 cross는 !first일 때 먼저 listen()을 불러요. 나리는 복귀 때 cross(false)로 양보해요. 모리는 마지막 회전 직전 starsLeft()가 0이 될 때까지 기다리세요.',
    ],
    ...files(
      solved => `${circuit(true, solved)}
step()
right()
repeat (3) { step() }
${solved ? 'while (starsLeft() > 0) { wait() }' : '// 안쪽의 마지막 별빛도 기다려요'}
right()
step()`,
      solved => `${circuit(false, solved)}
step()
left()
step()
step()
left()
step()
right()
step()`,
    ),
    explanation: '같은 다리에서 갈 때와 돌아올 때의 순서를 바꿔 네 번 건넜어요. 마지막에는 분홍색과 초록색 발판을 지나 두 별빛을 모은 뒤 한 번씩 돌아 서로의 자리를 바꿨어요.',
  },
]

function petals(solved) {
  return `fn petal(n) {
  if (n == 0) {
    right()
    right()
    return
  }
  step()
  petal(n - 1)
  ${solved ? 'step()' : '// 되짚는 한 걸음을 넣어요'}
}
left()
repeat (2) { petal(2) }
left()
walk(3)
left()
walk(3)
left()
step()`
}

function ticket(solved) {
  return `fn go(n: Number) {
  repeat (n) { step() }
}
fn go(s: String) {
  if (s == "R") { right() }
  else if (s == "L") { left() }
  ${solved ? 'else if (s == "J") { jump() }' : '// J 표의 동작을 넣어요'}
}
fn ride(path) {
  for (let i = 0; i < len(path); i++) {
    go(path[i])
  }
}`
}

function relay(solved) {
  return `${listen}
fn relay() {
  ${solved ? 'step()' : '// 지금 선 스위치를 벗어나요'}
  while (!onSwitch()) { step() }
  pulse()
}`
}

function circuit(mori, solved) {
  const bend = mori ? 'left()' : 'right()'
  const back = mori ? 'right()' : 'left()'
  return `${listen}
fn cross(first) {
  ${!mori || solved ? 'if (!first) { listen() }' : '// 뒷사람은 출발하기 전에 들어요'}
  jump()
  jump()
  pulse()
  if (first) { listen() }
}
fn edge(n) {
  while (n > 0) {
    if (n > 1 && canJump()) {
      jump()
      ${mori || solved ? 'n -= 2' : 'n-- // 점프 거리를 확인해요'}
    } else {
      step()
      n--
    }
  }
}
step()
cross(${!mori})
let sides = [1, 2, 1, 2]
for (let i = 0; i < 4; i++) {
  if (i > 0) { ${bend} }
  edge(sides[i])
}
${back}
cross(${mori || !solved})`
}

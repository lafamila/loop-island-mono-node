export const lessons = [
  {
    id: 'basics',
    title: '처음 만나는 Seed',
    tags: ['step', 'order'],
    body: '모리는 코드를 위에서 아래로 한 줄씩 읽어요. 명령 이름 뒤에는 괄호를 붙여요. // 뒤는 사람이 읽는 메모예요. 줄 끝의 세미콜론은 생략해도 돼요.',
    about: 'print는 괄호 안의 값을 실행 기록에 남겨요. 두 줄의 순서를 바꿔 보세요.',
    code: '// 글자에는 따옴표를 붙여요\nprint("안녕, 모리!")\nprint(1 + 2)',
  },
  {
    id: 'values',
    title: '변수와 상수',
    tags: ['let', 'const', 'type'],
    body: 'let은 값을 기억하는 이름을 만들어요. 등호 하나로 값을 다시 넣을 수 있어요. const로 정한 상수에는 다른 값을 다시 넣을 수 없어요. 콜론 뒤에는 타입을 적어요.',
    about:
      'Number는 숫자, String은 문자열, Bool은 true 또는 false예요. 타입을 생략하면 첫 값으로 정해져요. 거리 대신 "셋"을 넣으면 무슨 일이 생길까요?',
    code: 'const 이름: String = "모리"\nlet 거리: Number = 2\n거리 = 거리 + 1\nlet 준비: Bool = 거리 == 3\nprint(이름, 거리, 준비)',
  },
  {
    id: 'math',
    title: '연산과 비교',
    tags: ['operator'],
    body: '+, -, *, /로 계산하고 %로 나머지를 구해요. 곱셈과 나눗셈은 덧셈보다 먼저 계산돼요. 순서를 바꾸려면 괄호를 사용해요.',
    about:
      '==는 같은지, !=는 다른지 비교해요. <, <=, >, >=로 크기를 비교해요. &&는 모두 참, ||는 하나 이상 참, !는 반대를 뜻해요.',
    code: 'let n = 7\nprint(n / 2, n % 2)\nprint(n >= 3 && n < 10)\nprint(!(n == 7))',
  },
  {
    id: 'branch',
    title: '조건문',
    tags: ['if'],
    body: 'if의 괄호 안이 참이면 첫 블록을 실행해요. 거짓일 때는 else if의 다음 조건을 검사하거나 else로 가요. 조건 자리에는 Bool 값이 필요해요.',
    about: '실제 섬에서는 if (ahead()) { step() }처럼 센서로 앞길을 확인하고 행동할 수 있어요.',
    code: 'let 별빛 = 2\nif (별빛 == 0) {\n  print("도착!")\n} else if (별빛 == 1) {\n  print("거의 다 왔어!")\n} else {\n  print(별빛, "개 남았어")\n}',
  },
  {
    id: 'loops',
    title: '반복문',
    tags: ['repeat', 'while', 'for'],
    body: 'repeat는 처음 정한 횟수만큼, while은 조건이 참인 동안 실행해요. for는 초기값, 계속할 조건, 갱신을 한곳에 모아요. for의 세 부분 사이에 세미콜론을 적어요.',
    about:
      'break는 반복을 끝내고 continue는 이번 회차의 남은 줄을 건너뛰어요. while에서는 조건이 언젠가 거짓이 될지 생각해 보세요.',
    code: 'repeat (2) { print("한 걸음") }\nlet n = 2\nwhile (n > 0) {\n  print(n)\n  n--\n}\nfor (let i = 0; i < 4; i++) {\n  if (i == 2) { continue }\n  print(i)\n}',
  },
  {
    id: 'functions',
    title: '함수와 반환값',
    tags: ['function'],
    body: 'fn으로 여러 동작에 이름을 붙여요. 괄호 안의 매개변수는 함수를 부를 때 받은 값이에요. return으로 결과를 돌려주면 그 자리에서 함수가 끝나요.',
    about:
      '함수 안에서 만든 지역 변수는 함수 밖에서 볼 수 없어요. 반환 타입을 지정하면 돌려주는 값도 검사해요.',
    code: 'fn 거리(속력: Number, 시간: Number): Number {\n  return 속력 * 시간\n}\nprint(거리(2, 3))\nprint(거리(4, 2))',
  },
  {
    id: 'lists',
    title: '배열과 스택',
    tags: ['array', 'index'],
    body: '배열은 순서대로 여러 값을 담아요. 첫 자리는 0번이고 마지막은 len(배열) - 1번이에요. 대괄호로 한 칸을 읽거나 고쳐요.',
    about:
      'push로 맨 뒤에 넣고 pop으로 마지막을 꺼내면 나중에 넣은 값이 먼저 나와요. 돌아갈 길을 거꾸로 기억할 때 유용한 스택이에요.',
    code: 'const 길 = [2, 3, 1]\n길[0] = 4\npush(길, 5)\nprint(len(길), 길[0])\nwhile (len(길) > 0) {\n  print(pop(길))\n}',
  },
  {
    id: 'classes',
    title: '클래스와 생성자',
    tags: ['class', 'constructor'],
    body: 'class는 어떤 정보와 동작을 가질지 정한 설계도예요. new로 객체를 만들면 constructor가 먼저 실행돼요. this는 지금 동작하는 객체 자신이에요.',
    about: '같은 설계도에서 만들어진 두 객체가 서로 다른 이름과 걸음 수를 기억해요.',
    code: 'class Bot {\n  constructor(name) {\n    this.name = name\n    this.n = 0\n  }\n  fn walk() { this.n = this.n + 1 }\n}\nlet a = new Bot("모리")\nlet b = new Bot("나리")\na.walk()\nprint(a.name, a.n, b.name, b.n)',
  },
  {
    id: 'inherit',
    title: '상속과 오버라이딩',
    tags: ['inheritance', 'override'],
    body: 'extends를 쓰면 부모 클래스의 속성과 동작을 물려받아요. 같은 이름과 매개변수로 자식의 동작을 다시 정의하는 것이 오버라이딩이에요.',
    about:
      '아래에서는 같은 move()를 부르지만 실제 객체에 따라 결과가 달라져요. 이런 성질이 다형성이에요. super.move()는 부모가 정의한 동작을 불러요.',
    code: 'class Bot {\n  fn move() { return "걷기" }\n}\nclass Wing extends Bot {\n  fn move() { return "비행" }\n}\nconst team = [new Bot(), new Wing()]\nfor (let i = 0; i < len(team); i++) {\n  print(team[i].move())\n}',
  },
  {
    id: 'overload',
    title: '오버로딩',
    tags: ['overload'],
    body: '같은 함수 이름에 인자의 개수나 타입이 다른 여러 동작을 준비하는 것이 오버로딩이에요. 메서드와 생성자에도 쓸 수 있어요.',
    about:
      '오버로딩은 넣어 준 인자에 따라 알맞은 함수를 고르고, 오버라이딩은 같은 동작을 부를 때 실제 객체에 맞는 구현을 골라요.',
    code: 'fn go(n: Number) { print(n, "칸") }\nfn go(s: String) { print(s, "방향") }\nfn go(a, b) { print(a + b, "칸") }\ngo(3)\ngo("동쪽")\ngo(2, 4)',
  },
  {
    id: 'thinking',
    title: '길찾기와 디버깅',
    tags: [],
    body: '큰 문제를 작은 행동으로 나누고 같은 패턴을 찾으세요. 매번 같은 부분은 함수나 반복문으로 묶고, 지도에 따라 달라지는 부분은 센서와 조건문으로 골라요.',
    about:
      '한 단계로 실행하는 줄마다 멈춰 보세요. 시각화에서 메모리 칸을 누르면 값이 바뀐 순서를 따라갈 수 있어요. 실행 기록에는 이동과 출력이 남아요.',
    code: 'let 길 = [2, 1, 3]\nlet 합 = 0\nfor (let i = 0; i < len(길); i++) {\n  합 += 길[i]\n  print("구간", i, "누적", 합)\n}',
  },
]

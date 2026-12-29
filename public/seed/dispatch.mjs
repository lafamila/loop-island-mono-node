import { syntax } from './source.mjs'

const baseTypes = new Set(['String', 'Number', 'Bool', 'Array', 'Any'])
const standard = new Set(['len', 'push', 'pop', 'print'])
const signature = fn => fn.params.map(p => p.type || 'Any').join(',')
export class Instance {
  constructor(name) {
    this.name = name
    this.fields = new Map()
  }
}

export function typeOf(value) {
  if (value instanceof Instance) return value.name
  if (Array.isArray(value)) return 'Array'
  if (typeof value === 'number') return 'Number'
  if (typeof value === 'boolean') return 'Bool'
  if (typeof value === 'string') return 'String'
  return 'Void'
}

function register(table, fn) {
  if (!table.has(fn.text)) table.set(fn.text, [])
  const group = table.get(fn.text)
  fn.signature = signature(fn)
  if (group.some(item => item.signature === fn.signature)) {
    syntax(fn, fn.text + '의 매개변수 개수와 타입이 같아요. 오버로딩하려면 둘 중 하나를 바꿔 주세요.')
  }
  if (group.length >= 32) syntax(fn, '같은 이름으로는 함수 32개까지 만들 수 있어요.')
  group.push(fn)
}

// 부모 메서드는 재사용하고, 같은 시그니처가 자식에 있으면 그 메서드로 교체한다.
export function link(declarations, functions, types) {
  const classes = new Map()
  const globals = new Map()
  for (const at of declarations) {
    if (baseTypes.has(at.text) || classes.has(at.text)) syntax(at, at.text + ' 타입이 이미 있어요.')
    classes.set(at.text, { ...at, methods: new Map() })
  }
  for (const at of types) {
    if (!classes.has(at.text) && (at.mustBeClass || !baseTypes.has(at.text))) {
      syntax(at, at.text + (at.mustBeClass ? ' 클래스를 찾지 못했어요.' : '은(는) 모르는 타입이에요. Number, String, Bool, Array 또는 클래스 이름을 써 보세요.'))
    }
  }
  for (const fn of functions) {
    if (!fn.owner && standard.has(fn.text)) syntax(fn, fn.text + '은(는) 기본 함수 이름이에요. 다른 이름을 써 주세요.')
    register(fn.owner ? classes.get(fn.owner).methods : globals, fn)
  }

  function resolve(cls, depth = 0) {
    if (cls.building) syntax(cls, '상속 관계가 원으로 이어져요. 부모 클래스를 다시 확인하세요.')
    if (depth > 32) syntax(cls, '클래스 상속은 32단계 이내로 줄여 주세요.')
    if (cls.ancestors) return
    cls.building = true
    const base = classes.get(cls.parent)
    if (cls.parent && !base) syntax(cls, cls.parent + ' 부모 클래스를 먼저 만들어 주세요.')
    if (base) resolve(base, depth + 1)
    cls.ancestors = [cls.text, ...(base?.ancestors || [])]
    if (cls.ancestors.length > 33) syntax(cls, '클래스 상속은 32단계 이내로 줄여 주세요.')
    if (base) {
      for (const [name, group] of base.methods) {
        const own = cls.methods.get(name)
        if (!own) {
          cls.methods.set(name, group)
          continue
        }
        if (name === 'constructor') continue
        const merged = [...own]
        for (const original of group) {
          const child = own.find(item => item.signature === original.signature)
          if (child) child.overrides = true
          else merged.push(original)
        }
        if (merged.length > 32) syntax(cls, '상속을 포함해 한 메서드를 32개까지 오버로딩할 수 있어요.')
        cls.methods.set(name, merged)
      }
    }
    cls.building = false
  }
  for (const cls of classes.values()) resolve(cls)

  function distance(value, type) {
    if (value === undefined) return -1
    if (!type || type === 'Any') return 64
    if (value instanceof Instance) return classes.get(value.name).ancestors.indexOf(type)
    return type === typeOf(value) ? 0 : -1
  }

  function choose(group, args, fail) {
    let winner, score = Infinity, tied = false
    for (const fn of group) {
      if (fn.params.length !== args.length) continue
      let weight = 0
      for (let i = 0; i < args.length; i++) {
        const cost = distance(args[i], fn.params[i].type)
        if (cost < 0) { weight = Infinity; break }
        weight += cost
      }
      if (weight < score) {
        score = weight
        winner = fn
        tied = false
      } else if (weight === score) tied = true
    }
    const name = group[0].text
    if (!winner) {
      const options = group.slice(0, 4).map(fn => '(' + fn.signature + ')').join(', ')
      fail(name + '(' + args.map(typeOf).join(', ') + ')에 맞는 함수가 없어요. 가능한 매개변수는 ' + options + '예요.')
    }
    if (tied) fail(name + ' 호출에 맞는 함수가 여러 개예요. 매개변수 타입을 더 구체적으로 적어 주세요.')
    return winner
  }
  return { classes, globals, distance, choose }
}

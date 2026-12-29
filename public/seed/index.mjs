import { build } from './compiler.mjs'
import { SeedError } from './source.mjs'
import { VM } from './vm.mjs'

export { SeedError }

/** @typedef {{output: string[], features: string[], steps: number, variables: Record<string, string>}} SeedResult */

// 편집기에는 읽기 전용 명령만 노출한다. 외부에서 만든 명령은 실행할 수 없다.
const programs = new WeakMap()

export function compile(source) {
  const { code, dispatch } = build(source)
  for (const instruction of code) {
    Object.freeze(instruction.args)
    Object.freeze(instruction)
  }
  const program = Object.freeze({ code: Object.freeze(code) })
  programs.set(program, dispatch)
  return program
}

export function run(program, { builtins = {}, onTrace = null, onPrint = null, onLine = null } = {}) {
  // 행동을 등록하지 않으면 첫 next()에서 실행을 끝낸다.
  return /** @type {SeedResult} */ (runBeats(program, { builtins, onTrace, onPrint, onLine }).next().value)
}

/** @returns {Generator<{name: string, args: unknown[]}, SeedResult, void>} */
export function* runBeats(program, { builtins = {}, onTrace = null, actions = [], onPrint = null, onLine = null } = {}) {
  const dispatch = programs.get(program)
  if (!dispatch) throw new SeedError('runtime', {}, '실행 전에 코드를 컴파일해 주세요.')
  return yield* new VM(program.code, dispatch, { builtins, onTrace, actions, onPrint, onLine }).run()
}

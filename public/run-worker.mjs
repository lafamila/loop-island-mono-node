import { compile, run } from './seed/index.mjs'
import { simulate, levels } from './game/index.mjs'
import { simulateDuo, missions } from './game/duo.mjs'

// Untrusted programs run exclusively in the bounded VM, off the render thread.
// The worker receives source strings and returns display values and board snapshots.
const worker = /** @type {any} */ (self)
worker.onmessage = (event) => {
  const { kind, id, source } = event.data
  try {
    if (kind === 'duo') {
      worker.postMessage({ result: simulateDuo(missions[id - 1], source) })
      return
    }
    const program = compile(source)
    if (kind === 'compile') {
      worker.postMessage({ code: program.code })
    } else if (kind === 'practice') {
      worker.postMessage({ result: run(program) })
    } else {
      const level = levels[id - 1]
      const results = level.cases.map((_, i) => simulate(level, program, i))
      worker.postMessage({ results })
    }
  } catch (error) {
    const { line, column, phase, message } = error
    worker.postMessage({ error: { line, column, phase, message } })
  }
}

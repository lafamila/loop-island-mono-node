import { compile, run } from './seed/index.mjs'
import { captureTimeline, simulate, levels } from './game/index.mjs'
import { simulateDuo, missions } from './game/duo.mjs'

// Untrusted programs run exclusively in the bounded VM, off the render thread.
// The worker receives source strings and returns display values and board snapshots.
const worker = /** @type {any} */ (self)
worker.onmessage = (event) => {
  const { kind, id, source } = event.data
  let practice
  try {
    if (kind === 'duo') {
      worker.postMessage({ result: simulateDuo(missions[id - 1], source, { memory: true }) })
      return
    }
    const program = compile(source)
    if (kind === 'compile') {
      worker.postMessage({ code: program.code })
    } else if (kind === 'practice') {
      practice = captureTimeline()
      const result = run(program, { onLine: practice.onLine })
      worker.postMessage({ result: { ...result, ...practice.trace } })
    } else {
      const level = levels[id - 1]
      const results = level.cases.map((_, i) => simulate(level, program, i, { memory: true }))
      worker.postMessage({ results })
    }
  } catch (error) {
    const { line, column, phase, message } = error
    const problem = { line, column, phase, message }
    if (practice && phase === 'runtime') {
      const result = { ...practice.trace, output: error.output ?? [], features: error.features ?? [] }
      worker.postMessage({ error: problem, result })
    } else worker.postMessage({ error: problem })
  }
}

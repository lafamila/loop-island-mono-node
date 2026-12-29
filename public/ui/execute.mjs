// Handbook experiments have their own lifetime. A practice run cannot
// interrupt a shared mission that starts while the handbook is open.
const running = new Map()
export function interrupt(lane = 'game') {
  running.get(lane)?.()
}
export function execute(kind, id, source) {
  const lane = kind === 'practice' ? 'book' : 'game'
  interrupt(lane)
  return new Promise((resolve) => {
    let w
    const failed = () => ({ error: { message: '실행기를 불러오지 못했어요. 페이지를 새로 열어 주세요.' } })
    try {
      w = new Worker('/run-worker.mjs', { type: 'module' })
    } catch {
      resolve(failed())
      return
    }
    const timer = setTimeout(
      () => finish({ error: { message: '계산이 너무 오래 걸려 멈췄어요. 코드를 짧게 나눠 보세요.' } }),
      7000,
    )
    const cancel = () => finish(null)
    function finish(result) {
      if (running.get(lane) !== cancel) return
      clearTimeout(timer)
      w.terminate()
      running.delete(lane)
      resolve(result)
    }
    running.set(lane, cancel)
    w.onerror = () => finish(failed())
    w.onmessage = (e) => finish(e.data)
    w.postMessage({ kind, id, source })
  })
}

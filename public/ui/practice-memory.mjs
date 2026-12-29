import { $, dialog } from './dom.mjs'
import { execute, interrupt } from './execute.mjs'
import { paintCode } from './editor.mjs'
import { MemoryTape } from './memory-tape.mjs'
import { memoryView } from './memory.mjs'
import { lineReplay } from './line-replay.mjs'

// A handbook example owns its own worker and playback clock. Only its editable
// source is sent to that worker, and no game or network actions are registered.
export function practiceMemory(area, out, speed) {
  const panel = $('practiceMemory')
  const source = $('reference')
  const button = $('sampleMemory')
  const runButton = $('example')
  const original = runButton.innerHTML
  let replay, view
  function close() {
    if (!view) return
    interrupt('book')
    replay?.pause()
    view.close()
    replay = view = null
    panel.hidden = true
    dialog.classList.remove('tracing')
    button.setAttribute('aria-pressed', 'false')
    runButton.innerHTML = original
    source.innerHTML = paintCode(area.value)
    out.hidden = true
  }
  async function open() {
    if (view) {
      close()
      return
    }
    const active = memoryView(panel, {
      close,
      seek: (pos) => replay?.seek(pos),
      next: () => replay?.step(),
      play: () => replay?.play(),
    })
    view = active
    view.mode('loading')
    button.setAttribute('aria-pressed', 'true')
    dialog.classList.add('tracing')
    runButton.textContent = '한 단계'
    area.hidden = true
    $('editSample').hidden = false
    source.hidden = false
    out.hidden = true
    source.innerHTML = area.value
      .split('\n')
      .map((line, i) => '<span data-row="' + (i + 1) + '">' + paintCode(line) + '</span>')
      .join('')
    panel.hidden = false
    panel.scrollIntoView({ block: 'nearest' })
    const message = await execute('practice', 0, area.value)
    if (!message || !panel.isConnected || view !== active) return
    const { result, error } = message
    function render(tape) {
      const event = tape.event
      source.querySelector('[aria-current]')?.removeAttribute('aria-current')
      const row = source.querySelector('[data-row="' + (event?.line ?? error?.line) + '"]')
      if (row instanceof HTMLElement && (event || !result)) {
        row.setAttribute('aria-current', 'step')
        if (
          row.offsetTop < source.scrollTop ||
          row.offsetTop + row.offsetHeight > source.scrollTop + source.clientHeight
        ) {
          source.scrollTop = Math.max(0, row.offsetTop - source.clientHeight * 0.4)
        }
      }
      const failure = error && tape.ended
      const lines = result?.output ?? []
      const displayed = lines.slice(0, event?.printed || 0)
      if (failure) displayed.push((error.line ? error.line + '행 · ' : '') + error.message)
      out.hidden = !displayed.length
      out.classList.toggle('error', !!failure)
      out.textContent = displayed.join('\n')
      out.scrollTop = out.scrollHeight
      runButton.textContent = tape.ended ? '다시 시작' : '한 단계'
      active.draw(tape, lines, tape.length ? '' : error?.message || '실행할 코드가 없어요.')
    }
    const tape = new MemoryTape(result?.timeline, result?.traceLimited)
    replay = lineReplay(tape, render, (state) => active.mode(tape.length ? state : 'locked'), 650 / speed)
    replay.seek(0)
  }
  button.onclick = open
  return {
    open,
    close,
    get active() {
      return !!view
    },
    step() {
      if (!replay) return
      replay.step()
    },
  }
}

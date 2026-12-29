// Local source replay never changes the shared mission clock or the program.
// A single timer belongs to one immutable trace and is discarded on edits.
export function lineReplay(tape, draw, status, delay = 650) {
  let timer = null
  function pause() {
    clearTimeout(timer)
    timer = null
    status('edit')
  }
  function seek(position) {
    pause()
    tape.seek(position)
    draw(tape)
  }
  function advance() {
    tape.seek(tape.position + 1)
    draw(tape)
    if (tape.ended) pause()
    else timer = setTimeout(advance, delay)
  }
  return {
    seek,
    pause,
    step() {
      seek(tape.ended ? 1 : tape.position + 1)
    },
    play() {
      if (timer !== null) {
        pause()
        return
      }
      if (!tape.length) return
      if (tape.ended) tape.seek(0)
      status('playing')
      advance()
    },
    tape,
  }
}

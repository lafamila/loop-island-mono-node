// The music track and the short, synthesized robot sounds have independent controls.
export function createSound(settings) {
  const song = new Audio()
  song.src = '/audio/garden.mp3'
  song.loop = true
  song.preload = 'none'
  song.volume = 0.23
  let ctx,
    enabled = false
  function sync() {
    if (!enabled || document.hidden || settings.muted || !settings.music) song.pause()
    else song.play().catch(() => {})
  }
  function unlock() {
    enabled = true
    if (!settings.muted && settings.effects && window.AudioContext) {
      try {
        ctx ||= new AudioContext()
        if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      } catch {}
    }
    sync()
  }
  function gesture() {
    if (!enabled || (ctx && ctx.state === 'suspended')) unlock()
  }
  document.addEventListener('pointerdown', gesture, true)
  document.addEventListener('keydown', gesture, true)
  document.addEventListener('visibilitychange', sync)
  function blip(from, to, duration, level, type = 'sine', delay = 0) {
    if (!ctx || settings.muted || !settings.effects || document.hidden) return
    const t = ctx.currentTime + delay
    const source = ctx.createOscillator(),
      env = ctx.createGain()
    source.type = type
    source.frequency.setValueAtTime(from, t)
    source.frequency.exponentialRampToValueAtTime(to, t + duration)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(level, t + 0.009)
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    source.connect(env).connect(ctx.destination)
    source.start(t)
    source.stop(t + duration)
  }
  function fx(name) {
    switch (name) {
      case 'step':
        blip(215, 68, 0.106, 0.091, 'triangle')
        break
      case 'jump':
        blip(240, 882, 0.228, 0.082)
        break
      case 'left':
      case 'right':
        blip(315, 169, 0.151, 0.05)
        break
      case 'star':
        blip(1031, 1428, 0.202, 0.05)
        blip(2098, 2541, 0.208, 0.025, 'sine', 0.056)
        break
      case 'switch':
        blip(177, 510, 0.289, 0.063, 'triangle')
        break
      case 'fail':
        blip(292, 136, 0.24, 0.041, 'triangle')
        break
      case 'win':
        blip(325, 1246, 0.286, 0.088, 'triangle')
        blip(1274, 2101, 0.39, 0.044, 'sine', 0.131)
        break
      case 'pulse':
        blip(627, 1192, 0.211, 0.054)
        break
      default:
        blip(523, 334, 0.076, 0.034)
    }
  }
  return { unlock, sync, fx }
}

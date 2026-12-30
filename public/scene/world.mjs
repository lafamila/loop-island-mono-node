import { hub } from './hub.mjs'
import { camera, readAtlas, cos, sin, PI } from './atlas.mjs'
import { batch, garden } from './island.mjs'
import { travelers, signals, sky, bursts } from './motion.mjs'
import { createGPU } from './webgl.mjs'

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const profile = (a, b) => (Math.abs(a) ** (4 / 3) + Math.abs(b) ** (4 / 3)) ** 0.75

// Fit the projected silhouette between the mission and camera HUDs. Keep
// both the lighthouse and Mori in view when rotating a long narrow map.
export function fit(land, w, h, yaw, pitch, zoom) {
  const sx = cos(yaw),
    sz = -sin(yaw),
    c = cos(pitch),
    s = sin(pitch)
  const { rx, rz, tower } = land
  const half = profile(rx * sx, rz * sz)
  const deep = profile(rx * sz, rz * sx) * s
  const bottom = Math.max(deep + 0.458, deep * 0.738 + 1.582 * c, deep * 0.339 + 2.308 * c)
  const top = Math.max(deep + 1.438 * c, (tower.x * sz - tower.z * sx) * s + tower.size * 2.84 * c)
  const compact = h < 530
  const landscape = compact && w > 390 && w > h * 1.17
  const paddingTop = compact
    ? Math.min(landscape ? 126 : land.multiple ? 106 : 80, h * (landscape || land.multiple ? 0.334 : 0.237))
    : Math.min(h * 0.24, 185)
  const paddingBottom = compact ? Math.min(41, h * 0.102) : Math.min(h * 0.154, 136)
  const avail = Math.max(1, h - paddingTop - paddingBottom)
  const unit = Math.max(1, Math.min((w * 0.936) / (2 * half + 0.436), avail / (top + bottom))) * zoom
  const width = w / unit,
    height = h / unit
  const pan = (paddingBottom - paddingTop) / h
  const view = camera(yaw, pitch, width, height, ((top - bottom) * 0.5) / c, 0, pan)
  return { width, height, pan, view, eye: [sin(yaw) * c, s, cos(yaw) * c], span: Math.hypot(rx, rz) * 2.28 }
}

export async function createWorld(canvas) {
  const res = await fetch('/models/island.bin')
  if (!res.ok) throw Error('섬을 불러오지 못했어요.')
  const models = readAtlas(await res.arrayBuffer())
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  })
  const debug = gl?.getExtension('WEBGL_debug_renderer_info')
  const low =
    gl && debug && /swiftshader|llvmpipe|software/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
  let render = gl ? createGPU(gl, models, low) : null
  if (!render) {
    const { createSoftware } = await import('./software.mjs')
    render = createSoftware(canvas, models)
  }
  let land, frame, from, season, transition, finish, visitors
  let hat = '',
    particles = []
  let won = false,
    moving = false,
    paused = false,
    freezeTime = 0
  let last = 0,
    lastRender = 0,
    time = 1.2,
    rest = 1
  let width = 0,
    height = 0,
    dirty = true
  let yaw = -0.542,
    pitch = 0.581,
    zoom = 1
  let toYaw = yaw,
    toPitch = pitch,
    toZoom = zoom
  let reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let drag
  const resize = () => {
    const rect = canvas.getBoundingClientRect()
    width = Math.max(1, rect.width)
    height = Math.max(1, rect.height)
    const budget = gl ? (low ? 920000 : 2400000) : 390000
    const ratio = Math.min(gl ? 1.8 : 1, devicePixelRatio, Math.sqrt(budget / width / height))
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    dirty = true
  }
  new ResizeObserver(resize).observe(canvas)
  resize()

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    render = null
  })
  canvas.addEventListener('webglcontextrestored', () => {
    render = createGPU(gl, models, low)
    dirty = true
  })
  function defaults() {
    toYaw = land.rows > land.cols * 1.32 ? -PI / 2 + 0.519 : -0.553
    toPitch = land.rows > 1 && land.cols > 1 ? 0.722 : 0.576
    if (visitors) {
      toPitch = 0.607
      toYaw = -0.207
    }
    toZoom = 1
    dirty = true
  }
  function control(action) {
    if (action === 'left') toYaw -= PI / 2
    if (action === 'right') toYaw += PI / 2
    if (action === 'in') toZoom = clamp(toZoom * 1.161, 0.725, 1.575)
    if (action === 'out') toZoom = clamp(toZoom / 1.161, 0.725, 1.575)
    if (action === 'home') defaults()
    if (action === 'top') toPitch = toPitch > 1.19 ? 0.67 : 1.429
    dirty = true
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !land || drag) return
    canvas.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: toYaw, pitch: toPitch }
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return
    toYaw = drag.yaw - (e.clientX - drag.x) / Math.min(222, width * 0.35)
    toPitch = clamp(drag.pitch + (e.clientY - drag.y) / Math.min(363, height * 0.74), 0.383, 1.439)
    dirty = true
  })
  canvas.addEventListener('lostpointercapture', () => {
    drag = null
  })
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) return
      e.preventDefault()
      toZoom = clamp(toZoom * Math.exp(-e.deltaY * 0.0015), 0.725, 1.575)
      dirty = true
    },
    { passive: false },
  )
  canvas.addEventListener('keydown', (e) => {
    if (visitors) return
    const action = { ArrowLeft: 'left', ArrowRight: 'right', Home: 'home', ArrowUp: 'in', ArrowDown: 'out' }[
      e.key
    ]
    if (action) {
      e.preventDefault()
      control(action)
    }
  })

  // Chromium can suspend animation frames in background tabs. Both programs
  // have already been simulated, so a hidden collaborator can acknowledge the
  // immutable run without waiting for a visible drawing surface.
  function landNow() {
    if (!moving) return
    moving = false
    from = frame
    finish()
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && land?.duo) landNow()
    dirty = true
  })
  function tick(now) {
    requestAnimationFrame(tick)
    if (!land || document.hidden || !render) return
    const delta = Math.min(0.125, Math.max(0, (now - last) / 1000))
    last = now
    if (!paused) {
      if (!reduced) time += delta
      rest += delta
    }
    const changed = Math.abs(yaw - toYaw) + Math.abs(pitch - toPitch) + Math.abs(zoom - toZoom) > 0.00025
    const k = reduced ? 1 : 1 - Math.exp(-delta * (drag ? 23 : 10.7))
    yaw += (toYaw - yaw) * k
    pitch += (toPitch - pitch) * k
    zoom += (toZoom - zoom) * k
    const busy = (moving && !paused) || changed
    if (!dirty && !busy) {
      // A quiet reduced-motion room is static. Input, emotes and a moving
      // partner wake it without waiting for the next network poll.
      const active = visitors?.active(lastRender)
      if (!active && (reduced || paused || document.querySelector('dialog[open]'))) return
      const interval = !gl ? 124 : !low ? 32 : visitors && !active ? 195 : 91
      if (now - lastRender < interval) return
    }
    if (!dirty && low && busy && now - lastRender < 45) return
    if (!dirty && busy && !gl && now - lastRender < 69) return
    const dt = Math.min(0.142, (now - lastRender) / 1000)
    lastRender = now
    dirty = false
    const t = moving ? clamp(((paused ? freezeTime : now) - transition.start) / transition.ms, 0, 1) : 1
    const optics = fit(land, width, height, yaw, pitch, zoom)
    const scene = batch()
    for (const [part, list] of land.scene.items) scene.items.set(part, list.slice())
    scene.spots.push(...land.scene.spots)
    sky(scene, yaw, pitch, optics.width, optics.height, time, optics.pan, land.duo, season)
    if (visitors) visitors.tick(scene, optics, yaw, pitch, time, dt, now, reduced)
    else {
      if (!reduced && moving && t > 0.777 && !transition.collected) {
        transition.collected = true
        for (const { x, z } of from.stars)
          if (!frame.stars.some((s) => s.x === x && s.z === z)) {
            particles.push({ x: land.X(x), z: land.Z(z), at: time })
          }
      }
      if (particles.length) {
        particles = particles.filter((p) => time - p.at < 0.655)
        bursts(scene, particles, time, yaw, pitch)
      }
      signals(scene, land, frame, from, t, time, yaw, pitch, won)
      travelers(scene, land, frame, from, t, time, yaw, won, reduced, rest, hat)
    }
    render({ ...scene, ...optics, season })
    if (t === 1) landNow()
    if (!canvas.dataset.render) canvas.dataset.render = gl ? 'webgl2' : 'software'
  }
  requestAnimationFrame(tick)

  function stop() {
    landNow()
    won = false
    paused = false
    dirty = true
  }
  return {
    control,
    hat(name) {
      hat = name
      dirty = true
    },
    meeting(move, portal, labels) {
      stop()
      visitors?.close()
      visitors = hub(canvas, move, portal, labels)
      land = visitors.land
      season = 1
      defaults()
      yaw = toYaw
      pitch = toPitch
      zoom = toZoom
    },
    players(peers, slot) {
      visitors?.players(peers, slot)
      dirty = true
    },
    setMap(level, index, initial, keepView = false) {
      stop()
      visitors?.close()
      visitors = null
      particles = []
      land = garden(level, index)
      frame = from = initial
      season = level.chapter
      rest = 1
      if (!keepView) {
        defaults()
        yaw = toYaw
        pitch = toPitch
        zoom = toZoom
      }
    },
    show(next) {
      stop()
      particles = []
      frame = from = next
      rest = 1
    },
    move(next, milliseconds) {
      stop()
      rest = 0
      moving = true
      from = frame
      frame = next
      if (land.duo && document.hidden) {
        moving = false
        from = next
        return Promise.resolve()
      }
      transition = {
        start: performance.now(),
        ms: Math.max(1, reduced ? Math.min(30, milliseconds) : milliseconds),
      }
      return new Promise((resolve) => {
        finish = resolve
      })
    },
    pause(value) {
      if (value === paused) return
      const now = performance.now()
      if (value) freezeTime = now
      else if (moving) transition.start += now - freezeTime
      paused = value
      dirty = true
    },
    reduce(value) {
      reduced = value
      particles = []
      dirty = true
    },
    faster(factor) {
      if (!moving) return
      const t = paused ? freezeTime : performance.now()
      transition.start = t - (t - transition.start) / factor
      transition.ms /= factor
    },
    celebrate() {
      won = true
      rest = 1
      dirty = true
    },
    stop,
  }
}

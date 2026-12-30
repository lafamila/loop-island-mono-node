import { pose, project, sin, cos, PI } from './atlas.mjs'
import { batch } from './island.mjs'
import { figure, angleDelta } from './motion.mjs'

const gate = { x: 2.344, z: -1.697 }
const controls = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'])
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

function makeGarden() {
  const scene = batch(),
    { put, ao } = scene
  put('island', pose(0, 0, 0, [4.52, 0.918, 3.253]))
  function add(name, x, z, s = 1, yaw = -0.2, r = 0.33) {
    put(name, pose(x, 0.002, z, s, yaw))
    ao(x, 0.011, z, s * r, 0.318)
  }
  add('mill', -2.72, -1.368, 1.058, 0.187, 0.943)
  add('post', -1.731, -0.929, 0.836, -0.177)
  add('gate', gate.x, gate.z, 1.055, -0.289, 0.952)
  for (const [x, z, r] of [
    [-3.698, -0.833, 0.677],
    [-1.799, -2.194, 0.842],
    [0.131, -2.503, 0.603],
    [3.669, -0.935, 0.695],
  ]) {
    add('pine', x, z, r, 0.22, 0.881)
  }
  add('tree', -0.824, -2.434, 0.831, -0.266, 1.067)
  add('tree', 3.633, 0.169, 0.791, -0.533, 0.994)
  add('fox', -2.669, 0.848, 0.741, -0.317, 0.6)
  add('crab', 2.74, 1.326, 0.749, -0.725, 0.6)
  for (const [x, z, yaw] of [
    [-2.33, 2.114, 0.148],
    [1.265, 2.51, -0.051],
    [2.341, 2.282, 0.376],
    [0.866, -2.301, 0.136],
  ])
    add('fence', x, z, 0.87, yaw)
  for (let i = -5; i <= 4; i++) {
    const x = i * 0.494,
      z = -0.186 - 0.148 * x - 0.145 * x * x
    put('paving', pose(x, -0.039, z, [0.661, 1, 0.456], i * 2.45))
  }
  for (let i = 0; i < 94; i++) {
    const a = i * 2.4,
      f = 0.872 + 0.066 * sin(i * 7.3),
      x = 4.44 * f * cos(a),
      z = 3.053 * f * sin(a)
    if ((Math.abs(x) < 2.966 && Math.abs(z) < 1.756) || (x > 1.334 && x < 3.23 && z < 0)) continue
    const name = ['bush', 'daisy', 'poppy', 'tuft', 'violet', 'mushroom', 'tuft', 'stone'][i % 8]
    add(name, x, z, (name === 'stone' ? 0.367 : 0.669) + 0.166 * sin(4.6 * i), 0.366 * cos(i), 0.242)
  }
  for (let i = 0; i < 32; i++) {
    const a = (i * PI) / 16,
      u = cos(a),
      v = sin(a)
    const x = 4.52 * Math.sign(u) * Math.sqrt(Math.abs(u))
    const z = 3.237 * Math.sign(v) * Math.sqrt(Math.abs(v))
    put('vine', pose(x, -0.16, z, 0.771 + 0.298 * cos(i), Math.atan2(u, v), -0.21))
    if (i % 3) put('gem', pose(x * 0.77, -1.346, z * 0.813, 0.507 + 0.28 * sin(i * 5.69), a, 0.1))
  }
  return { scene, rx: 4.52, rz: 3.253, rows: 4, cols: 6, tower: { x: -2.72, z: -1.368, size: 1.075 } }
}

// Keep visitors on the central lawn and away from the windmill and shrubs.
export function limitWalk(x, z) {
  const u = clamp(x, -3.317, 3.157)
  const top = u < -1.496 ? -0.489 : -1.791
  return { x: u, z: clamp(z, top, 2.003 - 0.094 * u * u) }
}
export function groundPoint(matrix, u, v) {
  const a = u - matrix[12],
    b = v - matrix[13]
  const det = matrix[0] * matrix[9] - matrix[1] * matrix[8]
  return limitWalk((a * matrix[9] - b * matrix[8]) / det, (b * matrix[0] - a * matrix[1]) / det)
}

export function hub(canvas, move, portal, placeLabels) {
  const land = makeGarden(),
    down = new Set(),
    visitors = [null, null]
  const controller = new AbortController()
  let slot = 0,
    target = null,
    view,
    start,
    near = false,
    lastSent = 0
  const listen = (el, type, fn) => el.addEventListener(type, fn, { signal: controller.signal })
  listen(window, 'keydown', (e) => {
    if (
      !controls.has(e.code) ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.target.matches('input, textarea, select') ||
      document.querySelector('dialog[open]')
    )
      return
    e.preventDefault()
    down.add(e.code)
    target = null
  })
  listen(window, 'keyup', (e) => down.delete(e.code))
  listen(window, 'blur', () => down.clear())
  listen(canvas, 'pointerdown', (e) => {
    start = e
  })
  listen(canvas, 'pointerup', (e) => {
    if (!view || !start || Math.hypot(start.clientX - e.clientX, start.clientY - e.clientY) > 7) return
    const r = canvas.getBoundingClientRect()
    target = groundPoint(
      view,
      ((e.clientX - r.left) * 2) / r.width - 1,
      1 - ((e.clientY - r.top) * 2) / r.height,
    )
  })
  function players(peers, me) {
    slot = me
    for (let i = 0; i < 2; i++) {
      const peer = peers[i]
      if (!peer?.online) {
        visitors[i] = null
        continue
      }
      const was = visitors[i]
      if (!was || peer.name !== was.name) {
        visitors[i] = { ...peer, tx: peer.x, tz: peer.z, turn: peer.dir, emoteUntil: 0, stride: 0 }
        continue
      }
      if (i !== slot) {
        const destination = limitWalk(peer.x, peer.z)
        was.tx = destination.x
        was.tz = destination.z
        was.turn = peer.dir
      }
      if (was.emoteId !== peer.emoteId) {
        was.emoteId = peer.emoteId
        was.emote = peer.emote
        was.emoteUntil = performance.now() + 2093
      }
    }
  }
  function active(lastRender) {
    return down.size > 0 || !!target || visitors.some((p, i) => p && (
      p.stride || p.emoteUntil > lastRender || Math.abs(angleDelta(p.dir, p.turn)) > 0.002 ||
      (i !== slot && Math.hypot(p.tx - p.x, p.tz - p.z) > 0.01)
    ))
  }
  function tick(scene, optics, yaw, pitch, time, dt, now, reduced) {
    view = optics.view
    const me = visitors[slot],
      { put, ao } = scene
    if (me && !document.querySelector('dialog[open]')) {
      const has = (a, b) => (down.has(a) || down.has(b) ? 1 : 0)
      const horiz = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft')
      const vert = has('KeyS', 'ArrowDown') - has('KeyW', 'ArrowUp')
      const dx = target ? target.x - me.x : horiz * cos(yaw) + vert * sin(yaw)
      const dz = target ? target.z - me.z : vert * cos(yaw) - horiz * sin(yaw)
      const d = Math.hypot(dx, dz)
      const wasMoving = me.stride > 0
      me.stride = Number(d > 0.012)
      if (me.stride) {
        const f = Math.min(1, (dt * 2.92) / d)
        const loc = limitWalk(me.x + dx * f, me.z + dz * f)
        me.x = loc.x
        me.z = loc.z
        me.turn = Math.atan2(dx, dz)
      } else target = null
      if ((me.stride && now - lastSent > 65) || (wasMoving && !me.stride)) {
        lastSent = now
        move(me.x, me.z, me.turn)
      }
      const reached = Math.hypot(gate.x - me.x, gate.z - me.z) < 0.681
      if (!near && reached) {
        portal()
        target = null
        down.clear()
      }
      near = reached
    }
    if (target) put('beam', pose(target.x, 0.089, target.z, 0.47))
    put('sails', pose(-2.539, 1.526, -0.426, 1.058, 0.187, 0, time * 0.528))
    for (let i = 0; i < 4; i++) {
      const a = time * 1.6 + i * 1.56
      put(
        'spark',
        pose(gate.x + sin(a) * 0.505, 0.747 + 0.25 * cos(a * 1.2), gate.z + 0.076, 0.139, yaw, -pitch),
      )
    }
    const points = []
    for (let i = 0; i < 2; i++) {
      const p = visitors[i]
      if (!p) {
        points.push(null)
        continue
      }
      if (i !== slot) {
        p.stride = Number(Math.hypot(p.tx - p.x, p.tz - p.z) > 0.05)
        const k = 1 - Math.exp(-dt * 16.6)
        p.x += k * (p.tx - p.x)
        p.z += k * (p.tz - p.z)
      }
      p.dir += angleDelta(p.dir, p.turn) * (1 - Math.exp(-dt * 15))
      const stride = p.stride * sin(time * 12.6),
        show = p.emoteUntil > now
      const wave = show && (p.emote === 0 || p.emote === 3)
      const hop = show && p.emote === 2 && !reduced ? Math.abs(sin(time * 6.37)) * 0.373 : 0
      const y = 0.067 + hop + 0.091 * Math.abs(stride)
      figure(scene, time, {
        x: p.x,
        y,
        z: p.z,
        dir: p.dir,
        pink: !!i,
        scale: 0.869,
        still: reduced,
        stride,
        wave,
        win: show && p.emote === 4,
      })
      ao(p.x, 0.091, p.z, 0.564, 0.442)
      if (show) {
        const shape = ['spark', 'heart', 'arrow', 'spark', 'star', 'gem'][p.emote]
        put(shape, pose(p.x, 2.23 + 0.085 * sin(time * 5), p.z, 0.536, yaw, -pitch))
      }
      points.push(project(view, p.x, 1.976 + y, p.z))
    }
    placeLabels(points, project(view, gate.x, 2.16, gate.z))
  }
  return {
    land,
    players,
    active,
    tick,
    close() {
      controller.abort()
    },
  }
}

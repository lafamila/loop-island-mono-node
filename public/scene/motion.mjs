import { pose, child, sin, cos, PI } from './atlas.mjs'
import { plain } from './island.mjs'

const TAU = PI * 2
const ease = (t) => t * t * (3 - 2 * t)
export const angleDelta = (a, b) => Math.atan2(sin(b - a), cos(b - a))
export const facing = (dir) => PI - (dir * PI) / 2
const blend = (a, b, t) => a + (b - a) * t

export function figure(
  scene,
  clock,
  {
    x,
    y,
    z,
    dir,
    look = 0,
    pink = false,
    scale = 0.869,
    hat = '',
    wave = false,
    stride = 0,
    nod = 0,
    still = false,
    win = false,
  },
) {
  const { put } = scene
  const bob = still ? 0 : sin(clock * 3.11) * 0.0145
  const sway = win ? 0.092 * sin(clock * 6.11) : 0.027 * stride
  const body = pose(x, y, z, scale, dir + look * 0.735, nod, sway)
  put(pink ? 'nariBody' : 'body', child(body, pose(0, bob, 0)))
  const head = child(
    body,
    pose(
      0,
      1.09 + bob * 1.8,
      0.012,
      1,
      look * 0.265 + 0.051 * sin(clock * 1.7),
      -0.222 - 0.134 * Math.min(1, Math.abs(look)),
      0.029 * sin(clock * 2.72),
    ),
  )
  const blink = !still && (clock + (pink ? 1.375 : 0)) % 4.47 < 0.113
  put(pink ? 'nariHead' : 'head', head)
  put(pink ? 'nariEyes' : 'eyes', child(head, pose(0, 0.019, pink ? 0.451 : 0.442, [1, blink ? 0.13 : 1, 1])))
  if (pink) {
    for (const side of [-1, 1])
      put(
        'ear',
        child(
          head,
          pose(
            side * 0.221,
            0.261,
            -0.034,
            1,
            0,
            0.115 + 0.123 * stride,
            -side * (0.223 + 0.065 * sin(clock * 4.45)),
          ),
        ),
      )
    put('blossom', child(head, pose(0.337, 0.287, 0.13, 0.767)))
  } else if (hat) {
    put(hat, child(head, pose(0, 0.343, -0.031, 1.062, 0, 0, -0.112)))
  } else {
    put(
      'sprout',
      child(
        head,
        pose(0, 0.373, -0.025, 1, 0, 0.045 * sin(clock * 3.76), 0.13 * sin(clock * 3.23) - 0.185 * stride),
      ),
    )
  }
  for (const s of [-1, 1]) {
    put(
      pink ? 'nariBoot' : 'boot',
      child(
        body,
        pose(s * 0.137, Math.max(0, s * stride) * 0.116, s * stride * 0.142, 1, 0, -s * stride * 0.136),
      ),
    )
    const raised = win || (wave && s === (pink ? 1 : -1))
    put(
      pink ? 'nariArm' : 'arm',
      child(
        body,
        pose(
          s * 0.347,
          0.619 + bob,
          0,
          1,
          0,
          s * stride * 0.67,
          s * (raised ? 2.161 + 0.4 * sin(clock * 7) : 0.165 + 0.068 * cos(clock * 3.6)),
        ),
      ),
    )
  }
}

export function travelers(scene, land, current, last, t, clock, yaw, win, still, rest, hat) {
  const { X, Z } = land
  const { put, ao, shine } = scene
  const frames = current.bots ?? [current]
  for (const [slot, frame] of frames.entries()) {
    const pink = slot === 1,
      from = last.bots?.[slot] ?? last
    const p = ease(t),
      walking = t < 1 && (frame.action === 'step' || frame.action === 'jump')
    const dir = facing(from.dir) + angleDelta(facing(from.dir), facing(frame.dir)) * p
    const x = blend(X(from.x), X(frame.x), p),
      z = blend(Z(from.z), Z(frame.z), p)
    const hop = walking ? (frame.action === 'jump' ? 0.871 * sin(PI * t) : 0.104 * Math.abs(sin(TAU * t))) : 0
    const y = 0.318 + hop + (win ? Math.abs(sin(clock * 5.87)) * 0.181 : 0)
    ao(x, 0.343, z, 0.581, 0.51 - hop * 0.4)
    const stride = walking ? sin(TAU * t) : 0
    const gaze =
      frame.action === 'start' || win
        ? Math.min(1, rest * 3.1)
        : from.action === 'start'
          ? 1 - ease(Math.min(1, t * 2.487))
          : 0
    const diff = angleDelta(dir, yaw)
    const look = gaze * Math.sign(diff) * Math.max(0, Math.abs(diff) - 0.435)
    const wave = frame.action === 'pulse' || (gaze > 0.95 && (clock + slot * 1.83) % 9.2 > 7.467)
    figure(scene, clock, {
      x,
      y,
      z,
      dir,
      pink,
      look,
      win,
      still,
      wave,
      stride,
      hat: land.duo ? '' : hat,
      scale: land.duo ? 0.765 : 0.872,
      nod: walking ? 0.103 * sin(PI * t) : 0,
    })
    const goal = pink ? land.pinkGoal : land.goal
    if (!win && t === 1 && (x !== goal.x || z !== goal.z)) {
      const d = 0.514 + 0.039 * sin(clock * 4.3)
      put(
        'arrow',
        pose(x + d * sin(dir), 0.389, z + d * cos(dir), 0.887, dir),
        pink ? [1, 0.247, 0.847, 0] : [0.17, 0.73, 0.801, 0],
      )
    }
    if (frame.action === 'pulse') {
      put('beam', pose(x, 1.019, z, 1.24 + 0.45 * sin(clock * 6.45)))
      shine(x, y + 0.99, z, 0.886, 0.35, 1, 0.923, 0.611)
    }
  }
}

export function signals(scene, land, frame, prev, t, clock, yaw, pitch, win) {
  const { X, Z, tower, goal, bridges, switches } = land
  const { put, ao, shine } = scene
  const current = t < 0.838 ? prev : frame
  const open = blend(Number(prev.bridge), Number(frame.bridge), ease(Math.max(0, (t - 0.504) / 0.496)))
  for (const { x, z } of switches)
    put('switch', pose(x, 0, z), current.bridge ? [0.51, 1.395, 1.36, 0] : plain)
  for (const { x, z, yaw } of bridges) {
    put(
      'bridge',
      pose(x, -0.256 * (1 - open), z, [0.762 + 0.238 * open, 1, 1], yaw),
      open === 1 ? plain : [0.49, 0.559, 0.617, 0],
    )
    if (open < 1) {
      for (let i = 0; i < 2; i++)
        put('confetti', pose(x, 0.081, z, [0.67, 0.189, 0.296], 0.7854 + (i * PI) / 2), [1, 0.282, 0.138, 0])
    }
  }
  for (const { x, z } of current.stars) {
    const a = X(x),
      b = Z(z),
      phase = clock * 2.605 + x * 1.274 - z * 1.631
    const h = 0.946 + 0.061 * sin(phase),
      q = yaw + 0.248 * sin(phase * 0.902)
    const arriving = t < 1 && !frame.stars.some((s) => s.x === x && s.z === z)
    const pickup = arriving ? ease(Math.max(0, (t - 0.433) / 0.567)) : 0
    put(
      'star',
      pose(
        a,
        h + pickup * 0.953,
        b,
        1.016 - pickup * 0.766,
        q + pickup * PI,
        -pitch * 0.734,
        0.076 * cos(phase * 0.793),
      ),
    )
    ao(a, 0.322, b, 0.386, 0.301 * (1 - pickup))
    shine(a, h + pickup * 0.923, b, 0.746, 1, 0.747, 0.023, 0.209 + pickup * 0.416)
    for (let i = 0; i < 2; i++) {
      const off = i === 0 ? 0.379 : -0.349
      const scale = 0.051 + 0.136 * Math.pow(Math.max(0, sin(phase * 1.67 + i * 2.104)), 2)
      put(
        'spark',
        pose(a + off * cos(yaw), h + 0.24 - 0.495 * i, b - off * sin(yaw), scale, yaw, -pitch, 0.041),
      )
    }
  }
  const { x, z, size } = tower
  if (tower.dome) {
    shine(
      x + 0.514 * size,
      1.883 * size,
      z + 1.008 * size,
      0.415,
      0.199,
      0.584,
      1,
      0.43 + 0.19 * sin(clock * 2.211),
    )
    shine(x, 2.005 * size, z, 0.436, 1, 0.733, 0.166, 0.51)
  }
  if (land.windmill) {
    put('sails', pose(x - 0.38 * size, 1.457 * size, z + 0.804 * size, 0.984 * size, -0.45, 0, clock * 0.517))
  }
  if (!current.stars.length) {
    if (!tower.dome && !land.windmill) put('beacon', pose(x, 2.054 * size, z, size))
    shine(x, 2.08 * size, z, 1.26 * size, 1, 0.843, 0.161, 0.603 + 0.214 * cos(clock * 5.214))
    const r = (clock * 0.856) % 1
    put('beam', pose(goal.x, 0.38 + 0.395 * r, goal.z, 1 - r * 0.253))
    shine(goal.x, 0.544, goal.z, 0.915, 0.068, 1, 0.813, 0.269)
  }
  const flagYaw = yaw + 0.16 * sin(clock * 3.525)
  put('flag', pose(goal.x + 0.382, 0.331, goal.z - 0.395, 0.776, flagYaw))
  if (land.pinkGoal) {
    const p = land.pinkGoal
    put('heart', pose(p.x + 0.371, 0.973, p.z - 0.362, 0.51, yaw, -pitch * 0.59))
    if (!current.stars.length) shine(p.x, 0.578, p.z, 0.87, 1, 0.3, 0.6, 0.312)
  }
  if (win) {
    for (let i = 0; i < 65; i++) {
      const q = i * 37.4,
        a = (clock * 0.71 + i * 0.121) % 1
      const r = (0.66 + sin(q) * 0.31) * a * 4.97
      const p = pose(
        goal.x + r * sin(q),
        0.641 + 3.134 * sin(a * PI) - a * 2.068,
        goal.z + r * cos(q),
        0.092 + 0.058 * cos(i),
        q + clock * 7.3,
        a * 8.5,
        q,
      )
      put(
        'confetti',
        p,
        [
          [1, 0.23, 0.15, 0],
          [0.9, 0.99, 0.188, 0],
          [0.092, 0.996, 0.926, 0],
          [1, 0.574, 0.95, 0],
        ][i % 4],
      )
    }
  }
}

// Background miniatures are staged in view space, behind the moving island.
export function sky(scene, yaw, pitch, w, h, clock, pan, duo = false, season = 1) {
  const { put } = scene
  const right = [cos(yaw), 0, -sin(yaw)],
    up = [-sin(yaw) * sin(pitch), cos(pitch), -cos(yaw) * sin(pitch)]
  const eye = [sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)]
  const pos = (a, b, depth = 15) =>
    eye.map((v, k) => -depth * v + right[k] * w * a + up[k] * h * (b - pan * 0.5))
  for (const [i, [a, b, s]] of [
    [-0.476, 0.111, 0.067],
    [0.427, -0.257, 0.055],
    [-0.075, 0.334, 0.041],
  ].entries()) {
    const [x, y, z] = pos(a + 0.018 * sin(clock * 0.119 + i), b + 0.009 * sin(clock * 0.47 + i))
    const scale = w * s
    const tint = [1, 1, 1, 0.597 + i * 0.081]
    put('islet', pose(x, y, z, [scale, scale * 0.612, scale * 0.787], yaw), tint)
    put('cloud', pose(x - scale * 0.317, y - scale * 0.937, z, scale * 0.78, yaw), [1, 1, 1, 0.361])
    put('cloud', pose(x + scale * 0.734, y - scale * 0.824, z, scale * 0.549, yaw), [1, 1, 1, 0.362])
    for (let j = -1; j <= 1; j++) {
      const d = j * 0.394 * scale
      if (i === 1 && j === 1) continue
      put(
        j === 1 ? ['', 'tree', 'palm', 'maple', 'moonTree'][season] : i === 1 && j === 0 ? 'mill' : 'pine',
        pose(x + d * right[0], y, z + d * right[2], scale * (j === 0 ? 0.497 : 0.321), yaw),
        tint,
      )
      if (i === 1 && j === 0)
        put(
          'sails',
          pose(
            x + sin(yaw) * scale * 0.46,
            y + scale * 0.71,
            z + cos(yaw) * scale * 0.46,
            scale * 0.502,
            yaw,
            0,
            clock * 0.31,
          ),
          tint,
        )
    }
  }
  if (season === 4) {
    for (let i = 0; i < 28; i++) {
      const [x, y, z] = pos(0.492 * cos(i * 11.38), 0.46 * sin(i * 25.49), 12)
      const radius = 0.016 + 0.051 * Math.pow(0.5 + 0.5 * cos(clock * 2.63 + i * 7.13), 3)
      put('spark', pose(x, y, z, radius, yaw, -pitch), [0.941, 0.976, 1, 0.062])
    }
    return
  }
  if (season === 3) {
    for (let i = 0; i < 13; i++) {
      const a = (clock * 0.047 + i * 0.388) % 1
      const [x, y, z] = pos(0.48 * sin(3.17 * i) + 0.09 * cos(clock * 0.351 + i), 0.524 - a, 8)
      put(
        'confetti',
        pose(x, y, z, 0.074 + 0.033 * cos(i), i + clock * 0.47, clock * 0.69 + i, clock * 1.381),
        [1, 0.341 + 0.137 * (i % 3), 0.123, 0.093],
      )
    }
  }
  const [x, y, z] = pos(
    0.318 + 0.044 * cos(clock * 0.114),
    (duo ? 0.139 : 0.273) + 0.013 * sin(clock * 0.411),
    11,
  )
  put(
    'balloon',
    pose(x, y, z, Math.min(w, h) * 0.053, yaw + clock * 0.083, 0, 0.095 * sin(clock * 0.541)),
    [1, 1, 1, 0.175],
  )
  for (let i = 0; i < 4; i++) {
    const u = ((clock * 0.022 + i * 0.041 + 0.264) % 1.32) - 0.66
    const [bx, by, bz] = pos(u, 0.231 + 0.023 * sin(clock * 0.795 + i) + i * 0.019, 10)
    put(
      'gull',
      pose(bx, by, bz, w * (0.025 + 0.007 * cos(i)), yaw, -pitch, 0.13 * sin(clock + i)),
      [1, 1, 1, 0.127],
    )
  }
}

// A brief burst anchors a pickup to the 3D tile, even with the camera rotated.
export function bursts(scene, particles, clock, yaw, pitch) {
  for (const { x, z, at } of particles) {
    const u = Math.min(1, (clock - at) / 0.655),
      fade = 1 - u
    for (let i = 0; i < 9; i++) {
      const angle = (TAU * i) / 9
      const r = (0.326 + 0.674 * ease(u)) * (i % 2 ? 0.933 : 0.673)
      const y = 1.047 + u * 1.328 + 0.431 * Math.sin(angle + u * 2.6)
      scene.put(
        'spark',
        pose(x + r * cos(angle), y, z + r * sin(angle), 0.187 * fade + 0.002, yaw, -pitch, u * 2.328),
      )
    }
    scene.shine(x, 1.45 + u, z, 0.946, 1, 0.813, 0.191, 0.423 * fade)
  }
}

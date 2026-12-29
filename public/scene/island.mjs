import { pose, sin, cos, PI } from './atlas.mjs'

export const spacing = 1.2
export const plain = [1, 1, 1, 0],
  leaf = [1, 1, 1, -1]
const botanical = new Set(['island', 'islet', 'tree', 'pine', 'tuft', 'bush', 'vine'])
const blooms = ['daisy', 'daisy', 'poppy', 'violet']
const pick = (list, rng) => list[Math.floor(rng() * list.length)]

function random(seed) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export function batch() {
  const items = new Map(),
    spots = []
  function put(part, transform, tint = botanical.has(part) ? leaf : plain) {
    if (!items.has(part)) items.set(part, [])
    items.get(part).push(...transform, ...tint)
  }
  function ao(x, y, z, radius, opacity = 0.4) {
    spots.push(x, y, z, -radius, 0.13, 0.09, 0.21, opacity)
  }
  function shine(x, y, z, radius, r, g, b, opacity) {
    spots.push(x, y, z, radius, r, g, b, opacity)
  }
  return { items, spots, put, ao, shine }
}

// A repeatable garden surrounds the traversable cells. Turns and jump landings
// stay free of scenery, including when several test maps share the same code.
export function garden(level, index) {
  const scene = batch()
  const { put, ao } = scene
  const rng = random(level.id * 301 + index * 887)
  const rows = level.cases[index].rows,
    cols = Math.max(...rows.map((row) => row.length))
  const ox = (cols - 1) / 2,
    oz = (rows.length - 1) / 2
  const X = (x) => (x - ox) * spacing,
    Z = (z) => (z - oz) * spacing
  const rx = Math.max(2.21, X(cols - 1) + 1.32),
    rz = Math.max(2.06, Z(rows.length - 1) + 1.61)
  const thickness = 0.84 + 0.04 * Math.max(0, Math.min(4, cols - 5))
  const hero = level.id === 1 && !level.cases[index].starts
  const season = level.chapter
  const duo = !!level.cases[index].starts
  const tiles = [],
    bridges = [],
    switches = []
  let goal, pinkGoal, start
  put('island', pose(0, 0, 0, [rx, thickness, rz]))
  const hasTile = (x, z) => !!rows[z]?.[x] && rows[z][x] !== ' '
  for (const [z, row] of rows.entries()) {
    for (let x = 0; x < cols; x++) {
      const ch = row[x],
        a = X(x),
        b = Z(z)
      if (!hasTile(x, z)) {
        if ((hasTile(x - 1, z) && hasTile(x + 1, z)) || (hasTile(x, z - 1) && hasTile(x, z + 1))) {
          // A patch of small stones sits below the path, never at tile height.
          for (let i = -1; i <= 1; i++)
            put('stone', pose(a + i * 0.186, 0.02, b + 0.07 * cos(i * 7 + 0.6), [0.178, 0.185, 0.244], i))
        }
        continue
      }
      tiles.push({ x: a, z: b })
      if ('^>v<'.includes(ch)) start = { x: a, z: b }
      if (ch === 'G') goal = { x: a, z: b }
      if (ch === 'H') pinkGoal = { x: a, z: b }
      if (ch === 'B') {
        bridges.push({ x: a, z: b, yaw: hasTile(x + 1, z) ? 0 : PI / 2 })
      } else if (ch === 'S') switches.push({ x: a, z: b })
      else if (ch === 'H') put('goal', pose(a, 0, b), [1, 1, 1, -2])
      else put(ch === 'G' ? 'goal' : 'tile', pose(a, 0, b))
      if (ch !== 'B') ao(a, 0.013, b, 1.009, 0.55)
    }
  }
  const reserved = []
  function clear(a, b, r) {
    return (
      tiles.every((t) => Math.abs(t.x - a) > 0.573 + r || Math.abs(t.z - b) > 0.577 + r) &&
      reserved.every((t) => Math.hypot(t.x - a, t.z - b) > r + t.r)
    )
  }
  function plant(name, x, z, size, r = 0.21, yaw = -0.318, height = 0) {
    put(
      name,
      pose(x, height, z, size, yaw),
      name === 'gem' ? [0.659, 0.897, 1, -3] : botanical.has(name) ? leaf : plain,
    )
    if (r > 0) {
      reserved.push({ x, z, r: r * size })
      ao(x, 0.009, z, Math.max(0.1, (r + 0.235) * size), r < 0.15 ? 0.154 : 0.339)
    }
  }
  // The lighthouse is a landmark, never an extra playable square.
  const tower = { x: hero ? 2.405 : rx - 0.976, z: -rz + 0.708, size: hero ? 0.89 : 0.76, dome: season === 4 }
  if (Math.abs(tower.x - goal.x) < 0.58 && Math.abs(tower.z - goal.z) < 0.8) tower.x -= 0.83
  const windmill = season === 3
  plant(
    tower.dome ? 'observatory' : windmill ? 'mill' : 'lighthouse',
    tower.x,
    tower.z,
    tower.size,
    0.585,
    -0.45,
  )
  if (hero) {
    plant('tree', -2.939, -1.059, 0.731, 0.728)
    plant('pine', -0.665, -1.358, 0.656, 0.512)
    plant('pine', -3.153, -0.491, 0.318, 0.46)
    plant('fence', 0.532, -1.618, 0.899, 0.45, 0.04)
    plant('bush', 1.337, -1.096, 1.098, 0.38)
    plant('bush', 2.867, -0.9, 0.84, 0.38)
    plant('sign', -1.78, 0.992, 0.69, 0.31, -0.47)
    plant('fence', 1.9, 1.404, 0.841, 0.38, 0.15)
    plant('bush', -3.06, 0.342, 0.704, 0.37)
    plant('bush', 2.627, 1.011, 0.914, 0.38)
    plant('bush', 0.139, 1.49, 0.918, 0.373)
    plant('mushroom', -1.082, 1.168, 1, 0.175)
    plant('mushroom', -0.804, 1.282, 0.669, 0.157)
    plant('stone', 0.951, 1.257, 0.557, 0.35)
    plant('stone', 1.256, 1.008, 0.324, 0.33)
  } else {
    const trees = [
      null,
      ['pine', 'tree', 'pine'],
      ['palm', 'palm', 'coral'],
      ['maple', 'pine', 'maple'],
      ['moonTree', 'pine', 'crystals'],
    ][season]
    for (let i = 0; i < trees.length; i++) {
      const x = -rx + 0.737 + i * 0.852,
        z = -rz + 0.715 - 0.14 * (i % 2)
      if (clear(x, z, 0.29)) plant(trees[i], x, z, (i === 0 ? 0.791 : 0.481) + rng() * 0.161, 0.571)
    }
    if (clear(-rx + 0.593, 0.29, 0.28)) plant('sign', -rx + 0.593, 0.29, 0.734, 0.27, -0.44)
    const x = rx * 0.25
    if (clear(x, rz - 0.467, 0.45)) plant('fence', x, rz - 0.467, 0.851, 0.47)
    const pair = [null, ['bush', 'mushroom'], ['crab', 'shell'], ['fox', 'pumpkin'], ['crystals', 'gem']][
      season
    ]
    for (const [i, name] of pair.entries()) {
      const x = (i ? -1 : 1) * (rx - 0.98),
        z = rz - 0.917
      if (clear(x, z, 0.25)) plant(name, x, z, 0.786, 0.39, -0.512, name === 'gem' ? 0.422 : 0)
    }
    const small = [
      null,
      ['stone', 'bush', 'bush', 'mushroom'],
      ['coral', 'coral', 'pebble', 'shell'],
      ['acorn', 'bush', 'pumpkin', 'mushroom'],
      ['crystals', 'stone', 'crystals', 'bush'],
    ][season]
    for (let i = 0; i < 28; i++) {
      const x = (rng() - 0.5) * 1.743 * rx,
        z = (rng() - 0.5) * 1.762 * rz
      if ((x / rx) ** 4 + (z / rz) ** 4 > 0.734 || !clear(x, z, 0.389)) continue
      plant(pick(small, rng), x, z, 0.487 + rng() * 0.487, 0.39, rng() * 6)
    }
  }
  const count = Math.floor(74 + rx * rz * 4.4)
  for (let i = 0; i < count; i++) {
    const x = (rng() - 0.5) * 1.864 * rx,
      z = (rng() - 0.5) * 1.865 * rz
    if ((x / rx) ** 4 + (z / rz) ** 4 > 0.729 || !clear(x, z, 0.092)) continue
    const flower = rng()
    if (flower < 0.24) plant(pick(blooms, rng), x, z, 0.465 + rng() * 0.54, 0.098, -1.504 + rng() * 2.4)
    else if (flower < 0.51) plant('tuft', x, z, 0.396 + rng() * 0.615, 0.099, rng() * 6)
    else {
      const s = 0.032 + rng() * 0.103
      put('pebble', pose(x, 0.007, z, [s * 1.88, s * 0.282, s], rng() * 6), [1, 1.155, 0.749, 0])
    }
  }
  // Layered edges, exposed rocks and hanging vines break up the outline.
  for (let i = 0; i < 35; i++) {
    const a = ((i + rng() * 0.5) * PI * 2) / 35,
      u = cos(a),
      v = sin(a)
    const q = Math.sign(u) * Math.sqrt(Math.abs(u)),
      p = Math.sign(v) * Math.sqrt(Math.abs(v))
    if (rng() > 0.539) {
      const s = 0.312 + rng() * 0.691
      put(
        'boulder',
        pose(
          q * rx * 0.797,
          -0.784 - rng() * 0.391,
          p * rz * 0.811,
          [s * 0.997, s * 1.108, s * 0.85],
          a,
          0.073 * cos(a),
          0.214 * sin(a),
        ),
      )
    }
    if (rng() > 0.457) {
      const s = 0.48 + rng() * 0.7
      put('vine', pose(q * rx * 0.987, -0.135, p * rz * 0.995, s, Math.atan2(u, v), -0.18))
      put('tuft', pose(q * rx * 0.931, -0.016, p * rz * 0.931, s * 0.765, a))
    }
    if (i % 5 === 0)
      put(
        'gem',
        pose(q * rx * 0.697, -1.612, p * rz * 0.689, 0.383 + rng() * 0.48, a, 0.127),
        [0.457, 0.864, 0.983, -3],
      )
  }
  return {
    scene,
    X,
    Z,
    start,
    goal,
    multiple: level.cases.length > 1,
    pinkGoal,
    duo,
    tower,
    windmill,
    rx,
    rz,
    bridges,
    switches,
    cols,
    rows: rows.length,
  }
}

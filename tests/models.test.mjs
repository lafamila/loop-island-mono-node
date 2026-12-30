import { describeBoard } from '../public/game/description.mjs'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readAtlas, pose, child, project, camera } from '../public/scene/atlas.mjs'
import { garden, batch } from '../public/scene/island.mjs'
import { signals, travelers, sky } from '../public/scene/motion.mjs'
import { fit } from '../public/scene/world.mjs'
import { groundPoint, limitWalk } from '../public/scene/hub.mjs'
import { levels, initialFrame } from '../public/game/index.mjs'
import { missions, initialDuo } from '../public/game/duo.mjs'

const load = (path) => readFileSync(new URL('../' + path, import.meta.url))
const binary = load('public/models/island.bin')
const atlas = readAtlas(binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength))

test('Blender atlas contains intact, contiguous, bounded indexed meshes', () => {
  const { vertices, indices, parts } = atlas
  assert.equal(Object.keys(parts).length, 65)
  for (const name of [
    'island',
    'star',
    'lighthouse',
    'body',
    'head',
    'sprout',
    'nariBody',
    'nariHead',
    'ear',
    'blossom',
    'crab',
    'fox',
    'observatory',
    'gate',
  ])
    assert.ok(parts[name])
  assert.equal(indices.length % 3, 0)
  let at = 0
  for (const [part, [start, n]] of Object.entries(parts)) {
    assert.equal(at, start, part)
    assert.ok(n > 0 && n % 3 === 0, part)
    at += n
  }
  assert.equal(at, indices.length)
  const data = new DataView(vertices.buffer, vertices.byteOffset, vertices.byteLength)
  for (const index of indices) assert.ok(index * 20 < vertices.length)
  for (let at = 0; at < vertices.byteLength; at += 20) {
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(data.getFloat32(at + 4 * k, true)) < 6)
    const len = Math.hypot(...[12, 13, 14].map((i) => data.getInt8(at + i))) / 127
    assert.ok(len > 0.985 && len < 1.015, 'normal length ' + len)
  }
  assert.ok(load('modeling/LoopIsland.blend').length > 300000)
  for (const name of ['nari', 'mori', 'zone1', 'zone2', 'zone3', 'zone4', 'sky', 'night']) {
    const img = load('public/art/' + name + '.png')
    assert.equal(img.subarray(1, 4).toString(), 'PNG')
    assert.ok(img.readUInt32BE(16) >= 352 && img.readUInt32BE(20) >= 280)
  }
})

test('all solo and duo scenes are finite and every playable cell fits common screens', () => {
  let checked = 0
  for (const level of [...levels, ...missions])
    for (const [i, board] of level.cases.entries()) {
      const land = garden(level, i)
      const frame = land.duo ? initialDuo(level) : initialFrame(level, i)
      const pitch = land.rows > 1 && land.cols > 1 ? 0.722 : 0.576,
        yaw = land.rows > land.cols * 1.32 ? -Math.PI / 2 + 0.519 : -0.553
      for (const [w, h] of [
        [902, 900],
        [450, 390],
        [390, 354],
        [320, 260],
        [810, 720],
      ]) {
        const { view } = fit(land, w, h, yaw, pitch, 1)
        for (const [z, row] of board.rows.entries())
          for (const [x, tile] of Array.from(row).entries()) {
            if (tile === ' ') continue
            for (const y of [0.32, 1.45]) {
              const [u, v] = project(view, land.X(x), y, land.Z(z))
              assert.ok(Math.abs(u) < 0.97 && Math.abs(v) < 0.91, 'outside ' + level.title + ' ' + tile)
            }
          }
      }
      const scene = batch()
      sky(scene, yaw, pitch, 9, 9, 0.355, 0.012)
      signals(scene, land, frame, frame, 1, 1.337, yaw, pitch, false)
      travelers(scene, land, frame, frame, 1, 1.338, yaw, false, false, 0.512, '')
      for (const source of [land.scene, scene]) {
        for (const [part, poses] of source.items) {
          assert.ok(atlas.parts[part], part)
          assert.ok(poses.length > 0 && poses.length % 20 === 0)
          assert.ok(poses.every(Number.isFinite), level.title + ' ' + part)
        }
        assert.ok(source.spots.every(Number.isFinite))
      }
      checked++
    }
  assert.equal(checked, 38 + missions.length)
})

test('meeting island touch targets map back through rotated cameras and clamp to the garden', () => {
  for (const yaw of [-1.133, 0, 2.1, 3]) {
    const m = camera(yaw, 0.743, 10, 8, 0.34, 0, 0.17)
    for (const [x, z] of [
      [2.344, -1.697],
      [0, 0],
      [1.1, 1.19],
      [-2, 0],
    ]) {
      const [a, b] = project(m, x, 0, z),
        p = groundPoint(m, a, b)
      assert.ok(Math.hypot(p.x - x, p.z - z) < 0.0001)
    }
  }
  assert.ok(limitWalk(80, 80).x < 3.5)
  const [x, y, z] = project(child(pose(3, 2, 1, 1, Math.PI / 2), pose(0, 1, 2)), 0, 0, 0)
  assert.deepEqual([Math.round(x), y, Math.round(z)], [5, 3, 1])
})

test('holding bridge descends instead of rising when the pressure pad is released', () => {
  const m = missions[4]
  const land = garden(m, 0),
    frame = initialDuo(m)
  const states = []
  for (const t of [0, 0.625, 0.91, 1]) {
    const scene = batch()
    signals(scene, land, frame, { ...frame, bridge: true }, t, 0, -0.5, 0.6, false)
    states.push(scene.items.get('bridge')[13])
    if (land.windmill) assert.equal(scene.items.get('sails').length, 20)
  }
  assert.ok(states[0] > states[1] && states[1] > states[2] && states[2] > states[3])
})

test('map text describes both players, remaining stars and temporary bridges regardless of camera angle', () => {
  const solo = initialFrame(levels[0])
  assert.match(describeBoard(levels[0], 0, solo), /모리 1행 1열, 동쪽.*\n별빛 3개/)
  const frame = initialDuo(missions[4])
  const text = describeBoard(missions[4], 0, frame)
  assert.match(text, /나리 도착/)
  assert.match(text, /닫힌 다리/)
  assert.match(describeBoard(missions[4], 0, { ...frame, bridge: true }), /열린 다리/)
})

// Blender가 기록한 바이트를 그대로 GPU에 전달한다.
export function readAtlas(buffer) {
  const length = new DataView(buffer).getUint32(0, true)
  const json = new TextDecoder().decode(new Uint8Array(buffer, 4, length))
  const { version, vertexBytes, parts } = JSON.parse(json)
  if (version !== 1 || vertexBytes % 20 || !parts.head || !parts.island)
    throw Error('모델 형식을 읽을 수 없어요.')
  const vertices = new Uint8Array(buffer, 4 + length, vertexBytes)
  const indices = new Uint32Array(buffer, 4 + length + vertexBytes)
  return { parts, vertices, indices }
}

export const sin = Math.sin,
  cos = Math.cos,
  PI = Math.PI

/** Rotation is yaw around Y, then pitch around the local X and roll around local Z.
 * @param {number | number[]} [scale]
 */
export function pose(x = 0, y = 0, z = 0, scale = 1, yaw = 0, pitch = 0, roll = 0) {
  const [sx, sy, sz] = Array.isArray(scale) ? scale : [scale, scale, scale]
  const a = cos(yaw),
    b = sin(yaw),
    c = cos(pitch),
    d = sin(pitch),
    e = cos(roll),
    f = sin(roll)
  return [
    (a * e + b * d * f) * sx,
    c * f * sx,
    (a * d * f - b * e) * sx,
    0,
    (b * d * e - a * f) * sy,
    c * e * sy,
    (a * d * e + b * f) * sy,
    0,
    b * c * sz,
    -d * sz,
    a * c * sz,
    0,
    x,
    y,
    z,
    1,
  ]
}

export function child(parent, local) {
  const out = []
  for (let k = 0; k < 16; k += 4) {
    for (let r = 0; r < 4; r++) {
      out.push(
        parent[r] * local[k] +
          parent[r + 4] * local[k + 1] +
          parent[r + 8] * local[k + 2] +
          parent[r + 12] * local[k + 3],
      )
    }
  }
  return out
}

export function camera(yaw, pitch, width, height, cy = 0, panX = 0, panY = 0) {
  const a = cos(yaw),
    b = sin(yaw),
    c = cos(pitch),
    d = sin(pitch)
  return [
    (2 * a) / width,
    (-2 * b * d) / height,
    (-b * c) / 32,
    0,
    0,
    (2 * c) / height,
    -d / 32,
    0,
    (-2 * b) / width,
    (-2 * a * d) / height,
    (-a * c) / 32,
    0,
    panX,
    panY - (2 * cy * c) / height,
    (cy * d) / 32,
    1,
  ]
}

export function project(matrix, x, y, z) {
  return [0, 1, 2].map((k) => matrix[k] * x + matrix[k + 4] * y + matrix[k + 8] * z + matrix[k + 12])
}

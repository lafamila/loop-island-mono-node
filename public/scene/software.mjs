// A small depth-buffer rasterizer for browsers with hardware acceleration disabled.
// It uses the same Blender atlas, camera, hit rules, and animation as WebGL.
import { child } from './atlas.mjs'

const byte = (v) => Math.min(255, Math.max(0, Math.round(v)))
export function createSoftware(canvas, { parts, vertices, indices }) {
  const ctx = canvas.getContext('2d')
  const data = new DataView(vertices.buffer, vertices.byteOffset, vertices.byteLength)
  const point = new Float32Array((vertices.length / 20) * 4)
  const cache = new Uint32Array(vertices.length / 20)
  let sequence = 0,
    image,
    depth
  return ({ items, view, season }) => {
    const w = canvas.width,
      h = canvas.height
    if (!image || image.width !== w || image.height !== h) {
      image = ctx.createImageData(w, h)
      depth = new Float32Array(w * h)
    }
    const pixels = new Uint32Array(image.data.buffer)
    depth.fill(2)
    pixels.fill(0)
    for (const [name, poses] of items) {
      const [first, count] = parts[name]
      for (let k = 0; k < poses.length; k += 20) {
        const m = poses.slice(k, k + 16),
          combined = child(view, m)
        const sky = Math.max(0, poses[k + 19])
        const stamp = ++sequence
        for (let j = first; j < first + count; j += 3) {
          for (let t = 0; t < 3; t++) {
            const ix = indices[j + t]
            if (cache[ix] === stamp) continue
            cache[ix] = stamp
            const p = ix * 20,
              a = ix * 4
            const x = data.getFloat32(p, true),
              y = data.getFloat32(p + 4, true),
              z = data.getFloat32(p + 8, true)
            point[a] = (combined[0] * x + combined[4] * y + combined[8] * z + combined[12] + 1) * w * 0.5
            point[a + 1] = (1 - combined[1] * x - combined[5] * y - combined[9] * z - combined[13]) * h * 0.5
            point[a + 2] = combined[2] * x + combined[6] * y + combined[10] * z + combined[14]
            const nx = data.getInt8(p + 12),
              ny = data.getInt8(p + 13),
              nz = data.getInt8(p + 14)
            const u = m[0] * nx + m[4] * ny + m[8] * nz
            const v = m[1] * nx + m[5] * ny + m[9] * nz
            const q = m[2] * nx + m[6] * ny + m[10] * nz
            const glow = vertices[p + 19] / 255
            point[a + 3] =
              glow +
              ((1 - glow) *
                (0.773 +
                  (0.365 * (-0.51 * u + 0.843 * v + 0.149 * q)) /
                    Math.max(1, Math.sqrt(u * u + v * v + q * q))) *
                vertices[p + 15]) /
                127
          }
          const i = indices[j] * 4,
            b = indices[j + 1] * 4,
            c = indices[j + 2] * 4
          const ax = point[i],
            ay = point[i + 1],
            bx = point[b],
            by = point[b + 1],
            cx = point[c],
            cy = point[c + 1]
          const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
          if (det >= -0.006) continue
          const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
            x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)))
          const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
            y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)))
          if (x0 > x1 || y0 > y1) continue
          const p = i * 5 + 16
          let red = vertices[p] * poses[k + 16],
            green = vertices[p + 1] * poses[k + 17],
            blue = vertices[p + 2] * poses[k + 18]
          if (poses[k + 19] === -2 && green > red + 24) [red, green, blue] = [246, 72, 149]
          else if (poses[k + 19] === -1 && green > Math.max(red, blue) + 12) {
            if (season === 2) [red, blue] = [red * 0.7, green * 0.83]
            if (season === 3) [red, green] = [139 + green * 0.5, red + 0.131 * 255]
            if (season === 4) [red, green, blue] = [0.42 * red + 32, green * 0.79, 160 + red * 0.33]
          }
          for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) {
              const sb = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / det
              const sc = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / det
              const sa = 1 - sb - sc
              if (sa < 0 || sb < 0 || sc < 0) continue
              const d = sa * point[i + 2] + sb * point[b + 2] + sc * point[c + 2]
              const pixel = x + y * w
              if (d >= depth[pixel]) continue
              depth[pixel] = d
              const light = (sa * point[i + 3] + sb * point[b + 3] + sc * point[c + 3]) * (1 - sky)
              pixels[pixel] =
                byte(red * light + 163 * sky) |
                (byte(green * light + 220 * sky) << 8) |
                (byte(blue * light + 255 * sky) << 16) |
                0xff000000
            }
        }
      }
    }
    ctx.putImageData(image, 0, 0)
  }
}

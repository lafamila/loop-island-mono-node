import { camera, sin, cos } from './atlas.mjs'
import { vertex, fragment, depthVS, depthFS, discVS, discFS } from './light.mjs'

function program(gl, vs, fs) {
  const p = gl.createProgram()
  for (const [stage, source] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const shader = gl.createShader(stage)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(p, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
  const u = {}
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name
    u[name] = gl.getUniformLocation(p, name)
  }
  return { p, u }
}

function depthTexture(gl, size) {
  const texture = gl.createTexture(),
    target = gl.createFramebuffer()
  const tex = gl.TEXTURE_2D
  gl.bindTexture(tex, texture)
  gl.texStorage2D(tex, 1, gl.DEPTH_COMPONENT24, size, size)
  for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(tex, key, gl.LINEAR)
  for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(tex, key, gl.CLAMP_TO_EDGE)
  gl.texParameteri(tex, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  gl.texParameteri(tex, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL)
  gl.bindFramebuffer(gl.FRAMEBUFFER, target)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, tex, texture, 0)
  gl.drawBuffers([gl.NONE])
  gl.readBuffer(gl.NONE)
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw Error('그림자 버퍼를 만들 수 없어요.')
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  return { texture, target }
}

export function createGPU(gl, { parts, vertices, indices }, low = false) {
  const shade = program(gl, vertex, fragment),
    depth = program(gl, depthVS, depthFS)
  const disc = program(gl, discVS, discFS)
  const shadowSize = low ? 896 : gl.canvas.clientWidth < 580 ? 1024 : 1536
  const { texture, target } = depthTexture(gl, shadowSize)
  const meshVAO = gl.createVertexArray(),
    discVAO = gl.createVertexArray()
  const array = gl.ARRAY_BUFFER,
    elements = gl.ELEMENT_ARRAY_BUFFER
  gl.bindVertexArray(meshVAO)
  gl.bindBuffer(array, gl.createBuffer())
  gl.bufferData(array, vertices, gl.STATIC_DRAW)
  for (const [i, n, type, offset] of [
    [0, 3, gl.FLOAT, 0],
    [1, 4, gl.BYTE, 12],
    [2, 4, gl.UNSIGNED_BYTE, 16],
  ]) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, n, type, i !== 0, 20, offset)
  }
  gl.bindBuffer(elements, gl.createBuffer())
  gl.bufferData(elements, indices, gl.STATIC_DRAW)
  const transforms = gl.createBuffer(),
    discs = gl.createBuffer()
  for (let i = 3; i <= 7; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribDivisor(i, 1)
  }
  gl.bindVertexArray(discVAO)
  gl.bindBuffer(array, discs)
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribDivisor(i, 1)
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, 16 * i)
  }
  gl.enable(gl.DEPTH_TEST)
  gl.enable(gl.CULL_FACE)
  gl.clearColor(0, 0, 0, 0)
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

  const sunYaw = -1.36,
    sunPitch = 0.966
  const sun = [sin(sunYaw) * cos(sunPitch), sin(sunPitch), cos(sunYaw) * cos(sunPitch)]
  let records = new Float32Array(20 * 512)
  const batches = []
  function upload(items) {
    let offset = 0
    batches.length = 0
    gl.bindVertexArray(meshVAO)
    gl.bindBuffer(array, transforms)
    for (const [part, list] of items) {
      if (!list.length) continue
      const [first, count] = parts[part]
      const length = list.length / 20
      if (offset + list.length > records.length) {
        const next = new Float32Array((offset + list.length) * 2)
        next.set(records)
        records = next
      }
      records.set(list, offset)
      batches.push({ first, count, length, offset: offset * 4, sky: list[19] > 0 })
      offset += list.length
    }
    gl.bufferData(array, records.subarray(0, offset), gl.DYNAMIC_DRAW)
  }
  function draw(shadows) {
    for (const { first, count, length, offset, sky } of batches) {
      if (shadows && sky) continue
      for (let i = 0; i < 5; i++) gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, 80, offset + i * 16)
      gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4, length)
    }
  }
  return ({ items, spots, view, eye, season, width, height, span }) => {
    const light = camera(sunYaw, sunPitch, span, span)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.viewport(0, 0, shadowSize, shadowSize)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.useProgram(depth.p)
    gl.uniformMatrix4fv(depth.u.light, false, light)
    gl.enable(gl.POLYGON_OFFSET_FILL)
    gl.polygonOffset(1.35, 1.5)
    upload(items)
    draw(true)
    gl.disable(gl.POLYGON_OFFSET_FILL)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.useProgram(shade.p)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniformMatrix4fv(shade.u.camera, false, view)
    gl.uniformMatrix4fv(shade.u.light, false, light)
    gl.uniform1i(shade.u.shadowMap, 0)
    gl.uniform3fv(shade.u.eye, eye)
    gl.uniform3fv(shade.u.sun, sun)
    gl.uniform1i(shade.u.season, season)
    draw(false)
    if (spots.length) {
      gl.enable(gl.BLEND)
      gl.depthMask(false)
      gl.disable(gl.CULL_FACE)
      gl.useProgram(disc.p)
      gl.uniformMatrix4fv(disc.u.camera, false, view)
      gl.uniform2f(disc.u.metric, 2 / width, 2 / height)
      gl.bindVertexArray(discVAO)
      gl.bindBuffer(array, discs)
      gl.bufferData(array, new Float32Array(spots), gl.DYNAMIC_DRAW)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, spots.length / 8)
      gl.enable(gl.CULL_FACE)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    }
  }
}

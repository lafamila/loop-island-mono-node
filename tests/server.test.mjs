import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { createServer } from '../server/http.mjs'

const fixture = await mkdtemp(join(tmpdir(), 'loop-island-server-'))
const root = join(fixture, 'public')
const model = Buffer.alloc(32768, 123)
let server

before(async () => {
  await mkdir(join(root, 'models'), { recursive: true })
  for (const [path, content] of Object.entries({
    'index.html': '섬', 'game.mjs': 'export const done = true', 'music.mp3': '0123456789',
    'models/섬.bin': model, 'bot.json': '{}', 'icon.svg': '<svg/>', 'face.woff2': 'font',
    '.private.json': 'hidden', '../secret.json': 'secret', 'test.dat': 'secret',
  })) await writeFile(join(root, path), content)
  await symlink('../secret.json', join(root, 'outside.json'))
  server = createServer(root).listen(0, '127.0.0.1')
  await once(server, 'listening')
})

after(async () => {
  if (server?.listening) await new Promise(resolve => server.close(resolve))
  await rm(fixture, { recursive: true })
})

// fetch는 ../ 경로를 정규화하므로 원래 요청을 그대로 전달한다.
function get(path, headers = {}, method = 'GET') {
  return new Promise((resolve, reject) => {
    const options = { host: '127.0.0.1', port: server.address().port, method, path, headers }
    request(options, async response => {
      const chunks = []
      for await (const chunk of response) chunks.push(chunk)
      resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) })
    }).on('error', reject).end()
  })
}

test('root, read-only health check and browser isolation headers', async () => {
  const home = await get('/?stage=1')
  assert.equal(home.status, 200)
  assert.equal(home.body.toString(), '섬')
  assert.equal(home.headers['content-length'], '3')
  assert.equal(home.headers['x-content-type-options'], 'nosniff')
  assert.match(home.headers['content-security-policy'], /default-src 'self'/)
  assert.doesNotMatch(home.headers['content-security-policy'], /unsafe-eval/)
  assert.deepEqual(JSON.parse((await get('/healthz')).body.toString()), { ok: true })
  const post = await get('/', {}, 'POST')
  assert.equal(post.status, 405)
  assert.equal(post.headers.allow, 'GET, HEAD')
})

test('HEAD serves MIME and length without a body', async () => {
  for (const [path, mime] of Object.entries({
    '/': 'text/html', '/game.mjs': 'text/javascript', '/bot.json': 'application/json',
    '/icon.svg': 'image/svg+xml', '/face.woff2': 'font/woff2', '/music.mp3': 'audio/mpeg',
  })) {
    const head = await get(path, {}, 'HEAD')
    assert.equal(head.status, 200)
    assert.equal(head.headers['content-type'].split(';')[0], mime)
    assert.ok(Number(head.headers['content-length']) > 0)
    assert.equal(head.body.length, 0)
  }
})

test('binary models stream as gzip only when supported and use ETag revalidation', async () => {
  const path = '/models/' + encodeURIComponent('섬') + '.bin'
  const archive = await get(path, { 'Accept-Encoding': 'br, gzip' })
  assert.equal(archive.headers['content-type'], 'application/octet-stream')
  assert.equal(archive.headers['content-encoding'], 'gzip')
  assert.equal(archive.headers.vary, 'Accept-Encoding')
  assert.deepEqual(gunzipSync(archive.body), model)
  const plain = await get(path, { 'Accept-Encoding': 'gzip;q=0' })
  assert.equal(plain.headers['content-encoding'], undefined)
  assert.deepEqual(plain.body, model)
  const cached = await get(path, { 'If-None-Match': plain.headers.etag })
  assert.equal(cached.status, 304)
  assert.equal(cached.body.length, 0)
})

test('audio supports byte ranges for browser seeking', async () => {
  const part = await get('/music.mp3', { Range: 'bytes=3-6' })
  assert.equal(part.status, 206)
  assert.equal(part.headers['content-range'], 'bytes 3-6/10')
  assert.equal(part.body.toString(), '3456')
  assert.equal((await get('/music.mp3', { Range: 'bytes=-3' })).body.toString(), '789')
  assert.equal((await get('/music.mp3', { Range: 'bytes=5-' })).body.toString(), '56789')
  assert.equal((await get('/music.mp3', { Range: 'bytes=12-' })).status, 416)
})

test('invalid URL, hidden and unlisted assets, traversal and symlink targets stay inaccessible', async () => {
  for (const path of ['/missing.mjs', '/.private.json', '/test.dat', '/../secret.json',
    '/%2e%2e%2fsecret.json', '/models/%2E%2E/index.html', '/%5c..%5csecret.json',
    '/%00game.mjs', '/outside.json', '//index.html']) {
    assert.equal((await get(path)).status, 404, path)
  }
  assert.equal((await get('/%GG.mjs')).status, 400)
})

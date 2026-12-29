import { createServer as httpServer } from 'node:http'
import { createReadStream, realpathSync } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { extname, isAbsolute, join, relative, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { createGzip } from 'node:zlib'
import { attachRooms } from './network.mjs'
import { attachAccounts } from './accounts.mjs'

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.bin': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
}
const policy = [
  "default-src 'self'", "base-uri 'none'", "frame-ancestors 'none'", "object-src 'none'",
  "form-action 'none'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "media-src 'self' blob:", "worker-src 'self' blob:",
].join('; ')

// URL 정규화 전에 숨김 파일, 상위 경로, 이중 슬래시를 거른다.
function blocked(path, separator) {
  return path.split(separator).some(part => !part || part.startsWith('.'))
}

function acceptsGzip(value = '') {
  return value.split(',').some(entry => {
    const [encoding, quality] = entry.trim().toLowerCase().split(/\s*;\s*q\s*=\s*/)
    return encoding === 'gzip' && (quality === undefined || Number(quality) > 0)
  })
}

// 오디오의 탐색과 재생 재개에 필요한 단일 바이트 범위.
function byteRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value)
  if (!match || (!match[1] && !match[2])) return null
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  return start <= end ? { start, end } : null
}

async function serve(root, roomApi, accounts, req, res) {
  res.setHeader('Content-Security-Policy', policy)
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cache-Control', 'no-store')
  if (req.url === '/api/room') return roomApi(req, res)
  const route = req.url.split('?', 1)[0]
  if (accounts.routes.has(route)) return accounts.handle(req, res, route)
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow: 'GET, HEAD' }).end()

  const path = decodeURIComponent(route)
  if (path === '/healthz') return res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}')
  const name = path === '/' ? 'index.html' : path.slice(1)
  const type = mime[extname(name)]
  if (!type || !path.startsWith('/') || /[\\\x00-\x1f]/.test(path) || blocked(name, '/')) {
    return res.writeHead(404).end()
  }
  const file = await realpath(join(root, name))
  const target = relative(root, file)
  if (isAbsolute(target) || blocked(target, sep) || mime[extname(file)] !== type) return res.writeHead(404).end()
  const stats = await stat(file)
  if (!stats.isFile()) return res.writeHead(404).end()
  const { size, mtimeMs } = stats

  // 같은 출처에서 보내는 쓰기 요청의 Origin은 유지하고 인증 콜백의 경로는 숨긴다.
  if (type.startsWith('text/html')) res.setHeader('Referrer-Policy', 'same-origin')
  const etag = 'W/"' + size + '-' + mtimeMs + '"'
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('ETag', etag)
  res.setHeader('Vary', 'Accept-Encoding')
  if (req.headers['if-none-match']?.split(/\s*,\s*/).some(tag => tag === '*' || tag === etag)) {
    return res.writeHead(304).end()
  }
  const audio = type.startsWith('audio/')
  const gzip = size >= 1024 && !audio && !/^font\/|^image\/(?!svg)/.test(type) && acceptsGzip(req.headers['accept-encoding'])
  const range = audio && req.method === 'GET' ? req.headers.range : undefined
  const segment = range ? byteRange(range, size) : null
  if (range && !segment) return res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end()
  if (audio) res.setHeader('Accept-Ranges', 'bytes')
  if (segment) res.setHeader('Content-Range', 'bytes ' + segment.start + '-' + segment.end + '/' + size)
  if (gzip) res.setHeader('Content-Encoding', 'gzip')
  else res.setHeader('Content-Length', segment ? segment.end - segment.start + 1 : size)
  res.writeHead(segment ? 206 : 200, { 'Content-Type': type })
  if (req.method === 'HEAD') return res.end()
  const stream = createReadStream(file, segment ?? {})
  if (gzip) await pipeline(stream, createGzip(), res)
  else await pipeline(stream, res)
}

export function createServer(directory = fileURLToPath(new URL('../public/', import.meta.url)), roomOptions = {}, env = process.env) {
  const root = realpathSync(directory)
  const server = httpServer((req, res) => {
    serve(root, roomApi, accounts, req, res).catch(error => {
      if (res.headersSent || res.destroyed) return res.destroy()
      if (error instanceof URIError) return res.writeHead(400).end()
      if (['ENOENT', 'ENOTDIR', 'EACCES', 'ELOOP', 'ENAMETOOLONG'].includes(error.code)) return res.writeHead(404).end()
      res.writeHead(500).end()
    })
  })
  const roomApi = attachRooms(server, roomOptions)
  const accounts = attachAccounts(server, env)
  return server
}

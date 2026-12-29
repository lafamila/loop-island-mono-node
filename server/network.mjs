import { networkInterfaces } from 'node:os'
import { createRooms, RoomError } from './rooms.mjs'

const lan = address => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address)

export function inviteOrigin(address, interfaces = networkInterfaces) {
  if (!address || typeof address !== 'object') return null
  let host = address.address
  if (host === '0.0.0.0' || host === '::') {
    host = Object.values(interfaces()).flat().find(n => n && !n.internal && n.family === 'IPv4' && lan(n.address))?.address
  }
  return lan(host) ? 'http://' + host + ':' + address.port : null
}

async function readJson(req) {
  if (req.method !== 'POST') throw new RoomError(405, 'POST 요청만 처리해요.')
  const { origin, host } = req.headers
  const site = req.headers['sec-fetch-site']
  if (!host || (origin && !['http://' + host, 'https://' + host].includes(origin)) ||
    (site && site !== 'same-origin' && site !== 'none')) throw new RoomError(403, '게임을 연 주소에서 접속해 주세요.')
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RoomError(415, 'JSON 요청이 필요해요.')
  }
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > 80 * 1024) throw new RoomError(413, '전송할 코드가 너무 길어요.')
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {}
  throw new RoomError(400, '요청이 올바르지 않아요.')
}

export function attachRooms(server, options) {
  const rooms = createRooms(options)
  const activity = new Map()
  let invite = null
  server.once('listening', () => { invite = inviteOrigin(server.address()) })
  const cleanup = setInterval(() => {
    rooms.sweep()
    for (const [ip, usage] of activity) if (Date.now() - usage.start > 60_000) activity.delete(ip)
  }, 2000).unref()
  server.once('close', () => clearInterval(cleanup))

  return async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    try {
      const ip = req.socket.remoteAddress
      const time = Date.now()
      let usage = activity.get(ip)
      if (!usage || time - usage.start >= 5000) {
        usage = { start: time, requests: 0, entries: 0 }
        if (activity.size >= 1024) activity.delete(activity.keys().next().value)
        activity.set(ip, usage)
      }
      if (++usage.requests > 600) throw new RoomError(429, '요청이 너무 많아요. 잠시만 기다려 주세요.')
      const packet = await readJson(req)
      if (['create', 'join'].includes(packet.type) && ++usage.entries > 20) {
        throw new RoomError(429, '입장 요청이 너무 많아요. 잠시만 기다려 주세요.')
      }
      const token = /^Bearer ([\w-]{32})$/.exec(req.headers.authorization ?? '')?.[1]
      const body = await rooms.handle(packet, token, res)
      if (!res.destroyed) res.end(JSON.stringify({ ...body, invite }))
    } catch (error) {
      if (res.destroyed) return
      const { status, message } = error instanceof RoomError ? error : new RoomError(500, '연결을 처리할 수 없어요.')
      if (status === 405) res.setHeader('Allow', 'POST')
      res.writeHead(status).end(JSON.stringify({ error: message }))
    }
  }
}

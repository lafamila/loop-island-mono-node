import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import test from 'node:test'
import { missions } from '../public/game/duo.mjs'
import { RoomClient, MAX_SOURCE } from '../public/net/client.mjs'
import { createServer } from '../server/http.mjs'
import { inviteOrigin } from '../server/network.mjs'

const memory = () => {
  const map = new Map()
  return { getItem: k => map.get(k), setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) }
}

async function until(predicate, timeout = 2500) {
  const end = Date.now() + timeout
  while (!predicate()) {
    if (Date.now() > end) assert.fail('Timed out: ' + predicate)
    await wait(8)
  }
}

async function service(t, options = {}) {
  const server = createServer(undefined, { pollMs: 120, ...options }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const baseURL = 'http://127.0.0.1:' + server.address().port
  const clients = []
  t.after(async () => {
    for (const client of clients) client.dispose()
    const stopped = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await stopped
  })
  function client(opts = {}) {
    const c = new RoomClient({ baseURL, storage: memory(), ...opts })
    clients.push(c)
    return c
  }
  async function raw(packet, token = '', change = {}) {
    const response = await fetch(baseURL + '/api/room', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(packet), ...change,
    })
    return { status: response.status, payload: await response.json(), headers: response.headers }
  }
  async function pair(opts = {}) {
    const a = client(opts), b = client()
    await a.create('모리')
    await b.join(a.state.code.toLowerCase(), '나리')
    await until(() => a.state.players[1])
    return [a, b]
  }
  return { baseURL, raw, client, pair }
}

test('private seats, presence, coalesced movement, emotes, chat, leave and replacement', async t => {
  const { pair, client } = await service(t)
  const [a, b] = await pair()
  assert.match(a.state.code, /^[A-HJ-NP-Z2-9]{6}$/)
  assert.equal(a.state.invite, null)
  assert.equal(a.state.slot, 0)
  assert.equal(b.state.slot, 1)
  assert.equal(a.state.mission, 0)
  assert.equal(a.state.players[0].x, -.86)
  assert.equal(b.state.players[1].x, .86)
  assert.ok(!JSON.stringify(a.state).includes('token'))
  await assert.rejects(client().join(a.state.code, '세 번째'), { status: 409 })
  assert.equal(a.move(100, 0, 0), false)
  for (let i = 0; i <= 10; i++) assert.ok(a.move(i / 2, -i / 3, .25))
  await until(() => b.state.players[0].x === 5)
  assert.equal(b.state.players[0].z, -10 / 3)
  await b.emote(5)
  await until(() => a.state.players[1].emote === 5)
  assert.ok(a.state.players[1].emoteId > 0)
  await a.say('다음 다리를 건너자!')
  await until(() => b.state.chat.length === 1)
  assert.equal(b.state.chat[0].name, '모리')
  await assert.rejects(a.say('연속 발송'), { status: 429 })
  await assert.rejects(b.say('x'.repeat(141)), { status: 400 })
  await assert.rejects(b.emote(6), { status: 400 })
  await b.leave()
  await until(() => !a.state.players[1])
  const c = client()
  await c.join(a.state.code, '새 친구')
  await until(() => a.state.players[1]?.name === '새 친구')
  const code = c.state.code
  await a.leave()
  await c.leave()
  await assert.rejects(client().join(code, '모리'), { status: 404 })
})

test('mission drafts, readiness changes, one shared run, retries and progression', async t => {
  const { pair } = await service(t)
  const errors = []
  const [a, b] = await pair({ onError: e => errors.push(e) })
  await assert.rejects(a.ready(), { status: 409 })
  await a.select(1)
  await until(() => b.state.mission === 1)
  assert.deepEqual(b.state.files, missions[0].starter)
  assert.equal(b.move(0, 0, 1), false)
  a.edit(0, missions[0].solution[0])
  b.edit(1, missions[0].solution[1])
  await Promise.all([a.flush(), b.flush()])
  await until(() => a.state.files[1] === missions[0].solution[1] && b.state.files[0] === missions[0].solution[0])
  await a.ready()
  await until(() => b.state.players[0].ready)
  b.edit(0, '// 나리의 메모\n' + b.state.files[0])
  await b.flush()
  await until(() => !a.state.players[0].ready)
  const edited = [...a.state.files]
  await Promise.all([a.ready(), b.ready()])
  await until(() => a.state.run && b.state.run)
  const first = a.state.run
  assert.deepEqual(first, b.state.run)
  assert.deepEqual(first.files, edited)
  assert.ok(Math.abs(first.startAt - a.now()) < 1000)
  assert.equal(a.edit(0, 'bad'), false)
  assert.equal(errors.length, 1)
  await b.cancel()
  await until(() => !a.state.run)
  await Promise.all([a.ready(), b.ready()])
  await until(() => a.state.run && b.state.run)
  assert.notEqual(a.state.run.id, first.id)
  await a.finish(false)
  await until(() => b.state.players[0].finished === false)
  await b.finish(true)
  await until(() => !a.state.run)
  assert.deepEqual(a.state.completed, [])
  await Promise.all([a.ready(), b.ready()])
  await until(() => a.state.run && b.state.run)
  await Promise.all([a.finish(true), b.finish(true)])
  await until(() => a.state.completed[0] === 1 && b.state.completed[0] === 1)
  assert.equal(a.state.run, null)
  await a.select(2)
  await until(() => b.state.mission === 2)
  assert.deepEqual(b.state.files, missions[1].starter)
  await b.select(0)
  await until(() => a.state.mission === 0)
  await a.select(1)
  await until(() => b.state.mission === 1)
  assert.deepEqual(b.state.files, edited)
  await assert.rejects(b.select(9), { status: 400 })
})

test('concurrent editing under lag preserves sent and buffered typing, cursor and both files', async t => {
  const { pair } = await service(t)
  const gate = Promise.withResolvers()
  let blocked = false
  const [a, b] = await pair({
    fetch: async (url, init) => {
      if (JSON.parse(init.body).type === 'edit') {
        blocked = true
        await gate.promise
      }
      return fetch(url, init)
    },
  })
  await a.select(1)
  await until(() => b.state.mission === 1)
  const base = a.state.files[0]
  a.edit(0, base + 'a')
  const sent = a.flush()
  await until(() => blocked)
  a.edit(0, base + 'abc')
  b.edit(0, '123' + base, 3)
  await b.flush()
  await until(() => a.state.files[0] === '123' + base + 'abc')
  assert.equal(a.state.players[0].cursor.start, ('123' + base + 'abc').length)
  assert.equal(a.state.pending, true)
  gate.resolve()
  await sent
  await until(() => b.state.files[0] === a.state.files[0])
  assert.equal(a.state.pending, false)
  await until(() => b.state.players[0].cursor?.start === b.state.files[0].length)
  a.cursor(1, 0, 4)
  await until(() => b.state.players[0].cursor?.file === 1)
  assert.equal(b.state.players[0].cursor.end, 4)
  const next = a.state.files[1] + '\nprint(2)'
  a.edit(1, next)
  await a.flush()
  await until(() => b.state.files[1] === next)
  assert.equal(a.edit(1, 'x'.repeat(MAX_SOURCE + 1)), false)
})

test('refresh restores the same seat and rebases unsent edits without creating a second player', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  const base = a.state.files[0]
  a.edit(0, base + 'A')
  a.dispose()
  b.edit(0, 'B' + base)
  await b.flush()
  const resumed = client({ storage })
  assert.equal(await resumed.resume(), true)
  assert.equal(resumed.state.slot, 0)
  assert.equal(resumed.state.files[0], 'B' + base + 'A')
  await until(() => b.state.files[0] === resumed.state.files[0])
  assert.equal(resumed.state.conflict, null)
  await resumed.leave()
  assert.equal(await client({ storage }).resume(), false)
})

test('a pending draft with expired history is kept for explicit conflict resolution', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  a.edit(0, 'never discard')
  a.dispose()
  for (let i = 0; i < 66; i++) {
    b.edit(0, '// ' + i)
    await b.flush()
  }
  const c = client({ storage })
  await c.resume()
  assert.equal(c.state.conflict.text, 'never discard')
  assert.equal(c.state.files[0], '// 65')
  await assert.rejects(c.ready(), { status: 409 })
  assert.ok(c.resolveConflict(true))
  await c.flush()
  await until(() => b.state.files[0] === 'never discard')
  assert.equal(c.state.conflict, null)
})

test('strict room boundary, body limits, code validation and stale edits', async t => {
  const { raw } = await service(t)
  const create = { type: 'create', name: '친구' }
  assert.equal((await raw(create, '', { headers: { 'Content-Type': 'application/json', Origin: 'https://unrelated.example' } })).status, 403)
  assert.equal((await raw(create, '', { headers: { 'Content-Type': 'text/plain' } })).status, 415)
  assert.equal((await raw(create, '', { body: '{' })).status, 400)
  assert.equal((await raw(create, '', { body: 'x'.repeat(83000) })).status, 413)
  assert.equal((await raw({ ...create, name: '' })).status, 400)
  assert.equal((await raw({ ...create, name: 'x'.repeat(13) })).status, 400)
  const { payload, headers } = await raw(create)
  assert.equal(headers.get('cache-control'), 'no-store')
  const { token, code, epoch } = payload
  assert.equal((await raw({ type: 'sync', code }, 'a'.repeat(32))).status, 401)
  assert.equal((await raw({ type: 'move', code, epoch, x: 'one', z: 0, dir: 0 }, token)).status, 400)
  const { payload: session } = await raw({ type: 'select', code, epoch, mission: 1 }, token)
  assert.ok(!session.token)
  const edit = { type: 'edit', code, file: 0, id: 'edit-12345', epoch: session.epoch, revision: 0, op: ['a', session.files[0].length] }
  assert.equal((await raw({ ...edit, epoch }, token)).status, 409)
  assert.equal((await raw({ ...edit, file: 7 }, token)).status, 400)
  assert.equal((await raw({ ...edit, op: ['x'.repeat(MAX_SOURCE + 1)] }, token)).status, 400)
  assert.equal((await raw({ ...edit, revision: 1 }, token)).status, 409)
  assert.equal((await raw(edit, token)).status, 200)
  const duplicate = await raw(edit, token)
  assert.equal(duplicate.payload.files[0], 'a' + session.files[0])
  assert.equal(duplicate.payload.revisions[0], 1)
})

test('offline seats can return until expiry, then the slot and empty room are reclaimed', async t => {
  let now = 5000
  const { raw } = await service(t, { now: () => now, onlineMs: 100, seatMs: 400, maxRooms: 1 })
  const create = { type: 'create', name: '모리' }
  const { payload: a } = await raw(create)
  const { code } = a
  const join = { type: 'join', code, name: '나리' }
  const { payload: b } = await raw(join)
  const sync = { type: 'sync', code }
  assert.equal((await raw(create)).status, 503)
  now += 150
  assert.equal((await raw(sync, b.token)).payload.players[0].online, false)
  assert.equal((await raw(join)).status, 409)
  assert.equal((await raw(sync, a.token)).payload.players[0].online, true)
  now += 250
  await raw(sync, b.token)
  now += 200
  assert.equal((await raw(sync, a.token)).status, 401)
  assert.equal((await raw(join)).payload.slot, 0)
  now += 450
  assert.equal((await raw(join)).status, 404)
  assert.equal((await raw(create)).status, 200)
})

test('LAN suggestions require explicit non-loopback binding and a private IPv4 address', () => {
  const list = () => ({ en0: [{ family: 'IPv4', address: '192.168.1.10', internal: false }] })
  assert.equal(inviteOrigin({ address: '127.0.0.1', port: 3056 }, list), null)
  assert.equal(inviteOrigin({ address: '0.0.0.0', port: 3056 }, list), 'http://192.168.1.10:3056')
  assert.equal(inviteOrigin({ address: '10.0.0.4', port: 3056 }, list), 'http://10.0.0.4:3056')
  assert.equal(inviteOrigin({ address: '::', port: 3056 }, () => ({})), null)
})

test('refresh retries interrupted reads, and a stale run cannot finish the next one', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  await Promise.all([a.ready(), b.ready()])
  await until(() => a.state.run && b.state.run)
  const first = a.state.run.id
  a.dispose()
  let interrupts = 1
  const c = client({
    storage, fetch: (url, init) => {
      if (interrupts-- > 0) return Promise.reject(new Error('offline'))
      return fetch(url, init)
    },
  })
  assert.equal(await c.resume(), true)
  assert.equal(c.state.run.id, first)
  await b.cancel()
  await until(() => !c.state.run)
  await Promise.all([b.ready(), c.ready()])
  await until(() => b.state.run && c.state.run)
  await assert.rejects(c.finish(true, first), { status: 409 })
  assert.equal(c.state.players[0].finished, null)
  await c.cancel()
  await until(() => !b.state.run)
  const errors = []
  c.onError = e => errors.push(e)
  await c.leave()
  assert.deepEqual(errors, [])
})

test('a rejoined player can recover unsent offline work after their previous seat expires', async t => {
  let now = 5000
  const { pair, client } = await service(t, { now: () => now, onlineMs: 100, seatMs: 400 })
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  a.edit(1, 'print("나리")')
  a.dispose()
  now += 300
  await b.emote(1)
  now += 200
  const resumed = client({ storage })
  assert.equal(await resumed.resume(), false)
  await resumed.join(b.state.code, '돌아온 모리')
  assert.equal(resumed.state.conflict.file, 1)
  assert.equal(resumed.state.conflict.text, 'print("나리")')
  assert.equal(resumed.resolveConflict(false), true)
  assert.equal(resumed.state.conflict, null)
  assert.equal(resumed.state.files[1], missions[0].starter[1])
})

test('remote mission selection keeps unsent code as a recoverable draft on the correct mission', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  a.edit(0, 'old unsent')
  a.dispose()
  await b.select(2)
  const c = client({ storage })
  await c.resume()
  assert.equal(c.state.conflict.mission, 1)
  assert.equal(c.resolveConflict(true), false)
  assert.deepEqual(c.state.files, missions[1].starter)
  await c.select(1)
  assert.equal(c.resolveConflict(true), true)
  await c.flush()
  await until(() => b.state.files[0] === 'old unsent')
})

test('out of order server replies cannot erase a burst of edits from either player', async t => {
  const { pair } = await service(t)
  let n = 0
  const lag = async (url, init) => {
    const seq = n++
    await wait([7, 2, 5, 0][seq % 4])
    const result = await fetch(url, init)
    await wait([1, 8, 0, 6, 5][seq % 5])
    return result
  }
  const [a, b] = await pair({ fetch: lag })
  b.fetch = lag
  await a.select(1)
  await until(() => b.state.mission === 1)
  const original = a.state.files[0]
  let prefix = '', suffix = ''
  for (let i = 0; i < 25; i++) {
    const x = '모' + i + '-', y = '-나' + i
    prefix = x + prefix
    suffix += y
    a.edit(0, x + a.state.files[0])
    b.edit(0, b.state.files[0] + y)
    if (i % 3 === 0) await Promise.all([a.flush(), b.flush()])
    else await wait(3)
  }
  await Promise.all([a.flush(), b.flush()])
  await until(() => a.state.files[0] === b.state.files[0])
  assert.equal(a.state.files[0], prefix + original + suffix)
  assert.equal(a.state.conflict, null)
  assert.equal(b.state.conflict, null)
})

test('a new tab copied from its opener joins as a second player instead of reusing the original seat', async t => {
  const { client } = await service(t)
  const original = memory(), copy = memory()
  const a = client({ storage: original })
  await a.create('모리')
  const key = 'loop-island.room.v1'
  copy.setItem(key, original.getItem(key))
  await a.select(2)
  const b = client({ storage: copy })
  const opener = Object.getOwnPropertyDescriptor(globalThis, 'opener')
  try {
    Object.defineProperty(globalThis, 'opener', { value: { sessionStorage: original }, configurable: true })
    assert.equal(await b.resume(), false)
  } finally {
    if (opener) Object.defineProperty(globalThis, 'opener', opener)
    else delete globalThis.opener
  }
  await b.join(a.state.code, '나리')
  assert.equal(b.state.slot, 1)
  assert.equal(a.state.slot, 0)
  assert.notEqual(JSON.parse(original.getItem(key)).token, JSON.parse(copy.getItem(key)).token)
})

test('typing across an interrupted poll recovers once, without resending a committed edit', async t => {
  const { pair } = await service(t)
  let dropReply = false, offline = false
  const [a, b] = await pair({
    fetch: async (url, init) => {
      if (offline) throw new Error('offline')
      const reply = await fetch(url, init)
      if (dropReply && JSON.parse(init.body).type === 'edit') {
        dropReply = false
        offline = true
        await reply.text()
        throw new Error('lost ack')
      }
      if (offline) {
        await reply.text()
        throw new Error('offline')
      }
      return reply
    },
  })
  await a.select(1)
  await until(() => b.state.mission === 1)
  const base = a.state.files[0]
  dropReply = true
  a.edit(0, base + ' on the server')
  await a.flush().catch(() => {})
  await until(() => !a.state.connected)
  await until(() => b.state.files[0].endsWith(' on the server'))
  a.edit(0, base + ' on the server and queued')
  b.edit(0, 'friend ' + b.state.files[0])
  await b.flush()
  offline = false
  await until(() => a.state.connected && !a.state.pending)
  await until(() => b.state.files[0] === a.state.files[0])
  assert.equal(a.state.files[0], 'friend ' + base + ' on the server and queued')
  assert.equal(a.state.conflict, null)
})

test('when two valid insertions exceed the merged size limit, the local copy is still usable', async t => {
  const { pair, client } = await service(t)
  const storage = memory()
  const [a, b] = await pair({ storage })
  await a.select(1)
  await until(() => b.state.mission === 1)
  const base = a.state.files[0]
  const mine = 'a'.repeat(MAX_SOURCE - base.length) + base
  a.edit(0, mine)
  a.dispose()
  b.edit(0, base + 'b')
  await b.flush()
  const c = client({ storage })
  await c.resume()
  assert.equal(c.state.files[0], base + 'b')
  assert.equal(c.state.conflict.text, mine)
  assert.equal(c.resolveConflict(true), true)
  await c.flush()
  await until(() => b.state.files[0] === mine)
})

test('leave cancels the outstanding long poll before releasing the seat', async t => {
  const { client } = await service(t,{pollMs:3000})
  let polling, pendingAtLeave
  const user=client({
    fetch(url,init){
      const {type}=JSON.parse(init.body)
      if(type==='poll')polling=init.signal
      if(type==='leave')pendingAtLeave=!polling?.aborted
      return fetch(url,init)
    },
  })
  await user.create('모리')
  await until(()=>!!polling)
  await user.leave()
  assert.equal(pendingAtLeave,false)
  assert.equal(user.state,null)
})

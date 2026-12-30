import { SharedDocument } from './document.mjs'
import { MAX_SOURCE } from './operations.mjs'

export { MAX_SOURCE }
const key = 'loop-island.room.v1'
const draftKey = key + '.drafts'

class ConnectionError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.status = status
  }
}

function tabStorage() {
  try { return globalThis.sessionStorage } catch { return null }
}

function pause(ms, signal) {
  return new Promise(resolve => {
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve(undefined)
    }
  })
}

export class RoomClient {
  constructor(options = {}) {
    this.storage = options.storage ?? tabStorage()
    this.events = options.events ?? globalThis.window
    this.onHide = () => this.suspend()
    this.onShow = () => this.restorePage()
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis)
    this.endpoint = (options.baseURL || '').replace(/\/$/, '') + '/api/room'
    this.onChange = options.onChange ?? (() => {})
    this.onError = options.onError ?? (() => {})
    this.state = null
    this.offset = 0
    this.life = new AbortController()
    this.docs = []
    this.copies = []
  }

  now() { return Date.now() + this.offset }
  create(name) { return this.enter({ type: 'create', name }) }
  join(code, name) { return this.enter({ type: 'join', code: code.trim().toUpperCase(), name }) }

  async enter(packet, saved = null) {
    if (this.state) throw new ConnectionError('먼저 지금 있는 방에서 나가 주세요.')
    this.dispose()
    this.life = new AbortController()
    this.saved = saved
    this.submittedRun = saved?.submittedRun ?? null
    this.copies = saved?.copies ?? []
    this.docs = saved?.docs?.map(SharedDocument.restore) ?? []
    this.auth = saved ? { code: saved.code, token: saved.token } : null
    this.connection = saved ? (saved.connection ?? 0) + 1 : 0
    this.cursorSeq = 0
    this.suspended = false
    this.persisted = false
    this.remote = null
    this.connected = true
    this.leaving = false
    this.selection = null
    const life = this.life
    let response
    // 재접속은 조회이므로 재시도해도 자리를 새로 만들지 않는다.
    for (const delay of saved ? [0, 300, 800, 1500] : [0]) {
      if (delay) await pause(delay, life.signal)
      if (life.signal.aborted) return null
      try {
        response = await this.request(packet)
        break
      } catch (error) {
        if (!saved || life.signal.aborted || (error.status && error.status < 500) || delay === 1500) throw error
      }
    }
    this.auth = { code: response.code, token: response.token ?? saved.token }
    if (packet.type === 'join') {
      try {
        const drafts = JSON.parse(this.storage?.getItem(draftKey) ?? 'null')
        if (drafts?.code === response.code) {
          this.copies = drafts.copies
          this.storage.removeItem(draftKey)
        }
      } catch {}
    }
    this.receive(response)
    this.save()
    this.events?.addEventListener('pagehide', this.onHide)
    this.events?.addEventListener('pageshow', this.onShow)
    this.poll(this.life)
    return this.state
  }

  async resume() {
    if (this.state) return true
    let saved
    try {
      const raw = this.storage?.getItem(key)
      if (!raw) return false
      saved = JSON.parse(raw)
      if (!saved?.token || !saved.code) return false
      // window.open으로 새 탭을 만들 때 복제된 원래 탭의 자리를 차지하지 않는다.
      try {
        const original = globalThis.opener?.sessionStorage.getItem(key)
        if (original && JSON.parse(original).token === saved.token) {
          this.storage.removeItem(key)
          return false
        }
      } catch {}
    } catch { return false }
    try {
      return !!(await this.enter({ type: 'sync', afterHide: saved.suspended === true }, saved))
    } catch (error) {
      if (error.status !== 401) throw error
      this.clear(true)
      return false
    }
  }

  save() {
    if (!this.auth || !this.remote || !this.storage) return
    try {
      const { mission, epoch } = this.remote
      const docs = this.pending ? this.docs : undefined
      this.storage.setItem(key, JSON.stringify({
        ...this.auth, connection: this.connection, suspended: this.suspended,
        epoch, mission, docs, copies: this.copies, submittedRun: this.submittedRun,
      }))
      this.persisted = true
    } catch {}
  }

  dispose() {
    this.events?.removeEventListener('pagehide', this.onHide)
    this.events?.removeEventListener('pageshow', this.onShow)
    this.disconnect()
  }

  disconnect() {
    this.life.abort()
    clearTimeout(this.retry)
    clearTimeout(this.typing)
    clearTimeout(this.presence)
    this.retry = this.typing = this.presence = this.sending = null
    this.pose = null
    this.cursorDue = false
  }

  suspend() {
    if (!this.state || this.suspended || this.leaving) return
    this.suspended = true
    this.save()
    this.disconnect()
    this.connected = false
    // 탭 전환은 pagehide가 아니다. 종료 알림은 폴링을 취소하는 signal과 분리한다.
    // 창이 강제 종료되거나 keepalive를 보낼 수 없으면 서버의 하트비트가 처리한다.
    const { token, code } = this.auth
    this.fetch(this.endpoint, {
      method: 'POST', keepalive: true, credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ type: 'suspend', code, connection: this.connection }),
    }).catch(() => {})
  }

  restorePage() {
    if (!this.suspended || !this.state || this.leaving) return
    this.suspended = false
    let latest
    try { latest = JSON.parse(this.storage?.getItem(key) ?? 'null') } catch {}
    // BFCache에 있던 동안 같은 탭에서 다른 방으로 이동하거나 편집을 이어간 경우.
    const replaced = latest && (latest.token !== this.auth.token || latest.connection > this.connection)
    if ((latest === null && this.persisted) || replaced) {
      const sameSeat = latest?.token === this.auth.token
      this.clear(false, true)
      if (sameSeat) this.resume().catch(this.onError)
      return
    }
    this.life = new AbortController()
    this.connection++
    this.cursorDue = !!this.selection
    this.save()
    this.publish()
    this.poll(this.life, true)
  }

  clear(expired = false, keepStorage = false) {
    this.dispose()
    if (!keepStorage) {
      try {
        if (expired && (this.pending || this.copies.length)) {
          const { code, mission } = this.remote ?? this.saved
          const copies = [...this.copies]
          this.docs.forEach((doc, file) => {
            if (doc.pending) copies.push({ file, text: doc.text, mission })
          })
          this.storage?.setItem(draftKey, JSON.stringify({ code, copies }))
        }
        this.storage?.removeItem(key)
      } catch {}
    }
    this.auth = this.remote = null
    const old = this.state
    this.state = null
    if (old) this.onChange(null, old)
  }

  async leave() {
    this.leaving = true
    try {
      if (this.state) {
        if (this.pending && this.connected) await this.flush()
        // 방을 비운 뒤에 이전 poll 응답이 401로 돌아오지 않게 먼저 연결을 닫는다.
        this.dispose()
        this.life = new AbortController()
        await this.request({ type: 'leave' })
      }
    } finally {
      // If the last upload failed, offer the unsent copy when this tab rejoins.
      this.clear(this.pending || this.copies.length > 0)
    }
  }

  async request(packet) {
    const life = this.life
    const headers = { 'Content-Type': 'application/json' }
    if (this.auth) headers.Authorization = 'Bearer ' + this.auth.token
    const payload = {
      code: this.auth?.code, connection: this.connection, epoch: this.remote?.epoch ?? this.saved?.epoch,
      revisions: this.docs.map(d => d.revision), ...packet,
    }
    let response, data
    const started = Date.now()
    try {
      response = await this.fetch(this.endpoint, {
        method: 'POST', headers, body: JSON.stringify(payload), cache: 'no-store', credentials: 'omit',
        signal: AbortSignal.any([life.signal, AbortSignal.timeout(14_000)]),
      })
      data = await response.json()
    } catch {
      throw new ConnectionError('연결이 끊겼어요. 다시 연결하고 있어요.')
    }
    if (life !== this.life || life.signal.aborted) throw new ConnectionError('방이 닫혔어요.')
    if (!response.ok) throw new ConnectionError(data.error || '요청을 처리하지 못했어요.', response.status)
    // 폴링 대기 시간을 제외한 왕복 지연의 절반으로 함께 실행할 시계를 맞춘다.
    const waited = data.receivedAt ? data.now - data.receivedAt : 0
    if (data.now) data.now += Math.max(0, Date.now() - started - waited) / 2
    return data
  }

  async exchange(packet) {
    const data = await this.request(packet)
    this.receive(data)
    return this.state
  }

  async poll(life, reconnect = false) {
    let delay = 0
    try {
      await this.exchange(reconnect ? { type: 'sync', afterHide: true } : { type: 'poll', since: this.remote.version })
      reconnect = false
      this.backoff = 0
    } catch (error) {
      if (life.signal.aborted || this.leaving) return
      if (error.status === 401 || error.status === 410) {
        this.clear(true, error.status === 410)
        this.onError(error)
        return
      }
      if (this.connected) {
        this.connected = false
        this.publish()
        this.onError(error)
      }
      this.backoff = delay = Math.min(5000, (this.backoff || 250) * 2)
    }
    if (!life.signal.aborted) this.retry = setTimeout(() => this.poll(life, reconnect), delay)
  }

  get pending() { return this.docs.some(doc => doc.pending) }

  receive(packet) {
    if (this.remote && packet.version < this.remote.version) return
    const { now, token, changes, receivedAt, ...next } = packet
    const old = this.remote ?? this.saved
    const changed = old?.epoch !== next.epoch
    const hadEdits = this.pending
    const remoteEdits = [[], []]
    if (changed) {
      this.selection = this.pose = null
      this.cursorDue = false
    }
    this.docs = next.files.map((source, file) => {
      const doc = this.docs[file]
      const revision = next.revisions[file]
      if (!doc) return new SharedDocument(source, revision)
      const local = doc.text
      const pending = doc.pending
      if (!changed) {
        try {
          const cursor = this.selection?.file === file ? this.selection : null
          const shifted = doc.receive(source, revision, changes[file], next.slot, cursor, remoteEdits[file])
          if (shifted) this.selection = shifted
          return doc
        } catch {
          remoteEdits[file] = []
          if (this.selection?.file === file) {
            this.selection = null
            this.cursorDue = false
          }
        }
      }
      if (pending && (old.mission !== next.mission || local !== source)) {
        this.keepCopy({ file, text: local, mission: old.mission })
      }
      return new SharedDocument(source, revision)
    })
    this.offset = now - Date.now()
    // The server may have accepted both finishes just before this tab reloaded.
    // Only the seat that submitted this exact run can redeem that response.
    const resolved = this.submittedRun !== null && this.submittedRun !== next.run?.id
    if (resolved) {
      if (this.saved && this.submittedRun === next.lastWin?.id) next.recoveredWin = true
      this.submittedRun = null
    }
    this.remote = next
    if (this.selection && !this.cursorDue && !next.players[next.slot].cursor) {
      // 하트비트 만료 뒤에는 마지막 입력 위치가 같아도 새 순번으로 다시 알린다.
      this.cursorSeq++
      this.cursorDue = true
    }
    this.connected = true
    this.saved = null
    if (changed || hadEdits || resolved) this.save()
    this.publish(remoteEdits)
    this.scheduleTyping()
    this.schedulePresence()
  }

  publish(remoteEdits = []) {
    const prev = this.state
    const { slot, players } = this.remote
    const pending = this.pending
    this.state = {
      ...this.remote, connected: this.connected, files: this.docs.map(doc => doc.text),
      pending, conflict: this.copies[0] ?? null,
      players: players.map((player, i) => {
        if (!player) return null
        let cursor = player.cursor
        if (i === slot && this.selection) cursor = this.selection
        else if (cursor) cursor = this.docs[cursor.file].localCursor(cursor)
        return { ...player, cursor, ready: !pending && player.ready }
      }),
    }
    this.onChange(this.state, prev, remoteEdits)
  }

  keepCopy(copy) {
    this.copies.push(copy)
    this.onError(new ConnectionError('동기화할 수 없는 내 코드를 별도 사본으로 보관했어요.', 409))
  }

  resolveConflict(useLocal) {
    const copy = this.copies[0]
    if (!copy || !this.state) return false
    if (useLocal && copy.mission !== this.state.mission) {
      this.onError(new ConnectionError('협동 임무 ' + copy.mission + '에서 이 사본을 적용할 수 있어요.', 409))
      return false
    }
    if (useLocal && !this.edit(copy.file, copy.text)) return false
    this.copies.shift()
    this.save()
    this.publish()
    return true
  }

  edit(file, text, start = text?.length, end = start) {
    if (!this.state?.mission || (file !== 0 && file !== 1) || typeof text !== 'string') return false
    if (this.state.run || text.length > MAX_SOURCE) {
      this.onError(new ConnectionError(this.state.run ? '실행을 멈춘 뒤 수정해 주세요.' : '파일마다 최대 8,192자까지 입력할 수 있어요.', 400))
      return false
    }
    this.docs[file].write(text, start === end ? start : undefined)
    this.cursor(file, start, end, true)
    this.save()
    this.publish()
    this.scheduleTyping()
    return true
  }

  scheduleTyping() {
    if (!this.pending || !this.connected || this.typing || this.sending || this.life.signal.aborted) return
    const life = this.life
    this.typing = setTimeout(() => {
      this.typing = null
      this.flush().catch(error => {
        if (!life.signal.aborted && this.connected) this.onError(error)
      })
    }, 55)
  }

  flush() {
    if (!this.sending) {
      const life = this.life
      this.sending = this.drain(life).finally(() => {
        if (life.signal.aborted) return
        this.sending = null
        this.scheduleTyping()
        this.schedulePresence()
      })
    }
    return this.sending
  }

  async drain(life) {
    while (this.pending && !life.signal.aborted) {
      if (!this.connected) throw new ConnectionError('연결이 복구되면 코드를 공유할게요.')
      const file = this.docs.findIndex(doc => doc.pending)
      const doc = this.docs[file]
      const change = doc.send()
      // 한 번의 응답에서 문서와 커서를 함께 볼 수 있도록 보낸다. 재전송 중
      // 아직 합치지 않은 입력이 있으면 그 입력을 내보낼 때 커서도 함께 보낸다.
      const cursor = this.selection?.file === file && !doc.buffer ? { ...this.selection, seq: this.cursorSeq } : null
      if (cursor) this.cursorDue = false
      this.save()
      try {
        await this.exchange({ type: 'edit', file, ...change, cursor })
      } catch (error) {
        if (life.signal.aborted || doc.sent?.id !== change.id || doc !== this.docs[file]) continue
        if (error.status === 400 || error.status === 409 || error.status === 413) {
          this.keepCopy({ file, mission: this.remote.mission, text: doc.text })
          this.docs[file] = new SharedDocument(this.remote.files[file], this.remote.revisions[file])
          this.selection = null
          this.cursorDue = false
          this.save()
          this.publish()
          await this.exchange({ type: 'sync' })
        } else {
          this.connected = false
          this.publish()
        }
        throw error
      }
    }
  }

  cursor(file, start, end = start, force = false) {
    if (!this.state?.mission || (file !== 0 && file !== 1) || !Number.isInteger(start) || !Number.isInteger(end)) return false
    if (!force && this.selection?.file === file && this.selection.start === start && this.selection.end === end) return true
    if (start < 0 || end < start || end > this.docs[file].text.length) return false
    this.selection = { file, start, end }
    this.cursorSeq++
    this.cursorDue = true
    this.schedulePresence()
    return true
  }

  move(x, z, dir) {
    if (this.state?.mission !== 0 || ![x, z, dir].every(Number.isFinite) || Math.abs(x) > 8 || Math.abs(z) > 8) return false
    this.pose = { x, z, dir }
    this.schedulePresence()
    return true
  }

  schedulePresence() {
    const cursorReady = this.cursorDue && this.selection && !this.docs[this.selection.file].pending
    if (!this.connected || this.presence || this.life.signal.aborted || (!this.pose && !cursorReady)) return
    const life = this.life
    this.presence = setTimeout(async () => {
      const pose = this.pose
      this.pose = null
      try {
        if (pose && !this.remote.mission) await this.exchange({ type: 'move', ...pose })
        else if (this.cursorDue && this.selection && !this.docs[this.selection.file].pending) {
          this.cursorDue = false
          const { file } = this.selection
          await this.exchange({ type: 'cursor', ...this.selection, seq: this.cursorSeq, revision: this.docs[file].revision })
        }
      } catch {
        if (!life.signal.aborted && this.selection) this.cursorDue = true
      } finally {
        if (!life.signal.aborted) {
          this.presence = null
          this.schedulePresence()
        }
      }
    }, cursorReady ? 65 : 85)
  }

  async select(mission) {
    const life = this.life
    if (this.pending) await this.flush()
    if (life.signal.aborted) return this.state
    return this.exchange({ type: 'select', mission })
  }

  async ready(value = true) {
    const life = this.life
    if (this.pending) await this.flush()
    if (life.signal.aborted) return this.state
    if (value && this.copies.some(c => c.mission === this.state.mission)) {
      throw new ConnectionError('먼저 보관한 코드 사본을 확인해 주세요.', 409)
    }
    return this.exchange({ type: 'ready', value })
  }

  cancel(runId = this.state?.run?.id ?? null) { return this.exchange({ type: 'cancel', runId }) }
  finish(value, runId = this.state?.run?.id) {
    if (value && runId && this.state?.run?.id === runId) {
      this.submittedRun = runId
      this.save()
    }
    return this.exchange({ type: 'finish', value, runId })
  }
  say(text) { return this.exchange({ type: 'say', text }) }
  emote(value) { return this.exchange({ type: 'emote', value }) }
}

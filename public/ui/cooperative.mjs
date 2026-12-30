import { MemoryTape } from './memory-tape.mjs'
import { lineReplay } from './line-replay.mjs'
import { RoomClient, MAX_SOURCE } from '../net/client.mjs'
import { ComposingInput } from '../net/document.mjs'
import { shiftCursor } from '../net/operations.mjs'
import { initialDuo, missions } from '../game/duo.mjs'
import { roomPanels, names } from './room-panels.mjs'
import { wonMission } from './room-events.mjs'
import { execute, interrupt } from './execute.mjs'
import { icon } from './icons.mjs'
import { btn } from './workbench.mjs'
import { $, modal, dialog, action, activate, toast, esc, rich, pause, confirmAction } from './dom.mjs'

const portraits = ['mori', 'nari']
export function cooperative({ one, bench, world, sound, save }) {
  const { editor } = bench
  let file = 0,
    mission,
    playing = false,
    preview = false,
    composing = null,
    ticket = 0,
    report,
    displayed
  let reviewed = null,
    bookmarks = []
  const client = new RoomClient({ onChange: receive, onError: (error) => toast(error.message) })
  const panels = roomPanels(client, world, save, sound)
  const safe = (promise) => promise.catch((error) => toast(error.message))
  const frameSlot = () => displayed?.bots?.[file]
  // Each player can study either file locally. Preparing a shared run still
  // synchronizes the two robots by beat, independent of this private playhead.
  const memory = bench.memory
  let replay = null,
    observed = null,
    inspecting = false,
    inspection = 0
  function discardLines() {
    inspection++
    replay?.pause()
    replay = observed = null
    inspecting = false
    memory.mode('edit')
  }
  function track(result) {
    if (!result.timelines) return
    if (observed?.result !== result) {
      discardLines()
      observed = {
        result,
        tapes: result.timelines.map((events) => new MemoryTape(events, !!events.at(-1)?.truncated)),
      }
    }
    return observed.tapes[file]
  }
  function showBeat(beat, final = false) {
    if (!observed) return
    const tape = observed.tapes[file]
    const output = observed.result.output[file]
    const at = final ? tape.length : tape.positionForAction(beat)
    tape.seek(at)
    memory.show(tape, output, tape.length ? '' : '이 파일에는 실행된 줄이 없어요.')
  }
  function lineControls() {
    replay?.pause()
    if (!observed) return
    const { tapes, result } = observed
    replay = lineReplay(
      tapes[file],
      (tape) => {
        if (!client.state?.mission || client.state.run || playing) return
        reviewed = null
        displayed = result.frames[tape.actionIndex]
        world.show(displayed)
        bench.score(displayed)
        bench.feedback()
        bench.line(tape, result, file, true)
        if (tape.ended) {
          if (tape.limited) {
            bench.feedback(
              '이 파일은 시각화 기록 한도까지 표시했어요. 미리 보기에서 전체 결과를 확인하세요.',
              'info',
            )
            return
          }
          if (tape.actionIndex < result.actions) {
            bench.feedback(
              names[file] + ' 코드는 여기까지예요. ' + names[1 - file] + ' 파일에서 남은 동작을 살펴보세요.',
              'info',
            )
            return
          }
          showResult(result, true)
          if (!tape.length)
            memory.show(tape, result.output[file], result.error?.message || '이 파일에는 실행된 줄이 없어요.')
        }
      },
      memory.mode,
      650 / save.data.settings.speed,
    )
    return replay
  }
  async function study(playAll) {
    if (playing || client.state?.run || !client.state?.mission || inspecting) return
    if (!observed) {
      const job = ++inspection
      inspecting = true
      memory.mode('loading')
      const response = await execute('duo', mission.id, client.state.files)
      if (job !== inspection) return
      inspecting = false
      memory.mode('edit')
      if (!response) return
      if (response.error) {
        bench.diagnose(response.error)
        return
      }
      const result = response.result
      if (result.error?.phase === 'compile') {
        switchFile(result.error.player)
        bench.diagnose(result.error, names[file] + ' · ')
        return
      }
      track(result)
    }
    if (!replay) lineControls()
    if (!replay) return
    if (!replay.tape.length) replay.seek(0)
    else if (playAll) replay.play()
    else replay.step()
  }
  const lineActions = {
    step: () => study(false),
    play: () => study(true),
    seek(n) {
      if (playing || client.state?.run || !observed) return
      if (!replay) lineControls()
      replay?.seek(n)
    },
    toggle(visible) {
      if (!visible) replay?.pause()
      if (client.state?.mission) status(client.state)
    },
  }
  function chips(state) {
    for (let i = 0; i < 2; i++) {
      const el = $('partner' + i),
        player = state.players[i]
      const status = player?.ready
        ? '준비 완료'
        : player?.online
          ? state.slot === i
            ? '나'
            : '접속 중'
          : player ? '연결 끊김' : '대기 중'
      el.classList.toggle('active', file === i)
      el.classList.toggle('ready', !!player?.ready)
      const text = player?.name || '친구 대기'
      const signature = text + '|' + status
      if (el.dataset.key === signature) continue
      el.dataset.key = signature
      el.innerHTML =
        '<img src="/art/' +
        portraits[i] +
        '.png" alt=""><span>' +
        esc(names[i]) +
        '<small>' +
        esc(text) +
        '</small></span><b>' +
        esc(status) +
        '</b>'
    }
  }
  function status(state) {
    const active = !!state.run || playing
    if (active) memory.mode('locked')
    else if (!replay && !inspecting) memory.mode('edit')
    const me = state.players[state.slot],
      friend = state.players[1 - state.slot]
    editor.lock(active)
    btn('compile').disabled = active
    $('speed').hidden = true
    $('step').hidden = active
    $('stop').hidden = !active
    btn('stop').disabled = false
    btn('step').disabled = false
    btn('run').disabled = active || !state.connected || !!state.conflict || (friend && !friend.online)
    $('run').classList.toggle('running', !!me.ready)
    const label = active
      ? preview
        ? '미리 보는 중'
        : '함께 실행 중'
      : !friend ? '친구 초대'
      : !friend.online ? '재접속 대기 중'
      : me.ready
        ? '준비 취소'
        : friend?.ready
          ? '함께 실행'
          : '준비하기'
    action('run', active ? 'play' : !friend ? 'friends' : me.ready ? 'reset' : friend.ready ? 'play' : 'check', label)
    action('step', memory.open ? 'skip' : 'eye', memory.open ? '한 단계' : '미리 보기')
    $('step').title = memory.open ? '내 화면에서 한 줄 실행' : '두 로봇을 내 화면에서 먼저 실행'
    const sync = state.conflict
      ? '사본 확인'
      : !state.connected
        ? '재연결 중…'
        : state.pending
          ? '동기화 중…'
          : !friend?.online ? '친구 대기 중'
          : me.ready
            ? '친구 준비 대기'
            : friend?.ready
              ? '친구 준비 완료'
              : '함께 편집 중'
    $('save').textContent = sync
    if (state.conflict) {
      $('save').innerHTML = '<button>' + esc(sync) + '</button>'
      $('save').onclick = panels.conflict
    } else $('save').onclick = null
    chips(state)
  }
  function switchFile(i) {
    const state = client.state
    if (!state?.mission || composing || file === i) return
    if (file >= 0) bookmarks[file] = editor.bookmark()
    replay?.pause()
    replay = null
    if (inspecting) discardLines()
    file = i
    $('filename').textContent = portraits[file] + '.seed'
    $('helperImage').setAttribute('src', '/art/' + portraits[file] + '.png')
    editor.load(state.files[file], MAX_SOURCE, bookmarks[file])
    client.cursor(file, editor.input.selectionStart, editor.input.selectionEnd)
    bench.clear()
    const f = frameSlot()
    if (f?.line) editor.highlight(f.line)
    if (observed) {
      if (reviewed || playing || state.run) showBeat(displayed.beat, !!reviewed)
      else {
        const viewer = lineControls()
        viewer?.seek(viewer.tape.position)
      }
    }
    if (reviewed) showResult(reviewed.result, reviewed.preview, false)
    updateCaret(state)
    status(state)
    if (state.conflict) panels.conflict()
  }
  function updateCaret(state) {
    const own = state.players[state.slot]
    const other = state.players[1 - state.slot]
    const seen = own.cursor?.file === file ? own.cursor : null
    if (composing) composing.receive(state.files[file])
    else if (editor.value !== state.files[file]) {
      editor.remote(state.files[file], seen)
    }
    const cursor = other?.online && other.cursor?.file === file ? other.cursor : null
    editor.peer(composing ? composing.peer(cursor) : cursor, other?.name, state.slot === 0)
    const position = $('peerLocation')
    const remote = other?.online && other.cursor
    position.hidden = !remote
    if (remote) {
      const line = state.files[remote.file].slice(0, remote.end).split('\n').length
      const label = other.name + ' · ' + (file === remote.file ? '' : names[remote.file] + ' ') + line + '행'
      position.classList.toggle('pink', state.slot === 0)
      if (position.textContent !== label) {
        position.innerHTML = '<span>' + esc(other.name) + '</span> · ' +
          (file === remote.file ? '' : names[remote.file] + ' ') + line + '행'
      }
      position.title = other.name + ' 님의 커서로 이동 · ' + names[remote.file] + ' ' + line + '행'
      position.setAttribute('aria-label', position.title)
    }
  }
  $('peerLocation').onclick = () => {
    const state = client.state
    const cursor = state?.players[1 - state.slot]?.cursor
    if (!cursor || !state.mission || composing) return
    switchFile(cursor.file)
    editor.reveal(cursor.end)
  }
  editor.input.addEventListener('compositionstart', () => {
    if (client.state?.mission) composing = new ComposingInput(editor.value)
  })
  editor.input.addEventListener('compositionend', () => {
    if (!composing) return
    composing = null
    if (client.state?.mission)
      queueMicrotask(() => {
        if (client.state?.mission) updateCaret(client.state)
      })
  })
  function clearPlayback() {
    ticket++
    interrupt()
    playing = preview = false
    world.stop()
    editor.lock(false)
  }
  function resetMap() {
    clearPlayback()
    discardLines()
    reviewed = null
    displayed = initialDuo(mission)
    world.show(displayed)
    bench.score(displayed)
    bench.clear()
    report = null
    status(client.state)
  }
  function roomChanged(state) {
    composing = null
    clearPlayback()
    discardLines()
    bench.expand(false)
    dialog.close()
    report = reviewed = null
    bookmarks = []
    file = -1
    mission = missions[state.mission - 1]
    document.body.classList.add('room')
    document.body.classList.toggle('lobby', !mission)
    document.body.dataset.mode = mission ? 'duo' : 'meeting'
    $('hub').hidden = !!mission
    $('deck').hidden = !mission
    $('roomHUD').hidden = false
    $('files').hidden = !mission
    $('peerLocation').hidden = true
    memory.bind(mission ? lineActions : null)
    $('stop').hidden = true
    $('stages').innerHTML = icon('map') + '<span>협동 미션</span>'
    $('together').innerHTML = icon('friends') + '<span>친구 초대</span>'
    $('stages').title = '협동 미션'
    $('stages').setAttribute('aria-label', '협동 미션')
    $('together').setAttribute('aria-label', '친구 초대')
    if (!mission) {
      $('mapText').textContent =
        '만남의 섬이에요. 방향키나 WASD로 이동하고 미션 선택 버튼으로 함께 도전할 수 있어요.'
      panels.lobby()
      if (state.conflict) panels.conflict()
      return
    }
    bench.stage(mission, true)
    displayed = initialDuo(mission)
    bench.score(displayed)
    world.setMap(mission, 0, displayed)
    $('files').innerHTML =
      '<button data-file="0" id="partner0" class="green"></button><button data-file="1" id="partner1" class="pink"></button>'
    panels.hud()
    activate($('files'), '[data-file]', ({ file }) => switchFile(+file))
    switchFile(state.slot)
  }
  function leave() {
    composing = null
    if (location.hash.startsWith('#world')) history.replaceState(null, '', location.pathname)
    clearPlayback()
    discardLines()
    bench.expand(false)
    dialog.close()
    panels.reset()
    $('peerLocation').hidden = true
    document.body.dataset.mode = 'solo'
    $('floating').textContent = $('hub').textContent = $('files').textContent = ''
    $('stages').innerHTML = icon('map') + '<span>스테이지</span>'
    $('stages').title = '전체 스테이지'
    $('stages').setAttribute('aria-label', '스테이지')
    $('together').setAttribute('aria-label', '협동 월드')
    $('together').innerHTML = icon('friends') + '<span>협동 월드</span>'
    $('step').innerHTML = icon('skip', 18) + '한 단계'
    $('save').onclick = null
    $('deck').hidden = false
    mission = null
    one.load(save.data.current)
  }
  function receive(state, prev, remoteEdits = []) {
    if (!state) {
      leave()
      return
    }
    if (!prev) {
      one.cancel()
      history.replaceState(null, '', location.pathname + '#world=' + state.code)
    }
    const cleared = wonMission(state, prev)
    if (cleared && !save.data.duo.includes(cleared)) {
      save.data.duo.push(cleared)
      if (!save.write()) toast('클리어 기록을 이 브라우저에 저장하지 못했어요.')
      if (save.cloud) void save.cloud.flush()
    }
    if (!prev || state.epoch !== prev.epoch) roomChanged(state)
    else if (state.mission) {
      if (composing) composing.receive(state.files[file], remoteEdits[file])
      const inactive = 1 - file
      const saved = bookmarks[inactive]
      if (saved && remoteEdits[inactive]?.length) {
        let cursor = { file: inactive, start: saved.start, end: saved.end }
        for (const op of remoteEdits[inactive]) cursor = shiftCursor(cursor, op)
        bookmarks[inactive] = { ...saved, ...cursor, value: state.files[inactive], undo: [], redo: [] }
      }
    }
    panels.notice(state, prev)
    if (!state.mission) {
      if (prev && state.version !== prev.version && prev.epoch === state.epoch) world.players(state.players, state.slot)
      if (prev && state.players.some((p, i) => p?.online !== prev.players[i]?.online || p?.name !== prev.players[i]?.name))
        panels.updatePeers(state)
      return
    }
    if (state.run?.id && state.run.id !== prev?.run?.id) {
      play(state.run)
      return
    }
    if (prev?.run && !state.run && prev.epoch === state.epoch) {
      const result = report
      clearPlayback()
      report = null
      if (result?.ok && cleared === state.mission) {
        world.celebrate()
        sound.fx('win')
        showWin(result, state)
      } else if (!result) resetMap()
    }
    if (state.conflict && !prev?.conflict) panels.conflict()
    if (prev && state.epoch === prev.epoch && state.files.some((s, i) => s !== prev.files[i])) {
      if (preview || reviewed || observed || inspecting) resetMap()
      if (prev.players[state.slot]?.ready && !state.run && !state.players[state.slot]?.ready) {
        toast('코드가 바뀌어 준비를 취소했어요. 확인한 뒤 다시 준비해 주세요.')
      }
    }
    updateCaret(state)
    status(state)
  }
  function showWin(result, state) {
    const next = state.mission === missions.length ? 0 : state.mission + 1
    modal(
      '함께 해냈어요!',
      '<div class="duoWin"><img src="/art/mori.png" alt="모리">' +
        icon('star', 52) +
        '<img src="/art/nari.png" alt="나리"></div>' +
        '<h3>' +
        esc(mission.title) +
        ' · ' +
        result.actions +
        '박자</h3><p class="description">' +
        rich(mission.explanation) +
        '</p>' +
        '<div class="dialog-actions"><button id="backIsland" class="plain">만남의 섬</button><button id="nextDuo" class="primary">' +
        (next ? '다음 미션' : '미션 목록') +
        icon('next', 17) +
        '</button></div>',
      'success',
    )
    $('backIsland').onclick = () => panels.select(0)
    $('nextDuo').onclick = () => (next ? panels.select(next) : panels.pick())
  }
  function showResult(result, preview, reveal = true) {
    const err = result.error
    bench.complete(result, file, reveal)
    if (err?.player === file) bench.diagnose(err, names[file] + ' · ')
    else if (err) bench.feedback(names[err.player] + ' 파일 ' + err.line + '행 · ' + err.message, 'error')
    else if (preview && result.ok)
      bench.feedback('미리 보기 성공! 둘이 준비를 누르면 공동 기록에 남아요.', 'info')
    else bench.feedback((preview ? '미리 보기 · ' : '') + result.message, result.ok ? 'info' : '')
  }
  async function play(run = null) {
    bench.expand(false)
    resetMap()
    const id = ticket
    playing = true
    preview = !run
    const state = client.state
    const startAt = run?.startAt || client.now()
    const duration = preview ? 244 : 423
    status(state)
    const response = await execute('duo', mission.id, run?.files ?? state.files)
    if (id !== ticket || !response) return
    const result = response.result ?? {
      error: { player: file, ...response.error },
      ok: false,
      actions: 0,
      output: [[], []],
      frames: [displayed],
    }
    track(result)
    memory.mode('locked')
    const wait = startAt - client.now()
    if (wait > 0) await pause(wait)
    if (id !== ticket) return
    const ms = result.actions > 26 ? Math.ceil(7500 / result.actions) : duration
    for (let i = 1; i < result.frames.length; i++) {
      const frame = result.frames[i]
      bench.inspect(frame.bots[file], i, result.output[file])
      showBeat(i)
      const delay = startAt + i * ms - client.now()
      if (delay > 20) {
        sound.fx(frame.bots[file].action)
        await world.move(frame, Math.min(ms, delay))
      } else world.show(frame)
      if (id !== ticket) return
      const picked = displayed.collected !== frame.collected
      if (picked) sound.fx('star')
      bench.score(frame, picked)
      displayed = frame
    }
    const err = result.error
    if (err && file !== err.player) {
      switchFile(err.player)
      toast(names[err.player] + ' 파일에서 멈춰서 해당 코드를 열었어요.')
    }
    reviewed = { result, preview }
    showBeat(displayed.beat, true)
    showResult(result, preview)
    if (!result.ok) sound.fx('fail')
    playing = preview = false
    if (!run) {
      status(client.state)
      if (result.ok) world.celebrate()
      return
    }
    report = result
    try {
      await client.finish(result.ok, run.id)
    } catch (error) {
      if (id === ticket) toast(error.message)
    }
  }
  const invitation = () => /^#world=([A-Z2-9]{6})$/i.exec(location.hash)?.[1].toUpperCase()
  function handleInvitation(code) {
    if (!code) return
    if (!client.state) {
      panels.entry(code)
      return
    }
    if (client.state.code === code) return
    history.replaceState(null, '', location.pathname + '#world=' + client.state.code)
    confirmAction(
      '다른 월드로 이동할까요?',
      '새 초대 코드 ' + code + '를 받았어요. 이동하면 지금 월드에서 나가요. 방이 비면 공유 코드가 사라져요.',
      '이동하기',
      async () => {
        try {
          await client.leave()
          panels.entry(code)
        } catch (error) {
          toast(error.message)
        }
      },
    )
  }
  window.addEventListener('hashchange', () => handleInvitation(invitation()))
  return {
    get active() {
      return !!client.state
    },
    enter: () => panels.entry(),
    missions: panels.pick,
    async restore() {
      const code = invitation()
      try {
        await client.resume()
        handleInvitation(code)
      } catch (error) {
        toast(error.message)
      }
    },
    edit(text, a, b) {
      const edit = composing ? composing.edit(text, a, b) : { text, start: a, end: b }
      if (!client.edit(file, edit.text, edit.start, edit.end)) updateCaret(client.state)
      if (!playing) {
        displayed = initialDuo(mission)
        world.show(displayed)
        bench.score(displayed)
        bench.clear()
        status(client.state)
      }
    },
    cursor: (start, end) => !composing && client.cursor(file, start, end),
    ready() {
      const s = client.state
      if (!s.players[1 - s.slot]?.online) {
        panels.share()
        return
      }
      safe(client.ready(!s.players[s.slot].ready))
    },
    stop() {
      if (preview) resetMap()
      else safe(client.cancel())
    },
    test() {
      if (memory.open) study(false)
      else if (!playing && !client.state.run) play()
    },
    reset() {
      const scope = client.state.epoch,
        current = file
      confirmAction(
        '이 파일을 되돌릴까요?',
        names[file] + '의 코드가 두 사람 모두에게 시작 코드로 바뀌어요. 다른 파일은 그대로 남아요.',
        '되돌리기',
        () => {
          if (client.state?.epoch === scope && file === current && !client.state.run)
            editor.replace(mission.starter[file])
        },
      )
    },
    disconnect: () => client.leave(),
  }
}

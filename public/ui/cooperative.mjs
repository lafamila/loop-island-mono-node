import { RoomClient, MAX_SOURCE } from '../net/client.mjs'
import { initialDuo, missions } from '../game/duo.mjs'
import { roomPanels, names } from './room-panels.mjs'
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
    composing = false,
    ticket = 0,
    report,
    displayed
  let reviewed = null,
    bookmarks = []
  const client = new RoomClient({ onChange: receive, onError: (error) => toast(error.message) })
  const panels = roomPanels(client, world, save, sound)
  const safe = (promise) => promise.catch((error) => toast(error.message))
  const frameSlot = () => displayed?.bots?.[file]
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
          : '미접속'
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
    const me = state.players[state.slot],
      friend = state.players[1 - state.slot]
    editor.lock(active)
    btn('compile').disabled = active
    $('speed').hidden = true
    $('step').hidden = active
    $('stop').hidden = !active
    btn('stop').disabled = false
    btn('step').disabled = false
    btn('run').disabled = active || !state.connected || !!state.conflict
    $('run').classList.toggle('running', !!me.ready)
    const label = active
      ? preview
        ? '미리 보는 중'
        : '함께 실행 중'
      : me.ready
        ? '준비 취소'
        : friend?.ready
          ? '함께 실행'
          : '준비하기'
    action('run', active ? 'play' : me.ready ? 'reset' : friend?.ready ? 'play' : 'check', label)
    action('step', 'eye', '미리 보기')
    const sync = state.conflict
      ? '사본 확인'
      : !state.connected
        ? '재연결 중…'
        : state.pending
          ? '동기화 중…'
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
    file = i
    $('filename').textContent = portraits[file] + '.seed'
    $('helperImage').setAttribute('src', '/art/' + portraits[file] + '.png')
    editor.load(state.files[file], MAX_SOURCE, bookmarks[file])
    bench.clear()
    const f = frameSlot()
    if (f?.line) editor.highlight(f.line)
    if (reviewed) showResult(reviewed.result, reviewed.preview, false)
    updateCaret(state)
    status(state)
    if (state.conflict) panels.conflict()
  }
  function updateCaret(state) {
    if (composing) return
    const own = state.players[state.slot]
    const other = state.players[1 - state.slot]
    const seen = own.cursor?.file === file ? own.cursor : null
    if (editor.value !== state.files[file]) {
      editor.remote(state.files[file], seen)
    }
    const cursor = other?.online && other.cursor?.file === file ? other.cursor : null
    editor.peer(cursor, other?.name, 1 - state.slot === 1)
  }
  editor.input.addEventListener('compositionstart', () => {
    composing = true
  })
  editor.input.addEventListener('compositionend', () => {
    composing = false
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
    reviewed = null
    displayed = initialDuo(mission)
    world.show(displayed)
    bench.score(displayed)
    bench.clear()
    report = null
    status(client.state)
  }
  function roomChanged(state) {
    clearPlayback()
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
    panels.hud()
    bench.stage(mission, true)
    displayed = initialDuo(mission)
    bench.score(displayed)
    world.setMap(mission, 0, displayed)
    $('files').innerHTML =
      '<button data-file="0" id="partner0" class="green"></button><button data-file="1" id="partner1" class="pink"></button>'
    activate($('files'), '[data-file]', ({ file }) => switchFile(+file))
    switchFile(state.slot)
  }
  function leave() {
    if (location.hash.startsWith('#world')) history.replaceState(null, '', location.pathname)
    clearPlayback()
    bench.expand(false)
    dialog.close()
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
  function receive(state, prev) {
    if (!state) {
      leave()
      return
    }
    if (!prev) {
      one.cancel()
      history.replaceState(null, '', location.pathname + '#world=' + state.code)
    }
    panels.notice(state, prev)
    if (!prev || state.epoch !== prev.epoch) roomChanged(state)
    if (!state.mission) {
      world.players(state.players, state.slot)
      if (prev && state.players.some((p, i) => p?.online !== prev.players[i]?.online))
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
      if (result?.ok && state.completed.includes(state.mission)) {
        if (!save.data.duo.includes(state.mission)) save.data.duo.push(state.mission)
        save.write()
        world.celebrate()
        sound.fx('win')
        showWin(result, state)
      } else if (!result) resetMap()
    }
    if (state.conflict && !prev?.conflict) panels.conflict()
    if (prev && state.epoch === prev.epoch && state.files.some((s, i) => s !== prev.files[i])) {
      if (preview || reviewed) resetMap()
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
    const wait = startAt - client.now()
    if (wait > 0) await pause(wait)
    if (id !== ticket) return
    const ms = result.actions > 26 ? Math.ceil(7500 / result.actions) : duration
    for (let i = 1; i < result.frames.length; i++) {
      const frame = result.frames[i]
      bench.inspect(frame.bots[file], i, result.output[file])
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
      if (!client.edit(file, text, a, b)) updateCaret(client.state)
      if (!playing) {
        displayed = initialDuo(mission)
        world.show(displayed)
        bench.score(displayed)
        bench.clear()
        status(client.state)
      }
    },
    cursor: (start, end) => client.cursor(file, start, end),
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
      if (!playing && !client.state.run) play()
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

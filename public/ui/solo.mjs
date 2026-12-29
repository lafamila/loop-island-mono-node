import { $, activate, action, confirmAction, dialog, esc, modal, pad, pause, rich } from './dom.mjs'
import { icon } from './icons.mjs'
import { btn } from './workbench.mjs'
import { execute, interrupt } from './execute.mjs'
import { chapters, levels, initialFrame } from '../game/index.mjs'

const headgear = ['', 'sailor', 'forest', 'crown']
export const hatNames = ['새싹 안테나', '항해사 모자', '도토리 베레모', '별빛 왕관']
export const collection = (data) =>
  headgear.map((name, i) => ({
    name,
    label: hatNames[i],
    need: i * 6,
    earned: i === 0 || Object.keys(data.best).length >= i * 6,
  }))
const speeds = [0.5, 1, 2, 4]
const moves = { step: 488, jump: 632, left: 350, right: 350 }

export function solo({ world, bench, sound, save }) {
  const { editor } = bench
  const { data, write } = save,
    { settings } = data
  let level = levels[data.current - 1],
    job = 0,
    queue,
    index = 0,
    cursor = 0,
    waiting = false,
    playback = 'edit'
  let frame,
    passes = [],
    starTimer
  const score = () => {
    bench.score(frame)
    $('save').innerHTML = icon('check', 14) + '자동 저장'
  }
  function status(mode) {
    playback = mode
    const busy = mode === 'playing' || mode === 'loading'
    const paused = mode === 'paused',
      step = mode === 'step'
    editor.lock(busy || paused)
    btn('compile').disabled = busy || paused
    btn('run').disabled = mode === 'loading'
    btn('step').disabled = busy || paused || waiting
    $('stop').hidden = !busy && !paused && !step
    $('step').hidden = busy || paused
    $('run').classList.toggle('running', mode === 'playing')
    action(
      'run',
      mode === 'playing' ? 'pause' : 'play',
      mode === 'loading'
        ? '컴파일 중…'
        : mode === 'playing'
          ? '일시 정지'
          : paused || step
            ? '계속 실행'
            : '실행하기',
    )
    $('speed').textContent = settings.speed + '×'
    $('speed').setAttribute('aria-label', '실행 속도 ' + settings.speed + '배')
  }
  function cancel() {
    job++
    clearTimeout(starTimer)
    queue = null
    waiting = false
    interrupt()
    world.stop()
    editor.lock(false)
    btn('compile').disabled = false
  }
  function resetView(keepProgress = false) {
    cancel()
    status('edit')
    bench.clear()
    frame = initialFrame(level, bench.map)
    world.show(frame)
    bench.score(frame)
    if (!keepProgress) passes = []
    bench.showMap(bench.map, passes)
  }
  function chooseMap(n, keepView = false) {
    bench.showMap(n, passes)
    frame = initialFrame(level, n)
    world.setMap(level, n, frame, keepView)
    bench.score(frame)
  }
  function load(id) {
    cancel()
    document.body.classList.remove('room', 'lobby')
    $('hub').hidden = $('files').hidden = $('roomHUD').hidden = true
    $('deck').hidden = $('speed').hidden = false
    $('filename').textContent = 'main.seed'
    $('speaker').className = ''
    $('helperImage').setAttribute('src', '/art/mori.png')
    editor.peer(null, '', false)
    level = levels[id - 1]
    data.current = id
    passes = []
    bench.stage(level)
    status('edit')
    editor.load(data.drafts[id] ?? level.starter)
    chooseMap(0)
    score()
    world.hat(data.hat)
    if (!write()) $('save').textContent = '이 탭에서만 저장'
  }
  function change(text) {
    resetView()
    data.drafts[level.id] = text
    const stored = write()
    if (!save.cloud) $('save').innerHTML = stored ? icon('check', 14) + '자동 저장' : '이 탭에서만 저장'
  }
  function fail(result) {
    status('edit')
    if (result.error) bench.diagnose(result.error)
    else bench.feedback(result.message, '')
    queue = null
    sound.fx('fail')
  }
  async function start(once = false) {
    if (playback === 'loading') return
    if (playback === 'playing' || playback === 'paused') {
      if (once) return
      const pauseIt = playback === 'playing'
      world.pause(pauseIt)
      status(pauseIt ? 'paused' : 'playing')
      return
    }
    if (waiting) return
    let id = job
    if (!queue) {
      resetView()
      id = job
      status('loading')
      sound.fx('tap')
      const compiled = await execute('solo', level.id, editor.value)
      if (!compiled || id !== job) return
      if (compiled.error) {
        fail(compiled)
        return
      }
      const selected = bench.map
      queue = [selected, ...compiled.results.map((_, i) => i).filter((i) => i !== selected)].map((i) => ({
        map: i,
        result: compiled.results[i],
      }))
      index = cursor = 0
    }
    status(once ? 'step' : 'playing')
    waiting = true
    btn('step').disabled = true
    while (id === job && queue && index < queue.length) {
      const { result, map } = queue[index]
      if (map !== bench.map) {
        chooseMap(map)
        bench.feedback('같은 코드로 지도 ' + (map + 1) + '을 확인해요.', 'info')
        await pause(345 / settings.speed)
      }
      if (id !== job) return
      while (cursor < result.frames.length - 1) {
        if (id !== job) return
        while (playback === 'paused' && id === job) await pause(50)
        if (id !== job) return
        const next = result.frames[++cursor]
        bench.inspect(next, cursor, result.output)
        const ms = (moves[next.action] || 400) / settings.speed
        sound.fx(next.action)
        await world.move(next, ms)
        if (id !== job) return
        const picked = next.collected !== frame.collected
        if (picked) sound.fx('star')
        else if (next.bridge !== frame.bridge) sound.fx('switch')
        frame = next
        bench.score(frame, picked)
        if (once && cursor < result.frames.length - 1) {
          waiting = false
          status('step')
          return
        }
      }
      bench.badges(result.features)
      bench.complete(result)
      if (!result.ok) {
        waiting = false
        fail(result)
        return
      }
      passes[map] = true
      bench.showMap(map, passes)
      index++
      cursor = 0
      if (once && index < queue.length) {
        waiting = false
        status('step')
        bench.feedback('이 지도는 통과했어요. 다음 행동부터 다른 지도를 확인해요.', 'info')
        return
      }
    }
    if (id !== job || !queue) return
    const count = Math.max(...queue.map((item) => item.result.actions))
    queue = null
    waiting = false
    status('edit')
    world.celebrate()
    const best = data.best[level.id]
    data.best[level.id] = Math.min(best ?? Infinity, count)
    const medals = 2 + Number(count <= level.par)
    data.badges[level.id] = Math.max(data.badges[level.id] || 0, medals)
    const newHat = !best && collection(data).find((h) => h.need === Object.keys(data.best).length)
    if (newHat) data.hat = newHat.name
    write()
    sound.fx('win')
    bench.feedback('성공! ' + count + '번의 행동으로 길을 완성했어요.', 'info')
    starTimer = setTimeout(
      () => {
        if (id === job) win(count, medals, newHat)
      },
      settings.reduced ? 80 : 760,
    )
  }
  function win(count, medals, hat) {
    const final = level.id === levels.length,
      all = Object.keys(data.best).length === levels.length
    const next = final ? (levels.find((l) => !data.best[l.id])?.id ?? 1) : level.id + 1
    const title =
      all && final
        ? '모든 등대에 빛이 돌아왔어요!'
        : level.id % 6 === 0
          ? chapters[level.chapter - 1] + ' 등대 점등!'
          : '스테이지 클리어!'
    modal(
      title,
      '<div class="medals">' +
        [1, 2, 3]
          .map((i) => '<i class="' + (i <= medals ? 'earned' : '') + '">' + icon('star', 58) + '</i>')
          .join('') +
        '</div>' +
        '<h3>' +
        pad(level.id) +
        ' · ' +
        esc(level.title) +
        '</h3><p class="description">' +
        rich(level.explanation) +
        '</p>' +
        '<div class="stats"><p>통과 지도<b>' +
        level.cases.length +
        ' / ' +
        level.cases.length +
        '</b></p><p>' +
        (level.cases.length > 1 ? '최대 행동' : '행동 수') +
        '<b>' +
        count +
        '회</b></p><p>목표 행동<b>' +
        level.par +
        '회 이하</b></p></div>' +
        (hat
          ? '<p class="reward">' +
            icon('bag') +
            '모리가 ' +
            hat.label +
            '를 얻었어요! 설정에서 바꿀 수 있어요.</p>'
          : '') +
        (medals < 3
          ? '<p class="caption">각 지도를 ' + level.par + '번 이하로 끝내면 세 번째 별을 받아요.</p>'
          : '') +
        '<div class="dialog-actions"><button class="plain" id="again">' +
        icon('reset', 17) +
        '다시 도전</button><button class="primary" id="nextStage">' +
        (all && final ? '여정 돌아보기' : '다음 스테이지') +
        icon('next', 18) +
        '</button></div>',
      'success',
    )
    $('nextStage').onclick = () => {
      dialog.close()
      if (final && all) mapMenu()
      else load(next)
    }
    $('again').onclick = () => {
      dialog.close()
      resetView()
    }
  }
  function mapMenu(chapter = level.chapter) {
    const done = Object.keys(data.best).length
    const stars = Object.values(data.badges).reduce((a, b) => a + b, 0)
    modal(
      '스테이지 선택',
      '<div class="stageSummary"><span>' +
        icon('flag', 18) +
        '완료 <b>' +
        done +
        ' / 24</b></span><span>' +
        icon('star', 18) +
        '획득 <b>' +
        stars +
        ' / 72</b></span></div>' +
        '<div class="islands">' +
        chapters
          .map(
            (name, i) =>
              '<button class="zone zone' +
              (i + 1) +
              (chapter === i + 1 ? ' active' : '') +
              '" data-zone="' +
              (i + 1) +
              '">' +
              '<img src="/art/zone' +
              (i + 1) +
              '.png" alt=""><span>' +
              name +
              '</span></button>',
          )
          .join('') +
        '</div>' +
        '<div class="routes">' +
        levels
          .filter((l) => l.chapter === chapter)
          .map(
            (l) =>
              '<button data-stage="' +
              l.id +
              '" class="route ' +
              (l.id === level.id ? 'current' : '') +
              '"><b>' +
              pad(l.id) +
              '</b><span>' +
              esc(l.title) +
              '<small>' +
              esc(l.concept) +
              '</small></span>' +
              '<span class="miniStars">' +
              [1, 2, 3]
                .map(
                  (i) =>
                    '<i class="' +
                    (data.badges[l.id] >= i ? 'earned' : '') +
                    '">' +
                    icon('star', 16) +
                    '</i>',
                )
                .join('') +
              '</span>' +
              icon('chev', 17) +
              '</button>',
          )
          .join('') +
        '</div>' +
        '<p class="caption">어디서든 시작할 수 있어요. 단계별 코드와 최고 기록은 ' +
        (save.cloud ? '내 계정' : '이 브라우저') +
        '에 저장돼요.</p>',
      'map',
    )
    activate($('dialogBody'), '[data-stage]', ({ stage }) => {
      dialog.close()
      load(+stage)
    })
    activate($('dialogBody'), '[data-zone]', ({ zone }) => mapMenu(+zone))
  }
  $('maps').onclick = (event) => {
    const target = event.target instanceof Element ? event.target.closest('button[data-map]') : null
    if (!target || bench.coop) return
    const map = Number(target.getAttribute('data-map'))
    if (bench.map === map) return
    resetView(true)
    chooseMap(map)
  }
  $('speed').onclick = () => {
    const old = settings.speed
    settings.speed = speeds[(speeds.indexOf(old) + 1) % speeds.length]
    world.faster(settings.speed / old)
    write()
    status(playback)
  }
  function reset() {
    confirmAction(
      '시작 코드로 되돌릴까요?',
      '지금 코드를 처음 예제로 바꿔요. 실행 취소로 다시 가져올 수 있어요.',
      '되돌리기',
      () => {
        resetView()
        editor.replace(level.starter)
      },
    )
  }
  return {
    start,
    load,
    mapMenu,
    change,
    cancel,
    reset,
    stop: () => resetView(),
    get level() {
      return level
    },
    get playback() {
      return playback
    },
  }
}

import { MemoryTape } from './memory-tape.mjs'
import { $, activate, action, confirmAction, dialog, esc, modal, pad, rich } from './dom.mjs'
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
  const { editor, memory } = bench
  const { data, write } = save,
    { settings } = data
  let level = levels[data.current - 1],
    job = 0,
    queue,
    index = 0,
    granular = false,
    completed = false,
    nextLine,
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
    memory.mode(waiting && mode !== 'playing' ? 'busy' : mode)
    const busy = mode === 'playing' || mode === 'loading'
    const limit = mode === 'limited'
    const paused = mode === 'paused',
      step = mode === 'step'
    editor.lock(busy || paused)
    btn('compile').disabled = busy || paused
    btn('run').disabled = mode === 'loading'
    btn('step').disabled = busy || waiting || limit
    $('stop').hidden = !busy && !paused && !step && !limit
    $('step').hidden = busy || limit
    $('step').title = '다음 코드 한 줄 실행'
    $('run').classList.toggle('running', mode === 'playing')
    action(
      'run',
      mode === 'playing' ? 'pause' : 'play',
      limit
        ? '전체 결과 보기'
        : mode === 'loading'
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
    clearTimeout(nextLine)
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
    memory.bind({ seek, play: () => start(), step: () => start(true) })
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
    completed = true
    sound.fx('fail')
  }
  function seek(position) {
    if (!queue || playback === 'loading') return
    job++
    clearTimeout(starTimer)
    clearTimeout(nextLine)
    waiting = false
    const { tape, result } = queue[index]
    tape.seek(position)
    completed = tape.ended && !tape.limited && (!result.ok || index === queue.length - 1)
    passes[bench.map] = tape.ended && !tape.limited && result.ok
    bench.showMap(bench.map, passes)
    frame = result.frames[tape.actionIndex]
    world.show(frame)
    bench.feedback()
    granular = true
    bench.score(frame)
    bench.line(tape, result, 0, true)
    if (tape.ended && tape.limited) {
      limitReached()
      return
    }
    if (tape.ended) {
      bench.complete(result)
      if (result.error) bench.diagnose(result.error)
      else bench.feedback(result.message, result.ok ? 'info' : '')
    }
    status(completed ? 'edit' : 'step')
  }
  function limitReached() {
    status('limited')
    bench.feedback('시각화 기록 한도까지 왔어요. 남은 실행 결과는 전체 결과 보기에서 확인하세요.', 'info')
  }
  function showRemainder() {
    const { tape, result } = queue[index]
    frame = result.frames.at(-1)
    world.show(frame)
    bench.score(frame)
    memory.show(tape, result.output, '마지막으로 기록한 칸이에요. 게임에는 전체 실행 결과를 표시했어요.')
    status('step')
    finishMap()
  }
  async function start(once = false) {
    if (playback === 'limited') {
      if (!once) showRemainder()
      return
    }
    if (playback === 'loading') return
    if (playback === 'playing') {
      if (!once) {
        clearTimeout(nextLine)
        status('paused')
      }
      return
    }
    if (waiting) {
      if (!once) status('playing')
      return
    }
    if (!queue || completed) {
      resetView()
      const id = job
      status('loading')
      sound.fx('tap')
      const compiled = await execute('solo', level.id, editor.value)
      if (!compiled || id !== job) return
      if (compiled.error) {
        memory.show(null, [], '코드를 고친 뒤 다시 실행해 보세요.')
        fail(compiled)
        return
      }
      const selected = bench.map
      queue = [selected, ...compiled.results.map((_, i) => i).filter((i) => i !== selected)].map((map) => {
        const result = compiled.results[map]
        return { map, result, tape: new MemoryTape(result.timeline, result.traceLimited) }
      })
      index = 0
      granular = false
      completed = false
    }
    if (once && queue[index].tape.writes.size) memory.auto()
    granular ||= once || memory.open
    status(once ? 'step' : 'playing')
    await advance()
  }
  function schedule(ms) {
    if (playback !== 'playing') return
    const id = job
    nextLine = setTimeout(() => {
      if (job === id && playback === 'playing') advance()
    }, ms / settings.speed)
  }
  async function advance() {
    const id = job
    if (passes[queue[index].map] && index < queue.length - 1) {
      index++
      chooseMap(queue[index].map)
      bench.clear()
      status(playback)
      bench.feedback('같은 코드로 지도 ' + (bench.map + 1) + '을 확인해요.', 'info')
    }
    const { tape, result } = queue[index]
    waiting = true
    status(playback)
    // A closed monitor can skip calculations between animations. Stepping
    // and the open monitor always consume exactly one executed source line.
    granular ||= memory.open
    const perLine = granular
    const before = tape.actionIndex
    const target = perLine ? tape.position + 1 : tape.positionForAction(before + 1)
    const event = tape.seek(target)
    const to = tape.actionIndex
    if (!event)
      memory.show(
        tape,
        result.output,
        tape.limited ? '시각화 기록 한도에 도달했어요.' : '실행할 코드가 없어요.',
      )
    else if (before === to) bench.line(tape, result)
    else {
      // Inspect each physical action before publishing any print left at the end of this line.
      memory.show(tape, result.output)
    }
    for (let i = before + 1; i <= to; i++) {
      const next = result.frames[i]
      bench.inspect(next, i, result.output)
      sound.fx(next.action)
      await world.move(next, (moves[next.action] || 400) / settings.speed)
      if (id !== job) return
      const picked = next.collected !== frame.collected
      if (picked) sound.fx('star')
      else if (next.bridge !== frame.bridge) sound.fx('switch')
      frame = next
      bench.score(frame, picked)
    }
    waiting = false
    if (event && before !== to) bench.line(tape, result)
    if (!tape.ended) {
      status(playback)
      schedule(before !== to ? (perLine ? 135 : 0) : 650)
      return
    }
    if (tape.limited) {
      if (perLine) return limitReached()
      frame = result.frames.at(-1)
      world.show(frame)
      bench.score(frame)
    }
    finishMap()
  }
  function finishMap() {
    const id = job
    const { result, map } = queue[index]
    bench.badges(result.features)
    bench.complete(result)
    if (!result.ok) {
      fail(result)
      return
    }
    passes[map] = true
    bench.showMap(map, passes)
    if (index < queue.length - 1) {
      status(playback)
      bench.feedback('이 지도를 통과했어요. 다음 줄부터 새 지도에서 시작해요.', 'info')
      schedule(660)
      return
    }
    completed = true
    const count = Math.max(...queue.map((item) => item.result.actions))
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
    if (memory.open) {
      const show = document.createElement('button')
      show.textContent = '결과 보기'
      show.className = 'returnResult'
      show.onclick = () => win(count, medals, newHat)
      $('feedback').append(show)
    } else {
      starTimer = setTimeout(
        () => {
          if (id === job) win(count, medals, newHat)
        },
        settings.reduced ? 80 : 760,
      )
    }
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

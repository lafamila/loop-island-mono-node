import { memoryDock } from './memory.mjs'
import { describeBoard } from '../game/description.mjs'
import { $, esc, rich, pad, activate, modal, dialog, toast } from './dom.mjs'
import { icon } from './icons.mjs'
import { createEditor } from './editor.mjs'
import { chapters, commandHelp, featureLabels } from '../game/index.mjs'
import { duoCommandHelp } from '../game/duo.mjs'
import { execute } from './execute.mjs'

const labels = {
  step: '앞으로',
  left: '좌회전',
  right: '우회전',
  jump: '점프',
  wait: '대기',
  pulse: '신호',
  idle: '정지',
  ahead: '앞길',
  starAhead: '앞 별빛',
  onGoal: '도착',
  leftOpen: '왼쪽 길',
  rightOpen: '오른쪽 길',
  canJump: '점프 가능',
  starsLeft: '남은 별빛',
  heard: '신호 수신',
  partnerAhead: '앞 친구',
  onSwitch: '스위치',
  bridgeOpen: '다리 열림',
}
const docs = [...commandHelp, ...duoCommandHelp]
const glyph = { step: 'step', left: 'left', right: 'right', jump: 'jump', wait: 'pause', pulse: 'wave' }
export const btn = (id) => /** @type {HTMLButtonElement} */ ($(id))
export function workbench(onChange, onCursor, world) {
  const editor = createEditor(onChange, onCursor)
  const memory = memoryDock()
  let current,
    map = 0,
    tab = '',
    coop = false
  function switchTo(name, unfold = true) {
    tab = name
    if (unfold) $('inspector').classList.remove('fold')
    for (const el of ['log', 'keys', 'watch']) $(el).hidden = el !== tab
    for (const el of document.querySelectorAll('.tabs [data-tab]'))
      el.classList.toggle('active', el.getAttribute('data-tab') === name)
    foldLabel()
  }
  activate(document, '.tabs [data-tab]', ({ tab }) => switchTo(tab))
  function foldLabel() {
    const msg = $('inspector').classList.contains('fold') ? '아래 패널 펼치기' : '아래 패널 접기'
    $('fold').title = msg
    $('fold').setAttribute('aria-label', msg)
  }
  $('fold').onclick = () => {
    $('inspector').classList.toggle('fold')
    foldLabel()
  }
  function feedback(text = '', kind = '', error = null) {
    const block = $('feedback')
    block.className = kind
    block.hidden = !text
    block.textContent = ''
    if (error?.line) {
      const target = document.createElement('button')
      target.textContent = error.line + '행 ' + (error.column || 1) + '열'
      target.onclick = () => editor.focus(error.line, error.column)
      block.append(target)
    }
    block.append(document.createTextNode(text))
  }
  function clear() {
    printed = 0
    finished = null
    feedback()
    editor.highlight()
    editor.lock(false)
    $('log').innerHTML = '<p>코드를 실행하면 동작과 print() 출력이 여기에 남아요.</p>'
    $('watch').innerHTML =
      '<p>한 줄씩 실행하면 현재 변수 값을 볼 수 있어요.</p><button type="button" class="watch-visualize">' +
      icon('chip', 16) +
      '메모리 시각화 열기</button>'
    $('watch').querySelector('button').onclick = () => memory.toggle(true)
    memory.show(null)
    for (const el of $('tasks').querySelectorAll('button')) el.classList.remove('done')
  }
  function score(frame, animate = false) {
    $('mapText').textContent = describeBoard(current, map, frame)
    $('got').textContent = String(frame.collected)
    $('total').textContent = String(frame.collected + frame.stars.length)
    if (animate) {
      $('score').classList.remove('flash')
      void $('score').offsetWidth
      $('score').classList.add('flash')
    }
  }
  function showMap(i, passes = []) {
    map = i
    $('maps').hidden = current.cases.length < 2
    $('maps').setAttribute('aria-label', '같은 코드로 지도 ' + current.cases.length + '개 모두 통과하기')
    $('maps').innerHTML =
      current.cases
        .map(
          (_, j) =>
            '<button class="' +
            (j === map ? 'active ' : '') +
            (passes[j] ? 'passed' : '') +
            '" data-map="' +
            j +
            '">' +
            (passes[j] ? icon('check', 13) : '') +
            '지도 ' +
            (j + 1) +
            '</button>',
        )
        .join('') + '<small>모두 통과하기</small>'
  }
  function expand(value) {
    document.body.classList.toggle('wideEditor', value)
    const button = $('expand')
    button.innerHTML = icon(value ? 'x' : 'full', 18)
    button.title = value ? '편집기 원래 크기로' : '편집기 크게 보기'
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-pressed', String(value))
  }
  function toggleGoal(shown) {
    $('goal').hidden = !shown
    $('shortGoal').setAttribute('aria-expanded', String(shown))
    $('shortGoal').setAttribute('aria-label', shown ? '목표 접기' : '목표 펼치기')
  }
  $('shortGoal').onclick = () => toggleGoal($('goal').hidden)
  window.addEventListener('resize', () => {
    if ($('goal').hidden && !$('shortGoal').offsetWidth) toggleGoal(true)
  })
  $('expand').onclick = () => expand(!document.body.classList.contains('wideEditor'))
  function stage(level, duo = false) {
    expand(false)
    toggleGoal(true)
    current = level
    coop = duo
    clear()
    document.body.dataset.season = level.chapter
    $('number').textContent = (duo ? 'DUO ' : 'STAGE ') + pad(level.id)
    $('title').textContent = level.title
    $('region').textContent = chapters[level.chapter - 1]
    $('goal').textContent = level.goal
    $('tasks').innerHTML = (level.requires ?? [])
      .map(
        (key) =>
          '<button data-learn="' + key + '">' + icon('book', 12) + esc(featureLabels[key]) + '</button>',
      )
      .join('')
    $('coach').innerHTML = rich(!duo && level.id === 1 ? 'step()을 눌러 한 걸음씩 추가해요.' : level.lesson)
    $('speaker').textContent = level.concept
    $('codebox').classList.toggle('first', !duo && level.id === 1)
    $('helper').classList.toggle('long', level.lesson.length > 74 && level.id !== 1)
    showMap(0)
    const names = [...new Set([...level.commands, 'step', 'left', 'right', 'jump'])]
    const quick = names.slice(0, Math.max(level.commands.length, 4))
    $('howMany').textContent = String(quick.length)
    $('howMany').hidden = quick.length <= 4
    $('keys').classList.toggle('many', quick.length > 4)
    $('keys').scrollLeft = $('keys').scrollTop = 0
    $('keys').innerHTML = quick
      .map((name) => {
        const info = docs.find((a) => a.name === name)
        return (
          '<button class="' +
          (name.length > 7 ? 'sensor' : '') +
          '" data-insert="' +
          name +
          '" title="' +
          esc(info?.description ?? '') +
          '">' +
          icon(glyph[name] || 'eye', 16) +
          '<code>' +
          esc(name) +
          '()</code>' +
          (labels[name] ? '<span>' + labels[name] + '</span>' : '') +
          '</button>'
        )
      })
      .join('')
    activate($('keys'), '[data-insert]', ({ insert }) => editor.insert(insert + '()', !glyph[insert]))
    switchTo('keys')
    if (
      (duo ? Math.max(...level.starter.map((s) => s.length)) : level.starter.length) > 190 ||
      matchMedia('(orientation:landscape) and (max-height:490px)').matches
    )
      $('inspector').classList.add('fold')
    foldLabel()
  }
  let printed = 0,
    finished = null
  function variables(values) {
    const vars = Object.entries(values ?? {})
    $('watch').innerHTML = vars.length
      ? vars
          .map(
            ([key, val]) => '<div class="log-row"><b>' + esc(key) + '</b><span>' + esc(val) + '</span></div>',
          )
          .join('')
      : '<p>이 위치에는 선언된 변수가 없어요.</p>'
  }
  function printThrough(lines, limit) {
    if (!lines) return
    while (printed < limit && printed < lines.length) {
      const out = document.createElement('div')
      out.textContent = '› ' + lines[printed++]
      out.className = 'printed'
      $('log').append(out)
    }
  }
  function addRow(frame, at) {
    const row = document.createElement('button')
    row.className = 'log-row'
    row.dataset.frame = String(at)
    row.disabled = true
    const vars = Object.entries(frame.variables ?? {})
      .slice(0, 2)
      .map(([k, v]) => k + '=' + String(v).slice(0, 38))
    row.innerHTML =
      '<b>' +
      pad(at) +
      '</b><span>' +
      esc(frame.line ? frame.line + '행' : '–') +
      '</span>' +
      esc(at ? labels[frame.action] || frame.action : '출발') +
      '<small>' +
      esc(vars.join(' · ')) +
      '</small>'
    $('log').append(row)
  }
  function inspect(frame, at, lines = []) {
    if (at === 1 && !printed) {
      $('log').textContent = ''
      printed = 0
      finished = null
    }
    printThrough(lines, frame.printed || 0)
    addRow(frame, at)
    variables(frame.variables)
    $('log').scrollTop = $('log').scrollHeight
    editor.highlight(frame.line)
  }
  function line(tape, result, file = 0, rebuilding = false) {
    const { event, actionIndex } = tape
    const lines = coop ? result.output[file] : result.output
    if (rebuilding || (tape.position <= 1 && !actionIndex)) {
      printed = 0
      finished = null
      $('log').textContent = ''
      if (rebuilding) {
        finished = { result, file }
        if (result.actions) addRow(coop ? result.frames[0].bots[file] : result.frames[0], 0)
        for (let i = 1; i <= actionIndex; i++) {
          const f = result.frames[i]
          const actor = coop ? f.bots[file] : f
          printThrough(lines, actor.printed)
          addRow(actor, i)
        }
        for (const button of $('log').querySelectorAll('button')) button.disabled = false
        $('log')
          .querySelector('[data-frame="' + actionIndex + '"]')
          ?.setAttribute('aria-current', 'step')
      }
    }
    printThrough(lines, event?.printed ?? 0)
    $('log').scrollTop = $('log').scrollHeight
    variables(tape.variables)
    editor.highlight(event?.line ?? 0, event?.error ? 'error' : 'running')
    memory.show(tape, lines)
  }
  function complete(result, file = 0, reveal = true) {
    const log = $('log')
    log.textContent = ''
    finished = { result, file }
    const lines = coop ? result.output[file] : result.output
    printed = 0
    if (result.actions) {
      const caption = document.createElement('p')
      caption.textContent = '행동을 누르면 그때의 위치와 변수를 다시 볼 수 있어요.'
      log.append(caption)
      for (let i = 0; i < result.frames.length; i++) {
        const f = result.frames[i],
          frame = f.bots?.[file] ?? f
        printThrough(lines, frame.printed || 0)
        addRow(frame, i)
      }
      for (const b of log.querySelectorAll('button')) b.disabled = false
    }
    printThrough(lines, lines.length)
    const last = result.frames.at(-1)
    const tape = memory.tape
    const visible = tape?.ended && !tape.limited ? tape.variables : null
    variables(visible ?? result.variables ?? last.bots?.[file]?.variables ?? last.variables)
    if (!result.actions && !lines.length) log.innerHTML = '<p>실행한 명령과 출력이 없어요.</p>'
    if (lines.length && reveal) switchTo('log')
    log.scrollTop = log.scrollHeight
  }
  $('log').onclick = (e) => {
    const row = e.target instanceof Element ? e.target.closest('[data-frame]') : null
    if (!finished || !row || editor.input.readOnly) return
    const i = Number(row.getAttribute('data-frame'))
    const { result, file } = finished
    const tape = memory.tape
    if (!tape || !result.frames[i]) return
    const position = tape.positionForAction(i)
    memory.seek(position)
    if (tape.actionIndex !== i) {
      // A single source line can move twice. Co-op files can also finish
      // before the partner. Preserve the physical frame selected in the log.
      world.show(result.frames[i])
      score(result.frames[i])
      const step = coop ? result.frames[i].bots[file] : result.frames[i]
      variables(step.variables)
      $('log').querySelector('[aria-current]')?.removeAttribute('aria-current')
      $('log')
        .querySelector('[data-frame="' + i + '"]')
        ?.setAttribute('aria-current', 'step')
    }
    if (position === tape.length) return
    feedback('다시 보기 · ' + i + ' / ' + result.actions + (coop ? '박자' : '행동'), 'info')
    const latest = document.createElement('button')
    latest.textContent = '마지막 결과로'
    latest.className = 'returnResult'
    latest.onclick = () => memory.seek(tape.length)
    $('feedback').append(latest)
  }
  function badges(features = []) {
    for (const el of $('tasks').querySelectorAll('button'))
      el.classList.toggle('done', features.includes(el.dataset.learn))
  }
  function diagnose(error, prefix = '') {
    feedback(prefix + error.message, 'error', error)
    if (error.line) editor.highlight(error.line, 'error')
  }
  async function compileOnly() {
    const code = editor.value
    const result = await execute('compile', current.id, code)
    if (!result || code !== editor.value) return
    if (result.error) {
      diagnose(result.error)
      return
    }
    const list = result.code
    feedback()
    editor.highlight()
    modal(
      '컴파일 성공',
      '<p class="description">Seed가 코드를 가상 머신 명령 ' +
        list.length +
        '개로 바꿨어요. 명령을 누르면 원래 코드의 해당 줄로 돌아가요.</p>' +
        '<div class="byteHead"><span>번호</span><span>코드</span><span>명령</span><span>값</span></div><div class="byteList">' +
        list
          .map(
            ({ op, line, args }, i) =>
              '<button data-line="' +
              line +
              '"><span>' +
              pad(i) +
              '</span><span>' +
              line +
              '행</span><b>' +
              esc(op) +
              '</b><code>' +
              esc(args.join(' ')) +
              '</code></button>',
          )
          .join('') +
        '</div><p class="caption">PUSH는 값을 올리고, CALL은 함수를 불러요. JUMP로 다른 번호에 갈 수 있고, HALT에서 실행을 마쳐요.</p>',
      'byte',
    )
    $('dialogBody').onclick = (e) => {
      const target = e.target instanceof Element ? e.target.closest('button[data-line]') : null
      if (target) {
        dialog.close()
        editor.focus(Number(target.getAttribute('data-line')))
      }
    }
  }
  $('compile').onclick = () => compileOnly().catch(() => toast('컴파일러를 열 수 없어요.'))
  return {
    editor,
    memory,
    line,
    stage,
    score,
    expand,
    showMap,
    feedback,
    clear,
    inspect,
    complete,
    diagnose,
    badges,
    switchTo,
    get current() {
      return current
    },
    get map() {
      return map
    },
    get coop() {
      return coop
    },
  }
}

import { practiceMemory } from './practice-memory.mjs'
import { execute, interrupt } from './execute.mjs'
import { $, activate, dialog, modal, esc, rich } from './dom.mjs'
import { icon } from './icons.mjs'
import { paintCode } from './editor.mjs'
import { commandHelp, featureLabels } from '../game/index.mjs'
import { duoCommandHelp } from '../game/duo.mjs'
import { lessons } from './lessons.mjs'
import { collection } from './solo.mjs'

export function guide({ bench, save, prefs, sound }) {
  const { data, write } = save,
    { settings } = data
  let page = 'commands'
  const drafts = new Map()
  let practice
  function closePractice() {
    practice?.close()
    practice = null
    interrupt('book')
  }
  dialog.addEventListener('close', closePractice)
  document.addEventListener('memory-example', () => manual('values', true))
  function manual(key = page, showMemory = false) {
    closePractice()
    page = key
    const entry = lessons.find((item) => item.id === key || item.tags.includes(key))
    const entries = [{ id: 'commands', title: '로봇 명령어' }, ...lessons]
    const selected = entry?.id || 'commands'
    const menu = entries
      .map(
        (item) =>
          '<button data-page="' +
          item.id +
          '" class="' +
          (item.id === selected ? 'active' : '') +
          '">' +
          esc(item.title) +
          '</button>',
      )
      .join('')
    const list = (items) =>
      items
        .map(
          (info) =>
            '<div class="definition"><code>' +
            info.example +
            '</code><p>' +
            esc(info.description) +
            '</p><button class="add" data-command="' +
            info.name +
            '" aria-label="' +
            info.name +
            ' 추가" title="코드에 넣기">' +
            icon('plus', 17) +
            '</button></div>',
        )
        .join('')
    const controls =
      '<h3>로봇 명령어</h3><p class="caption">모리가 바라보는 방향이 앞이에요. + 버튼으로 편집기에 명령을 넣을 수 있어요.</p>' +
      list(commandHelp) +
      '<h3 class="duoHeading">협동 월드 전용</h3>' +
      list(duoCommandHelp) +
      '<p class="caption">협동에서는 행동 하나가 한 박자예요. 센서로 상태를 확인할 때는 시간이 흐르지 않아요.</p>'
    const topic = entry
      ? '<h3>' +
        esc(entry.title) +
        '</h3><p class="description">' +
        rich(entry.body) +
        '</p>' +
        '<pre class="sample" id="reference">' +
        paintCode(drafts.get(entry.id) ?? entry.code) +
        '</pre>' +
        '<textarea class="sample" id="practice" maxlength="24000" spellcheck="false" autocorrect="off" autocapitalize="off" wrap="off" aria-label="문법 실험실 예제" hidden></textarea>' +
        '<div class="lab"><button class="plain small" id="example">' +
        icon('play', 15) +
        '예제 실행</button>' +
        '<button class="small" id="editSample">' +
        icon('code', 16) +
        '직접 수정</button>' +
        '<button class="small" id="sampleMemory" aria-pressed="false">' +
        icon('chip', 16) +
        '시각화</button>' +
        '<button class="small" id="restoreSample" hidden>' +
        icon('reset', 14) +
        '원본</button></div>' +
        '<div id="practiceMemory" hidden></div><pre class="demo" id="demo" role="status" hidden></pre><p class="caption">' +
        rich(entry.about) +
        '</p>'
      : controls
    modal(
      'Seed 문법 사전',
      '<div class="handbook"><div class="sections">' + menu + '</div><div class="topic">' + topic + '</div>',
      'book',
    )
    activate($('dialogBody'), '[data-page]', ({ page }) => manual(page))
    $('dialogBody').querySelector('.sections .active')?.scrollIntoView({ block: 'nearest', inline: 'center' })
    activate($('dialogBody'), '[data-command]', ({ command }) => {
      const info = commandHelp.find((x) => x.name === command)
      if ($('deck').hidden || bench.editor.input.readOnly || (!info && !bench.coop)) {
        const notice = $('dialogBody').querySelector('.topic .caption')
        notice.textContent =
          !info && !bench.coop
            ? '이 명령은 협동 월드에서 사용해요.'
            : '코드 편집기를 먼저 열고 실행을 멈춰 주세요.'
        notice.scrollIntoView({ block: 'nearest' })
        return
      }
      dialog.close()
      bench.editor.insert(
        command + '()',
        !['step', 'left', 'right', 'jump', 'wait', 'pulse'].includes(command),
      )
    })
    if (!entry) return
    const out = $('demo')
    const area = /** @type {HTMLTextAreaElement} */ ($('practice'))
    area.value = drafts.get(entry.id) ?? entry.code
    area.rows = Math.max(4, Math.min(10, area.value.split('\n').length + 1))
    const reset = $('restoreSample')
    reset.hidden = area.value === entry.code
    practice = practiceMemory(area, out, settings.speed)
    if (showMemory) practice.open()
    const runExample = async () => {
      if (practice?.active) {
        practice.step()
        return
      }
      const src = area.value
      out.hidden = true
      const message = await execute('practice', 0, src)
      if (!message || !out.isConnected || area.value !== src) return
      const { result, error } = message
      out.classList.toggle('error', !!error)
      out.textContent = error
        ? (error.line ? error.line + '행 ' + error.column + '열 · ' : '') + error.message
        : result.output.join('\n') || '실행을 마쳤어요. print()로 값도 확인해 보세요.'
      out.hidden = false
      out.scrollIntoView({ block: 'nearest' })
    }
    $('example').onclick = runExample
    $('editSample').onclick = () => {
      practice?.close()
      $('reference').hidden = true
      $('editSample').hidden = true
      area.hidden = false
      area.focus()
    }
    area.oninput = () => {
      drafts.set(entry.id, area.value)
      reset.hidden = area.value === entry.code
      out.hidden = true
    }
    area.onkeydown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        runExample()
      }
      if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault()
        area.setRangeText('  ', area.selectionStart, area.selectionEnd, 'end')
        area.dispatchEvent(new Event('input'))
      }
    }
    reset.onclick = () => {
      practice?.close()
      area.value = entry.code
      $('reference').innerHTML = paintCode(entry.code)
      drafts.delete(entry.id)
      out.hidden = reset.hidden = true
    }
  }
  function hints(n = 0) {
    if (!bench.coop && n > 0) {
      data.hints[bench.current.id] = Math.max(n, data.hints[bench.current.id] || 0)
      write()
    }
    const level = bench.current
    const count = Math.min(n, level.hints.length)
    const solution = n > level.hints.length
    const files = bench.coop ? level.solution : [level.solution]
    const board =
      '<details class="boardText"><summary>문자로 지도 읽기</summary><p>' +
      esc($('mapText').textContent) +
      '</p></details>'
    const criteria = level.requires?.length
      ? '<p class="caption">필수 문법 · ' +
        level.requires.map((k) => esc(featureLabels[k])).join(', ') +
        '</p>'
      : ''
    const maps =
      level.cases.length > 1
        ? '<p class="caption">같은 코드로 지도 ' +
          level.cases.length +
          '개를 모두 통과하세요. 시작할 때마다 위치와 변수는 처음 상태로 돌아가요.</p>'
        : ''
    const help =
      '<div class="lesson"><img src="/art/' +
      (bench.coop ? 'nari' : 'mori') +
      '.png" alt=""><div><h3>' +
      esc(level.concept) +
      '</h3><p>' +
      rich(level.lesson) +
      '</p></div></div>'
    const copy = level.hints
      .slice(0, count)
      .map((text, i) => '<div class="clue"><b>' + (i + 1) + '</b><p>' + rich(text) + '</p></div>')
      .join('')
    const advanced = files
      .map(
        (code, i) =>
          '<div class="demoTitle">' +
          (bench.coop ? ['모리', '나리'][i] : '풀이 예시') +
          '</div><pre class="sample">' +
          paintCode(code) +
          '</pre>',
      )
      .join('')
    modal(
      level.title + ' · 힌트',
      help +
        criteria +
        maps +
        board +
        copy +
        (solution ? advanced + '<p class="description">' + rich(level.explanation) + '</p>' : '') +
        '<div class="dialog-actions"><button id="returnEdit" class="plain">코드로 돌아가기</button>' +
        (solution
          ? ''
          : '<button class="primary" id="moreHints">' +
            icon('bulb', 18) +
            (count === 3 ? '예제 풀이 보기' : '힌트 ' + (count + 1) + ' 보기') +
            '</button>') +
        '</div>',
      'hints',
    )
    $('returnEdit').onclick = () => dialog.close()
    if (!solution)
      $('moreHints').onclick = () => {
        hints(n + 1)
        dialog.scrollTop = dialog.scrollHeight
      }
  }
  function settingsMenu() {
    const option = (key, title, desc) =>
      '<label class="setting"><span>' +
      title +
      '<small>' +
      desc +
      '</small></span><input type="checkbox" data-setting="' +
      key +
      '" ' +
      (settings[key] ? 'checked' : '') +
      '></label>'
    const hats = collection(data)
      .map(
        (item) =>
          '<button data-hat="' +
          item.name +
          '" class="hat ' +
          (item.name === data.hat ? 'active' : '') +
          '" ' +
          (item.earned ? '' : 'disabled') +
          '>' +
          esc(item.label) +
          (item.earned
            ? item.name === data.hat
              ? icon('check', 15)
              : ''
            : '<small>' + item.need + '개 완료</small>') +
          '</button>',
      )
      .join('')
    modal(
      '게임 설정',
      option('music', '배경 음악', '하늘섬 연주곡') +
        option('effects', '효과음', '이동과 별빛 수집 소리') +
        option('reduced', '동작 줄이기', '대기 동작과 카메라 전환을 줄여요.') +
        '<label class="setting">코드 글자 크기<select id="fontSize">' +
        [14, 16, 18, 20]
          .map(
            (n) =>
              '<option ' +
              (n === settings.font ? 'selected' : '') +
              ' value="' +
              n +
              '">' +
              n +
              ' px</option>',
          )
          .join('') +
        '</select></label>' +
        '<h3 class="sub">모리의 모자</h3><div class="gear">' +
        hats +
        '</div><p class="caption">혼자서 스테이지를 해결하고 모자를 모으세요. 모자는 싱글 플레이에 적용돼요.</p>' +
        '<h3 class="sub">조작법</h3><p class="caption">섬을 드래그해 회전하고 휠로 확대해요. 시각화를 켜고 한 단계를 누르면 한 줄씩 실행해요. 메모리 칸을 누르면 값의 이력을 볼 수 있어요. 점선은 읽은 칸, 초록색 테두리는 쓴 칸이에요. 편집기에서 ⌘ / Ctrl + Enter로 실행하고, Esc로 멈춰요. Tab은 들여쓰기, Esc 다음 Tab은 편집기에서 나가기예요.</p>' +
        '<div class="dialog-actions"><button class="primary" id="doneSettings">완료</button></div>',
      'settings',
    )
    for (const input of $('dialogBody').querySelectorAll('input'))
      input.onchange = () => {
        settings[input.dataset.setting] = input.checked
        if (input.checked && input.dataset.setting !== 'reduced') settings.muted = false
        write()
        prefs()
        sound.unlock()
        sound.fx('tap')
      }
    $('fontSize').onchange = (e) => {
      settings.font = Number(e.target['value'])
      write()
      prefs()
    }
    activate($('dialogBody'), '[data-hat]', ({ hat }) => {
      data.hat = hat
      write()
      prefs()
      settingsMenu()
    })
    $('doneSettings').onclick = () => dialog.close()
  }
  $('hint').onclick = $('mobileHint').onclick = () =>
    hints(bench.coop ? 1 : Math.min(3, data.hints[bench.current.id] || 1))
  $('manual').onclick = () => manual()
  $('settings').onclick = settingsMenu
  $('tasks').onclick = (e) => {
    const key =
      e.target instanceof Element ? e.target.closest('[data-learn]')?.getAttribute('data-learn') : null
    if (key) manual(key)
  }
  return { manual, hints, settingsMenu }
}

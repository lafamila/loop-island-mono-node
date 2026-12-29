import { $, esc } from './dom.mjs'
import { icon } from './icons.mjs'

const address = (slot) => '0x' + slot.toString(16).toUpperCase().padStart(2, '0')
const colors = new Map([
  ['Number', 'blue'],
  ['String', 'amber'],
  ['Bool', 'purple'],
  ['Array', 'green'],
])
const labelChange = (change) =>
  change.value === null
    ? '해제'
    : change.before === null
      ? '할당'
      : change.before === change.value && change.from === change.to && change.ref === change.beforeRef
        ? '유지'
        : '변경'

function tool(action, symbol, title) {
  return (
    '<button type="button" data-memory="' +
    action +
    '" title="' +
    title +
    '" aria-label="' +
    title +
    '">' +
    icon(symbol, 17) +
    '</button>'
  )
}

function cellMarkup(index, cell, change, read, selected, ambiguous) {
  const addr = address(index)
  if (!cell)
    return (
      '<div class="mem-slot free"><div class="mem-card"><small>' +
      addr +
      '</small><span>· · ·</span></div><b>빈 칸</b></div>'
    )
  const freed = cell.value === null
  const phase = change
    ? freed
      ? 'released'
      : change.before === null
        ? 'fresh'
        : 'updated'
    : read
      ? 'read'
      : 'stable'
  const old = change?.before
  const current = freed ? '비움' : cell.value
  const prev = change && old !== null && old !== current ? old : null
  const showPair = prev !== null && !change.path && prev.length + current.length <= 8
  const type = cell.type,
    ref = cell.ref != null ? ' · #' + cell.ref : ''
  const owner = cell.scope + (cell.depth > 1 ? ' · ' + cell.depth : '')
  const words = [
    addr,
    owner,
    cell.constant ? '상수' : '변수',
    cell.name,
    type + ref,
    prev !== null ? prev + ' → ' + current : current,
    change ? labelChange(change) : read ? '읽음' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const val = '<strong>' + esc(current) + '</strong>'
  return (
    '<button type="button" class="mem-slot ' +
    phase +
    ' ' +
    (colors.get(type) || 'rose') +
    '" data-slot="' +
    index +
    '" data-name="' +
    esc(cell.name) +
    '" data-value="' +
    esc(cell.value ?? '') +
    '" aria-pressed="' +
    selected +
    '" aria-label="' +
    esc(words) +
    '" title="' +
    esc(words) +
    '">' +
    '<span class="mem-card"><small><span>' +
    addr +
    '</span><em>' +
    esc(type + ref) +
    '</em></small>' +
    '<span class="mem-value' +
    (current.length > 5 || prev?.length > 4 ? ' compact' : '') +
    '">' +
    (showPair ? '<s>' + esc(prev) + '</s>' + icon('next', 14) : '') +
    val +
    '</span></span>' +
    '<b>' +
    (cell.constant ? icon('lock', 12) : '') +
    '<span>' +
    esc(cell.name) +
    '</span>' +
    (ambiguous ? '<small class="mem-owner">' + esc(owner) + '</small>' : '') +
    '</b></button>'
  )
}

function detail(event, last, output) {
  if (!event) return '한 단계로 시작하면 이곳에 값이 저장돼요.'
  if (event.error) return '오류가 난 줄에서 멈췄어요.'
  if (event.remaining !== undefined)
    return event.remaining ? '남은 반복 ' + event.remaining + '회' : '반복을 마쳤어요.'
  if (event.condition !== undefined) return '조건 결과 · ' + (event.condition ? '참 (true)' : '거짓 (false)')
  if (event.printed > (last?.printed ?? 0)) return '출력  ' + (output[event.printed - 1] ?? '')
  if (event.actionIndex > (last?.actionIndex ?? 0)) return '로봇이 명령을 실행했어요.'
  return '저장된 값은 그대로예요.'
}

// The campaign, co-op preview and handbook share the same slot and history view.
export function memoryView(root, controls) {
  root.classList.add('memory')
  root.innerHTML =
    '<header class="mem-head"><h2>' +
    icon('chip', 20) +
    '메모리 시각화</h2>' +
    '<span class="mem-count"></span><code class="mem-calc"></code><div class="mem-place"><span></span><b></b></div>' +
    (controls.expand ? tool('expand', 'full', '메모리 크게 보기') : '') +
    (controls.close ? tool('close', 'x', '메모리 닫기') : '') +
    '</header>' +
    '<div class="mem-grid" aria-label="Seed 메모리 칸"></div>' +
    '<div class="mem-history" aria-live="polite"></div>' +
    '<div class="mem-details" hidden></div>' +
    '<footer class="mem-foot">' +
    tool('first', 'reset', '첫 줄 실행 전으로') +
    tool('prev', 'prev', '이전 줄') +
    '<input class="mem-time" type="range" aria-label="실행 순서" min="0" step="1" max="0" value="0">' +
    '<span class="mem-index"></span>' +
    tool('next', 'skip', '다음 줄') +
    tool('play', 'play', '계속 실행') +
    '</footer>'
  const get = (selector) => root.querySelector(selector)
  const grid = get('.mem-grid'),
    path = get('.mem-history'),
    range = get('.mem-time'),
    ledger = get('.mem-details')
  const buttons = Object.fromEntries(
    Array.from(
      root.querySelectorAll('[data-memory]'),
      /** @param {HTMLButtonElement} b */ (b) => [b.dataset.memory, b],
    ),
  )
  let tape = null,
    pinned = null,
    activity = '',
    shown = null,
    output = [],
    note = ''
  function limits() {
    const active = !!tape?.length,
      at = tape?.position ?? 0,
      end = tape?.length ?? 0
    const locked = activity === 'locked' || activity === 'loading'
    const running = activity === 'playing'
    range.disabled = locked || !active
    range.max = end
    range.value = at
    range.style.setProperty('--played', (end ? (at * 100) / end : 0) + '%')
    range.setAttribute('aria-valuetext', at ? at + '번째 실행, ' + tape.event.line + '행' : '실행 전')
    get('.mem-index').textContent = (tape?.limited ? '최대 ' : '') + at + ' / ' + end
    buttons.first.disabled = buttons.prev.disabled = locked || !at
    buttons.next.disabled =
      locked ||
      running ||
      activity === 'limited' ||
      activity === 'busy' ||
      (active && at === end && activity !== 'step')
    buttons.play.disabled = locked || activity === 'busy'
    const hint =
      activity === 'limited'
        ? '전체 결과 보기'
        : running
          ? '일시 정지'
          : active && end === at && activity !== 'step'
            ? '다시 실행'
            : '계속 실행'
    buttons.play.title = hint
    buttons.play.setAttribute('aria-label', hint)
    buttons.play.innerHTML = icon(running ? 'pause' : 'play', 15) + '<span>' + hint + '</span>'
    buttons.next.innerHTML = icon('skip', 15) + '<span>한 단계</span>'
    root.dataset.mode = activity
  }
  function history(cell, change, read) {
    path.classList.toggle('pinned', pinned !== null)
    const event = tape?.event
    path.removeAttribute('title')
    if (note || (tape?.limited && tape.ended)) {
      path.textContent = note || '기록 한도에 도달했어요. 이 지점까지의 변화만 볼 수 있어요.'
      return
    }
    const prior = tape?.events[tape.position - 2]
    if (
      !pinned &&
      (!cell || event?.error || event?.condition !== undefined || event?.printed > (prior?.printed ?? 0))
    ) {
      path.textContent = detail(event, prior, output)
      if (!pinned && event?.calculation && event?.condition !== undefined) path.title = event.calculation
      if (controls.demo && !tape?.writes.size) {
        const example = document.createElement('button')
        example.type = 'button'
        example.className = 'mem-demo'
        example.textContent = '변수 예제'
        example.onclick = controls.demo
        path.append(example)
      }
      return
    }
    if (change?.path && !pinned) {
      const sub = change.name + change.path
      const before = change.from ?? '빈 칸',
        after = change.to ?? '제거'
      path.innerHTML =
        '<span class="mem-action">' +
        labelChange(change) +
        '</span><b>' +
        esc(sub) +
        '</b><span class="mem-trail"><code>' +
        esc(before) +
        '</code>' +
        icon('next', 14) +
        '<code>' +
        esc(after) +
        '</code></span>'
      return
    }
    const status = change ? labelChange(change) : read ? '읽음' : '기록'
    const records = tape.history(cell.id)
    const items = records
      .slice(-32)
      .map((w) => {
        const text = w.value ?? '해제'
        const title = w.line + '행 · ' + text
        return (
          '<button type="button" data-time="' +
          w.position +
          '" title="' +
          esc(title) +
          '" aria-label="' +
          esc(title) +
          '"' +
          (activity === 'locked' ? ' disabled' : '') +
          '>' +
          esc(text) +
          '</button>'
        )
      })
      .join(icon('next', 14))
    path.innerHTML =
      '<span class="mem-action">' +
      status +
      '</span><b>' +
      esc(cell.name) +
      '</b>' +
      (pinned === null ? '' : '<span class="mem-scope">' + esc(cell.scope) + '</span>') +
      '<span class="mem-trail">' +
      items +
      '</span>' +
      (pinned !== null ? tool('unpin', 'x', '선택 해제') : '')
    const trail = path.querySelector('.mem-trail')
    trail.scrollLeft = trail.scrollWidth
  }
  function showDetails() {
    const wide = root.classList.contains('wide')
    ledger.hidden = !wide
    if (!wide) return
    const changes =
      tape?.events
        .slice(0, tape.position)
        .flatMap((e) => e.changes)
        .filter((c) => pinned === null || pinned.id === c.id) ?? []
    const description = pinned ? '선택한 변수의 변경 이력' : '메모리 변경 이력'
    ledger.innerHTML =
      '<h3>' +
      description +
      '</h3>' +
      (changes.length
        ? changes
            .slice(-100)
            .reverse()
            .map((w) => {
              const before = w.path ? w.from : w.before,
                after = w.path ? w.to : w.value
              return (
                '<button type="button" data-time="' +
                w.position +
                '" ' +
                (activity === 'locked' ? 'disabled' : '') +
                '>' +
                '<small>' +
                w.line +
                '행</small><span><b>' +
                esc(w.name + (w.path ?? '')) +
                '</b> <em>' +
                address(w.slot) +
                ' · ' +
                esc(w.scope) +
                (w.depth ? ' · 깊이 ' + w.depth : '') +
                '</em></span>' +
                '<code>' +
                (before === null ? '' : esc(before) + ' → ') +
                esc(after ?? '해제') +
                '</code></button>'
              )
            })
            .join('')
        : '<p>한 단계씩 실행하면 각 칸에 저장한 값이 여기에 표시돼요.</p>') +
      (changes.length > 100
        ? '<p>최근 100건을 표시했어요. 이전 기록은 실행 순서를 되돌려 확인하세요.</p>'
        : '')
    ledger.scrollTop = 0
  }
  function paint() {
    const event = tape?.event,
      live = tape?.live ?? new Map()
    const changes = new Map()
    for (const write of event?.changes ?? []) {
      const first = changes.get(write.slot)
      changes.set(write.slot, first?.id === write.id ? { ...write, before: first.before } : write)
    }
    const read = new Set(event?.reads ?? [])
    const cells = new Map(live)
    for (const [slot, w] of changes) if (!cells.has(slot)) cells.set(slot, w)
    if (pinned !== null && cells.get(pinned.slot)?.id !== pinned.id) pinned = null
    const last = event?.changes.at(-1)
    const focus = pinned?.slot ?? last?.slot ?? event?.reads?.at(-1)
    const wide = root.classList.contains('wide')
    const calc = get('.mem-calc')
    calc.textContent = event?.calculation ?? ''
    calc.title = event?.calculation ? '이번 줄의 마지막 연산 · ' + event.calculation : ''
    get('.mem-place span').textContent = event?.scope || ''
    get('.mem-place b').textContent = event ? event.line + '행' : '실행 전'
    root.dataset.position = String(tape?.position ?? 0)
    root.dataset.line = String(event?.line ?? 0)
    const columns = Number(getComputedStyle(root).getPropertyValue('--slots')) || 5
    const count = Math.max(columns, ...Array.from(cells.keys(), (n) => n + 1))
    const total = wide ? Math.ceil(count / columns) * columns : count
    root.classList.toggle('many-cells', !wide && total > columns)
    get('.mem-count').textContent = live.size + '칸 사용' + (!wide && total > columns ? ' · 좌우 이동' : '')
    const focused = cells.get(focus)
    const oldScroll = grid.scrollLeft
    const oldTop = grid.scrollTop
    const nodes = []
    const names = new Map()
    for (const c of cells.values()) names.set(c.name, (names.get(c.name) || 0) + 1)
    // Avoid rendering a page of empty controls for every update. Reuse the
    // untouched cells so only the slots touched this line animate.
    for (let i = 0; i < total; i++) {
      const ch = changes.get(i)
      const cell = cells.get(i)
      const html = cellMarkup(i, cell, ch, read.has(i), pinned?.slot === i, names.get(cell?.name) > 1)
      const old = grid.children[i]
      if (!old) nodes.push(html)
      else if (old.__html !== html) {
        const hadFocus = old === document.activeElement
        old.outerHTML = html
        grid.children[i].__html = html
        if (hadFocus) grid.children[i].focus({ preventScroll: true })
      }
    }
    while (grid.children.length > total) grid.lastElementChild.remove()
    const pos = grid.children.length
    if (nodes.length) {
      grid.insertAdjacentHTML('beforeend', nodes.join(''))
      nodes.forEach((html, i) => {
        grid.children[pos + i].__html = html
      })
    }
    grid.scrollTop = oldTop
    grid.scrollLeft = oldScroll
    if (focused && focus !== shown) {
      const node = grid.children[focus]
      const r = node.getBoundingClientRect(),
        g = grid.getBoundingClientRect()
      if (r.right > g.right) grid.scrollLeft += r.right - g.right + 2
      if (r.left < g.left) grid.scrollLeft -= g.left - r.left + 2
      if (r.bottom > g.bottom) grid.scrollTop += r.bottom - g.bottom + 1
      if (r.top < g.top) grid.scrollTop -= g.top - r.top + 1
    }
    shown = focus
    history(focused, changes.get(focus), read.has(focus))
    showDetails()
    limits()
  }
  range.oninput = () => controls.seek(Number(range.value))
  root.onclick = (e) => {
    const el = e.target.closest('button')
    if (!el || el.disabled) return
    const { slot, time, memory } = el.dataset
    if (slot !== undefined) {
      const cell = tape?.live.get(+slot) ?? tape?.event?.changes.findLast((w) => w.slot === +slot)
      if (!cell) return
      pinned = pinned?.id === cell.id ? null : { id: cell.id, slot: +slot }
      paint()
    } else if (time !== undefined) {
      if (activity !== 'locked') controls.seek(+time)
    } else if (memory === 'unpin') {
      pinned = null
      paint()
    } else if (memory === 'first') controls.seek(0)
    else if (memory === 'prev') controls.seek(tape.position - 1)
    else if (memory === 'expand') {
      const wide = root.classList.toggle('wide')
      buttons.expand.title = wide ? '메모리 작게 보기' : '메모리 크게 보기'
      buttons.expand.setAttribute('aria-label', buttons.expand.title)
      controls.expand(wide)
      paint()
    } else controls[memory]?.()
  }
  const observer = new ResizeObserver(() => {
    if (root.offsetWidth) paint()
  })
  observer.observe(root)
  paint()
  return {
    draw(next, lines = [], message = '') {
      if (next !== tape) {
        tape = next
        pinned = null
        shown = null
        grid.scrollLeft = grid.scrollTop = 0
      }
      output = lines
      note = message
      if (root.offsetWidth) paint()
    },
    mode(value) {
      activity = value
      limits()
    },
    close() {
      observer.disconnect()
    },
  }
}

export function memoryDock() {
  const root = $('memoryPanel'),
    toggle = $('memoryToggle')
  let owner,
    enabled = false,
    explicit = null,
    tape = null,
    lines = [],
    note = ''
  const view = memoryView(root, {
    close: () => open(false),
    expand: (wide) => document.body.classList.toggle('bigMemory', wide),
    seek: (n) => owner?.seek(n),
    next: () => owner?.step(),
    play: () => owner?.play(),
    demo: () => document.dispatchEvent(new Event('memory-example')),
  })
  function open(value, manual = true) {
    if (value && document.body.classList.contains('wideEditor')) $('expand').click()
    if (manual) explicit = value
    enabled = value
    root.hidden = !value
    document.body.classList.toggle('withMemory', value)
    document.body.classList.toggle('bigMemory', value && root.classList.contains('wide'))
    toggle.setAttribute('aria-pressed', String(value))
    toggle.title = value ? '메모리 닫기' : '메모리 시각화'
    if (value) view.draw(tape, lines, note)
    if (manual) owner?.toggle?.(value)
  }
  toggle.onclick = () => open(!enabled)
  return {
    bind(controller) {
      owner = controller
      tape = null
      lines = []
      note = ''
      if (!controller || explicit !== true) open(false, false)
      else open(true, false)
      view.draw(null)
    },
    auto() {
      if (explicit === null) open(true, false)
    },
    show(next, output = [], message = '') {
      tape = next
      lines = output
      note = message
      view.draw(next, output, message)
    },
    mode: (value) => view.mode(value),
    seek(position) {
      owner?.seek(position)
    },
    get open() {
      return enabled
    },
    get tape() {
      return tape
    },
    toggle: open,
  }
}

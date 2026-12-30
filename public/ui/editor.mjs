import { $, esc, toast } from './dom.mjs'

const words = new Set(
  'let const if else while repeat for continue break fn return class constructor extends this super new true false'.split(
    ' ',
  ),
)
const types = new Set('String Number Bool Array Any'.split(' '))
const token =
  /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|[\p{L}_][\p{L}\p{M}\p{N}_]*|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}()[\]]/gu
export function paintCode(source) {
  const fragments = []
  let from = 0
  for (const m of source.matchAll(token)) {
    if (m.index > from) fragments.push(esc(source.slice(from, m.index)))
    const v = m[0],
      end = m.index + v.length
    let type = ''
    if (v[0] === '/') type = 'comment'
    else if (v[0] === '"' || v[0] === "'") type = 'text'
    else if (words.has(v)) type = 'key'
    else if (types.has(v)) type = 'type'
    else if (/[0-9]/.test(v[0])) type = 'num'
    else if ('{}[]()'.includes(v)) type = 'punc'
    else if (/^\s*\(/.test(source.slice(end, end + 24))) type = 'name'
    fragments.push(type ? '<span class="c-' + type + '">' + esc(v) + '</span>' : esc(v))
    from = end
  }
  return fragments.join('') + esc(source.slice(from))
}

export function createEditor(changed, selection) {
  const input = /** @type {HTMLTextAreaElement} */ ($('source'))
  const numbers = $('lineNumbers'),
    paint = $('paint'),
    glow = $('lineGlow'),
    peer = $('peerMark'),
    self = $('selfMark')
  const back = [],
    forward = []
  let model = '',
    row = 0,
    mark = '',
    focusLine = 1,
    escaped = false,
    savedStart = 0,
    savedEnd = 0
  let remoteCursor = null,
    lastInput = 0,
    lastType = ''
  const lineHeight = () => parseFloat(getComputedStyle(input).lineHeight)
  const topPad = () => parseFloat(getComputedStyle(input).paddingTop)
  function where(at = input.selectionStart) {
    const prefix = input.value.slice(0, at)
    return { line: prefix.split('\n').length, column: at - prefix.lastIndexOf('\n') }
  }
  function locate(line, column = 1) {
    const lines = input.value.split('\n')
    const index = Math.min(Math.max(line - 1, 0), lines.length - 1)
    let at = 0
    for (let i = 0; i < index; i++) at += lines[i].length + 1
    return at + Math.min(Math.max(0, column - 1), lines[index].length)
  }
  const measure = document.createElement('canvas').getContext('2d')
  function width(text) {
    const computed = getComputedStyle(input)
    measure.font = computed.fontWeight + ' ' + computed.fontSize + ' ' + computed.fontFamily
    if (!text.includes('\t')) return measure.measureText(text).width
    const tab = measure.measureText('  ').width
    return text.split('\t').reduce((n, part, i) =>
      (i ? (Math.floor(n / tab) + 1) * tab : 0) + measure.measureText(part).width, 0)
  }
  function caretPosition(at) {
    const prefix = model.slice(0, at)
    return {
      x: width(prefix.slice(prefix.lastIndexOf('\n') + 1)) - input.scrollLeft,
      y: topPad() + lineHeight() * (where(at).line - 1) - input.scrollTop,
    }
  }
  function place(el, x, y) {
    el.style.left = (x > 0 ? x - 1 : x) + 'px'
    el.style.top = y + 'px'
  }
  function showCarets() {
    const editing = document.body.dataset.mode === 'duo' && !input.readOnly
    self.hidden = !editing
    peer.hidden = !editing || !remoteCursor
    if (!editing) return
    const at = input.selectionDirection === 'backward' ? savedStart : savedEnd
    const own = caretPosition(at)
    place(self, own.x, own.y)
    if (!remoteCursor) return
    const { x, y } = caretPosition(remoteCursor.end)
    // Two halves of the same insertion point keep the following glyph readable.
    peer.classList.toggle('shared', at === remoteCursor.end)
    peer.hidden = x < -1 || x > input.clientWidth || y + lineHeight() < 0 || y >= input.clientHeight
    place(peer, x, y)
    peer.classList.toggle('flip', x > input.clientWidth - 100)
    peer.classList.toggle('below', y < 7)
  }
  function sync() {
    paint.style.transform = 'translate(' + -input.scrollLeft + 'px,' + -input.scrollTop + 'px)'
    numbers.style.transform = 'translateY(' + -input.scrollTop + 'px)'
    glow.style.top = topPad() + lineHeight() * (focusLine - 1) - input.scrollTop + 'px'
    showCarets()
  }
  function scrollToLine(line) {
    const h = lineHeight(),
      top = h * (line - 1)
    if (top < input.scrollTop || top + h + topPad() * 2 > input.clientHeight + input.scrollTop) {
      input.scrollTop = Math.max(0, top - input.clientHeight * 0.36)
    }
    sync()
  }
  function refreshLines(force = false) {
    const pos = where()
    $('cursor').textContent = row
      ? (mark === 'error' ? '오류 ' : '실행 ') + row + '행'
      : pos.line + '행 ' + pos.column + '열'
    focusLine = row || pos.line
    glow.hidden = !row && document.activeElement !== input
    glow.className = mark
    if (force || Number(numbers.dataset.focus) !== focusLine) {
      const count = model.split('\n').length
      numbers.innerHTML = Array.from({ length: count }, (_, i) =>
        i + 1 === focusLine ? '<b class="' + (row ? 'hot' : '') + '">' + (i + 1) + '</b>' : i + 1,
      ).join('\n')
      numbers.dataset.focus = String(focusLine)
    }
    sync()
  }
  function cursorChanged() {
    savedStart = input.selectionStart
    savedEnd = input.selectionEnd
    refreshLines()
    if (document.activeElement === input) selection(savedStart, savedEnd)
  }
  function controls() {
    for (const [id, empty] of [
      ['undo', !back.length],
      ['redo', !forward.length],
      ['reset', false],
    ]) {
      const control = /** @type {HTMLButtonElement} */ ($(id))
      control.disabled = !!empty || input.readOnly
    }
  }
  function render() {
    $('codebox').classList.toggle('begin', model === '// 한 번에 한 칸씩 걸어요\nstep()\nstep()')
    paint.innerHTML = paintCode(model) + '\n'
    refreshLines(true)
    controls()
  }
  function update(value, start, end = start) {
    model = value
    if (input.value !== value) input.value = value
    input.setSelectionRange(start, end)
    savedStart = input.selectionStart
    savedEnd = input.selectionEnd
    row = 0
    mark = ''
    render()
  }
  function snapshot() {
    return { value: model, start: savedStart, end: savedEnd }
  }
  function apply(next, start, end = start, kind = '') {
    if (input.readOnly) return
    if (next.length > input.maxLength) {
      update(model, savedStart, savedEnd)
      toast('코드는 ' + input.maxLength.toLocaleString('ko-KR') + '자까지 입력할 수 있어요.')
      return
    }
    if (next === model) return
    const now = performance.now()
    if (!kind || kind !== lastType || now - lastInput > 550 || Math.abs(start - savedEnd) > 2) {
      back.push(snapshot())
      if (back.length > 90) back.shift()
    }
    lastType = kind
    lastInput = now
    forward.length = 0
    update(next, start, end)
    changed(model, savedStart, savedEnd)
  }
  function replace(start, end, text, caret = start + text.length) {
    apply(model.slice(0, start) + text + model.slice(end), caret)
    scrollToLine(where(caret).line)
  }
  function history(undo) {
    if (input.readOnly) return
    const next = (undo ? back : forward).pop()
    if (!next) return
    ;(undo ? forward : back).push(snapshot())
    lastType = ''
    update(next.value, next.start, next.end)
    changed(model, savedStart, savedEnd)
    scrollToLine(where().line)
  }
  input.addEventListener('scroll', sync)
  // Some touch browsers reset an unfocused textarea to offset 0 in the
  // selectionchange following a file-tab click. Keep the rebased bookmark.
  function keepSelection() {
    if (document.activeElement !== input && document.body.dataset.mode === 'duo' &&
      (input.selectionStart !== savedStart || input.selectionEnd !== savedEnd)) {
      input.setSelectionRange(savedStart, savedEnd)
    }
  }
  input.addEventListener('selectionchange', keepSelection)
  document.addEventListener('selectionchange', () => {
    if (document.activeElement === input) cursorChanged()
    else keepSelection()
  })
  input.addEventListener('focus', cursorChanged)
  input.addEventListener('blur', () => refreshLines())
  input.addEventListener('input', (event) => {
    const type = /** @type {InputEvent} */ (event).inputType
    apply(input.value, input.selectionStart, input.selectionEnd, type)
  })
  input.addEventListener('keydown', (e) => {
    if (e.isComposing || input.readOnly) return
    const { selectionStart: a, selectionEnd: b } = input
    if (e.key === 'Escape') {
      escaped = true
      return
    }
    if (e.key === 'Tab' && escaped) {
      escaped = false
      return
    }
    escaped = false
    const cmd = e.metaKey || e.ctrlKey
    if (cmd && ['z', 'y'].includes(e.key.toLowerCase())) {
      e.preventDefault()
      history(!e.shiftKey && e.key.toLowerCase() === 'z')
    } else if (e.key === 'Tab') {
      e.preventDefault()
      if (a === b && !e.shiftKey) {
        replace(a, b, '  ')
        return
      }
      const start = model.lastIndexOf('\n', a - 1) + 1
      const block = model.slice(start, b).split('\n')
      const updated = block
        .map((l, i) =>
          i && i === block.length - 1 && !l ? '' : e.shiftKey ? l.replace(/^ {1,2}/, '') : '  ' + l,
        )
        .join('\n')
      apply(
        model.slice(0, start) + updated + model.slice(b),
        a === b ? start + updated.length : start,
        start + updated.length,
      )
    } else if (e.key === 'Enter' && !cmd) {
      e.preventDefault()
      const before = model.slice(0, a).split('\n').pop()
      const pad = before.match(/^\s*/)[0]
      const braces = before.trimEnd().endsWith('{')
      const chunk = '\n' + pad + (braces ? '  ' : '')
      replace(a, b, chunk + (braces && model[b] === '}' ? '\n' + pad : ''), a + chunk.length)
    } else if (cmd && e.key === '/') {
      e.preventDefault()
      const start = model.lastIndexOf('\n', a - 1) + 1,
        stop = model.indexOf('\n', b)
      const end = stop < 0 ? model.length : stop
      const lines = model.slice(start, end).split('\n')
      const off = lines.every((l) => /^\s*\/\//.test(l))
      const repl = lines.map((l) => (off ? l.replace(/^(\s*)\/\/ ?/, '$1') : '// ' + l)).join('\n')
      apply(model.slice(0, start) + repl + model.slice(end), start, start + repl.length)
    }
  })
  $('undo').onclick = () => history(true)
  $('redo').onclick = () => history(false)
  new ResizeObserver(() => {
    refreshLines()
    if (row) scrollToLine(row)
  }).observe(input)

  return {
    input,
    get value() {
      return model
    },
    bookmark() {
      return {
        ...snapshot(),
        undo: back.slice(),
        redo: forward.slice(),
        left: input.scrollLeft,
        top: input.scrollTop,
      }
    },
    load(value, max = 24000, prior = null) {
      back.length = forward.length = 0
      lastType = ''
      remoteCursor = null
      input.maxLength = max
      if (prior && prior.value === value) {
        back.push(...prior.undo)
        forward.push(...prior.redo)
        update(value, prior.start, prior.end)
        input.scrollLeft = prior.left
        input.scrollTop = prior.top
      } else {
        // Long co-op starters open on the first page. Keep both published
        // cursors on that page instead of pointing past the bottom edge.
        const firstPage = Math.max(1, Math.floor((input.clientHeight - 2 * topPad()) / lineHeight()))
        const longFile = document.body.dataset.mode === 'duo' && value.split('\n').length > firstPage
        update(value, longFile ? 0 : value.length)
        input.scrollLeft = input.scrollTop = 0
      }
      sync()
    },
    remote(value, caret) {
      if (value === model) return
      const start = caret?.start ?? savedStart,
        end = caret?.end ?? savedEnd
      back.length = forward.length = 0
      lastType = ''
      update(value, start, end)
    },
    peer(cursor, name, pink) {
      remoteCursor = cursor
      peer.dataset.name = name || ''
      peer.classList.toggle('pink', pink)
      self.classList.toggle('pink', !pink)
      showCarets()
    },
    reveal(at) {
      scrollToLine(where(at).line)
      const { x } = caretPosition(at)
      if (x < 0 || x > input.clientWidth - 12) input.scrollLeft += x - input.clientWidth * 0.45
      sync()
    },
    insert(text, inline = false) {
      if (input.readOnly) return
      let a = input.selectionStart,
        b = input.selectionEnd
      const before = model.slice(0, a).split('\n').pop()
      const inExpression =
        inline &&
        (!before.trim() || /[([,!<>=+&|*/%?:-]\s*$/.test(before) || /^\s*(return|print)\s+$/.test(before))
      if (a === b && !inExpression) {
        const end = model.indexOf('\n', a)
        if (end >= 0) b = a = end
        else b = a = model.length
        const line = model.slice(0, a).split('\n').pop()
        if (line.trim()) text = '\n' + line.match(/^\s*/)[0] + text
      }
      replace(a, b, text)
      if (!matchMedia('(pointer:coarse)').matches) input.focus({ preventScroll: true })
    },
    replace(value) {
      apply(value, value.length)
      input.scrollTop = input.scrollLeft = 0
    },
    focus(line = 1, column = 1) {
      input.focus({ preventScroll: true })
      const i = locate(line, column)
      input.setSelectionRange(i, i)
      scrollToLine(line)
      input.scrollLeft = Math.max(
        0,
        width(model.slice(model.lastIndexOf('\n', i - 1) + 1, i)) - input.clientWidth * 0.55,
      )
    },
    highlight(line = 0, style = 'running') {
      row = line
      mark = row ? style : ''
      refreshLines(true)
      if (row) scrollToLine(row)
    },
    lock(value) {
      if (input.readOnly === value) return
      input.readOnly = value
      controls()
      showCarets()
    },
    font(size) {
      $('codebox').style.setProperty('--font', size + 'px')
      sync()
    },
  }
}

import { accountControl } from './ui/account.mjs'
import { addIcons, icon } from './ui/icons.mjs'
import { $, dialog, toast, activate } from './ui/dom.mjs'
import { createWorld } from './scene/world.mjs'
import { openSave } from './ui/save.mjs'
import { createSound } from './ui/sound.mjs'
import { workbench } from './ui/workbench.mjs'
import { solo } from './ui/solo.mjs'

async function boot() {
  addIcons()
  const [save, world] = await Promise.all([openSave(), createWorld($('world'))])
  const { settings } = save.data
  const sound = createSound(settings)
  let one, duo
  const bench = workbench(
    (text, a, b) => (duo?.active ? duo.edit(text, a, b) : one.change(text)),
    (a, b) => duo?.active && duo.cursor(a, b),
    world,
  )
  const { editor } = bench
  function prefs() {
    world.reduce(settings.reduced)
    world.hat(save.data.hat)
    editor.font(settings.font)
    const audio = $('audio')
    audio.innerHTML = icon(settings.muted ? 'mute' : 'sound')
    audio.title = settings.muted ? '소리 켜기' : '소리 끄기'
    audio.setAttribute('aria-label', audio.title)
    audio.setAttribute('aria-pressed', String(!settings.muted))
    sound.sync()
  }
  const game = { world, bench, sound, save, prefs }
  one = solo(game)
  prefs()
  one.load(save.data.current)
  accountControl(
    save,
    one,
    () => !!duo?.active,
    () => duo?.disconnect(),
  )
  $('load').hidden = true
  activate(document, '[data-camera]', ({ camera }) => world.control(camera))
  $('audio').onclick = () => {
    settings.muted = !settings.muted
    save.write()
    prefs()
    sound.unlock()
    sound.fx('tap')
  }
  $('stages').onclick = () => (duo?.active ? duo.missions() : one.mapMenu())
  $('run').onclick = () => {
    bench.expand(false)
    if (duo?.active) duo.ready()
    else one.start()
  }
  $('stop').onclick = () => (duo?.active ? duo.stop() : one.stop())
  $('step').onclick = () => {
    bench.expand(false)
    if (duo?.active) duo.test()
    else one.start(true)
  }
  $('reset').onclick = () => (duo?.active ? duo.reset() : one.reset())
  document.addEventListener('keydown', (e) => {
    if (e.isComposing || dialog.open) return
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      if (!$('deck').hidden) $('run').click()
    }
    if (e.key === 'Escape') {
      if (document.body.classList.contains('wideEditor')) bench.expand(false)
      else if (!$('stop').hidden) $('stop').click()
    }
  })
  editor.input.addEventListener('focus', () => {
    if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('editing')
  })
  editor.input.addEventListener('blur', () => document.body.classList.remove('editing'))
  const { guide } = await import('./ui/guide.mjs')
  guide(game)
  const { cooperative } = await import('./ui/cooperative.mjs')
  duo = cooperative({ ...game, one })
  $('together').onclick = () => duo.enter()
  await duo.restore()
  document.body.dataset.ready = 'true'
}

boot().catch((error) => {
  console.error(error)
  const message = '게임을 여는 중 문제가 생겼어요. 새로고침해서 다시 시도해 주세요.'
  if (!$('load').hidden) $('load').textContent = message
  else toast(message)
})

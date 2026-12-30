import assert from 'node:assert/strict'
import { levels } from '../public/game/index.mjs'
import { missions } from '../public/game/duo.mjs'
import { lessons } from '../public/ui/lessons.mjs'
import {
  launch,
  localGame,
  openPage,
  loaded,
  typeSource,
  run,
  goStage,
  shot,
  noOverflow,
} from './browser-kit.mjs'

const all = process.argv.includes('--all')
const coopOnly = process.argv.includes('--coop')
const soloOnly = process.argv.includes('--solo')
const softOnly = process.argv.includes('--software')
const errors = []

async function single(browser, base) {
  const p = await openPage(browser, base, 1440, 900, errors, false)
  await shot(p, 'home')
  await noOverflow(p)
  await p.click('#compile')
  await p.waitForSelector('.byteList button')
  assert.match(await p.innerText('.byteList'), /CALL/)
  await shot(p, 'compile')
  await p.click('#close')
  await p.click('#step')
  await p.waitForFunction(
    () => document.getElementById('got').textContent === '1' && !document.getElementById('step').disabled,
  )
  assert.ok(await p.isVisible('#lineGlow.running'))
  await shot(p, 'step')
  await run(p)
  await p.waitForSelector('#feedback:visible')
  assert.equal(await p.innerText('#got'), '2')
  assert.match(await p.innerText('#feedback'), /남았/)
  await p.click('[data-insert="step"]')
  await p.click('[data-insert="step"]')
  await p.click('#undo')
  assert.equal((await p.inputValue('#source')).split('step()').length, 4)
  await p.click('#redo')
  assert.equal((await p.inputValue('#source')).split('step()').length, 5)
  await run(p)
  await p.waitForSelector('#run.running')
  await run(p)
  await p.waitForFunction(() => document.getElementById('run').textContent.includes('계속'))
  await run(p)
  await p.waitForSelector('#nextStage')
  await shot(p, 'success')
  await p.click('#nextStage')
  assert.match(await p.innerText('#title'), /바람/)
  await typeSource(p, 'let n = 1\nstep(')
  await run(p)
  await p.waitForSelector('#feedback.error button')
  assert.match(await p.innerText('#feedback'), /2행/)
  await shot(p, 'compile-error')
  await p.click('#feedback button')
  assert.ok(await p.evaluate(() => document.activeElement.id === 'source'))
  await p.click('#reset')
  await p.click('#accept')
  assert.equal(await p.inputValue('#source'), levels[1].starter)
  await p.click('#hint')
  await p.click('.boardText summary')
  assert.match(await p.innerText('.boardText p'), /모리 1행 1열/)
  await p.click('.boardText summary')
  for (let i = 0; i < 3; i++) await p.click('#moreHints')
  assert.equal(await p.innerText('.sample'), levels[1].solution)
  await shot(p, 'hints')
  await p.click('#returnEdit')
  await p.click('#manual')
  await shot(p, 'manual')
  for (const lesson of lessons) {
    await p.click('[data-page="' + lesson.id + '"]')
    await p.click('#example')
    await p.waitForSelector('#demo:visible')
    assert.ok((await p.innerText('#demo')).length > 0, lesson.title)
  }
  const mainCode = await p.inputValue('#source')
  await p.click('#editSample')
  await p.fill('#practice', 'const x = 2\nprint(x * 7)')
  await p.click('#example')
  await p.waitForSelector('#demo:visible')
  assert.equal(await p.innerText('#demo'), '14')
  await shot(p, 'sandbox')
  await p.fill('#practice', 'const n=1\nn=2')
  await p.click('#example')
  await p.waitForSelector('#demo.error:visible')
  assert.match(await p.innerText('#demo'), /2행/)
  await p.click('#restoreSample')
  await p.click('#close')
  assert.equal(await p.inputValue('#source'), mainCode)
  await p.click('#settings')
  await p.check('[data-setting="reduced"]')
  await p.selectOption('#fontSize', '18')
  await p.click('#doneSettings')
  await p.click('#stages')
  await shot(p, 'selection')
  await p.click('#close')
  await goStage(p, 9)
  await typeSource(p, 'if () { step() }')
  await p.locator('#source').evaluate((el) => el.setSelectionRange(4, 4))
  await p.click('[data-insert="canJump"]')
  assert.equal(await p.inputValue('#source'), 'if (canJump()) { step() }')
  await p.waitForSelector('[data-insert="jump"]')
  await goStage(p, 1)
  await typeSource(p, 'let 거리=1\nprint("출발")\nstep()\n거리=2\nprint("중간")\nstep()')
  await p.click('[data-tab=log]')
  await p.click('#step')
  await p.waitForFunction(() => !document.getElementById('step').disabled)
  assert.equal(await p.innerText('#got'), '0')
  assert.doesNotMatch(await p.innerText('#log'), /출발/)
  assert.equal(await p.getAttribute('#memoryPanel', 'data-line'), '1')
  await p.click('#step')
  assert.match(await p.innerText('#log'), /출발/)
  assert.doesNotMatch(await p.innerText('#log'), /중간/)
  assert.equal(await p.innerText('#got'), '0')
  await run(p)
  await p.waitForSelector('#feedback:visible')
  assert.match(await p.innerText('#log'), /출발[\s\S]*앞으로[\s\S]*중간[\s\S]*앞으로/)
  await p.click('[data-frame="1"]')
  assert.equal(await p.innerText('#got'), '1')
  await p.click('[data-tab=watch]')
  assert.match(await p.innerText('#watch'), /거리\s*1/)
  await p.click('[data-tab=log]')
  await p.click('[data-frame="0"]')
  assert.equal(await p.innerText('#got'), '0')
  await shot(p, 'rewind')
  await goStage(p, 7)
  await run(p)
  await p.waitForSelector('#feedback.error')
  assert.ok(await p.isVisible('[data-map="1"].active'))
  await shot(p, 'map-error')
  await p.click('[data-map="0"]')
  await typeSource(p, levels[6].solution)
  await p.reload()
  await loaded(p)
  assert.equal(await p.inputValue('#source'), levels[6].solution)
  await p.click('[data-camera="right"]')
  await p.click('[data-camera="top"]')
  await p.click('[data-camera="in"]')
  await p.click('[data-camera="home"]')
  if (all) {
    await p.click('#speed')
    await p.click('#speed')
    assert.equal(await p.innerText('#speed'), '4×')
  }
  const work = all ? levels : [levels[6], levels[17], levels[23]]
  for (const level of work) {
    await goStage(p, level.id)
    await typeSource(p, level.solution)
    if ([7, 13, 18, 22, 24].includes(level.id)) await shot(p, 'stage-' + level.id)
    await run(p)
    await p.waitForSelector('#again', { timeout: 65000 })
    await p.click('#close')
    const progress = await p.evaluate(() => JSON.parse(localStorage.getItem('loopisland.v1')))
    assert.equal(progress.badges[level.id], 3, level.title)
  }
  console.log(
    'Single-player verified through ' +
      work.length +
      ' solution runs, actual editing, actions, guides and save/restore.',
  )
  await p.close()
}

async function small(browser, base, soft) {
  const p = await openPage(browser, base, 390, 844, errors, true, soft ? 'software' : 'webgl2')
  await shot(p, soft ? 'fallback' : 'phone')
  await noOverflow(p)
  await p.tap('[data-insert="step"]')
  await p.tap('[data-insert="step"]')
  await p.tap('#run')
  await p.waitForSelector('#nextStage')
  await p.tap('#nextStage')
  await p.tap('#mobileHint')
  await p.tap('#returnEdit')
  await p.tap('#expand')
  assert.ok((await p.locator('#codebox').boundingBox()).height > 300)
  await p.tap('#expand')
  await p.tap('#shortGoal')
  assert.ok(await p.isHidden('#goal'))
  await p.tap('#shortGoal')
  await goStage(p, 24)
  await shot(p, soft ? 'fallback-night' : 'phone-night')
  for (const [w, h] of [
    [320, 640],
    [412, 915],
    [768, 1024],
    [844, 390],
    [1024, 768],
    [1280, 720],
  ]) {
    await p.setViewportSize({ width: w, height: h })
    await p.waitForFunction(
      ([w, h]) => {
        const deck = document.getElementById('deck').getBoundingClientRect()
        return (
          innerWidth === w &&
          innerHeight === h &&
          deck.x >= -0.25 &&
          (w <= 820 && h > w ? deck.width === w : deck.width < w)
        )
      },
      [w, h],
    )
    await p.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    await noOverflow(p)
    const bar = await p.locator('#run').boundingBox()
    assert.ok(bar.y + bar.height <= h + 1, 'run control below ' + w + '×' + h)
    if (!soft) await shot(p, 'night-' + w)
  }
  console.log((soft ? 'Software' : 'WebGL') + ' touch play, mobile layouts and rotating viewports passed.')
  await p.close()
}

async function pair(browser, base) {
  const a = await openPage(browser, base, 1366, 820, errors)
  await a.click('#together')
  await shot(a, 'join')
  await a.fill('#nickname', '기린')
  await a.click('#createRoom')
  await a.waitForSelector('#hub:not([hidden])')
  const code = (await a.innerText('#invite')).trim()
  assert.match(code, /^[A-Z2-9]{6}$/)
  const b = await openPage(browser, base + '/#world=' + code, 390, 844, errors)
  await b.waitForSelector('#roomCode')
  assert.ok(await b.isHidden('#createRoom'))
  await b.tap('#close')
  await b.evaluate(() => {
    location.hash = ''
  })
  await b.evaluate((invite) => {
    location.hash = 'world=' + invite
  }, code)
  await b.waitForSelector('#roomCode:visible')
  assert.equal(await b.inputValue('#roomCode'), code)
  await b.fill('#nickname', '오리')
  await b.click('#joinRoom')
  await a.waitForFunction(() => document.getElementById('partners').textContent.includes('오리'))
  await b.waitForSelector('#partners .pink .online')
  if (process.env.SHOT_DIR) await a.waitForSelector('#toast', { state: 'hidden' })
  await shot(a, 'lobby')
  await shot(b, 'lobby-mobile')
  const before = await b.locator('#visitor0').getAttribute('style')
  await a.keyboard.down('ArrowRight')
  await a.waitForTimeout(390)
  await a.keyboard.up('ArrowRight')
  await b.waitForFunction((s) => document.getElementById('visitor0').getAttribute('style') !== s, before)
  await b.tap('[data-emote="1"]')
  await a.waitForFunction(() => document.getElementById('toast').textContent.includes('고마워'))
  await a.click('#chatTab')
  await a.fill('#chatInput', '같이 해 보자 <b>안녕</b>')
  await a.press('#chatInput', 'Enter')
  await b.tap('#chatTab')
  await b.waitForFunction(() => document.getElementById('messages').textContent.includes('<b>안녕</b>'))
  await a.click('#missionsTab')
  await a.click('[data-pick="1"]')
  await b.waitForSelector('#partner1.active')
  assert.equal(await a.inputValue('#source'), missions[0].starter[0])
  assert.equal(await b.inputValue('#source'), missions[0].starter[1])
  await shot(a, 'together')
  await shot(b, 'together-mobile')
  await b.tap('#partner0')
  await Promise.all([a.locator('#source').press('Control+End'), b.locator('#source').press('Control+End')])
  await Promise.all([a.keyboard.insertText('\n// green'), b.keyboard.insertText('\n// pink')])
  for (const p of [a, b])
    await p.waitForFunction(() => {
      const text = document.getElementById('source').value
      return text.includes('// green') && text.includes('// pink')
    })
  assert.equal(await b.inputValue('#source'), await a.inputValue('#source'))
  await a.locator('#source').press('Home')
  await b.waitForSelector('#peerMark:visible')
  await b.tap('#partner1')
  await b.reload()
  await loaded(b)
  await b.waitForSelector('#partner1.active')
  await b.tap('[data-insert="step"]')
  await b.tap('#run')
  await a.waitForFunction(() => document.getElementById('run').textContent.includes('함께 실행'))
  await typeSource(a, missions[0].solution[0])
  await b.waitForFunction(() => document.getElementById('run').textContent.includes('준비하기'))
  await a.click('#step')
  await a.waitForFunction(() => document.getElementById('feedback').textContent.includes('미리 보기 성공'))
  await typeSource(b, 'print("나리 확인")\nstep()\nmissing()')
  await a.waitForFunction(() => document.getElementById('feedback').hidden)
  await a.click('#step')
  await a.waitForSelector('#feedback.error')
  assert.ok(await a.locator('#partner1').evaluate((el) => el.classList.contains('active')))
  await a.click('#partner0')
  assert.match(await a.innerText('#feedback'), /나리/)
  await a.click('#partner1')
  await a.click('[data-tab=log]')
  assert.match(await a.innerText('#log'), /나리 확인/)
  await a.click('#partner0')
  await a.click('[data-tab=keys]')
  await typeSource(b, missions[0].solution[1])
  await a.waitForFunction(() => document.getElementById('feedback').hidden)
  const work = all ? missions : [missions[0], missions.at(-1)]
  for (const m of work) {
    if (m.id !== 1) {
      await a.click('#stages')
      await a.click('[data-pick="' + m.id + '"]')
    }
    for (const p of [a, b])
      await p.waitForFunction((id) => document.getElementById('title').textContent === id, m.title)
    await Promise.all([typeSource(a, m.solution[0]), typeSource(b, m.solution[1])])
    await Promise.all(
      [a, b].map((p) =>
        p.waitForFunction(() => document.getElementById('save').textContent === '함께 편집 중'),
      ),
    )
    await run(a)
    await b.waitForFunction(() => document.getElementById('run').textContent === '함께 실행')
    await run(b)
    await Promise.all([a.waitForSelector('#nextDuo'), b.waitForSelector('#nextDuo')])
    if (m.id === 1) await shot(a, 'team-win')
    await a.click('#close')
    await b.click('#close')
    console.log('Both players completed co-op mission', m.id)
  }
  await a.click('#home')
  await b.waitForSelector('#invite')
  await b.tap('#leaveRoom')
  await b.tap('#accept')
  await b.waitForSelector('body:not(.room) #run')
  await a.waitForFunction(() => document.getElementById('partners').textContent.includes('기다리는 중'))
  await a.click('#leaveRoom')
  await a.click('#accept')
  await a.waitForSelector('body:not(.room) #run')
  await a.close()
  await b.close()
}

await localGame(async (base) => {
  const browser = await launch(softOnly)
  try {
    if (softOnly) await small(browser, base, true)
    else {
      if (!coopOnly) {
        await single(browser, base)
        await small(browser, base, false)
      }
      if (!soloOnly) await pair(browser, base)
    }
    assert.deepEqual(errors, [])
  } catch (error) {
    for (const [i, p] of browser
      .contexts()
      .flatMap((c) => c.pages())
      .entries()) {
      console.log(
        'Last page',
        i,
        (
          await p
            .locator('body')
            .innerText({ timeout: 2500 })
            .catch(() => '')
        ).slice(-660),
      )
      await shot(p, 'failure-' + i).catch(() => {})
    }
    throw error
  } finally {
    await browser.close()
  }
})

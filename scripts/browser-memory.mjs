import assert from 'node:assert/strict'
import { launch, localGame, openPage, typeSource, shot, goStage, noOverflow } from './browser-kit.mjs'
import { levels } from '../public/game/index.mjs'

const errors = []
const source = `const 목표: Number = 4
let 거리 = 1
let 이름 = "모리"
let 준비 = true
거리 = 거리 + 1
print(거리)
while (거리 < 목표) {
  step()
  거리++
}`
const cell = (name) => '#memoryPanel [data-name="' + name + '"]'
const value = (p, name) => p.getAttribute(cell(name), 'data-value')
const tick = async (p, n, line) => {
  await p.click('#step')
  await p.waitForFunction(
    ([n, line]) => {
      const mem = document.getElementById('memoryPanel')
      return (
        mem.dataset.position === String(n) &&
        mem.dataset.line === String(line) &&
        !document.getElementById('step').disabled
      )
    },
    [n, line],
  )
  assert.equal(await p.locator('#lineNumbers .hot').innerText(), String(line))
}

await localGame(async (base) => {
  const browser = await launch()
  try {
    const p = await openPage(browser, base, 1440, 900, errors)
    await typeSource(p, source)
    await p.click('#memoryToggle')
    await p.waitForSelector('#memoryPanel:visible')
    await shot(p, 'before')
    await p.click('#memoryPanel .mem-demo')
    await p.waitForSelector('#practiceMemory[data-mode="edit"]')
    await p.click('#example')
    assert.equal(await p.getAttribute('#practiceMemory', 'data-position'), '1')
    await p.click('#close')
    assert.equal(await p.inputValue('#source'), source)
    for (let i = 1; i <= 4; i++) {
      await tick(p, i, i)
      assert.equal(await p.locator('#memoryPanel [data-name]').count(), i)
      assert.equal(await p.innerText('#got'), '0')
    }
    assert.equal(await value(p, '거리'), '1')
    await tick(p, 5, 5)
    assert.equal(await value(p, '거리'), '2')
    assert.equal(await p.innerText(cell('거리') + ' s'), '1')
    assert.equal(await p.innerText(cell('거리') + ' b'), '거리')
    assert.equal(await p.innerText('#memoryPanel .mem-calc'), '1 + 1 → 2')
    await shot(p, 'update')
    await tick(p, 6, 6)
    await tick(p, 7, 7)
    await shot(p, 'condition')
    await tick(p, 8, 8)
    assert.equal(await p.innerText('#got'), '1')
    await tick(p, 9, 9)
    assert.equal(await value(p, '거리'), '3')
    await tick(p, 10, 7)
    await p.click('#memoryPanel [data-memory="prev"]')
    await p.waitForSelector('#memoryPanel[data-position="9"]')
    assert.equal(await value(p, '거리'), '3')
    await p.click('#memoryPanel [data-memory="prev"]')
    assert.equal(await value(p, '거리'), '2')
    await p.click('#run')
    await p.waitForSelector('#feedback:visible')
    assert.equal(await value(p, '거리'), '4')
    assert.equal(await p.innerText('#got'), '2')
    await shot(p, 'ended')
    await p.click(cell('거리'))
    await shot(p, 'history')
    await p.click('#memoryPanel [data-memory="first"]')
    assert.equal(await p.locator('#memoryPanel [data-name]').count(), 0)
    await p.click('#stop')
    await typeSource(p, 'let a = [1, 2]\nlet b = a\nb[1] = 4\npush(a, 3)')
    for (let i = 1; i <= 3; i++) await tick(p, i, i)
    assert.match(await p.innerText('#memoryPanel .mem-history'), /b\[1\]/)
    await shot(p, 'array')
    assert.equal(await value(p, 'a'), '[1, 4]')
    await tick(p, 4, 4)
    assert.equal(await value(p, 'b'), '[1, 4, 3]')
    await typeSource(p, source)
    await tick(p, 1, 1)
    await tick(p, 2, 2)
    await tick(p, 3, 3)
    await tick(p, 4, 4)
    await tick(p, 5, 5)
    for (const [w, h] of [
      [1280, 720],
      [1024, 768],
      [390, 844],
      [320, 640],
      [768, 1024],
      [844, 390],
    ]) {
      await p.setViewportSize({ width: w, height: h })
      await p.waitForFunction(
        ([w, h]) => {
          const d = document.getElementById('deck').getBoundingClientRect()
          return innerWidth === w && innerHeight === h && d.left >= 0 && (h > w ? d.width === w : d.width < w)
        },
        [w, h],
      )
      await p.waitForTimeout(360)
      await noOverflow(p)
      await shot(p, 'step-' + w)
    }
    await p.setViewportSize({ width: 1440, height: 900 })
    await p.waitForTimeout(280)
    await p.click('#memoryPanel [data-memory="expand"]')
    await p.waitForSelector('#memoryPanel.wide')
    await shot(p, 'wide')
    await p.click('#memoryPanel [data-memory="expand"]')
    await p.click('#stop')
    await typeSource(p, 'let total = 1\ntotal += 1\ntotal += 1\ntotal += 1\ntotal += 1\nprint(total)')
    await tick(p, 1, 1)
    await p.click('#run')
    await p.waitForSelector('#memoryPanel[data-position="2"]')
    await p.click('#run')
    const paused = await p.getAttribute('#memoryPanel', 'data-position')
    await p.waitForTimeout(935)
    assert.equal(await p.getAttribute('#memoryPanel', 'data-position'), paused)
    const position = Number(paused)
    await tick(p, position + 1, position + 1)
    await p.evaluate(() => {
      window.changes = []
      const panel = document.getElementById('memoryPanel')
      window.events = new MutationObserver(() => {
        const value = panel.querySelector('[data-name="total"]')?.dataset.value
        if (window.changes.at(-1)?.[0] !== panel.dataset.line)
          window.changes.push([panel.dataset.line, value])
      })
      window.events.observe(panel, { attributes: true, attributeFilter: ['data-position'] })
    })
    await p.click('#run')
    await p.waitForSelector('#memoryPanel[data-position="6"]')
    await p.waitForSelector('#feedback:visible')
    const updates = await p.evaluate(() => {
      window.events.disconnect()
      return window.changes
    })
    assert.deepEqual(
      updates,
      Array.from({ length: 5 - position }, (_, i) => [
        String(position + 2 + i),
        String(Math.min(5, position + 2 + i)),
      ]),
    )
    assert.equal(await value(p, 'total'), '5')
    await typeSource(p, 'let n = 1\nstep() print("회전 전") right()\nn=2')
    await p.click('[data-tab=log]')
    await tick(p, 1, 1)
    await tick(p, 2, 2)
    assert.match(await p.innerText('#log'), /앞으로[\s\S]*회전 전[\s\S]*우회전/)
    await typeSource(p, 'let n = 1\nif (false) {\n  n=99\n}\nn=2\nn="오류"\nn=3')
    for (const [n, row] of [
      [1, 1],
      [2, 2],
      [3, 5],
      [4, 6],
    ])
      await tick(p, n, row)
    assert.match(await p.innerText('#feedback'), /6행/)
    assert.equal(await value(p, 'n'), '2')
    await p.click('[data-tab="watch"]')
    assert.match(await p.innerText('#watch'), /n\s*2/)
    await shot(p, 'error')
    await typeSource(p, 'let n=1\nif(true){\n  let n=5\n  n++\n}\nprint(n)\nlet k=6')
    for (const [n, l] of [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
    ])
      await tick(p, n, l)
    assert.equal(await p.locator(cell('n')).count(), 2)
    assert.deepEqual(await p.locator(cell('n')).evaluateAll((nodes) => nodes.map((el) => el.dataset.value)), [
      '1',
      '6',
    ])
    await tick(p, 5, 6)
    assert.equal(await p.getAttribute('#memoryPanel .released', 'data-name'), 'n')
    await shot(p, 'scope')
    await tick(p, 6, 7)
    assert.equal(await p.getAttribute(cell('k'), 'data-slot'), '1')
    await p.click(cell('k'))
    assert.deepEqual(await p.locator('#memoryPanel .mem-trail button').allTextContents(), ['6'])
    await typeSource(
      p,
      'fn bump(n) {\n  let up = n + 1\n  return up\n}\nlet n = 4\nlet y = bump(n)\nprint(y)',
    )
    for (const [i, row] of [
      [1, 5],
      [2, 6],
      [3, 1],
      [4, 2],
    ])
      await tick(p, i, row)
    assert.equal(await value(p, 'up'), '5')
    assert.equal(await p.locator(cell('n')).count(), 2)
    assert.deepEqual(await p.locator(cell('n') + ' .mem-owner').allTextContents(), ['전역', 'bump'])
    assert.ok(
      await p
        .locator(cell('n') + ' .mem-owner')
        .evaluateAll((nodes) => nodes.every((el) => el.scrollWidth <= el.clientWidth)),
    )
    await shot(p, 'call')
    await tick(p, 5, 3)
    await tick(p, 6, 6)
    assert.equal(await value(p, 'y'), '5')
    assert.equal(await p.getAttribute(cell('y'), 'data-slot'), '1')
    await p.click('#memoryPanel [data-memory="prev"]')
    assert.equal(await value(p, 'up'), '5')
    await typeSource(p, 'let q=9\nstep() step()\nq+=2')
    await tick(p, 1, 1)
    await tick(p, 2, 2)
    assert.equal(await p.innerText('#got'), '2')
    await tick(p, 3, 3)
    assert.equal(await value(p, 'q'), '11')
    await p.click('[data-tab=log]')
    await p.click('[data-frame="2"]')
    assert.equal(await p.getAttribute('#memoryPanel', 'data-position'), '2')
    assert.equal(await value(p, 'q'), '9')
    await tick(p, 3, 3)
    assert.equal(await value(p, 'q'), '11')
    await typeSource(p, 'let n = 0\nstep()\nn++\nstep()\nprint(n)\nn++')
    for (let i = 1; i <= 6; i++) await tick(p, i, i)
    await p.click('[data-frame="1"]')
    assert.doesNotMatch(await p.innerText('#log'), /›/)
    await tick(p, 3, 3)
    assert.equal(await value(p, 'n'), '1')
    assert.equal(await p.innerText('#got'), '1')
    await typeSource(p, 'let x=0\nrepeat (3000) { x++ }\nrepeat (4) { step() }')
    await tick(p, 1, 1)
    await p.locator('#memoryPanel input[type=range]').evaluate((slider) => {
      slider.value = Number(slider.max) - 1
      slider.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await p.click('#step')
    await p.waitForSelector('#memoryPanel[data-mode="limited"]')
    assert.equal(await p.innerText('#got'), '0')
    assert.match(await p.innerText('#feedback'), /한도/)
    await p.click('#run')
    await p.waitForSelector('#feedback .returnResult')
    assert.equal(await p.innerText('#got'), '3')
    await typeSource(p, 'let x = 1\nlet y = 2\nx = x + y')
    await tick(p, 1, 1)
    await p.click('#run')
    await p.waitForSelector('#memoryPanel[data-position="2"]')
    await p.click('#stop')
    await p.waitForTimeout(740)
    assert.equal(await p.getAttribute('#memoryPanel', 'data-position'), '0')
    assert.equal(await p.locator('#memoryPanel [data-name]').count(), 0)
    await typeSource(p, 'let i=1\ni++\nprint(i)')
    await p.click('#manual')
    await p.click('[data-page="values"]')
    await p.click('#sampleMemory')
    await p.waitForSelector('#practiceMemory[data-mode="edit"]')
    await p.click('#example')
    assert.equal(await p.getAttribute('#practiceMemory', 'data-position'), '1')
    await p.click('#practiceMemory [data-memory="next"]')
    await p.click('#practiceMemory [data-memory="next"]')
    await shot(p, 'practice')
    await p.click('#practiceMemory [data-memory="play"]')
    await p.waitForFunction(() => document.querySelector('#demo').textContent.includes('모리'))
    await p.click('#close')
    assert.equal(await p.inputValue('#source'), 'let i=1\ni++\nprint(i)')
    await goStage(p, 5)
    await typeSource(p, levels[4].solution)
    await tick(p, 1, 1)
    await p.click('#run')
    await p.waitForSelector('#feedback .returnResult')
    assert.equal(await p.innerText('#got'), await p.innerText('#total'))
    await p.click('#feedback .returnResult')
    await p.waitForSelector('#nextStage')
    await p.click('#close')
    await p.click('#together')
    await p.fill('#nickname', '햇살')
    await p.click('#createRoom')
    await p.waitForSelector('#invite')
    const code = (await p.innerText('#invite')).trim()
    const friend = await openPage(browser, base + '/#world=' + code, 412, 915, errors)
    await friend.fill('#nickname', '달빛')
    await friend.click('#joinRoom')
    await p.waitForSelector('#partners .pink .online')
    await p.click('[data-pick="1"]')
    await p.waitForSelector('#partner0.active')
    await typeSource(p, 'let n=1\nn++\nstep()\nstep()\nstep()')
    await p.click('#partner1')
    await typeSource(p, 'let n=30\nn+=1\nstep()\nstep()\nstep()')
    await p.click('#partner0')
    await tick(p, 1, 1)
    await tick(p, 2, 2)
    assert.equal(await value(p, 'n'), '2')
    await tick(p, 3, 3)
    await shot(p, 'coop')
    assert.equal(await friend.innerText('#got'), '0')
    await p.click('#partner1')
    await tick(p, 1, 1)
    assert.equal(await value(p, 'n'), '30')
    await p.click('#partner0')
    assert.equal(await value(p, 'n'), '2')
    await p.click('#memoryPanel [data-memory="play"]')
    await p.waitForSelector('#memoryPanel[data-position="5"]')
    assert.match(await p.innerText('#feedback'), /미리 보기/)
    await p.click('#memoryPanel [data-memory="prev"]')
    await p.click('#partner1')
    assert.equal(await value(p, 'n'), '30')
    await p.click('#partner0')
    assert.equal(await p.getAttribute('#memoryPanel', 'data-position'), '4')
    await friend.waitForFunction(() => document.getElementById('source').value.includes('n=30'))
    await typeSource(friend, 'let n=77\nn++\nstep()\nstep()\nstep()')
    await p.waitForSelector('#memoryPanel[data-position="0"]')
    assert.equal(await p.locator('#memoryPanel [data-name]').count(), 0)
    await p.click('#run')
    await friend.waitForFunction(() => document.getElementById('run').textContent.includes('함께 실행'))
    await friend.click('#run')
    await Promise.all([p.waitForSelector('#nextDuo'), friend.waitForSelector('#nextDuo')])
    await p.click('#close')
    await friend.click('#close')
    assert.equal(await value(p, 'n'), '2')
    await p.click('#memoryPanel [data-memory="prev"]')
    await p.click('#partner1')
    await p.click('#partner0')
    assert.equal(await p.getAttribute('#memoryPanel', 'data-position'), '4')
    await tick(p, 5, 5)
    await tick(p, 1, 1)
    await p.click('#home')
    await p.waitForSelector('#invite')
    assert.ok(await p.isHidden('#memoryPanel'))
    await friend.waitForSelector('#leaveRoom')
    await friend.click('#leaveRoom')
    await friend.click('#accept')
    await friend.waitForSelector('body:not(.room)')
    await friend.close()
    await p.click('#leaveRoom')
    await p.click('#accept')
    await p.waitForSelector('body:not(.room) #run')
    console.log('Seed line-by-line memory verified in single player, practice, and co-op preview.')
    assert.deepEqual(errors, [])
  } catch (e) {
    for (const p of browser.contexts().flatMap((c) => c.pages())) {
      console.log((await p.innerText('body')).slice(-1050))
      await shot(p, 'failure')
    }
    throw e
  } finally {
    await browser.close()
  }
})

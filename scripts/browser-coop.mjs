// Two independent players, then a fresh profile in the same room and a new pairing.
import assert from 'node:assert/strict'
import { missions } from '../public/game/duo-missions.mjs'
import { launch, loaded, localGame, noOverflow, openPage, run, shot, typeSource } from './browser-kit.mjs'

const soft = process.argv.includes('--software')
const errors = []

async function create(p, name) {
  await p.click('#together')
  await p.fill('#nickname', name)
  await p.click('#createRoom')
  return (await p.innerText('#invite')).trim()
}

async function join(p, code, name) {
  await p.click('#together')
  await p.fill('#nickname', name)
  await p.fill('#roomCode', code)
  await p.click('#joinRoom')
  await p.waitForSelector('#partners .pink .online')
}

async function leave(p) {
  await p.click('#leaveRoom')
  await p.click('#accept')
  await p.waitForSelector('body:not(.room)')
}

async function send(p, message) {
  await p.fill('#chatInput', message)
  await p.press('#chatInput', 'Enter')
  await p.waitForFunction(() => document.querySelector('#chatInput').value === '')
}

async function caret(p, at) {
  await p.locator('#source').evaluate((el, i) => {
    el.focus()
    el.setSelectionRange(i, i)
  }, at)
}

async function checkCarets(p, own, remote, together = false) {
  await p.waitForFunction(({ own, remote, together }) => {
    const a = document.querySelector('#selfMark')
    const b = document.querySelector('#peerMark')
    const source = document.querySelector('#source')
    const top = el => parseFloat(el.style.top)
    const line = el => Math.round((top(el) - parseFloat(getComputedStyle(source).paddingTop)) /
      parseFloat(getComputedStyle(source).lineHeight)) + 1
    return !a.hidden && !b.hidden && line(a) === own && line(b) === remote &&
      b.classList.contains('shared') === together &&
      getComputedStyle(a).backgroundColor !== getComputedStyle(b).backgroundColor
  }, { own, remote, together })
}

async function checkEditing(a, b) {
  await b.click('#partner0')
  const code = '// 첫 줄\n// 둘째 줄\nstep()'
  await typeSource(a, code)
  await b.waitForFunction(value => document.querySelector('#source').value === value, code)
  const same = code.indexOf('\n')
  await Promise.all([caret(a, same), caret(b, same)])
  for (const page of [a, b]) await checkCarets(page, 1, 1, true)
  await shot(b, 'same-position')
  await Promise.all([a.keyboard.insertText('A'), b.keyboard.insertText('B')])
  for (const [p, letter] of [[a, 'A'], [b, 'B']]) {
    await p.waitForFunction(c => {
      const input = document.querySelector('#source')
      return /AB|BA/.test(input.value) && input.selectionStart === input.value.indexOf(c) + 1 &&
        !document.querySelector('#peerMark').classList.contains('shared')
    }, letter)
  }
  assert.equal(await a.inputValue('#source'), await b.inputValue('#source'))
  const updated = await a.inputValue('#source')
  await Promise.all([caret(a, updated.indexOf('\n')), caret(b, updated.lastIndexOf('\n'))])
  await Promise.all([a.keyboard.type(' apple', { delay: 55 }), b.keyboard.type(' berry', { delay: 55 })])
  for (const [p, word] of [[a, 'apple'], [b, 'berry']]) {
    await p.waitForFunction(label => {
      const input = document.querySelector('#source')
      return input.value.includes('apple\n') && input.value.includes('berry\n') &&
        input.selectionStart === input.value.indexOf(label) + label.length
    }, word)
  }
  await checkCarets(a, 1, 2)
  await checkCarets(b, 2, 1)
  await shot(a, 'cursors')
  await shot(b, 'cursors-mobile')
  // Commit one syllable with a change from the other player in between two
  // actual Chromium composition events. The IME is still editing the old DOM.
  const ime = await a.context().newCDPSession(a)
  await ime.send('Input.imeSetComposition', { text: 'ㄱ', selectionStart: 1, selectionEnd: 1 })
  await b.waitForFunction(() => document.querySelector('#source').value.includes('appleㄱ'))
  await b.keyboard.insertText('!')
  await b.waitForFunction(() => document.querySelector('#save').textContent === '함께 편집 중')
  await ime.send('Input.imeSetComposition', { text: '가', selectionStart: 1, selectionEnd: 1 })
  await a.keyboard.insertText('가')
  await ime.detach()
  for (const p of [a, b]) await p.waitForFunction(() => {
    const text = document.querySelector('#source').value
    return text.includes('apple가\n') && text.includes('berry!\n')
  })
  assert.equal(await a.inputValue('#source'), await b.inputValue('#source'))
  await b.click('#partner1')
  await a.waitForSelector('#peerMark[hidden]', { state: 'attached' })
  await a.waitForFunction(() => document.querySelector('#peerLocation').textContent.includes('나리'))
  // Editing the inactive file must move its saved cursor, not reset it.
  await caret(a, 0)
  await a.keyboard.insertText('// 새 줄\n')
  await b.waitForFunction(() => document.querySelector('#peerLocation').textContent.includes('모리 2행'))
  await b.click('#partner0')
  await b.waitForFunction(() => {
    const el = document.querySelector('#source')
    return el.value.slice(0, el.selectionStart).endsWith('berry!')
  })
  await b.focus('#source')
  await b.keyboard.insertText('?')
  await a.waitForFunction(() => document.querySelector('#source').value.includes('berry!?\n'))
  await b.click('#partner1')
  await a.waitForFunction(() => document.querySelector('#peerLocation').textContent.includes('나리'))
  await a.click('#peerLocation')
  await a.waitForSelector('#partner1.active')
  await a.waitForSelector('#peerMark:visible')
  await a.click('#partner0')
  console.log('Both cursors and insertion points survived overlapping and simultaneous typing.')
}

await localGame(async base => {
  const browser = await launch(soft)
  const page = (w, h, reduced = true) => openPage(browser, base, w, h, errors, reduced, soft ? 'software' : 'webgl2')
  try {
    const a = await page(1366, 820, false)
    const b = await page(390, 844)
    const code = await create(a, '민트')
    await join(b, code, '라라')
    await a.waitForSelector('#partners .pink .online')
    await a.waitForSelector('#visitor1[style]')
    const before = await a.getAttribute('#visitor1', 'style')
    await b.keyboard.down('ArrowRight')
    try {
      await a.waitForFunction(position => document.getElementById('visitor1').getAttribute('style') !== position, before)
    } finally {
      await b.keyboard.up('ArrowRight')
    }
    await b.tap('[data-emote="1"]')
    await a.waitForFunction(() => document.getElementById('toast').textContent.includes('고마워'))
    await a.click('#chatTab')
    await send(a, '왼쪽 길을 맡을게')
    await b.waitForSelector('#chatTab.unread')
    await a.waitForTimeout(400)
    await send(a, '같이 출발할까?')
    await b.waitForFunction(() => document.title.startsWith('(2) '))
    assert.equal(await b.innerText('#chatTab .unreadCount'), '2')
    assert.equal(await a.locator('#chatTab.unread').count(), 0)
    await b.reload()
    await loaded(b)
    await b.waitForSelector('#chatTab.unread')
    await shot(b, 'new-chat')
    await a.click('#missionsTab')
    await a.click('#hub [data-pick="1"]')
    await b.waitForSelector('#say.unread')
    await b.click('#memoryToggle')
    await b.click('#fileChat.unread')
    assert.match(await b.innerText('#messages'), /왼쪽 길/)
    assert.equal(await b.locator('.openChat.unread').count(), 0)
    assert.ok(!(await b.title()).startsWith('('))
    await b.click('#close')
    await b.click('#memoryToggle')
    await a.click('#say')
    await send(a, '모리 파일에서 같이 고쳐 보자')
    await a.click('#close')
    await b.waitForSelector('#say.unread')
    await b.waitForSelector('#toast', { state: 'hidden' })
    await shot(b, 'mission-chat')
    await b.click('#say')
    await send(b, '좋아!')
    await a.waitForSelector('#say.unread')
    await a.click('#say')
    await send(a, '준비 완료!')
    await b.waitForFunction(() => document.querySelector('#messages').textContent.includes('준비 완료!'))
    assert.equal(await b.locator('.openChat.unread').count(), 0)
    await a.click('#close')
    await b.click('#close')
    console.log('Chat receipts survived reload and mission changes and cleared only on reading.')

    await checkEditing(a, b)
    await Promise.all([typeSource(a, missions[0].solution[0]), typeSource(b, missions[0].solution[1])])
    await Promise.all([a, b].map(p => p.waitForFunction(() =>
      document.getElementById('save').textContent === '함께 편집 중')))
    await run(a)
    await b.waitForFunction(() => document.getElementById('run').textContent === '함께 실행')
    await run(b)
    for (const p of [a, b]) await p.waitForSelector('#nextDuo')
    await a.click('#backIsland')
    for (const p of [a, b]) {
      await p.waitForSelector('#hub [data-pick="1"].cleared')
      assert.match(await p.innerText('#missionsTab'), /내 기록 1\/20/)
    }
    await leave(b)
    await a.waitForFunction(() => document.querySelector('#peerNotice').textContent.includes('나갔어요'))
    await b.close()
    const c = await page(320, 640)
    await join(c, code, '다른친구')
    await a.waitForSelector('#partners .pink .online')
    assert.equal(await c.locator('#hub .cleared').count(), 0)
    assert.match(await c.innerText('#hub [data-pick="1"]'), /이 방 완료/)
    await leave(c)
    await leave(a)
    const fresh = await create(c, '새 친구')
    await a.reload()
    await loaded(a)
    await join(a, fresh, '민트')
    assert.equal(await c.locator('#hub .cleared').count(), 0)
    await a.waitForSelector('#hub [data-pick="1"].cleared')
    await a.click('#stages')
    await a.waitForSelector('dialog [data-pick="1"].cleared')
    await a.click('#close')
    await c.click('#chatTab')
    await send(c, '심화 미션에 도전해 보자!')
    await a.waitForSelector('#chatTab.unread')
    await a.waitForSelector('#toast', { state: 'hidden' })
    await shot(a, 'personal-clears')
    // Model a stale tab saving another clear while keeping its own solo draft.
    const secondTab = await a.context().newPage()
    await secondTab.goto(base + '/healthz')
    await secondTab.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('loopisland.v1'))
      data.duo = [2]
      data.drafts[1] = '// 다른 탭에서 고친 코드'
      localStorage.setItem('loopisland.v1', JSON.stringify(data))
    })
    await a.waitForFunction(() => document.querySelectorAll('#hub .cleared').length === 2)
    const merged = await secondTab.evaluate(() => JSON.parse(localStorage.getItem('loopisland.v1')))
    assert.deepEqual(new Set(merged.duo), new Set([1, 2]))
    assert.equal(merged.drafts[1], '// 다른 탭에서 고친 코드')
    await secondTab.close()
    await a.click('#hub [data-difficulty="2"]')
    assert.equal(await a.locator('#hub .duoRoute:visible').count(), 6)
    await a.click('#chooseDuo')
    await c.waitForFunction(() => document.getElementById('number').textContent === 'DUO 09')
    await a.click('#stages')
    await a.click('dialog [data-difficulty="3"]')
    assert.equal(await a.locator('dialog .duoRoute:visible').count(), 6)
    await shot(a, 'challenge-list')
    await a.click('dialog [data-pick="20"]')
    await c.waitForFunction(() => document.getElementById('number').textContent === 'DUO 20')
    await noOverflow(c)
    assert.equal(await c.locator('#source').evaluate(el => el.selectionStart), 0)
    await shot(a, 'challenge')
    await shot(c, 'challenge-mobile')
    await c.click('#stages')
    await c.waitForSelector('dialog .duoRoute.selected')
    assert.ok(await c.locator('dialog .duoRoute.selected').evaluate(row => {
      const list = row.parentElement.getBoundingClientRect()
      const element = row.getBoundingClientRect()
      return element.top >= list.top - 1 && element.bottom <= list.bottom + 1
    }))
    await c.click('#close')
    console.log('Personal clears stayed with the player after a new partner, room, slot and reload.')

    await c.click('#run')
    await a.waitForFunction(() => document.getElementById('run').textContent === '함께 실행')
    await a.reload()
    await loaded(a)
    await c.waitForSelector('#peerNotice', { state: 'hidden' })
    await c.waitForFunction(() => document.getElementById('run').textContent === '준비하기')
    await a.waitForSelector('#partner1.active')
    await a.close()
    await c.waitForSelector('#peerNotice:visible')
    assert.match(await c.innerText('#peerNotice'), /민트.*연결 끊김/)
    await c.waitForSelector('#toast', { state: 'hidden' })
    assert.ok(await c.isDisabled('#run'))
    await shot(c, 'disconnected')
    await c.click('#home')
    await c.waitForSelector('#invite')
    assert.match(await c.innerText('#peerNotice'), /재접속 대기/)
    assert.ok(await c.locator('#hub .missionList').evaluate(list =>
      list.clientHeight > list.querySelector('.duoRoute').offsetHeight))
    await shot(c, 'disconnected-lobby')
    await leave(c)
    assert.ok(!(await c.title()).startsWith('('))
    assert.deepEqual(errors, [])
    console.log('Closing a page notified the other player. A reload restored the seat and cancelled readiness.')
  } catch (error) {
    for (const [i, p] of browser.contexts().flatMap(context => context.pages()).entries()) {
      console.log((await p.locator('body').innerText({ timeout: 2000 }).catch(() => '')).slice(-670))
      await shot(p, 'failure-' + i).catch(() => {})
    }
    throw error
  } finally {
    await browser.close()
  }
})

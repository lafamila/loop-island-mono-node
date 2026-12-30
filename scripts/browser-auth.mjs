// Real OhAuth UI and cookie test in fresh, short-lived, loopback-only services.
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { launch, openPage, loaded, shot, run, typeSource } from './browser-kit.mjs'

const fixture = fork(new URL('./test-workspace-auth.mjs', import.meta.url), ['--play'], {
  stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
})
const closed = once(fixture, 'exit')
fixture.stdout.resume()
fixture.stderr.on('data', () => {})
let browser
const errors = []
async function login(p, user, authBase, gameBase) {
  await p.click('#account')
  await p.waitForURL((u) => u.origin === authBase && u.pathname === '/oauth/authorize')
  await p.waitForSelector('input[name=loginId]')
  assert.equal(await p.locator('input[name=loginId]').count(), 1)
  await p.fill('input[name=loginId]', user.loginId)
  await p.fill('input[name=password]', user.password)
  await p.click('form:has(input[name=loginId]) button[type=submit]')
  await p.waitForURL((u) => u.origin === gameBase && u.pathname === '/' && !u.search)
  await loaded(p)
  await p.waitForFunction((name) => document.getElementById('account').textContent.includes(name), user.name)
  const record = await p.evaluate(() => fetch('/api/account').then((r) => r.json()))
  assert.equal(record.account.name, user.name)
  assert.equal(record.account.role, 'visitor')
  assert.ok(!/client_secret|access_token|refresh_token|id_token/i.test(JSON.stringify(record)))
  assert.ok(!/loopIsland/.test(await p.evaluate(() => document.cookie)))
  return record
}
async function logout(p) {
  await p.click('#account')
  await p.waitForSelector('#logout')
  const inRoom = await p.locator('body.room').count()
  if (inRoom) await p.click('#logout')
  await Promise.all([p.waitForEvent('load'), p.click(inRoom ? '#accept' : '#logout')])
  await loaded(p)
  await p.waitForFunction(() => document.getElementById('account').textContent === '로그인')
}

try {
  const setup = await Promise.race([once(fixture, 'message'), closed.then(() => null)])
  assert.ok(setup, '임시 로그인 환경을 시작하지 못했어요. npm run test:auth 로 점검하세요.')
  const [{ gameBase, authBase, players }] = setup
  browser = await launch()
  const p = await openPage(browser, gameBase, 1320, 824, errors)
  const guest = '// guest\nstep()'
  await typeSource(p, guest)
  const first = await login(p, players[0], authBase, gameBase)
  assert.equal(first.progress, null)
  assert.notEqual(await p.inputValue('#source'), guest)
  const accountCode = '// 별빛 모으기\nrepeat (4) { step() }'
  await typeSource(p, accountCode)
  await run(p)
  await p.waitForSelector('#nextStage')
  await p.click('#nextStage')
  await p.waitForFunction(() => document.getElementById('save').textContent.includes('계정에 저장됨'))
  await p.click('#account')
  await shot(p, 'account')
  assert.match(await p.innerText('dialog'), /1\/24/)
  await p.click('#close')
  await logout(p)
  assert.equal(await p.inputValue('#source'), guest)
  const second = await login(p, players[1], authBase, gameBase)
  assert.notEqual(second.account.id, first.account.id)
  assert.equal(second.progress, null)
  await typeSource(p, '// 나리\nprint("나리")')
  await logout(p)
  const restored = await login(p, players[0], authBase, gameBase)
  assert.equal(restored.progress.current, 2)
  assert.equal(restored.progress.drafts[1], accountCode)
  assert.equal(restored.progress.badges[1], 3)
  assert.equal(await p.innerText('#number'), 'STAGE 02')
  console.log('OhAuth form, PKCE handoff, HttpOnly session, two visitor accounts and guest isolation passed.')

  // Both windows share this browser session but edit an isolated stage revision.
  const companion = await p.context().newPage()
  companion.on('pageerror', (e) => errors.push(e.message))
  await companion.goto(gameBase)
  await loaded(companion)
  await typeSource(p, '// first revision')
  await p.waitForFunction(() => document.getElementById('save').textContent.includes('계정에 저장됨'))
  await typeSource(companion, '// second revision')
  await companion.waitForSelector('#account.unsynced')
  await companion.click('#account')
  await companion.waitForSelector('#takeServer')
  await companion.click('#takeServer')
  await companion.waitForFunction(() => document.getElementById('source').value === '// first revision')
  await companion.close()
  console.log('Concurrent window progress conflict and recovery passed.')

  // Two independent cookies, two robots and one shared mission.
  const b = await openPage(browser, gameBase, 1066, 758, errors)
  await login(b, players[1], authBase, gameBase)
  await p.click('#together')
  assert.equal(await p.inputValue('#nickname'), players[0].name)
  await p.click('#createRoom')
  await p.waitForSelector('#invite')
  const code = (await p.innerText('#invite')).trim()
  await b.click('#together')
  assert.equal(await b.inputValue('#nickname'), players[1].name)
  await b.fill('#roomCode', code)
  await b.click('#joinRoom')
  await p.waitForSelector('#partners .pink .online')
  await p.click('[data-pick="1"]')
  await b.waitForSelector('#partner1.active')
  for (const page of [p, b]) await page.click('[data-insert="step"]')
  for (const page of [p, b])
    await page.waitForFunction(() => document.getElementById('save').textContent === '함께 편집 중')
  await run(p)
  await b.waitForFunction(() => document.getElementById('run').textContent === '함께 실행')
  await run(b)
  for (const page of [p, b]) {
    await page.waitForSelector('#nextDuo')
    await page.click('#close')
    await page.waitForFunction(async () => {
      const r = await fetch('/api/account')
      return (await r.json()).progress?.duo.includes(1)
    })
  }
  await shot(p, 'authenticated-duo')
  await logout(b)
  await p.waitForFunction(() => document.getElementById('peerNotice').textContent.includes('나갔어요'))
  assert.equal(await b.evaluate(() => sessionStorage.getItem('loop-island.room.v1')), null)
  await p.click('#home')
  await p.waitForSelector('#hub [data-pick="1"].cleared')
  await logout(p)
  // The guest on this device has never solved this puzzle. The signed-in
  // visitor's clear must return even with a new partner in a different room.
  await p.click('#together')
  await p.fill('#nickname', '손님')
  await p.click('#createRoom')
  await p.waitForSelector('#invite')
  assert.equal(await p.locator('#hub .cleared').count(), 0)
  await p.click('#leaveRoom')
  await p.click('#accept')
  await p.waitForSelector('body:not(.room)')
  await login(p, players[0], authBase, gameBase)
  await b.click('#together')
  await b.fill('#nickname', '새 친구')
  await b.click('#createRoom')
  const freshCode = (await b.innerText('#invite')).trim()
  await p.click('#together')
  await p.fill('#roomCode', freshCode)
  await p.click('#joinRoom')
  await p.waitForSelector('#hub [data-pick="1"].cleared')
  assert.equal(await b.locator('#hub .cleared').count(), 0)
  await logout(p)
  assert.deepEqual(
    errors.filter((s) => !s.includes('409')),
    [],
  )
  console.log('Two OhAuth profiles solved together, saved to separate accounts and left on logout.')
} finally {
  if (browser) await browser.close()
  if (fixture.exitCode === null) fixture.kill('SIGINT')
  await closed
}

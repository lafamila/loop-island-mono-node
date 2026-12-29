import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { createServer } from '../server/http.mjs'

export async function launch(software = false) {
  const { chromium } = await import(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core')
  // Playwright uses its own version-matched headless shell and a temporary profile.
  return chromium.launch({
    headless: true,
    args: [software ? '--disable-webgl' : '--enable-unsafe-swiftshader'],
  })
}

export async function localGame(fn) {
  const server = createServer(undefined, {}, {}).listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    await fn('http://127.0.0.1:' + server.address().port)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
}

export async function openPage(browser, base, width, height, errors = [], reduced = true, mode = 'webgl2') {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: width < 640,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  })
  const p = await context.newPage()
  p.setDefaultTimeout(27000)
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.log('Page error:', e.message)
  })
  p.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 250))
  })
  await p.goto(base)
  await loaded(p)
  assert.equal(await p.getAttribute('#world', 'data-render'), mode)
  return p
}

export async function loaded(p) {
  await p.waitForSelector('body[data-ready="true"] canvas[data-render]')
  await p.evaluate(() => document.fonts.ready)
}

export async function shot(p, name) {
  const dir = process.env.SHOT_DIR
  if (!dir) return
  await mkdir(dir, { recursive: true })
  await p.waitForTimeout(220)
  await p.screenshot({ path: join(dir, name + '.png'), animations: 'disabled' })
}

export async function typeSource(p, text) {
  await p.locator('#source').fill(text)
  await p.waitForFunction((value) => document.getElementById('source').value === value, text)
}
export async function run(p) {
  await p.locator('#run').click()
}
export async function goStage(p, id) {
  await p.click('#stages')
  await p.click('[data-zone="' + Math.ceil(id / 6) + '"]')
  await p.click('[data-stage="' + id + '"]')
  await p.waitForFunction(
    (i) => document.getElementById('number').textContent === 'STAGE ' + String(i).padStart(2, '0'),
    id,
  )
}
export async function noOverflow(p) {
  const overflow = await p.evaluate(() => {
    const r = []
    for (const id of [
      'run',
      'step',
      'transport',
      'account',
      'settings',
      'source',
      'goal',
      'score',
      'deck',
      'world',
    ]) {
      const el = document.getElementById(id)
      if (!el || !el.offsetWidth) continue
      const b = el.getBoundingClientRect()
      if (b.x < -0.25 || b.right > innerWidth + 0.25) r.push([id, b.x, b.right, innerWidth])
    }
    return r
  })
  assert.deepEqual(overflow, [])
}

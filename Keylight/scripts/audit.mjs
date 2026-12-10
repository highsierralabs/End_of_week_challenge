// Optional, machine-dependent observations of the production studio.
// Run in Keylight with a fresh dist. This is separate from the gate.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { serve } from './server.mjs'

const require = createRequire(import.meta.url)
const report = []
const cases = [
  { name: 'desktop', width: 1366, height: 850, dpr: 1, recover: true },
  { name: 'phone', width: 390, height: 844, dpr: 3, touch: true, blocked: true },
  { name: 'presentation', width: 1920, height: 1080, dpr: 2, full: true },
  { name: 'tablet', width: 768, height: 1024, dpr: 2, touch: true, quota: true, flat: true },
]

// Browser frame timestamps use the document timeline. The callbacks can
// arrive later. Measure both, along with the editor's own playhead changes. Neither is a
// measure of displayed frames. Do not read back pixels during the timed pass.
async function cadence(page) {
  return page.evaluate(async () => {
    const head = document.querySelector('#head')
    const canvas = document.querySelector('#scene')
    const cuts = [], arrivals = []
    const round = n => Math.round(n * 10) / 10
    const changes = new Set()
    const tasks = []
    const supported = PerformanceObserver.supportedEntryTypes.includes('longtask')
    const collect = entries => tasks.push(...entries.map(e => ({ at: e.startTime, ms: e.duration })))
    const observer = new PerformanceObserver(list => collect(list.getEntries()))
    if (supported) observer.observe({ type: 'longtask' })
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No animation progress')), 20000)
      function frame(t) {
        arrivals.push(performance.now())
        cuts.push(t)
        changes.add(head.style.left)
        if (t - cuts[0] < 4000) requestAnimationFrame(frame)
        else { clearTimeout(timer); resolve() }
      }
      requestAnimationFrame(frame)
    })
    collect(observer.takeRecords())
    observer.disconnect()
    const gaps = cuts.slice(1).map((t, i) => t - cuts[i]).sort((a, b) => a - b)
    const waits = arrivals.slice(1).map((t, i) => t - arrivals[i]).sort((a, b) => a - b)
    const duration = cuts.at(-1) - cuts[0]
    const percentile = q => round(gaps[Math.ceil(gaps.length * q) - 1])
    return {
      canvas: [canvas.width, canvas.height], elapsedMs: round(duration),
      intervals: gaps.length, distinctHeadPositions: changes.size,
      callbacksPerSecond: round(gaps.length * 1000 / duration),
      medianMs: percentile(.5), p95Ms: percentile(.95), maxMs: percentile(1),
      gapsOver50ms: gaps.filter(dt => dt > 50).length,
      arrivalP95Ms: round(waits[Math.ceil(waits.length * .95) - 1]),
      arrivalMaxMs: round(waits.at(-1)), arrivalsOver50ms: waits.filter(dt => dt > 50).length,
      longTasks: supported ? tasks.filter(t => t.at >= cuts[0] && t.at < cuts.at(-1)).map(t => round(t.ms)) : null,
    }
  })
}

async function pixels(page) {
  return page.locator('#scene').evaluate(canvas => {
    const sample = document.createElement('canvas')
    sample.width = 96
    sample.height = 48
    const ctx = sample.getContext('2d')
    ctx.drawImage(canvas, 0, 0, 96, 48)
    const data = ctx.getImageData(0, 0, 96, 48).data
    let hash = 2166136261, bright = 0
    for (let i = 0; i < data.length; i += 4) {
      const color = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]
      hash = Math.imul(hash ^ color, 16777619)
      if (Math.max(data[i], data[i + 1], data[i + 2]) > 120) bright++
    }
    return { hash, bright }
  })
}

async function recover(page) {
  const state = await page.locator('#scene').evaluate(canvas => {
    const gl = canvas.getContext('webgl2')
    const ext = gl.getExtension('WEBGL_lose_context')
    if (!ext) return 'unavailable'
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WebGL recovery timed out')), 10000)
      canvas.addEventListener('webglcontextlost', () => {
        // The application must prevent default and handle the restoration.
        setTimeout(() => ext.restoreContext(), 200)
      }, { once: true })
      canvas.addEventListener('webglcontextrestored', () => {
        clearTimeout(timer)
        resolve(gl.isContextLost() ? 'still lost' : 'restored')
      }, { once: true })
      ext.loseContext()
    })
  })
  if (state === 'unavailable') return state
  assert.equal(state, 'restored')
  const first = await pixels(page)
  assert.ok(first.bright > 0, 'the restored scene was blank')
  const prior = await page.textContent('#time')
  await page.waitForFunction(t => document.querySelector('#time').textContent !== t, prior)
  await page.waitForTimeout(300)
  const next = await pixels(page)
  assert.ok(next.bright > 0 && next.hash !== first.hash, 'the scene did not animate after recovery')
  return 'restored and animating'
}

async function accessibility(page) {
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
  return page.evaluate(async () => (await window.axe.run()).violations.map(v => ({
    rule: v.id, impact: v.impact, selectors: v.nodes.map(n => n.target),
  })))
}

async function exercise(browser, url, config) {
  const { name, width, height, dpr, touch = false, blocked, quota, full, flat } = config
  const page = await browser.newPage({
    viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch,
    reducedMotion: quota ? 'reduce' : 'no-preference',
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.setDefaultTimeout(12000)
  const click = selector => touch ? page.tap(selector) : page.click(selector)
  try {
    await page.addInitScript(({ blocked, quota, flat }) => {
      if (blocked) {
        Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError') } })
        MediaRecorder.isTypeSupported = () => false
      }
      if (quota) {
        Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError') }
        Object.defineProperty(window, 'MediaRecorder', { value: undefined })
      }
      if (flat) {
        const context = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (name, ...args) {
          return name === 'webgl2' ? null : context.call(this, name, ...args)
        }
      }
    }, config)
    await page.goto(url)
    await page.waitForSelector('#pattern')
    await page.evaluate(() => document.fonts.ready)
    const renderer = await page.locator('#scene').evaluate(canvas => {
      const gl = canvas.getContext('webgl2')
      if (!gl) return 'Canvas 2D'
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      const value = debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : ''
      if (/swiftshader|llvmpipe|software|basic render driver/i.test(value)) return 'WebGL 2, software'
      return /Direct3D11/i.test(value) ? 'WebGL 2, D3D11' : 'WebGL 2'
    })
    assert.equal(renderer === 'Canvas 2D', !!flat)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (full) {
      await click('[data-panel=keys]')
      await page.selectOption('#layout', 'Full')
      await click('#full')
      await page.waitForSelector('#stage.expanded')
    }
    const play = full ? '#fullPlay' : '#play'
    // Exclude first-click synthesis and startup from steady-state cadence.
    // Capture the actual click, excluding Playwright's actionability wait.
    await page.locator(play).evaluate(button => {
      const head = document.querySelector('#head')
      button.addEventListener('click', () => {
        const start = performance.now(), old = head.style.left
        const observer = new MutationObserver(() => {
          if (head.style.left === old) return
          window.firstMovementMs = Math.round(performance.now() - start)
          observer.disconnect()
        })
        observer.observe(head, { attributeFilter: ['style'] })
      }, { once: true, capture: true })
    })
    await click(play)
    await page.waitForFunction(() => window.firstMovementMs !== undefined)
    await page.waitForTimeout(500)
    const sample = await cadence(page)
    sample.clickToFirstMovementMs = await page.evaluate(() => window.firstMovementMs)
    assert.ok(sample.distinctHeadPositions > 1, 'playhead was stationary')
    if (config.recover) sample.recovery = await recover(page)
    await click(play)
    await page.waitForSelector('#play[aria-label="Play"]', { state: 'attached' })
    if (full) await page.keyboard.press('Escape')
    if (touch) {
      await click('.clip[data-id="1"]')
      await page.selectOption('#pattern', 'Rain')
      await click('#undo')
      assert.equal(await page.inputValue('#pattern'), 'Wave')
      await click('#redo')
      assert.equal(await page.inputValue('#pattern'), 'Rain')
    }
    if (quota || blocked) {
      assert.equal(await page.textContent('#save'), 'Session only')
      await click('#projects')
      await click('[data-open]')
      assert.equal(await page.inputValue('#pattern'), 'Rain')
      await click('#export')
      assert.ok(await page.isDisabled('#movie'))
      assert.ok(await page.isEnabled('#still'))
      const download = page.waitForEvent('download')
      await click('#projectDownload')
      const file = await download
      assert.match(file.suggestedFilename(), /\.json$/)
      assert.equal(await file.failure(), null)
      sample.denied = 'session shelf, undo, redo and project download passed'
    }
    sample.axe = await accessibility(page)
    report.push({ name, width, height, dpr, renderer, ...sample, errors })
    console.log(name, renderer, JSON.stringify(sample))
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}

const site = await serve()
try {
  const browser = await chromium.launch({ args: ['--enable-webgl', '--enable-gpu', '--ignore-gpu-blocklist'] })
  try {
    console.log('Headless Chromium', browser.version())
    for (const config of cases) await exercise(browser, site.url, config)
    await mkdir('shots/audit', { recursive: true })
    await writeFile('shots/audit/results.json', JSON.stringify({ chromium: browser.version(), cases: report }, null, 2))
    assert.deepEqual(report.flatMap(test => test.axe), [], 'Inspect axe findings in shots/audit/results.json')
  } finally {
    await browser.close()
  }
} finally {
  site.close()
}

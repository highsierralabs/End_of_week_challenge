import {test} from 'node:test'
import assert from 'node:assert/strict'
import {barCount,barSeconds,part,createScore} from '../src/score.js'

test('Parallax repeats after 80 seconds with four distinct eight-bar sections', () => {
  assert.equal(barCount * barSeconds, 80)
  for (let b = 0; b < barCount; b++) {
    assert.deepEqual(part(b), part(b + barCount))
    assert.equal(part(b).filter(n => n.voice === 'pad').length, 4)
  }
  assert.equal(new Set([0,8,16,24].map(i => JSON.stringify(part(i)))).size, 4)
  assert.ok(!part(16).some(n => n.voice === 'kick'))
  assert.ok(part(24).some(n => n.voice === 'answer'))
})

test('all scheduled notes fit their bars, stereo field and gain envelope', () => {
  const instruments = new Set()
  for (let b = 0; b < barCount; b++) {
    let previous = 0
    for (const n of part(b)) {
      assert.ok(n.at >= previous && n.at < 4)
      assert.ok(n.note === 0 || (n.note >= 30 && n.note <= 84))
      assert.ok(n.duration > 0 && n.duration < 4)
      assert.ok(n.level > 0 && n.level < 0.3)
      assert.ok(Math.abs(n.pan) + (n.voice === 'pad' ? 0.48 : 0) <= 1)
      instruments.add(n.voice)
      previous = n.at
    }
  }
  assert.deepEqual([...instruments].sort(), ['answer','bass','bell','hat','kick','lead','pad','snare'])
})

test('silent startup, explicit Web Audio failure, idempotent disposal', async () => {
  const s = createScore()
  s.setLevel(0.5)
  await s.setEnabled(false)
  await assert.rejects(s.setEnabled(true), /unavailable/)
  s.dispose()
  s.dispose()
  await s.setEnabled(true)
})

// Opt in separately. Repository CI's "check" runs without a browser or GPU.
if (process.env.NEON_SCORE_RENDER === '1') test('Chromium renders one loop, the join, and a live mute/resume cycle', async () => {
  const {chromium} = await import('playwright')
  const {build} = await import('esbuild')
  const bundle = await build({entryPoints:['src/score.js'],format:'iife',globalName:'scoreTest',bundle:true,write:false})
  const browser = await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']})
  try {
    const page = await browser.newPage()
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    const stats = await page.evaluate(async () => {
      const {ensemble,barCount,barSeconds,createScore} = window.scoreTest
      const rate = 44100
      const frames = (barCount + 1) * barSeconds * rate
      const ctx = new OfflineAudioContext(2, frames, rate)
      const schedule = ensemble(ctx, ctx.destination)
      for (let i = 0; i <= barCount; i++) schedule(i, i * barSeconds)
      const result = await ctx.startRendering()
      const left = result.getChannelData(0), right = result.getChannelData(1)
      let peak = 0, power = 0, stereo = 0, windowPower = 0, minRms = Infinity
      for (let i = 0; i < frames; i++) {
        peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]))
        power += left[i] ** 2 + right[i] ** 2
        stereo += (left[i]-right[i]) ** 2
        windowPower += left[i] ** 2
        if ((i+1) % (rate/4) === 0) {
          minRms = Math.min(minRms, Math.sqrt(windowPower / (rate/4)))
          windowPower = 0
        }
      }
      const contexts = []
      const Original = window.AudioContext
      window.AudioContext = class extends Original {
        constructor() { super(); contexts.push(this) }
      }
      const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
      const score = createScore()
      const states = [contexts.length]
      await score.setEnabled(true)
      await sleep(200)
      states.push(contexts[0].state)
      await score.setEnabled(false)
      await sleep(350)
      states.push(contexts[0].state)
      await score.setEnabled(true)
      await score.setEnabled(false)
      await score.setEnabled(true)
      await sleep(220)
      states.push(contexts[0].state, contexts.length)
      score.dispose()
      await sleep(100)
      states.push(contexts[0].state)
      window.AudioContext = Original
      return {peak,rms:Math.sqrt(power/(frames*2)),minRms,stereo:Math.sqrt(stereo/frames),states}
    })
    console.log(stats)
    assert.ok(stats.peak > 0.1 && stats.peak < 1)
    assert.ok(stats.rms > 0.025 && stats.rms < 0.3)
    assert.ok(stats.minRms > 0.002)
    assert.ok(stats.stereo > 0.01)
    assert.deepEqual(stats.states,[0,'running','suspended','running',1,'closed'])
  } finally {
    await browser.close()
  }
})


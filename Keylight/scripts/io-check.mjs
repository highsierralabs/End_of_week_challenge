// One actual encode and decode using the production I/O module and a known
// canvas + Web Audio fixture. No service, microphone, server or media files.
import { build } from 'esbuild'
import { chromium, firefox, webkit } from 'playwright'
import assert from 'node:assert/strict'

const source = await build({
  entryPoints: ['src/io/index.ts'], format: 'iife', globalName: 'io', bundle: true, write: false,
})
const engines = { chromium, firefox, webkit }
const names = process.argv.length > 2 ? process.argv.slice(2) : ['chromium']
for (const name of names) {
  const browser = await engines[name].launch()
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('https://fixture.test/**', route => route.fulfill({
      contentType: 'text/html', body: '<button>Test</button><canvas width="640" height="360"></canvas><video playsinline></video>',
    }))
    await page.goto('https://fixture.test/sub/keylight/')
    await page.addScriptTag({ content: source.outputFiles[0].text })
    await page.evaluate(() => {
      document.querySelector('button').onclick = () => {
        window.test = (async () => {
          const canvas = document.querySelector('canvas')
          const ctx = canvas.getContext('2d')
          const io = window.io
          const fixture = {
            version: 1, title: 'Recording test', bpm: 120, bars: 4, track: 'Mirage', clips: [],
            hardware: { layout: 'Compact', glow: 0.73, caps: 'Candy', finish: 'Chrome', switches: 'Linear' },
          }
          if (!io.save({ ...fixture, path: 'forbidden' })) throw new Error('save failed')
          const saved = io.restore()
          if (saved.title !== fixture.title || saved.path || JSON.stringify(localStorage).includes('forbidden')) {
            throw new Error('restore failed')
          }
          if (!io.canRecord(canvas)) return { unsupported: true }
          const ac = new AudioContext()
          await ac.resume()
          const master = ac.createMediaStreamDestination()
          const osc = ac.createOscillator()
          osc.frequency.value = 440
          osc.connect(master)
          osc.start()
          const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
          function limits(promise, label) {
            return Promise.race([promise, wait(8000).then(() => { throw new Error(label + ' timed out') })])
          }
          // Exercise a cancellation before reusing the exact same audio output.
          const abandoned = io.record(canvas, master.stream)
          abandoned.cancel()
          abandoned.cancel()
          let cancelled = false
          try { await abandoned.stop() } catch { cancelled = true }
          if (!cancelled) throw new Error('cancel resolved as success')
          const take = io.record(canvas, master.stream)
          for (let i = 0; i < 50; i++) {
            ctx.fillStyle = i < 25 ? '#ff0000' : '#0000ff'
            ctx.fillRect(0, 0, canvas.width, canvas.height)
            await wait(40)
          }
          const movie = await limits(take.stop(), 'encoder')
          if (movie !== await take.stop()) throw new Error('non-idempotent stop')
          if (master.stream.getAudioTracks()[0].readyState !== 'live') throw new Error('master disconnected')
          osc.stop()
          const video = document.querySelector('video')
          const url = URL.createObjectURL(movie)
          video.src = url
          const analyser = ac.createAnalyser()
          analyser.fftSize = 2048
          const mute = ac.createGain()
          mute.gain.value = 0
          ac.createMediaElementSource(video).connect(analyser).connect(mute).connect(ac.destination)
          await limits(video.play(), 'decoder')
          let red = false, blue = false, signal = 0, time = 0
          const magnitudes = new Uint8Array(analyser.frequencyBinCount)
          const bin = Math.round(440 * analyser.fftSize / ac.sampleRate)
          for (let i = 0; i < 100 && !video.ended; i++) {
            ctx.drawImage(video, 0, 0)
            const [r, , b] = ctx.getImageData(10, 10, 1, 1).data
            red ||= r > 150 && b < 100
            blue ||= b > 150 && r < 100
            analyser.getByteFrequencyData(magnitudes)
            signal = Math.max(signal, magnitudes[bin])
            time = video.currentTime
            await wait(40)
          }
          URL.revokeObjectURL(url)
          await ac.close()
          return { red, blue, signal, time, size: movie.size, type: movie.type, width: video.videoWidth, height: video.videoHeight }
        })()
      }
    })
    await page.click('button')
    const result = await page.evaluate(() => window.test)
    console.log(name, result)
    assert.deepEqual(errors, [])
    if (result.unsupported && name !== 'chromium') continue
    assert.ok(!result.unsupported && result.red && result.blue && result.time > 1.4)
    assert.ok(result.signal > 100, 'decoded audio did not carry the known tone')
    assert.equal(result.width, 640)
    assert.equal(result.height, 360)
  } finally {
    await browser.close()
  }
}

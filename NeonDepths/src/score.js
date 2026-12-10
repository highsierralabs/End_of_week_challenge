// Parallax · original score for Neon Depths. Time in the chart is measured in
// quarter notes. Every onset is anchored to a bar on the audio clock.
const beat = 60 / 96
export const barSeconds = 4 * beat
export const barCount = 32
const tau = 2 * Math.PI
const hz = note => 440 * 2 ** ((note - 69) / 12)
const clip = value => Math.max(0, Math.min(1, value))

// Root, then four upper voices. Close intervals near the top keep the bass clear.
const chords = [
  [38, 53, 57, 60, 64], // Dm9
  [34, 53, 57, 60, 62], // Bbmaj9
  [41, 55, 57, 60, 64], // Fmaj9
  [36, 55, 60, 62, 64], // Cadd9
  [43, 53, 57, 58, 62], // Gm9
  [33, 55, 57, 61, 64], // A7
  [40, 55, 57, 60, 64], // C6/E
  [38, 53, 57, 62, 65]  // Dm
]
const progression = [
  0,1,2,3, 0,1,4,5, 0,1,2,3, 7,1,4,5,
  1,3,0,6, 1,3,4,5, 0,1,2,3, 7,1,4,5
]
// Start, MIDI note, held beats. The last phrase leaves space for the echo.
const melody = [
  [[0.5,69,0.65],[1.5,72,0.38],[2,76,1.32],[3.5,74,0.37]],
  [[0,69,2.2],[2.75,65,0.4],[3.5,67,0.45]],
  [[0,69,1.26],[1.5,72,0.45],[2,79,1.13],[3.25,76,0.44]],
  [[0,74,1.37],[1.5,72,1.6]],
  [[0.5,69,0.64],[1.5,72,0.35],[2,77,1.3],[3.5,76,0.38]],
  [[0,74,1.45],[1.75,72,0.45],[2.5,69,0.64],[3.5,65,0.35]],
  [[0,67,1.1],[1.5,70,0.4],[2,74,1.22],[3.5,72,0.32]],
  [[0,73,0.85],[1,69,1.46]]
]
const bridge = [
  [[0,77,2.6]], [[1.5,76,1.7]], [[0,74,2.75]], [[2,72,1.12]],
  [[0,69,1.7],[2,72,0.85]], [[0,67,1.45],[2.5,64,1]],
  [[0,65,1.6],[2,70,1.5]], [[0,69,2.58]]
]

/** Write a fresh, inspectable part. Duration and offset are in beats. */
export function part(bar) {
  const b = bar % barCount
  const section = Math.floor(b / 8)
  const c = chords[progression[b]]
  const sparse = b < 4 || (b >= 16 && b < 20)
  const turn = b % 8 === 7
  const events = []
  const add = (voice, at, note, duration, level, pan = 0) =>
    events.push({voice, at, note, duration, level, pan})

  for (let i = 0; i < 4; i++) {
    add('pad', i * 0.019, c[i+1], 3.72, 0.042 - 0.002 * i, [-0.24,0.32,-0.5,0.44][i])
  }
  const phrase = section === 2 ? bridge : melody
  for (const [at, pitch, hold] of phrase[b % 8]) {
    if (section === 0 && b > 1 && b < 6) continue
    add('lead', at, pitch, hold, section === 2 ? 0.077 : 0.094, 0.035)
    if (section === 3 && hold > 0.75) add('answer', at + 0.06, pitch - 12, hold, 0.05, -0.28)
  }

  const steps = b % 2 ? [1,3,4,3,2,3,4,2] : [1,2,4,3,2,1,3,4]
  for (let i = 0; i < 8; i++) {
    if (turn && i >= 6) break
    const t = i * 0.5 + (i % 2) * 0.02
    if (!sparse || i % 2 === 1) {
      add('bell', t, c[steps[i]] + 12, 0.26, i % 2 ? 0.042 : 0.031, (i % 3 - 1) * 0.42)
    }
    if (sparse && i % 4 === 0) add('bass', t, c[0], 1.63, 0.113)
    if (!sparse && i !== 2) {
      const octave = i === 3 || i === 6
      add('bass', t, c[0] + (octave ? 12 : 0), i === 1 ? 0.82 : 0.37, octave ? 0.082 : 0.13)
    }
    if (b >= 16 && b < 20) continue
    if (i === 0 || i === 4 || (!sparse && (i === 3 || (b % 2 && i === 7)))) {
      add('kick', t, 0, 0.65, i % 2 ? 0.17 : 0.26)
    }
    if (!sparse && (i === 2 || i === 6)) add('snare', t + 0.012, 0, 0.62, 0.16)
    if (!sparse || (b >= 2 && i % 2)) {
      add('hat', t, 0, 0.27, i % 2 ? 0.063 : 0.031, i % 2 ? 0.23 : -0.16)
    }
  }
  if (turn && b !== 31) {
    add('snare', 3.02, 0, 0.62, 0.18)
    add('snare', 3.52, 0, 0.62, 0.072, -0.36)
    add('snare', 3.76, 0, 0.62, 0.082, 0.38)
  }
  return events.sort((a, b) => a.at - b.at)
}

// Short mono one-shots from a falling sine and seeded noise. Reuse their PCM
// between bars. There are no samples on disk and no random timing.
function percussion(ctx, voice) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, Math.ceil(rate * (voice === 'hat' ? 0.2 : 0.45)), rate)
  const out = buffer.getChannelData(0)
  let seed = 5367, smooth = 0, prev = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const noise = seed / 2147483648 - 1
    const high = noise - prev
    prev = noise
    smooth += (noise - smooth) * (1 - Math.exp(-tau * 1500 / rate))
    let value
    if (voice === 'kick') {
      const phase = tau * (49 * t + 2.75 * (1 - Math.exp(-61 * t)))
      value = Math.tanh(1.7 * Math.sin(phase)) * Math.exp(-10.7 * t) + 0.24 * noise * Math.exp(-210 * t)
    } else if (voice === 'hat') {
      value = high * 0.58 * Math.exp(-35 * t)
    } else {
      const body = Math.sin(tau * (174 * t + 0.57 * (1 - Math.exp(-70 * t))))
      // Gated tail, two tight rebounds and a pitched centre.
      const crack = (noise - smooth) * (0.87 + 0.16 * Math.cos(490 * t))
      value = 0.65 * body * Math.exp(-23 * t) + crack * (0.85 * Math.exp(-12 * t) + 0.2 * clip((0.29 - t) * 38))
    }
    out[i] = value * clip(t * 900) * clip((out.length - i - 1) * 120 / rate)
  }
  return buffer
}

function gain(ctx, to, value) {
  const g = ctx.createGain()
  g.gain.value = value
  g.connect(to)
  return g
}

/** Shared with the offline rendering test. No scheduling by wall-clock time. */
export function ensemble(ctx, destination) {
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -9
  limiter.ratio.value = 4
  limiter.knee.value = 9
  limiter.attack.value = 0.003
  limiter.release.value = 0.18
  limiter.connect(destination)
  const mix = gain(ctx, limiter, 1.15)
  const send = ctx.createGain()
  // Dotted eighth on the left, a longer answer on the right. Each repeat
  // loses a little top end, leaving the next phrase clear.
  for (const side of [-1, 1]) {
    const delay = ctx.createDelay(1)
    delay.delayTime.value = beat * (side < 0 ? 0.75 : 1.25)
    const tone = ctx.createBiquadFilter()
    tone.frequency.value = side < 0 ? 3200 : 2350
    const pan = ctx.createStereoPanner()
    pan.pan.value = side * 0.74
    send.connect(delay).connect(tone).connect(pan).connect(mix)
    tone.connect(gain(ctx, delay, 0.32))
  }
  const drums = {kick:percussion(ctx,'kick'), snare:percussion(ctx,'snare'), hat:percussion(ctx,'hat')}
  const wave = partials => ctx.createPeriodicWave(new Float32Array(partials.length), new Float32Array(partials))
  const waves = {
    pad:wave([0,1,0.39,0.21,0.12,0.08,0.058,0.043,0.024,0.013]),
    lead:wave([0,1,0.5,0.22,0.08,0.096,0.045,0.039,0.03,0.027,0.021,0.015]),
    bell:wave([0,1,0.31,0.08,0.12,0,0.045,0.034]),
    bass:wave([0,1,0.48,0.23,0.13,0.13,0.08,0.066,0.04,0.025,0.014])
  }
  // Attack, initial decay, sustain ratio, release, cents of stereo spread, send.
  const shape = {
    pad:[0.34,0.64,0.78,0.84,7,0.12],
    lead:[0.039,0.23,0.78,0.34,4,0.24],
    answer:[0.09,0.34,0.68,0.39,0,0.15],
    bass:[0.012,0.095,0.72,0.066,0,0],
    bell:[0.008,0.1,0.29,0.19,0,0.28]
  }
  function play(event, time) {
    const {voice,note,duration,level,pan} = event
    const start = time + event.at * beat
    if (drums[voice]) {
      const sample = ctx.createBufferSource()
      sample.buffer = drums[voice]
      const pos = ctx.createStereoPanner()
      pos.pan.value = pan
      sample.connect(pos).connect(gain(ctx, mix, level))
      sample.start(start)
      return
    }
    const [attack,decay,hold,release,spread,wet] = shape[voice]
    const off = start + duration * beat
    const end = off + release
    const env = ctx.createGain()
    const a = env.gain
    a.setValueAtTime(0, start)
    a.linearRampToValueAtTime(level, start + attack)
    a.exponentialRampToValueAtTime(level * hold, Math.min(start + attack + decay, off))
    a.setValueAtTime(level * hold, off)
    a.exponentialRampToValueAtTime(0.0001, end)
    a.linearRampToValueAtTime(0, end + 0.01)
    env.connect(mix)
    if (wet) env.connect(gain(ctx, send, wet))
    for (const side of spread ? [-1,1] : [0]) {
      const osc = ctx.createOscillator()
      osc.setPeriodicWave(waves[voice === 'answer' ? 'pad' : voice])
      const pitch = hz(note)
      osc.frequency.value = pitch
      osc.detune.value = side * spread
      if (voice === 'lead') {
        osc.frequency.setValueAtTime(pitch * 0.986, start)
        osc.frequency.exponentialRampToValueAtTime(pitch, start + 0.05)
      }
      const pos = ctx.createStereoPanner()
      pos.pan.value = pan + side * (voice === 'pad' ? 0.48 : 0.24)
      osc.connect(pos).connect(spread ? gain(ctx, env, 0.65) : env)
      osc.start(start)
      osc.stop(end + 0.015)
    }
  }
  return (bar, time) => {
    for (const event of part(bar)) play(event, time)
  }
}

/** A dormant score has neither an audio device nor a timer. */
export function createScore() {
  /** @type {AudioContext | undefined} */
  let ctx
  /** @type {GainNode | undefined} */
  let master
  let schedule, timer, stopTimer, next, bar = 0
  let level = 0.72, enabled = false, disposed = false, request = 0
  function ramp() {
    const a = master.gain
    const t = ctx.currentTime
    a.cancelScheduledValues(t)
    a.setTargetAtTime(enabled ? level : 0, t, enabled ? 0.045 : 0.012)
  }
  function tick() {
    if (!enabled || disposed) return
    const now = ctx.currentTime
    // If the main thread was stalled for longer than the look-ahead, never
    // schedule a backlog of simultaneous downbeats.
    if (next < now) next = now + 0.035
    while (next < now + 1.6) {
      schedule(bar, next)
      bar = (bar + 1) % barCount
      next += barSeconds
    }
    timer = setTimeout(tick, 260)
  }
  return {
    async setEnabled(on) {
      if (disposed) return
      const generation = ++request
      clearTimeout(stopTimer)
      clearTimeout(timer)
      enabled = false
      if (!on) {
        if (!ctx) return
        ramp()
        stopTimer = setTimeout(() => {
          if (generation === request && ctx.state === 'running') ctx.suspend().catch(() => {})
        }, 135)
        return
      }
      if (typeof AudioContext === 'undefined') throw new Error('Web Audio is unavailable.')
      if (!ctx) {
        ctx = new AudioContext()
        master = gain(ctx, ctx.destination, 0)
      }
      await ctx.resume()
      if (generation !== request) return
      if (!schedule) {
        schedule = ensemble(ctx, master)
        next = ctx.currentTime + 0.055
      }
      enabled = true
      ramp()
      tick()
    },
    setLevel(value) {
      if (Number.isFinite(value)) level = clip(value)
      if (master && !disposed) ramp()
    },
    dispose() {
      if (disposed) return
      disposed = true
      ++request
      clearTimeout(timer)
      clearTimeout(stopTimer)
      if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {})
    }
  }
}

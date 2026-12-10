import test from 'node:test'
import assert from 'node:assert/strict'
import { patterns, speeds, zones, type Show, type Clip } from '../src/contracts.ts'
import { decode, encode, parse, serialize, save, restore, canRecord, record } from '../src/io/index.ts'

const clip: Clip = {
  id: 1, start: 0, length: 4, lane: 0, pattern: 'Wave', zone: 'All',
  intensity: 0.73, speed: 0.25, color: '#11ff22', endColor: '#edc004',
}
const show: Show = {
  version: 1, title: 'ミラージュ ✨', bpm: 137, bars: 8, track: 'Mirage',
  hardware: { layout: 'Full', caps: 'Candy', finish: 'Rose', switches: 'Clicky', glow: 0.8 },
  clips: [clip, { ...clip, id: 1e9, start: 4, length: 28, zone: 'Edges', speed: 4 }],
}

test('fragment is canonical, URL-safe and independent of a server', () => {
  const token = encode(show)
  assert.match(token, /^[a-zA-Z0-9_-]+$/)
  assert.ok(token.length < 100)
  assert.deepEqual(decode(token), show)
  assert.equal(encode(decode(token)), token)
  assert.deepEqual(parse(serialize(show)), show)
})

test('compact links preserve the full grid, palette overflow and arbitrary floating point values', () => {
  const clips = Array.from({ length: 192 }, (_, i): Clip => ({
    ...clip, id: 1e9 - i * 2, lane: [0, 1, 2][i % 3] as Clip['lane'], start: Math.floor(i / 3), length: 1,
    speed: speeds[i % speeds.length], pattern: patterns[i % patterns.length], zone: zones[i % zones.length],
    intensity: (i + 1) / 193, color: '#' + (2 * i).toString(16).padStart(6, '0'),
    endColor: '#' + (2 * i + 1).toString(16).padStart(6, '0'),
  }))
  const full: Show = { ...show, title: '🎵'.repeat(48), bars: 16, clips, hardware: { ...show.hardware, glow: 1 / 3 } }
  assert.deepEqual(decode(encode(full)), full)
  assert.deepEqual(parse(serialize(full)), full)
  assert.deepEqual(decode(encode({ ...full, clips: [{ ...clip, length: 64 }] })).clips, [{ ...clip, length: 64 }])
  assert.deepEqual(decode(encode({ ...show, clips: [] })).clips, [])
})

test('URL and JSON exclude transient and untrusted properties at every level', () => {
  const extra = { ...show, path: 'secret', hardware: { ...show.hardware, file: 'secret' },
    clips: show.clips.map(c => ({ ...c, audio: 'secret' })) }
  assert.deepEqual(decode(encode(extra)), show)
  assert.deepEqual(parse(JSON.stringify(extra)), show)
  assert.equal(serialize(extra).includes('secret'), false)
  assert.deepEqual(parse('{"__proto__":{"test":"bad"},' + JSON.stringify(show).slice(1)), show)
})

test('reject corrupt or noncanonical links, incompatible JSON and invalid show values', () => {
  const token = encode(show)
  for (let i = 0; i < token.length; i++) {
    assert.throws(() => decode(token.slice(0, i) + (token[i] === 'A' ? 'B' : 'A') + token.slice(i + 1)))
    assert.throws(() => decode(token.slice(0, i)))
  }
  for (const bad of ['', token + '=', 'x'.repeat(8193), '👽', '%', '#']) assert.throws(() => decode(bad))
  for (const bad of ['x'.repeat(131073), 'null', '[]', '{}', 'false', '123', 'foo']) assert.throws(() => parse(bad))
  const badRoots = [
    { version: 2 }, { title: '' }, { title: '  ' }, { title: '\n' }, { title: '\u202eabc' }, { title: '\udfff' },
    { title: 'a'.repeat(49) }, { bars: 3 }, { bpm: 59 }, { bpm: 180.99 }, { bpm: '120' },
    { track: 'file' }, { hardware: { ...show.hardware, glow: 2 } }, { hardware: { ...show.hardware, caps: 'null' } },
    { clips: {} }, { clips: [clip, { ...clip, id: 2, start: 3 }] }, { clips: [clip, { ...clip, lane: 2 }] },
  ]
  const badClips = [
    { id: 0 }, { id: 1e9 + 1 }, { lane: 3 }, { start: -1 }, { start: 0.25 }, { length: 0 }, { length: 33 },
    { pattern: 'bad' }, { speed: 0 }, { zone: 1 }, { intensity: -0.01 }, { intensity: 1.01 },
    { color: '#fff' }, { color: 'red' }, { endColor: '#00000z' }, { color: ['#ffff00'] },
  ]
  for (const bad of [...badRoots, ...badClips.map(p => ({ clips: [{ ...clip, ...p }] }))]) {
    assert.throws(() => parse(JSON.stringify({ ...show, ...bad })))
  }
  assert.throws(() => encode({ ...show, hardware: { ...show.hardware, glow: NaN } }))
})

test('blocked storage and unavailable video APIs fail without a partial result', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Blocked') } })
  try {
    assert.equal(save(show), false)
    assert.equal(restore(), null)
    assert.equal(canRecord({} as HTMLCanvasElement), false)
    assert.throws(() => record({} as HTMLCanvasElement, {} as MediaStream), /cannot record/)
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('version 1 links stay readable when the editor changes', () => {
  const sun = { ...show, title: 'SUN' }
  const token = 'AQNTVU6JBbpQAgADAEkAEf8iAO3ABAQb0ICU69wDSQECVHQTGQ'
  assert.deepEqual(decode(token), sun)
  assert.equal(encode(sun), token)
})

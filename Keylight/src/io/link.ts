import {
  barsOptions, caps, finishes, layouts, patterns, speeds, switches, tracks, zones, type Show,
} from '../contracts.ts'
import { invalid, project } from './project.ts'

// Version 1 uses the contract arrays as wire tables. Never reorder those arrays.
// A compact link needs no server or external codec. The checksum catches damaged
// links, not malicious edits. Always validate the decoded project independently.
function checksum(bytes: Uint8Array | number[]) {
  let hash = 2166136261
  for (const b of bytes) hash = Math.imul(hash ^ b, 16777619)
  return hash >>> 0
}

function token(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function encode(input: Show) {
  const show = project(input)
  const h = show.hardware
  const title = new TextEncoder().encode(show.title)
  const extended=show.clips.some(c=>c.mask||c.motion)
  const out = [extended?2:1, title.length, ...title, show.bpm, barsOptions.indexOf(show.bars) | tracks.indexOf(show.track) << 2,
    layouts.indexOf(h.layout) | caps.indexOf(h.caps) << 2 | finishes.indexOf(h.finish) << 4 | switches.indexOf(h.switches) << 6]
  function fraction(x: number) {
    const percent = Math.round(x * 100)
    if (x === percent / 100) out.push(percent)
    else {
      const view = new DataView(new ArrayBuffer(8))
      view.setFloat64(0, x)
      out.push(255, ...new Uint8Array(view.buffer))
    }
  }
  const palette = new Map<string, number>()
  function color(hex: string) {
    const index = palette.get(hex)
    if (index) out.push(index)
    else {
      if (palette.size < 255) palette.set(hex, palette.size + 1)
      const rgb = parseInt(hex.slice(1), 16)
      out.push(0, rgb >>> 16, (rgb >>> 8) & 255, rgb & 255)
    }
  }
  fraction(h.glow)
  out.push(show.clips.length)
  let lastId = 0
  for (const c of show.clips) {
    const speed = speeds.indexOf(c.speed)
    const sequential = c.id === lastId + 1
    out.push(c.start | c.lane << 6, (c.length - 1) | (speed & 3) << 6,
      patterns.indexOf(c.pattern) | zones.indexOf(c.zone) << 3 | (speed >> 2) << 6 | (sequential ? 0 : 128))
    if (!sequential) {
      let n = c.id
      while (n >= 128) { out.push((n & 127) | 128); n >>>= 7 }
      out.push(n)
    }
    lastId = c.id
    fraction(c.intensity)
    color(c.color)
    color(c.endColor)
    if(extended){
      out.push((c.mask?1:0)|(c.motion?2:0))
      if(c.mask)for(let i=0;i<26;i+=2)out.push(parseInt(c.mask.slice(i,i+2),16))
      if(c.motion)out.push(c.motion.fadeIn,c.motion.fadeOut,c.motion.react|(c.motion.reverse?128:0))
    }
  }
  const bytes = new Uint8Array(out.length + 4)
  bytes.set(out)
  new DataView(bytes.buffer).setUint32(out.length, checksum(out))
  return token(bytes)
}

function unpack(text: string) {
  if (typeof text !== 'string' || text.length > 16384 || !/^[A-Za-z0-9_-]+$/.test(text)) invalid()
  const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
  if (bytes.length < 12 || token(bytes) !== text) invalid()
  const view = new DataView(bytes.buffer)
  const end = bytes.length - 4
  if (checksum(bytes.subarray(0, end)) !== view.getUint32(end)) invalid()
  let pos = 0
  function next() {
    if (pos >= end) invalid()
    return bytes[pos++]
  }
  function fraction() {
    const n = next()
    if (n <= 100) return n / 100
    if (n !== 255 || pos + 8 > end) invalid()
    pos += 8
    return view.getFloat64(pos - 8)
  }
  const palette: string[] = []
  function color() {
    const i = next()
    if (i) return palette[i - 1] ?? invalid()
    const hex = '#' + ((next() << 16) | (next() << 8) | next()).toString(16).padStart(6, '0')
    if (palette.length < 255) palette.push(hex)
    return hex
  }
  const version=next()
  if (version!==1&&version!==2) invalid()
  const length = next()
  const title = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(pos, pos + length))
  pos += length
  const bpm = next(), arrangement = next(), board = next()
  const hardware = {
    layout: layouts[board & 3], caps: caps[(board >>> 2) & 3], finish: finishes[(board >>> 4) & 3],
    switches: switches[board >>> 6], glow: fraction(),
  }
  const count = next()
  const clips = []
  let lastId = 0
  for (let i = 0; i < count; i++) {
    const a = next(), b = next(), c = next()
    let id = lastId + 1
    if (c & 128) {
      id = 0
      for (let shift = 0; ; shift += 7) {
        if (shift > 28) invalid()
        const part = next()
        id += (part & 127) * 2 ** shift
        if (part < 128) break
      }
    }
    lastId = id
    const clip:Record<string,unknown>={
      id, start: a & 63, lane: a >>> 6, length: (b & 63) + 1, pattern: patterns[c & 7],
      zone: zones[(c >>> 3) & 7], speed: speeds[(b >>> 6) | ((c & 64) >>> 4)],
      intensity: fraction(), color: color(), endColor: color(),
    }
    if(version===2){
      const flags=next()
      if(flags>3)invalid()
      if(flags&1)clip.mask=Array.from({length:13},()=>next().toString(16).padStart(2,'0')).join('')
      if(flags&2){
        const fadeIn=next(),fadeOut=next(),react=next()
        clip.motion={fadeIn,fadeOut,react:react&127,reverse:Boolean(react&128)}
      }
    }
    clips.push(clip)
  }
  if (pos !== end) invalid()
  return project({ version: 1, title, bpm, bars: barsOptions[arrangement & 3], track: tracks[arrangement >>> 2], hardware, clips })
}

export function decode(text: string): Show {
  try {
    return unpack(text)
  } catch {
    return invalid()
  }
}

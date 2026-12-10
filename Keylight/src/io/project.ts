import {
  barsOptions, caps, finishes, layouts, maxBpm, minBpm, patterns, speeds,
  switches, tracks, zones, type Clip, type Show,
} from '../contracts.ts'

const storageKey = 'keylight.studio.v1'
const maxJson = 128 * 1024

export function invalid(): never {
  throw new Error('This show is damaged or uses an unsupported format.')
}

function object(x: unknown): Record<string, unknown> {
  if (!x || typeof x !== 'object' || Array.isArray(x)) invalid()
  return x as Record<string, unknown>
}

function oneOf<T>(value: unknown, options: readonly T[]): T {
  // Check index, as a missing field and an invalid table index both yield undefined.
  const index = options.indexOf(value as T)
  if (index === -1) invalid()
  return options[index]
}

function integer(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) invalid()
  return value
}

function fraction(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) invalid()
  return value
}

function color(value: unknown) {
  if (typeof value !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(value)) invalid()
  return value.toLowerCase()
}

export function project(input: unknown): Show {
  const root = object(input)
  const board = object(root.hardware)
  const title = root.title
  if (root.version !== 1 || typeof title !== 'string' || !title.trim() || title.length > 96 ||
    [...title].length > 48 || /[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(title)) invalid()
  const bars = oneOf(root.bars, barsOptions)
  const beats = bars * 4
  if (!Array.isArray(root.clips) || root.clips.length > beats * 3) invalid()
  const ids = new Set<number>()
  const occupied = new Uint8Array(3 * beats)
  const clips = root.clips.map((raw: unknown): Clip => {
    const x = object(raw)
    const id = integer(x.id, 1, 1e9)
    if (ids.has(id)) invalid()
    ids.add(id)
    const lane = oneOf(x.lane, [0, 1, 2] as const)
    const start = integer(x.start, 0, beats - 1)
    const length = integer(x.length, 1, beats - start)
    for (let i = lane * beats + start; i < lane * beats + start + length; i++) {
      if (occupied[i]) invalid()
      occupied[i] = 1
    }
    const extra:Pick<Clip,'mask'|'motion'>={}
    if(x.mask!==undefined){
      if(typeof x.mask!=='string'||!(/^[0-9a-f]{26}$/.test(x.mask))||!/[1-9a-f]/.test(x.mask))invalid()
      extra.mask=x.mask
    }
    if(x.motion!==undefined){
      const m=object(x.motion)
      extra.motion={fadeIn:integer(m.fadeIn,0,16),fadeOut:integer(m.fadeOut,0,16),
        react:integer(m.react,0,100),reverse:oneOf(m.reverse,[true,false])}
    }
    return {
      ...extra,
      id, lane, start, length, pattern: oneOf(x.pattern, patterns), zone: oneOf(x.zone, zones),
      color: color(x.color), endColor: color(x.endColor), speed: oneOf(x.speed, speeds),
      intensity: fraction(x.intensity),
    }
  })
  // Explicit projection prevents file names, audio bytes and transient UI state
  // from surviving any save. The output never inherits imported properties.
  return {
    version: 1, title, bpm: integer(root.bpm, minBpm, maxBpm), bars, track: oneOf(root.track, tracks),
    hardware: {
      layout: oneOf(board.layout, layouts), caps: oneOf(board.caps, caps),
      finish: oneOf(board.finish, finishes), switches: oneOf(board.switches, switches),
      glow: fraction(board.glow),
    },
    clips,
  }
}

export function parse(json: string) {
  if (typeof json !== 'string' || json.length > maxJson) invalid()
  try {
    return project(JSON.parse(json))
  } catch {
    return invalid()
  }
}

export function serialize(show: Show) {
  return JSON.stringify(project(show), null, 2)
}

export function save(show: Show) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(project(show)))
    return true
  } catch {
    return false
  }
}

export function restore(): Show | null {
  try {
    const json = localStorage.getItem(storageKey)
    return json ? parse(json) : null
  } catch {
    return null
  }
}

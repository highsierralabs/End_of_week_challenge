/** Shared edit and import rules. Project only known fields into new records at the trust boundary. */
import {
  ARP_MODES, ARP_RATES, CHORDS, CLIP_BARS, DRUM_LANES, MIX_PARAMS, SCALES, STEPS_PER_BAR,
  TICKS_PER_BAR, clampParam, type ArpSettings, type ChordEvent, type InstrumentKind, type Note,
  type SongKey, type TrackMix,
} from '../contracts';

type Fields = Record<string, unknown>;

export const MAX_CLIP_NOTES = 2048;

export function noteKey(n: Note): string {
  return [n.t, n.d, n.p, n.v].join(',');
}

export function record(x: unknown): Fields {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return {};
  return Object.fromEntries(Object.entries(x));
}

export function safeKey(id: unknown): id is string {
  return typeof id === 'string' && !!id.trim() && id !== 'prototype' && !Object.hasOwn(Object.prototype, id);
}

export function text(x: unknown, fallback: string, limit = 40): string {
  return (typeof x === 'string' && x.trim() ? x.trim().slice(0, limit).trimEnd() : fallback);
}

export function number(x: unknown, min: number, max: number, fallback: number): number {
  return typeof x === 'number' && Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : fallback;
}

export function integer(x: unknown, min: number, max: number, fallback: number): number {
  return Math.round(number(x, min, max, fallback));
}

export function choice<T extends number | string>(x: unknown, choices: readonly T[], fallback: T): T {
  return choices.includes(x as T) ? x as T : fallback;
}

export function clipBars(x: unknown): number {
  return choice(x, CLIP_BARS, 1);
}

export function keyOf(x: unknown): SongKey {
  const k = record(x);
  return {
    root: integer(k.root, 0, 11, 9),
    scale: typeof k.scale === 'string' && Object.hasOwn(SCALES, k.scale) ? k.scale as SongKey['scale'] : 'minor',
  };
}

export function paramMap(x: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, value] of Object.entries(record(x))) {
    if (safeKey(id) && typeof value === 'number' && Number.isFinite(value)) out[id] = value;
  }
  return out;
}

export function mixOf(x: unknown, defaults: TrackMix): TrackMix {
  const fields = record(x);
  const mix = { ...defaults };
  for (const spec of MIX_PARAMS) {
    const key = spec.id.slice(4) as keyof TrackMix;
    const val = fields[key];
    if (key === 'mute' || key === 'solo') {
      if (typeof val === 'boolean') mix[key] = val;
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      mix[key] = clampParam(spec, val);
    }
  }
  return mix;
}

export function arpOf(x: unknown, fallback: ArpSettings): ArpSettings {
  const a = record(x);
  return {
    on: typeof a.on === 'boolean' ? a.on : fallback.on,
    mode: choice(a.mode, ARP_MODES, fallback.mode),
    rate: choice(a.rate, ARP_RATES, fallback.rate),
    octaves: integer(a.octaves, 1, 4, fallback.octaves),
    gate: number(a.gate, 0, 1, fallback.gate),
  };
}

export function notesOf(x: unknown, bars: number, kind: InstrumentKind, limit = MAX_CLIP_NOTES): Note[] {
  const notes: Note[] = [];
  if (!Array.isArray(x)) return notes;
  const end = bars * TICKS_PER_BAR;
  const seen = new Set<string>();
  for (const item of x) {
    const n = record(item);
    if (typeof n.t !== 'number' || !Number.isFinite(n.t) || typeof n.p !== 'number' || !Number.isFinite(n.p)) continue;
    const t = integer(n.t, 0, end - 1, 0);
    const d = integer(n.d, 1, end - t, 1);
    const p = integer(n.p, 0, kind === 'drums' ? DRUM_LANES.length - 1 : 127, 0);
    const v = integer(n.v, 1, 127, 100);
    const note = { t, d, p, v };
    const identity = noteKey(note);
    if (!seen.has(identity)) {
      notes.push(note);
      seen.add(identity);
      if (notes.length === limit) break;
    }
  }
  return notes.sort((a, b) => a.t - b.t || a.p - b.p);
}

export function chordsOf(x: unknown, bars: number): ChordEvent[] {
  if (!Array.isArray(x)) return [];
  const end = bars * STEPS_PER_BAR;
  const chords: ChordEvent[] = [];
  for (const item of x) {
    const c = record(item);
    if (typeof c.root !== 'number' || !Number.isFinite(c.root)) continue;
    const at = integer(c.at, 0, end - 1, 0);
    chords.push({
      at, len: integer(c.len, 1, end - at, 1), root: integer(c.root, 0, 11, 0),
      quality: typeof c.quality === 'string' && Object.hasOwn(CHORDS, c.quality) ? c.quality as ChordEvent['quality'] : 'maj',
    });
  }
  return chords.sort((a, b) => a.at - b.at);
}

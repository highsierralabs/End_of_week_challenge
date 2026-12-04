// Pure helpers behind the instrument, mixer and effects panels (plan T16): how a parameter table
// is split into what the panels draw, the geometry of the small live drawings (envelope, filter
// response, waveform, FM routing), preset "changed" detection, and the keyboard strip's notes.
// No DOM here, so Node tests cover all of it.
//
// Before changing it: the drawings are computed from parameter values alone, never from audio,
// and they promise only a faithful shape, not exact levels; the instruments in src/dsp are the
// truth about the sound. Keep these functions cheap: they run on every knob movement.

import {
  ARP_MODES,
  ARP_RATES,
  DRUM_LANES,
  type ArpMode,
  type InstrumentKind,
  type ParamSpec,
  type SongKey,
  type Track,
  type TrackMix,
  type TrackRole,
  SCALES,
  inScale,
  paramValue,
} from '../../contracts';

// ---------------------------------------------------------------------------------------------
// Layout.

/**
 * The column count that splits `n` controls into rows of nearly equal length when at most `max`
 * fit in a row: 5 controls with room for 4 give 3 + 2, never 4 + 1.
 */
export function balancedColumns(n: number, max: number): number {
  const m = Math.max(1, Math.floor(max));
  if (n <= 0) return 1;
  const rows = Math.ceil(n / m);
  return Math.ceil(n / rows);
}

/** The lane a drum parameter belongs to ("kick.decay" gives 0), or -1 for room and kit ones. */
export function laneOf(id: string): number {
  const dot = id.indexOf('.');
  return dot < 0 ? -1 : (DRUM_LANES as readonly string[]).indexOf(id.slice(0, dot));
}

/** The parameters of one drum lane, in table order. */
export function laneSpecs(specs: readonly ParamSpec[], lane: number): ParamSpec[] {
  return specs.filter((s) => laneOf(s.id) === lane);
}

/** The FM operator a parameter belongs to ("op3.ratio" gives 3), or 0 for the others. */
export function operatorOf(id: string): number {
  const m = /^op(\d+)\./.exec(id);
  return m ? Number(m[1]) : 0;
}

/** The parameters of one FM operator (one-based), in table order. */
export function operatorSpecs(specs: readonly ParamSpec[], op: number): ParamSpec[] {
  return specs.filter((s) => operatorOf(s.id) === op);
}

/** The operator numbers present in a table, ascending. */
export function operatorNumbers(specs: readonly ParamSpec[]): number[] {
  const set = new Set<number>();
  for (const s of specs) {
    const op = operatorOf(s.id);
    if (op > 0) set.add(op);
  }
  return [...set].sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------------------------
// Which small drawing explains a group.

export type DisplayKind =
  | { kind: 'env'; a: string; d: string; s: string; r: string }
  | { kind: 'filter'; cutoff: string; res: string; slope?: string }
  | { kind: 'wave'; shape: string; pw?: string }
  | { kind: 'hit'; decay: string };

/**
 * The drawing for a group, found from its parameter ids: four ids ending in .a .d .s .r with one
 * prefix make an envelope; filter.cutoff with filter.res a filter curve; an enum ending in
 * ".shape", labelled "Shape", whose options name waves a waveform (with a ".pw" of the same
 * prefix for the pulse). The mixer's "Sub shape" is left out: it is not its group's sound.
 * Failing those, a ".decay" in seconds makes a hit: a drum's ring, a reverb's tail.
 */
export function displayFor(specs: readonly ParamSpec[]): DisplayKind | null {
  const ids = new Set(specs.map((s) => s.id));
  for (const s of specs) {
    if (!s.id.endsWith('.a')) continue;
    const p = s.id.slice(0, -2);
    if (ids.has(`${p}.d`) && ids.has(`${p}.s`) && ids.has(`${p}.r`)) return { kind: 'env', a: `${p}.a`, d: `${p}.d`, s: `${p}.s`, r: `${p}.r` };
  }
  if (ids.has('filter.cutoff') && ids.has('filter.res')) {
    return { kind: 'filter', cutoff: 'filter.cutoff', res: 'filter.res', slope: ids.has('filter.slope') ? 'filter.slope' : undefined };
  }
  for (const s of specs) {
    if (!s.id.endsWith('.shape') || s.curve !== 'enum' || s.label !== 'Shape') continue;
    const options = (s.options ?? []).map((o) => o.toLowerCase());
    if (!options.some((o) => WAVE_NAMES.includes(o))) continue;
    const p = s.id.slice(0, -6);
    // ".pw" is a pulse width only beside a shape that has a pulse ("lfo.pw" is an amount).
    return { kind: 'wave', shape: s.id, pw: options.includes('pulse') && ids.has(`${p}.pw`) ? `${p}.pw` : undefined };
  }
  // A decay time in seconds with no envelope around it: a drum's ring or a reverb's tail.
  const decay = specs.find((s) => s.id.endsWith('.decay') && s.unit === 's');
  if (decay) return { kind: 'hit', decay: decay.id };
  return null;
}

// ---------------------------------------------------------------------------------------------
// Envelope drawing.

/** Where times are drawn from: a segment of 1 ms is a sliver, 10 s about four times 100 ms. */
const ENV_T0 = 0.01;
const ENV_TMAX = 10;
/** Share of the width the sustain plateau takes. */
const ENV_HOLD = 0.16;

function segWidth(t: number): number {
  const v = Math.max(0, Math.min(ENV_TMAX, t));
  return 0.02 + Math.log1p(v / ENV_T0) / Math.log1p(ENV_TMAX / ENV_T0);
}

/**
 * Points of an ADSR shape in a unit box: x from 0 to 1 left to right, y from 0 (silence) to 1
 * (peak). Segment widths grow with the log of their time, so 5 ms and 5 s both read; decay and
 * release are drawn as exponential falls, attack as a straight rise. `steps` points per curve.
 */
export function envelopePoints(a: number, d: number, s: number, r: number, steps = 16): [number, number][] {
  const sus = Math.max(0, Math.min(1, s));
  const wa = segWidth(a);
  const wd = segWidth(d);
  const wr = segWidth(r);
  const total = wa + wd + ENV_HOLD + wr;
  const xa = wa / total;
  const xd = xa + wd / total;
  const xs = xd + ENV_HOLD / total;
  const pts: [number, number][] = [[0, 0], [xa, 1]];
  // An exponential fall that lands on its target: shape k makes it read as a decay, not a line.
  const k = 4;
  const fall = (t: number) => (Math.exp(-k * t) - Math.exp(-k)) / (1 - Math.exp(-k));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    pts.push([xa + (xd - xa) * t, sus + (1 - sus) * fall(t)]);
  }
  pts.push([xs, sus]);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    pts.push([xs + (1 - xs) * t, sus * fall(t)]);
  }
  return pts;
}

/**
 * A struck sound's fall to 60 dB down in `decay` seconds, in a unit box like envelopePoints. The
 * time axis is shared by every value of the parameter (log, up to `maxDecay`), so a longer decay
 * reaches further right; after it the line rests at silence.
 */
export function hitPoints(decay: number, maxDecay: number, steps = 32): [number, number][] {
  const d = Math.max(1e-3, Math.min(maxDecay, decay));
  const end = 0.08 + 0.9 * (Math.log1p(d / ENV_T0) / Math.log1p(Math.max(d, maxDecay) / ENV_T0));
  const pts: [number, number][] = [[0, 0], [0.01, 1]];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    // 60 dB is a factor of 1000; shifted so the curve lands exactly on silence at the end.
    pts.push([0.01 + (end - 0.01) * t, (Math.pow(1000, -t) - 0.001) / 0.999]);
  }
  pts.push([1, 0]);
  return pts;
}

// ---------------------------------------------------------------------------------------------
// Filter response drawing.

/** Frequencies for the curve: `n` log-spaced points from 20 Hz to 20 kHz. */
export function logFrequencies(n: number, lo = 20, hi = 20000): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(lo * Math.pow(hi / lo, n === 1 ? 0 : i / (n - 1)));
  return out;
}

/**
 * Gain in dB of the low-pass at `freq`, from the analog prototypes the instrument models: a
 * four-pole ladder 1 / ((1 + s)^4 + 4k) for the 24 dB slope and a two-pole 1 / (s^2 + s/Q + 1)
 * for 12 dB, with s = j f / fc. `res` 0..1 maps to k up to just below self-oscillation. The
 * ladder's real loss of lows at high resonance is kept, as the instrument has it too.
 */
export function filterResponseDb(cutoff: number, res: number, slope24: boolean, freq: number): number {
  const w = freq / Math.max(1, cutoff);
  const r = Math.max(0, Math.min(1, res));
  let re: number;
  let im: number;
  if (slope24) {
    const k = r * 0.95;
    // (1 + jw)^4 = 1 - 6w^2 + w^4 + j(4w - 4w^3)
    re = 1 - 6 * w * w + w ** 4 + 4 * k;
    im = 4 * w - 4 * w ** 3;
  } else {
    const q = 0.707 + r * 9;
    // (jw)^2 + jw/q + 1
    re = 1 - w * w;
    im = w / q;
  }
  const mag = 1 / Math.sqrt(re * re + im * im);
  return 20 * Math.log10(Math.max(1e-9, mag));
}

// ---------------------------------------------------------------------------------------------
// Waveform drawing.

const WAVE_NAMES = ['saw', 'pulse', 'triangle', 'sine', 'square', 'random'];

/** A fixed sequence for "Random", so the drawing does not flicker. */
const RANDOM_STEPS = [0.3, -0.7, 0.85, -0.2, 0.55, -0.9, 0.1, 0.7];

/**
 * One sample of a waveform named by its option label ("Saw", "Pulse", "Triangle", "Sine",
 * "Square", "Random") at `phase` 0..1, in -1..1. `pw` is the pulse width 0..1.
 */
export function waveSample(name: string, phase: number, pw = 0.5): number {
  const p = phase - Math.floor(phase);
  switch (name.toLowerCase()) {
    case 'saw':
      return 1 - 2 * p;
    case 'pulse':
      return p < pw ? 1 : -1;
    case 'square':
      return p < 0.5 ? 1 : -1;
    case 'triangle':
      return p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
    case 'random':
      return RANDOM_STEPS[Math.floor(p * RANDOM_STEPS.length) % RANDOM_STEPS.length]!;
    default:
      return Math.sin(2 * Math.PI * p);
  }
}

// ---------------------------------------------------------------------------------------------
// FM routing diagram.

export interface FmNode {
  op: number;
  /** 0 is the bottom row (carriers); a modulator sits one row above what it modulates. */
  row: number;
  /** Horizontal centre, 0..1. */
  x: number;
  carrier: boolean;
}

export interface FmLayout {
  nodes: FmNode[];
  edges: (readonly [from: number, to: number])[];
  rows: number;
}

/**
 * Places the four operators of an algorithm as a tree: carriers on the bottom row in number
 * order, each modulator one row above the highest operator it feeds, centred over its targets.
 */
export function fmLayout(algo: { carriers: readonly number[]; mods: readonly (readonly [number, number])[] }, ops = 4): FmLayout {
  const row = new Map<number, number>();
  for (let op = 1; op <= ops; op++) row.set(op, 0);
  // Edges run from a higher number to a lower one, so settling in ascending order is enough;
  // repeat to be safe for any order.
  for (let pass = 0; pass < ops; pass++) {
    for (const [from, to] of algo.mods) row.set(from, Math.max(row.get(from) ?? 0, (row.get(to) ?? 0) + 1));
  }
  const x = new Map<number, number>();
  const rows = Math.max(...row.values()) + 1;
  for (let r = 0; r < rows; r++) {
    const inRow = [...row.entries()].filter(([, rr]) => rr === r).map(([op]) => op);
    const want = inRow.map((op) => {
      const targets = algo.mods.filter(([from]) => from === op).map(([, to]) => x.get(to) ?? 0.5);
      return { op, at: targets.length ? targets.reduce((a, b) => a + b, 0) / targets.length : NaN };
    });
    if (r === 0 || want.every((w) => Number.isNaN(w.at))) {
      // Carriers (and free operators) spread evenly in number order.
      inRow.sort((a, b) => a - b).forEach((op, i) => x.set(op, (i + 1) / (inRow.length + 1)));
      continue;
    }
    want.sort((a, b) => (a.at - b.at) || (a.op - b.op));
    const spacing = 1 / (ops + 1);
    const centre = want.reduce((acc, w) => acc + (Number.isNaN(w.at) ? 0.5 : w.at), 0) / want.length;
    const start = Math.min(1 - spacing - (want.length - 1) * spacing, Math.max(spacing, centre - ((want.length - 1) * spacing) / 2));
    want.forEach((w, i) => x.set(w.op, want.length === 1 && !Number.isNaN(w.at) ? w.at : start + i * spacing));
  }
  const nodes: FmNode[] = [];
  for (let op = 1; op <= ops; op++) nodes.push({ op, row: row.get(op) ?? 0, x: x.get(op) ?? 0.5, carrier: algo.carriers.includes(op) });
  return { nodes, edges: algo.mods.map(([f, t]) => [f, t] as const), rows };
}

// ---------------------------------------------------------------------------------------------
// Presets.

/** True when the values differ from the preset's anywhere in the table (missing ids are defaults). */
export function differsFromPreset(specs: readonly ParamSpec[], values: Readonly<Record<string, number>>, preset: Readonly<Record<string, number>>): boolean {
  return changedIds(specs, values, preset).length > 0;
}

/** The ids whose values differ from the preset's. Tiny float differences do not count. */
export function changedIds(specs: readonly ParamSpec[], values: Readonly<Record<string, number>>, preset: Readonly<Record<string, number>>): string[] {
  const out: string[] = [];
  for (const s of specs) {
    const a = paramValue(s, values);
    const b = paramValue(s, preset);
    const tol = Math.max(1e-6, Math.abs(s.max - s.min) * 1e-6);
    if (Math.abs(a - b) > tol) out.push(s.id);
  }
  return out;
}

/** The whole record a rack preset sets: its value or the default for every id of the table. */
export function fullValues(specs: readonly ParamSpec[], values: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of specs) out[s.id] = paramValue(s, values);
  return out;
}

/**
 * What changing a track's instrument would lose: its own parameter values (the new instrument
 * starts from its defaults), and its notes when moving to or from the drum machine (melody
 * pitches are squeezed into the twelve lanes, lanes become very low notes). Empty: nothing.
 */
export function kindChangeLosses(track: Pick<Track, 'params' | 'kind' | 'clips'>, next: InstrumentKind): ('sound' | 'notes')[] {
  if (track.kind === next) return [];
  const out: ('sound' | 'notes')[] = [];
  if (Object.keys(track.params).length > 0) out.push('sound');
  if ((track.kind === 'drums') !== (next === 'drums') && track.clips.some((c) => c.notes.length > 0)) out.push('notes');
  return out;
}

/** Visible names of the instrument kinds, short enough for a phone. */
export const KIND_LABELS: Readonly<Record<InstrumentKind, string>> = { drums: 'Drums', sub: 'Analog', fm: 'FM' };
/** The longer names used in sentences. */
export const KIND_NAMES: Readonly<Record<InstrumentKind, string>> = { drums: 'drum machine', sub: 'analog synth', fm: 'FM synth' };

// ---------------------------------------------------------------------------------------------
// Arpeggiator.

export const ARP_RATE_LABELS: Readonly<Record<number, string>> = { 3: '1/32', 4: '1/16T', 6: '1/16', 8: '1/8T', 12: '1/8', 24: '1/4' };
export const ARP_MODE_LABELS: Readonly<Record<ArpMode, string>> = { up: 'Up', down: 'Down', upDown: 'Up and down', asPlayed: 'As played', random: 'Random' };
export const ARP_RATE_OPTIONS = ARP_RATES.map((r) => ({ value: r as number, label: ARP_RATE_LABELS[r] ?? String(r) }));
export const ARP_MODE_OPTIONS = ARP_MODES.map((m) => ({ value: m, label: ARP_MODE_LABELS[m] }));
/** The gate as a knob: percent of a step. */
export const ARP_GATE_SPEC: ParamSpec = { id: 'arp.gate', label: 'Gate', group: 'Arpeggiator', min: 0, max: 100, def: 50, curve: 'lin', unit: '%', hint: 'How long each note of the run lasts, as a share of a step.' };

// ---------------------------------------------------------------------------------------------
// Mixer strip.

/** The value of a "mix.*" parameter in a strip, mute and solo as 0 or 1. */
export function mixValue(mix: TrackMix, id: string): number {
  const key = id.slice(4) as keyof TrackMix;
  const v = mix[key];
  return typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'number' ? v : 0;
}

/** The strip fields a "mix.*" parameter sets. */
export function mixPatch(id: string, value: number): Partial<TrackMix> {
  const key = id.slice(4) as keyof TrackMix;
  if (key === 'mute' || key === 'solo') return { [key]: value >= 0.5 };
  return { [key]: value };
}

/** Gain reduction in dB (0 or negative) as a bar length 0..1 over `range` dB. */
export function reductionNorm(db: number, range = 12): number {
  if (!Number.isFinite(db)) return 0;
  return Math.max(0, Math.min(1, -db / range));
}

// ---------------------------------------------------------------------------------------------
// Keyboard strip.

/** Computer keys, in semitone order from the strip's first C. */
export const CHROMATIC_KEYS = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j', 'k'] as const;
/** With key lock on, the home row plays successive notes of the key. */
export const SCALE_KEYS = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k'] as const;

export interface StripKey {
  pitch: number;
  black: boolean;
  /** The key's tonic: drawn marked. */
  root: boolean;
}

/** The lowest C (or, with key lock, the key's root) at or above which the strip starts for a role. */
export function baseOctave(role: TrackRole): number {
  return role === 'bass' ? 36 : 60;
}

/**
 * The strip's keys. Without key lock: every semitone from `base` (a C) for `span` semitones,
 * plus the top note. With key lock: only notes of the key, starting from the key's root in the
 * octave of `base`, `count` of them.
 */
export function stripKeys(base: number, keyLock: boolean, key: SongKey, span: number, count: number): StripKey[] {
  const out: StripKey[] = [];
  const isRoot = (p: number) => ((p - key.root) % 12 + 12) % 12 === 0;
  if (!keyLock) {
    for (let p = base; p <= base + span; p++) {
      const pc = ((p % 12) + 12) % 12;
      out.push({ pitch: p, black: [1, 3, 6, 8, 10].includes(pc), root: isRoot(p) });
    }
    return out;
  }
  for (const p of scaleRun(base, key, count)) out.push({ pitch: p, black: false, root: isRoot(p) });
  return out;
}

/**
 * `count` successive notes of the key, starting on its tonic: the highest tonic at or below
 * `base`, so the strip keeps the first version's register (A minor on a bass from A1); only when
 * that tonic would be below pitch 0, the lowest tonic at or above `base`. So the strip always
 * starts on the tonic, also at the bottom of the range. Notes above 127 are left out.
 */
export function scaleRun(base: number, key: SongKey, count: number): number[] {
  const out: number[] = [];
  let p = base - ((((base - key.root) % 12) + 12) % 12);
  if (p < 0) p += 12 * Math.ceil(-p / 12);
  while (out.length < count && p <= 127) {
    if (inScale(p, key.root, key.scale)) out.push(p);
    p++;
  }
  return out;
}

/**
 * The note a computer key plays, or null. Without key lock A W S E D F T G Y H U J K are the
 * semitones from `base` up an octave; with it A S D F G H J K are successive notes of the key
 * from its root, and the upper row is silent so every key sounds in key.
 */
export function computerKeyNote(key: string, base: number, keyLock: boolean, songKey: SongKey): number | null {
  const k = key.toLowerCase();
  if (!keyLock) {
    const i = (CHROMATIC_KEYS as readonly string[]).indexOf(k);
    return i < 0 ? null : clampPitch(base + i);
  }
  const i = (SCALE_KEYS as readonly string[]).indexOf(k);
  if (i < 0) return null;
  return scaleRun(base, songKey, i + 1)[i] ?? null;
}

function clampPitch(p: number): number | null {
  return p >= 0 && p <= 127 ? p : null;
}

/** How many notes of the key there are per octave. */
export function scaleSize(key: SongKey): number {
  return SCALES[key.scale].length;
}

// ---------------------------------------------------------------------------------------------
// Auditioning a sound.

export interface PhraseNote {
  /** Milliseconds from the start. */
  at: number;
  len: number;
  pitch: number;
  velocity: number;
}

/**
 * What plays when a preset is picked: a short drum groove for a kit, a chord for pads and
 * chords, a rising root, fifth and octave for the rest, in the key of the song.
 */
export function auditionPhrase(kind: InstrumentKind, role: TrackRole, key: SongKey): PhraseNote[] {
  if (kind === 'drums') {
    const step = 140;
    const hits: [number, number][] = [[0, 0], [4, 1], [1, 2], [4, 3], [0, 4], [4, 5], [1, 6], [5, 7]];
    return hits.map(([lane, i]) => ({ at: i * step, len: 100, pitch: lane, velocity: lane === 1 ? 0.9 : 0.8 }));
  }
  const base = baseOctave(role);
  const root = base + (((key.root - base) % 12) + 12) % 12;
  const third = inScale(root + 3, key.root, key.scale) ? 3 : 4;
  if (role === 'pad' || role === 'chords') {
    return [0, third, 7, 12].map((iv) => ({ at: 0, len: 900, pitch: root + iv, velocity: 0.8 }));
  }
  return [0, 7, 12].map((iv, i) => ({ at: i * 170, len: 150, pitch: root + iv, velocity: 0.85 }));
}

// The sequencer's compiler: turns one section of a Song into one sorted list of note events per
// track, in swung ticks from the section start. Everything musical about timing happens here, once,
// when a song arrives; the play loop only walks these lists. Compiling allocates; playing does not.
//
// Before changing: the order of the steps is part of the sound. Clips are looped and cut at the
// section end, then the arpeggiator runs on the placed notes, then swing warps every start and end,
// then the 1 ms minimum length, the cut at the section end and the same-pitch rule are applied. The
// sort puts a note-off before a note-on at the same tick, so a retriggered pitch is released first.
// CompileCache reuses a compiled track only when every input listed in TrackKey is equal by value:
// anything new that compileTrack reads must be added to TrackKey, or edits to it will go unheard.

import {
  ARP_MODES,
  type ArpMode,
  type Clip,
  DRUM_LANES,
  type Note,
  SWING_MAX,
  type Song,
  TICKS_PER_BAR,
  type Track,
  secondsPerTick,
  swingTick,
} from '../../contracts';
import { hash3, mix32 } from './hash';

/** The events of one track in one section, as parallel arrays sorted by tick, offs first. */
export interface CompiledTrack {
  readonly trackId: string;
  readonly drums: boolean;
  readonly count: number;
  /** Swung tick from the section start, fractional. */
  readonly tick: Float64Array;
  /** 1 for a note-on, 0 for a note-off. */
  readonly on: Uint8Array;
  /** MIDI pitch, or the drum lane on a drum track. */
  readonly pitch: Uint8Array;
  /** Velocity 0..1 (0 on note-offs). */
  readonly velocity: Float32Array;
}

export interface CompiledSection {
  readonly index: number;
  /** Section length in ticks (bars * 96). Swing leaves it unchanged. */
  readonly lengthTicks: number;
  /** One entry per song track, in track order. */
  readonly tracks: readonly CompiledTrack[];
}

/** A note placed in the section, straight ticks, before swing. */
interface Placed {
  start: number;
  end: number;
  pitch: number;
  vel: number;
}

interface RawEvent {
  tick: number;
  on: number;
  pitch: number;
  vel: number;
  seq: number;
}

/** Clamp a number into [lo, hi]; NaN becomes lo. */
function clamp(v: number, lo: number, hi: number): number {
  return v >= lo ? (v <= hi ? v : hi) : lo;
}

/** The song's swing, clamped to the contract's range. */
export function songSwing(song: Song): number {
  return clamp(song.swing, 0, SWING_MAX);
}

/** The 1 ms minimum note length in ticks at the song's tempo. */
export function minTicksFor(song: Song): number {
  const bpm = Number.isFinite(song.bpm) && song.bpm > 0 ? song.bpm : 120;
  return 0.001 / secondsPerTick(bpm);
}

/** Section length in ticks; negative or broken bar counts count as empty. */
export function sectionTicks(song: Song, sectionIndex: number): number {
  const s = song.sections[sectionIndex];
  if (!s) return 0;
  const bars = Math.floor(s.bars);
  return bars > 0 ? bars * TICKS_PER_BAR : 0;
}

/** The clip a track plays in a section, or null for silence (no entry, unknown id, broken length). */
function clipFor(song: Song, track: Track, sectionIndex: number): Clip | null {
  const section = song.sections[sectionIndex];
  if (!section) return null;
  const clipId = section.clips[track.id];
  if (clipId === undefined) return null;
  const clip = track.clips.find((c) => c.id === clipId);
  if (!clip) return null;
  return Math.floor(clip.bars) > 0 ? clip : null;
}

/** Place a clip in a section: looped for the section's length, cut at its end. */
function placeClip(clip: Clip | null, drums: boolean, length: number): Placed[] {
  const out: Placed[] = [];
  if (!clip || length <= 0) return out;
  const clipLen = Math.floor(clip.bars) * TICKS_PER_BAR;
  for (let rep = 0; rep * clipLen < length; rep++) {
    for (const n of clip.notes) {
      if (!Number.isFinite(n.t) || !Number.isFinite(n.d) || !Number.isFinite(n.p) || !Number.isFinite(n.v)) continue;
      const t = Math.round(n.t);
      if (t < 0 || t >= clipLen) continue;
      const p = Math.round(n.p);
      if (drums ? p < 0 || p >= DRUM_LANES.length : p < 0 || p > 127) continue;
      const start = rep * clipLen + t;
      if (start >= length) continue;
      const end = Math.min(length, start + Math.max(0, Math.round(n.d)));
      out.push({ start, end, pitch: p, vel: clamp(n.v / 127, 0, 1) });
    }
  }
  return out;
}

/** The arpeggiator settings as the compiler reads them (clamped, defaulted). */
interface ArpRead {
  mode: ArpMode;
  rate: number;
  octaves: number;
  gate: number;
}

function readArp(track: Track): ArpRead {
  const arp = track.arp;
  return {
    mode: (ARP_MODES as readonly string[]).includes(arp.mode) ? arp.mode : 'up',
    rate: Math.max(1, Math.round(Number.isFinite(arp.rate) ? arp.rate : 6)),
    octaves: clamp(Math.round(Number.isFinite(arp.octaves) ? arp.octaves : 1), 1, 4),
    // The stored range, 0..1: the 1 ms minimum applied later is the only floor (review finding 13).
    gate: clamp(Number.isFinite(arp.gate) ? arp.gate : 0.5, 0, 1),
  };
}

/**
 * The arpeggiator, exactly as the comment on ArpSettings says: at every multiple of `rate` ticks
 * from the section start, take the clip notes sounding then, order them, repeat them over
 * `octaves` octaves upward and play entry k, k counting the steps since the earliest of them began.
 *
 * The held notes are found by a sweep (notes join at their start, leave at their end), and the
 * ordered run is rebuilt only when that set changes, through a per-pitch table: a pitch held twice
 * keeps the note that began first (input order breaks a tie), which is what sorting the held notes
 * and skipping repeated pitches gave in the first version.
 */
function arpeggiate(placed: readonly Placed[], arp: ArpRead, seed: number, trackIndex: number, length: number): Placed[] {
  const { mode, rate, octaves, gate } = arp;
  const out: Placed[] = [];
  const order = placed.map((_, i) => i).sort((a, b) => placed[a]!.start - placed[b]!.start || a - b);
  const active: number[] = [];
  const first = new Int32Array(128);
  const chosen: number[] = [];
  const list: number[] = [];
  const vels: number[] = [];
  let next = 0;
  let minEnd = Infinity;
  let dirty = true;
  let earliest = Infinity;
  for (let s = 0; s < length; s += rate) {
    if (s >= minEnd) {
      let w = 0;
      minEnd = Infinity;
      for (let r = 0; r < active.length; r++) {
        const i = active[r]!;
        const end = placed[i]!.end;
        if (end > s) {
          active[w++] = i;
          if (end < minEnd) minEnd = end;
        }
      }
      active.length = w;
      dirty = true;
    }
    while (next < order.length && placed[order[next]!]!.start <= s) {
      const i = order[next++]!;
      const end = placed[i]!.end;
      if (end > s) {
        active.push(i);
        if (end < minEnd) minEnd = end;
        dirty = true;
      }
    }
    if (dirty) {
      dirty = false;
      list.length = 0;
      vels.length = 0;
      earliest = Infinity;
      first.fill(-1);
      for (const i of active) {
        const n = placed[i]!;
        if (n.start < earliest) earliest = n.start;
        const f = first[n.pitch]!;
        if (f < 0 || n.start < placed[f]!.start || (n.start === placed[f]!.start && i < f)) first[n.pitch] = i;
      }
      chosen.length = 0;
      for (let p = 0; p < 128; p++) if (first[p]! >= 0) chosen.push(first[p]!);
      // Pitch order comes from the table; asPlayed orders by start, then pitch, then input order.
      if (mode === 'asPlayed') chosen.sort((a, b) => placed[a]!.start - placed[b]!.start || placed[a]!.pitch - placed[b]!.pitch || a - b);
      for (let o = 0; o < octaves; o++) {
        for (const i of chosen) {
          const p = placed[i]!.pitch + 12 * o;
          if (p > 127) continue;
          list.push(p);
          vels.push(placed[i]!.vel);
        }
      }
    }
    if (list.length === 0) continue;
    const k = s / rate - Math.ceil(earliest / rate);
    let index: number;
    const len = list.length;
    if (mode === 'down') index = len - 1 - (k % len);
    else if (mode === 'upDown') {
      const cycle = len > 1 ? 2 * len - 2 : 1;
      const c = k % cycle;
      index = c < len ? c : cycle - c;
    } else if (mode === 'random') index = hash3(seed, trackIndex, s) % len;
    else index = k % len;
    out.push({ start: s, end: Math.min(length, s + gate * rate), pitch: list[index]!, vel: vels[index]! });
  }
  return out;
}

/** A compiled track, and the shortest swung note length in it before the 1 ms minimum. */
interface TrackResult {
  compiled: CompiledTrack;
  shortest: number;
}

function compileTrack(song: Song, sectionIndex: number, trackIndex: number, length: number, swing: number, minTicks: number): TrackResult {
  const track = song.tracks[trackIndex]!;
  const drums = track.kind === 'drums';
  let placed = placeClip(clipFor(song, track, sectionIndex), drums, length);
  if (!drums && track.arp.on) placed = arpeggiate(placed, readArp(track), Number.isFinite(song.seed) ? song.seed : 0, trackIndex, length);
  const raw: RawEvent[] = [];
  let seq = 0;
  let shortest = Infinity;
  if (drums) {
    for (const n of placed) raw.push({ tick: swingTick(n.start, swing), on: 1, pitch: n.pitch, vel: n.vel, seq: seq++ });
  } else {
    // Swing, then the minimum length, then the cut at the section end.
    const notes = placed.map((n) => {
      const start = swingTick(n.start, swing);
      const swungEnd = swingTick(n.end, swing);
      if (swungEnd - start < shortest) shortest = swungEnd - start;
      let end = Math.max(swungEnd, start + minTicks);
      if (end > length) end = length;
      return { start, end, pitch: n.pitch, vel: n.vel };
    });
    notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    // A pitch that starts again while still sounding: the earlier note ends where the new one starts.
    const lastOfPitch = new Map<number, { start: number; end: number }>();
    for (const n of notes) {
      const prev = lastOfPitch.get(n.pitch);
      if (prev && prev.end > n.start) prev.end = n.start;
      lastOfPitch.set(n.pitch, n);
    }
    for (const n of notes) {
      raw.push({ tick: n.start, on: 1, pitch: n.pitch, vel: n.vel, seq: seq++ });
      raw.push({ tick: n.end, on: 0, pitch: n.pitch, vel: 0, seq: seq++ });
    }
  }
  raw.sort((a, b) => a.tick - b.tick || a.on - b.on || a.pitch - b.pitch || a.seq - b.seq);
  const count = raw.length;
  const tick = new Float64Array(count);
  const on = new Uint8Array(count);
  const pitch = new Uint8Array(count);
  const velocity = new Float32Array(count);
  raw.forEach((e, i) => {
    tick[i] = e.tick;
    on[i] = e.on;
    pitch[i] = e.pitch;
    velocity[i] = e.vel;
  });
  return { compiled: { trackId: track.id, drums, count, tick, on, pitch, velocity }, shortest };
}

/** Compile one section of a song: one sorted event list per track. Pure; the song is not touched. */
export function compileSection(song: Song, sectionIndex: number): CompiledSection {
  const length = sectionTicks(song, sectionIndex);
  const swing = songSwing(song);
  const minTicks = minTicksFor(song);
  const tracks: CompiledTrack[] = [];
  for (let i = 0; i < song.tracks.length; i++) tracks.push(compileTrack(song, sectionIndex, i, length, swing, minTicks).compiled);
  return { index: sectionIndex, lengthTicks: length, tracks };
}

/** True when two compiled tracks hold the same events. */
export function sameEvents(a: CompiledTrack | undefined, b: CompiledTrack | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.count !== b.count || a.drums !== b.drums) return false;
  for (let i = 0; i < a.count; i++) {
    if (a.tick[i] !== b.tick[i] || a.on[i] !== b.on[i] || a.pitch[i] !== b.pitch[i] || a.velocity[i] !== b.velocity[i]) return false;
  }
  return true;
}

// ---------------------------------------------------------------- the cache

/**
 * Everything compileTrack reads for one track in one section, by value. A song message arrives as
 * a structured clone, so nothing can be recognised by identity: two keys are the same when these
 * fields are equal and the clip's notes are equal note by note. The tempo is not a field: it only
 * enters through the 1 ms minimum, and `shortest` says when that minimum touched nothing.
 */
interface TrackKey {
  trackId: string;
  drums: boolean;
  length: number;
  clipBars: number;
  notes: readonly Note[] | null;
  /** Arpeggiator fields; all zero / 'up' when it is off or the track is a drum track. */
  arp: boolean;
  mode: ArpMode;
  rate: number;
  octaves: number;
  gate: number;
  /** Only a random arpeggio reads the seed and the track index; 0 otherwise. */
  seed: number;
  trackIndex: number;
  swing: number;
}

interface Entry extends TrackKey {
  hash: number;
  minTicks: number;
  shortest: number;
  compiled: CompiledTrack;
}

/** Margin, in ticks, by which every note must exceed the 1 ms minimum for the tempo not to matter. */
const MIN_MARGIN = 1e-6;

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);

function addNum(h: number, x: number): number {
  if ((x | 0) === x) return Math.imul(h ^ x, 0x01000193);
  f64[0] = x;
  h = Math.imul(h ^ u32[0]!, 0x01000193);
  return Math.imul(h ^ u32[1]!, 0x01000193);
}

function addString(h: number, text: string): number {
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h;
}

function hashNotes(notes: readonly Note[]): number {
  let h = 0x811c9dc5 ^ notes.length;
  for (const n of notes) {
    h = addNum(h, n.t);
    h = addNum(h, n.d);
    h = addNum(h, n.p);
    h = addNum(h, n.v);
  }
  return mix32(h);
}

function sameNotes(a: readonly Note[] | null, b: readonly Note[] | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.t !== y.t || x.d !== y.d || x.p !== y.p || x.v !== y.v) return false;
  }
  return true;
}

function sameKey(e: Entry, k: TrackKey): boolean {
  return (
    e.trackId === k.trackId &&
    e.drums === k.drums &&
    e.length === k.length &&
    e.clipBars === k.clipBars &&
    e.arp === k.arp &&
    e.mode === k.mode &&
    e.rate === k.rate &&
    e.octaves === k.octaves &&
    e.gate === k.gate &&
    e.seed === k.seed &&
    e.trackIndex === k.trackIndex &&
    e.swing === k.swing &&
    sameNotes(e.notes, k.notes)
  );
}

/** True when an entry compiled at one tempo holds what compiling at `minTicks` would give. */
function tempoFits(e: Entry, minTicks: number): boolean {
  if (e.minTicks === minTicks) return true;
  const limit = e.shortest - MIN_MARGIN;
  return e.minTicks <= limit && minTicks <= limit;
}

/**
 * Compiles a whole song, reusing every track-in-section whose inputs are unchanged since the last
 * song (or that repeats one compiled earlier in the same song: sections that share a clip). Only
 * the entries the current song uses are kept, so the cache never outgrows one song.
 */
export class CompileCache {
  private entries = new Map<number, Entry[]>();
  /** Tracks compiled (not reused) by the last `compileSong`; for tests and measurements. */
  lastCompiled = 0;

  compileSong(song: Song): CompiledSection[] {
    const swing = songSwing(song);
    const minTicks = minTicksFor(song);
    const seed = Number.isFinite(song.seed) ? song.seed : 0;
    const kept = new Map<number, Entry[]>();
    const noteHashes = new Map<readonly Note[], number>();
    let compiled = 0;
    const sections: CompiledSection[] = [];
    for (let si = 0; si < song.sections.length; si++) {
      const length = sectionTicks(song, si);
      const tracks: CompiledTrack[] = [];
      for (let ti = 0; ti < song.tracks.length; ti++) {
        const track = song.tracks[ti]!;
        const drums = track.kind === 'drums';
        const clip = length > 0 ? clipFor(song, track, si) : null;
        const arpOn = !drums && track.arp.on && clip !== null;
        const arp = arpOn ? readArp(track) : null;
        const random = arp !== null && arp.mode === 'random';
        const key: TrackKey = {
          trackId: track.id,
          drums,
          length,
          clipBars: clip ? Math.floor(clip.bars) : 0,
          notes: clip ? clip.notes : null,
          arp: arpOn,
          mode: arp ? arp.mode : 'up',
          rate: arp ? arp.rate : 0,
          octaves: arp ? arp.octaves : 0,
          gate: arp ? arp.gate : 0,
          seed: random ? seed : 0,
          trackIndex: random ? ti : 0,
          swing: clip ? swing : 0,
        };
        let h = addString(0x811c9dc5, key.trackId);
        h = addNum(h, (drums ? 1 : 0) | (arpOn ? 2 : 0));
        h = addNum(h, length);
        h = addNum(h, key.clipBars);
        if (key.notes) {
          let nh = noteHashes.get(key.notes);
          if (nh === undefined) noteHashes.set(key.notes, (nh = hashNotes(key.notes)));
          h = addNum(h, nh);
        }
        h = addString(h, key.mode);
        h = addNum(h, key.rate);
        h = addNum(h, key.octaves);
        h = addNum(h, key.gate);
        h = addNum(h, key.seed);
        h = addNum(h, key.trackIndex);
        h = mix32(addNum(h, key.swing));
        let entry = find(kept, h, key, minTicks);
        if (!entry) {
          entry = find(this.entries, h, key, minTicks);
          if (!entry) {
            const r = compileTrack(song, si, ti, length, swing, minTicks);
            compiled++;
            entry = { ...key, hash: h, minTicks, shortest: r.shortest, compiled: r.compiled };
          }
          const bucket = kept.get(h);
          if (bucket) bucket.push(entry);
          else kept.set(h, [entry]);
        }
        tracks.push(entry.compiled);
      }
      sections.push({ index: si, lengthTicks: length, tracks });
    }
    this.entries = kept;
    this.lastCompiled = compiled;
    return sections;
  }
}

function find(map: Map<number, Entry[]>, h: number, key: TrackKey, minTicks: number): Entry | undefined {
  const bucket = map.get(h);
  if (!bucket) return undefined;
  for (const e of bucket) if (sameKey(e, key) && tempoFits(e, minTicks)) return e;
  return undefined;
}

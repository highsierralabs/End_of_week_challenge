// The sequencer's compiler: turns one section of a Song into one sorted list of note events per
// track, in swung ticks from the section start. Everything musical about timing happens here, once,
// when a song arrives; the play loop only walks these lists. Compiling allocates; playing does not.
//
// Before changing: the order of the steps is part of the sound. Clips are looped and cut at the
// section end, then the arpeggiator runs on the placed notes, then swing warps every start and end,
// then the 1 ms minimum length, the cut at the section end and the same-pitch rule are applied. The
// sort puts a note-off before a note-on at the same tick, so a retriggered pitch is released first.

import {
  ARP_MODES,
  type ArpMode,
  DRUM_LANES,
  SWING_MAX,
  type Song,
  TICKS_PER_BAR,
  type Track,
  secondsPerTick,
  swingTick,
} from '../../contracts';
import { hash3 } from './hash';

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

/** Section length in ticks; negative or broken bar counts count as empty. */
export function sectionTicks(song: Song, sectionIndex: number): number {
  const s = song.sections[sectionIndex];
  if (!s) return 0;
  const bars = Math.floor(s.bars);
  return bars > 0 ? bars * TICKS_PER_BAR : 0;
}

/** Place a track's clip in a section: looped for the section's length, cut at its end. */
function placeClip(song: Song, track: Track, sectionIndex: number, length: number): Placed[] {
  const section = song.sections[sectionIndex];
  const out: Placed[] = [];
  if (!section || length <= 0) return out;
  const clipId = section.clips[track.id];
  if (clipId === undefined) return out;
  const clip = track.clips.find((c) => c.id === clipId);
  if (!clip) return out;
  const clipBars = Math.floor(clip.bars);
  if (!(clipBars > 0)) return out;
  const clipLen = clipBars * TICKS_PER_BAR;
  const drums = track.kind === 'drums';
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

/**
 * The arpeggiator, exactly as the comment on ArpSettings says: at every multiple of `rate` ticks
 * from the section start, take the clip notes sounding then, order them, repeat them over
 * `octaves` octaves upward and play entry k, k counting the steps since the earliest of them began.
 */
export function arpeggiate(placed: readonly Placed[], song: Song, trackIndex: number, track: Track, length: number): Placed[] {
  const arp = track.arp;
  const rate = Math.max(1, Math.round(Number.isFinite(arp.rate) ? arp.rate : 6));
  const octaves = clamp(Math.round(Number.isFinite(arp.octaves) ? arp.octaves : 1), 1, 4);
  const gate = clamp(Number.isFinite(arp.gate) ? arp.gate : 0.5, 0.05, 1);
  const mode: ArpMode = (ARP_MODES as readonly string[]).includes(arp.mode) ? arp.mode : 'up';
  const seed = Number.isFinite(song.seed) ? song.seed : 0;
  const out: Placed[] = [];
  const held: Placed[] = [];
  const list: number[] = [];
  const vels: number[] = [];
  for (let s = 0; s < length; s += rate) {
    held.length = 0;
    let earliest = Infinity;
    for (const n of placed) {
      if (n.start <= s && s < n.end) {
        held.push(n);
        if (n.start < earliest) earliest = n.start;
      }
    }
    if (held.length === 0) continue;
    if (mode === 'asPlayed') held.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
    else held.sort((a, b) => a.pitch - b.pitch || a.start - b.start);
    // One entry per pitch: a doubled note does not get two steps.
    list.length = 0;
    vels.length = 0;
    for (let o = 0; o < octaves; o++) {
      for (let i = 0; i < held.length; i++) {
        const n = held[i]!;
        let dup = false;
        for (let j = 0; j < i; j++) if (held[j]!.pitch === n.pitch) dup = true;
        if (dup) continue;
        const p = n.pitch + 12 * o;
        if (p > 127) continue;
        list.push(p);
        vels.push(n.vel);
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

/** Compile one section of a song: one sorted event list per track. Pure; the song is not touched. */
export function compileSection(song: Song, sectionIndex: number): CompiledSection {
  const length = sectionTicks(song, sectionIndex);
  const swing = songSwing(song);
  const bpm = Number.isFinite(song.bpm) && song.bpm > 0 ? song.bpm : 120;
  const minTicks = 0.001 / secondsPerTick(bpm);
  const tracks: CompiledTrack[] = [];
  song.tracks.forEach((track, trackIndex) => {
    const drums = track.kind === 'drums';
    let placed = placeClip(song, track, sectionIndex, length);
    if (!drums && track.arp.on) placed = arpeggiate(placed, song, trackIndex, track, length);
    const raw: RawEvent[] = [];
    let seq = 0;
    if (drums) {
      for (const n of placed) raw.push({ tick: swingTick(n.start, swing), on: 1, pitch: n.pitch, vel: n.vel, seq: seq++ });
    } else {
      // Swing, then the minimum length, then the cut at the section end.
      const notes = placed.map((n) => {
        const start = swingTick(n.start, swing);
        let end = Math.max(swingTick(n.end, swing), start + minTicks);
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
    tracks.push({ trackId: track.id, drums, count, tick, on, pitch, velocity });
  });
  return { index: sectionIndex, lengthTicks: length, tracks };
}

/** True when two compiled tracks hold the same events. */
export function sameEvents(a: CompiledTrack | undefined, b: CompiledTrack | undefined): boolean {
  if (!a || !b) return a === b;
  if (a.count !== b.count || a.drums !== b.drums) return false;
  for (let i = 0; i < a.count; i++) {
    if (a.tick[i] !== b.tick[i] || a.on[i] !== b.on[i] || a.pitch[i] !== b.pitch[i] || a.velocity[i] !== b.velocity[i]) return false;
  }
  return true;
}

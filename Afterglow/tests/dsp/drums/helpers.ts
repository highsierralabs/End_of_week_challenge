// Rendering and measurement helpers for the drum machine tests: play a list of hits into a buffer
// at exact sample times, and read peak, onset, length, spectrum centroid and pitch from it.
// Before changing anything here, know that `play` splits blocks at every hit, as the engine does,
// so a hit at sample t is struck between frames t - 1 and t; and that ROOM_OFF is what the plan's
// "with the room off" means in every test.

import { DRUM_LANES } from '../../../src/contracts';
import { fft } from '../../../src/dsp/core';
import { DrumMachine } from '../../../src/dsp/drums';

export const SR = 48000;

export type Hit = { at: number; lane: number; velocity?: number };

export const ROOM_OFF: Readonly<Record<string, number>> = { 'room.level': -60 };

export function lane(name: (typeof DRUM_LANES)[number]): number {
  return DRUM_LANES.indexOf(name);
}

export function machine(params: Readonly<Record<string, number>> = {}, seed = 1, sr = SR): DrumMachine {
  const d = new DrumMachine(sr, seed);
  for (const [id, v] of Object.entries(params)) d.setParam(id, v);
  return d;
}

export type Stereo = { l: Float32Array; r: Float32Array };

/** Render `seconds` of the machine with the hits, in blocks of at most `block` frames. */
export function play(d: DrumMachine, seconds: number, hits: readonly Hit[], block = 128, sr = SR): Stereo {
  const n = Math.round(seconds * sr);
  const l = new Float32Array(n);
  const r = new Float32Array(n);
  const sorted = [...hits].sort((a, b) => a.at - b.at);
  let h = 0;
  let i = 0;
  while (i < n) {
    while (h < sorted.length && sorted[h]!.at <= i) {
      const hit = sorted[h]!;
      d.noteOn(hit.lane, hit.velocity ?? 1);
      h++;
    }
    let end = Math.min(n, i + block);
    if (h < sorted.length && sorted[h]!.at < end) end = Math.max(i + 1, sorted[h]!.at);
    d.process(l, r, i, end);
    i = end;
  }
  return { l, r };
}

/** One hit on one lane, at sample 0, with the room off unless `params` says otherwise. */
export function hit(laneIndex: number, params: Readonly<Record<string, number>> = {}, seconds = 1, velocity = 1): Stereo {
  return play(machine({ ...ROOM_OFF, ...params }), seconds, [{ at: 0, lane: laneIndex, velocity }]);
}

export function mid(s: Stereo): Float64Array {
  const out = new Float64Array(s.l.length);
  for (let i = 0; i < out.length; i++) out[i] = 0.5 * (s.l[i]! + s.r[i]!);
  return out;
}

export function peakAbs(x: ArrayLike<number>, from = 0, to = x.length): number {
  let m = 0;
  for (let i = from; i < to; i++) {
    const a = Math.abs(x[i]!);
    if (a > m) m = a;
  }
  return m;
}

export function db(x: number): number {
  return 20 * Math.log10(Math.max(1e-12, x));
}

export function peakDb(s: Stereo): number {
  return db(Math.max(peakAbs(s.l), peakAbs(s.r)));
}

/** First sample whose magnitude exceeds `threshold`; -1 if none. */
export function onset(x: ArrayLike<number>, threshold = 1e-3): number {
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]!) > threshold) return i;
  return -1;
}

/** Index just after the last sample whose magnitude exceeds `threshold` (0 if none). */
export function lastAbove(x: ArrayLike<number>, threshold: number): number {
  for (let i = x.length - 1; i >= 0; i--) if (Math.abs(x[i]!) > threshold) return i + 1;
  return 0;
}

/** Seconds from the start until the signal stays below `dbBelowPeak` under its own peak. */
export function lengthS(x: ArrayLike<number>, dbBelowPeak = 60, sr = SR): number {
  const p = peakAbs(x);
  return lastAbove(x, p * Math.pow(10, -dbBelowPeak / 20)) / sr;
}

export function slice(x: Float64Array | Float32Array, fromS: number, toS: number, sr = SR): Float64Array {
  const a = Math.round(fromS * sr);
  const b = Math.min(x.length, Math.round(toS * sr));
  const out = new Float64Array(Math.max(0, b - a));
  for (let i = a; i < b; i++) out[i - a] = x[i]!;
  return out;
}

/**
 * Power spectrum (squared magnitudes) of the first `size` samples, zero-padded, with no window: a
 * drum hit starts at the front of the buffer and dies inside it, so a window would only weight
 * its tail over its attack.
 */
export function power(x: ArrayLike<number>, size = 32768): Float64Array {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < Math.min(size, x.length); i++) re[i] = x[i]!;
  fft(re, im);
  const p = new Float64Array(size / 2);
  for (let k = 0; k < size / 2; k++) p[k] = re[k]! * re[k]! + im[k]! * im[k]!;
  return p;
}

/** Fraction of the signal's energy between loHz and hiHz. */
export function energyFraction(x: ArrayLike<number>, loHz: number, hiHz: number, sr = SR, size = 32768): number {
  const p = power(x, size);
  const bin = sr / size;
  let inBand = 0;
  let total = 0;
  for (let k = 1; k < p.length; k++) {
    total += p[k]!;
    const f = k * bin;
    if (f >= loHz && f < hiHz) inBand += p[k]!;
  }
  return total > 0 ? inBand / total : 0;
}

/** Spectral centroid in Hz. */
export function centroid(x: ArrayLike<number>, sr = SR, size = 32768): number {
  const p = power(x, size);
  const bin = sr / size;
  let num = 0;
  let den = 0;
  for (let k = 1; k < p.length; k++) {
    num += k * bin * p[k]!;
    den += p[k]!;
  }
  return den > 0 ? num / den : 0;
}

/** Frequency of the strongest bin between loHz and hiHz, refined by a parabola on log power. */
export function strongestHz(x: ArrayLike<number>, loHz: number, hiHz: number, sr = SR, size = 32768): number {
  const p = power(x, size);
  const bin = sr / size;
  let best = Math.max(1, Math.ceil(loHz / bin));
  for (let k = best; k <= Math.min(p.length - 2, Math.floor(hiHz / bin)); k++) if (p[k]! > p[best]!) best = k;
  const a = Math.log(p[best - 1]! + 1e-30);
  const b = Math.log(p[best]! + 1e-30);
  const c = Math.log(p[best + 1]! + 1e-30);
  const den = a - 2 * b + c;
  return (best + (den !== 0 ? (0.5 * (a - c)) / den : 0)) * bin;
}

/** Local maxima of the power spectrum between loHz and hiHz, strongest first: [Hz, power]. */
export function spectralPeaks(x: ArrayLike<number>, loHz: number, hiHz: number, sr = SR, size = 32768): Array<[number, number]> {
  const p = power(x, size);
  const bin = sr / size;
  const out: Array<[number, number]> = [];
  const lo = Math.max(2, Math.ceil(loHz / bin));
  const hi = Math.min(p.length - 3, Math.floor(hiHz / bin));
  for (let k = lo; k <= hi; k++) {
    const v = p[k]!;
    if (v > p[k - 1]! && v >= p[k + 1]! && v > p[k - 2]! && v >= p[k + 2]!) out.push([k * bin, v]);
  }
  return out.sort((a, b) => b[1] - a[1]);
}

/** Pitch from upward zero crossings between two times, in Hz (for sine-like voices). */
export function zeroCrossHz(x: ArrayLike<number>, fromS: number, toS: number, sr = SR): number {
  const a = Math.round(fromS * sr);
  const b = Math.min(x.length, Math.round(toS * sr));
  let first = -1;
  let last = -1;
  let count = 0;
  for (let i = a + 1; i < b; i++) {
    if (x[i - 1]! < 0 && x[i]! >= 0) {
      const frac = x[i - 1]! / (x[i - 1]! - x[i]!);
      const t = i - 1 + frac;
      if (first < 0) first = t;
      else count++;
      last = t;
    }
  }
  return count > 0 ? (count * sr) / (last - first) : 0;
}

/** RMS between two times in seconds. */
export function rmsBetween(x: ArrayLike<number>, fromS: number, toS: number, sr = SR): number {
  const a = Math.round(fromS * sr);
  const b = Math.min(x.length, Math.round(toS * sr));
  let s = 0;
  for (let i = a; i < b; i++) s += x[i]! * x[i]!;
  return b > a ? Math.sqrt(s / (b - a)) : 0;
}

/** A busy bar at 120 bpm, repeated: every lane, accents and soft notes, fills, choked hats. */
export function busyPattern(bars: number): Hit[] {
  const step = Math.round((60 / 120 / 4) * SR);
  const hits: Hit[] = [];
  for (let b = 0; b < bars; b++) {
    for (let s = 0; s < 16; s++) {
      const at = (b * 16 + s) * step;
      if (s % 4 === 0) hits.push({ at, lane: lane('kick'), velocity: 1 });
      if (s === 10) hits.push({ at, lane: lane('kick'), velocity: 0.7 });
      if (s === 4 || s === 12) hits.push({ at, lane: lane('snare'), velocity: 1 });
      if (s === 12) hits.push({ at, lane: lane('clap'), velocity: 0.8 });
      if (s === 7) hits.push({ at, lane: lane('rim'), velocity: 0.6 });
      if (s % 4 === 2) hits.push({ at, lane: lane('hatOpen'), velocity: 0.8 });
      else hits.push({ at, lane: lane('hatClosed'), velocity: s % 2 === 0 ? 0.9 : 0.6 });
      if (s % 2 === 0) hits.push({ at, lane: lane('ride'), velocity: 0.7 });
      if (s === 0 && b % 2 === 0) hits.push({ at, lane: lane('crash'), velocity: 1 });
      if (s === 6 || s === 14) hits.push({ at, lane: lane('cowbell'), velocity: 0.7 });
      if (b % 2 === 1 && s >= 12) hits.push({ at, lane: lane(s === 12 ? 'tomHigh' : s === 13 ? 'tomMid' : 'tomLow'), velocity: 0.9 });
    }
  }
  return hits;
}

/** Index of the first sample where two buffers differ, or -1 when they are identical. */
export function firstDifference(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) return Math.min(a.length, b.length);
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return i;
  return -1;
}

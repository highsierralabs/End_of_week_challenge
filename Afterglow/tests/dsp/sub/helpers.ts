// Shared helpers for the subtractive synth tests: making an instance with a patch, rendering into
// a growing tape in blocks, and reading envelopes and pitch from the result.
// Before changing anything here, know that `Tape.run` renders in blocks of the size it is given;
// the block-size test relies on events landing between blocks at the same sample every time.

import { SUB_DEF, type SubSynth } from '../../../src/dsp/sub';

export const SR = 48000;

/** A patch with drift, glide and LFO delay off, so measurements are exact. */
export const STILL: Readonly<Record<string, number>> = { 'voice.drift': 0, 'lfo.delay': 0 };

export function make(params: Readonly<Record<string, number>> = {}, seed = 1): SubSynth {
  const s = SUB_DEF.create(SR, seed) as SubSynth;
  for (const [id, v] of Object.entries(params)) s.setParam(id, v);
  return s;
}

/** A stereo recording that `run` appends to. */
export class Tape {
  readonly L: Float32Array;
  readonly R: Float32Array;
  pos = 0;

  constructor(seconds: number) {
    const n = Math.ceil(seconds * SR);
    this.L = new Float32Array(n);
    this.R = new Float32Array(n);
  }

  /** Render `seconds` (or until the tape is full) in blocks of `block` frames. */
  run(s: SubSynth, seconds: number, block = 128): this {
    const end = Math.min(this.L.length, this.pos + Math.round(seconds * SR));
    while (this.pos < end) {
      const n = Math.min(block, end - this.pos);
      s.process(this.L, this.R, this.pos, this.pos + n);
      this.pos += n;
    }
    return this;
  }

  /** Samples [a, b) seconds of the left channel (or right). */
  slice(a: number, b: number, right = false): Float32Array {
    const src = right ? this.R : this.L;
    return src.subarray(Math.round(a * SR), Math.round(b * SR));
  }
}

/** Peak absolute value over both channels. */
export function peakOf(...bufs: Float32Array[]): number {
  let m = 0;
  for (const b of bufs) for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(b[i]!));
  return m;
}

/** Peak level in windows of `win` samples: a coarse amplitude envelope. */
export function envelope(buf: Float32Array, win: number): Float64Array {
  const n = Math.floor(buf.length / win);
  const out = new Float64Array(n);
  for (let w = 0; w < n; w++) {
    let m = 0;
    for (let i = w * win; i < (w + 1) * win; i++) m = Math.max(m, Math.abs(buf[i]!));
    out[w] = m;
  }
  return out;
}

/** Frequency from rising zero crossings of a near-sine, with sub-sample interpolation. */
export function zeroCrossHz(buf: Float32Array): number {
  let first = -1;
  let last = -1;
  let count = 0;
  for (let i = 1; i < buf.length; i++) {
    const a = buf[i - 1]!;
    const b = buf[i]!;
    if (a < 0 && b >= 0) {
      const t = i - 1 + a / (a - b);
      if (first < 0) first = t;
      else count++;
      last = t;
    }
  }
  return count > 0 ? (count * SR) / (last - first) : 0;
}

export function cents(measured: number, expected: number): number {
  return 1200 * Math.log2(measured / expected);
}

export function midiHz(p: number): number {
  return 440 * Math.pow(2, (p - 69) / 12);
}

/** Pearson correlation of two buffers. */
export function correlation(a: Float32Array, b: Float32Array): number {
  let sa = 0;
  let sb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    sa += a[i]!;
    sb += b[i]!;
  }
  const ma = sa / n;
  const mb = sb / n;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i]! - ma;
    const y = b[i]! - mb;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return ab / Math.sqrt(aa * bb + 1e-30);
}

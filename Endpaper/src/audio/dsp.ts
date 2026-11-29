// Sample generation with no Web Audio in it: noise, the two reverb impulse responses, the
// soft-clip curve, oscillator spectra, and a whole sprinkle of droplets rendered into one
// stereo buffer. Pure functions of their arguments and a seeded generator.

import { clamp, clamp01 } from './logic';
import { type Rng } from './rng';

export type Samples = Float32Array<ArrayBuffer>;

/** Uniform white noise in [-1, 1). */
export function whiteNoise(length: number, rng: Rng): Samples {
  const out = new Float32Array(Math.max(1, Math.floor(length)));
  for (let i = 0; i < out.length; i++) out[i] = rng() * 2 - 1;
  return out;
}

/**
 * Pink noise (equal energy per octave, as moving water has), peaking at 0.9, made to loop
 * without a seam: its tail is cross-faded into its head. Paul Kellet's filter.
 */
export function pinkNoise(length: number, rng: Rng): Samples {
  const n = Math.max(2, Math.floor(length));
  const overlap = Math.min(2048, n >> 1);
  const warm = 4096;
  const raw = new Float32Array(n + overlap);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = -warm; i < raw.length; i++) {
    const white = rng() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    if (i >= 0) raw[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
  }
  const out = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    let v = raw[i]!;
    if (i < overlap) {
      const angle = ((i + 0.5) / overlap) * (Math.PI / 2);
      v = v * Math.sin(angle) + raw[n + i]! * Math.cos(angle);
    }
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  const scale = peak > 0 ? 0.9 / peak : 0;
  for (let i = 0; i < n; i++) out[i] = out[i]! * scale;
  return out;
}

/**
 * Noise in irregular little bursts over a faint floor: the crinkle of a sheet of paper. About
 * 140 bursts a second, each dying away in a few milliseconds.
 */
export function crackleNoise(length: number, sampleRate: number, rng: Rng): Samples {
  const out = new Float32Array(Math.max(1, Math.floor(length)));
  const chance = 140 / sampleRate;
  const decay = Math.exp(-1 / (0.004 * sampleRate));
  let env = 0;
  for (let i = 0; i < out.length; i++) {
    if (rng() < chance) env = Math.max(env, 0.25 + 0.75 * rng());
    env *= decay;
    out[i] = (rng() * 2 - 1) * (0.05 + 0.95 * env);
  }
  return out;
}

export interface ReverbShape {
  /** Length of the response in seconds. */
  readonly seconds: number;
  /** Time for the tail to fall by 60 dB. */
  readonly rt60: number;
  /** Silence before the tail starts, in seconds. */
  readonly predelay: number;
  /** Cutoff of the two-pole low-pass at the start and at the end of the tail, in hertz: the tail darkens. */
  readonly toneStart: number;
  readonly toneEnd: number;
  /** High-pass cutoff in hertz: keeps the tail from going muddy. */
  readonly lowCut: number;
  /** Discrete early reflections in the first 35 ms. */
  readonly taps: number;
}

/** A short, fairly bright room for the foley. */
export const ROOM: ReverbShape = { seconds: 0.45, rt60: 0.32, predelay: 0.004, toneStart: 9000, toneEnd: 3000, lowCut: 220, taps: 5 };
/** A longer, darker space for the score. */
export const HALL: ReverbShape = { seconds: 2.2, rt60: 2.0, predelay: 0.018, toneStart: 3200, toneEnd: 520, lowCut: 150, taps: 0 };

/**
 * A stereo impulse response: decaying noise that darkens as it dies, different in each ear,
 * faded to exactly zero at its end, with no DC. It is scaled by the energy of the noise before
 * the tone filters, so a sound within the band the filters pass comes back at about the level
 * it went in, and each channel's energy is at most one.
 */
export function impulseResponse(shape: ReverbShape, sampleRate: number, rng: Rng): [Samples, Samples] {
  const n = Math.max(64, Math.round(shape.seconds * sampleRate));
  const pre = Math.min(n - 32, Math.max(0, Math.round(shape.predelay * sampleRate)));
  const span = n - pre;
  const k = 6.9078 / (shape.rt60 * sampleRate);
  const hp = 1 - Math.exp((-2 * Math.PI * shape.lowCut) / sampleRate);
  const onset = 0.003 * sampleRate;
  const fadeFrom = Math.floor(span * 0.85);
  const make = (): Samples => {
    const out = new Float32Array(n);
    let lp = 0;
    let lp2 = 0;
    let low = 0;
    let a = 0;
    let raw = 0;
    for (let j = 0; j < span; j++) {
      if ((j & 31) === 0) {
        const fc = shape.toneStart * (shape.toneEnd / shape.toneStart) ** (j / span);
        a = 1 - Math.exp((-2 * Math.PI * fc) / sampleRate);
      }
      const x = (rng() * 2 - 1) * Math.exp(-k * j) * (1 - Math.exp(-j / onset));
      raw += x * x;
      lp += a * (x - lp);
      lp2 += a * (lp - lp2);
      low += hp * (lp2 - low);
      const fade = j < fadeFrom ? 1 : (span - 1 - j) / (span - 1 - fadeFrom);
      out[pre + j] = (lp2 - low) * fade;
    }
    for (let t = 0; t < shape.taps; t++) {
      const at = pre + Math.floor((0.002 + 0.033 * rng()) * sampleRate);
      if (at < n - 1) out[at] = out[at]! + (rng() < 0.5 ? -1 : 1) * (0.1 + 0.2 * rng());
    }
    let mean = 0;
    for (let i = pre; i < n; i++) mean += out[i]!;
    mean /= span;
    const scale = raw > 0 ? 1 / Math.sqrt(raw) : 0;
    for (let i = pre; i < n; i++) {
      const fade = i - pre < fadeFrom ? 1 : (n - 1 - i) / (span - 1 - fadeFrom);
      out[i] = (out[i]! - mean * fade) * scale;
    }
    return out;
  };
  return [make(), make()];
}

/**
 * The last line of defence against clipping, as a wave-shaper curve over [-1, 1]: exactly
 * linear up to `knee`, then bending smoothly so that no input, however large, comes out
 * above `ceiling`. An odd number of points keeps zero at zero.
 */
export function softClipCurve(points: number, knee: number, ceiling: number): Samples {
  const n = Math.max(3, Math.floor(points) | 1);
  const out = new Float32Array(n);
  const room = ceiling - knee;
  for (let i = 0; i < n; i++) {
    const x = (2 * i) / (n - 1) - 1;
    const ax = Math.abs(x);
    const y = ax <= knee ? ax : knee + room * Math.tanh((ax - knee) / room);
    out[i] = x < 0 ? -y : y;
  }
  return out;
}

export interface Spectrum {
  readonly real: Samples;
  readonly imag: Samples;
}

/** Fourier coefficients for an oscillator whose partials have the given strengths. */
export function harmonicWave(partials: readonly number[]): Spectrum {
  const real = new Float32Array(partials.length + 1);
  const imag = new Float32Array(partials.length + 1);
  partials.forEach((level, i) => {
    imag[i + 1] = level;
  });
  return { real, imag };
}

/** Soft and slightly reedy: the pad. */
export const PAD_PARTIALS = [1, 0.42, 0.18, 0.08, 0.04, 0.02] as const;
/** Mostly fundamental with a glint on top: the stylus's glass tone, opened by its filter. */
export const GLASS_PARTIALS = [1, 0.3, 0.14, 0.07, 0.04, 0.02, 0.01] as const;

/** Seconds of buffer after the last droplet of a sprinkle may start. */
export const SPRINKLE_TAIL = 0.08;

export interface SprinkleSpec {
  readonly grains: number;
  readonly gain: number;
  readonly bed: number;
  readonly seconds: number;
  /** Centre of the scatter, -1..1. */
  readonly pan: number;
}

/**
 * Rain on water as one stereo buffer: each droplet is a tiny bubble (a sine whose pitch rises
 * as it dies) with a millisecond of impact noise, scattered in time (most land early, as from
 * a flicked brush), pitch and position. A faint band of hiss stands in for droplets that were
 * thinned out. One buffer means one voice, however many droplets fell.
 */
export function renderSprinkle(spec: SprinkleSpec, sampleRate: number, rng: Rng): { left: Samples; right: Samples } {
  const n = Math.max(2, Math.ceil((spec.seconds + SPRINKLE_TAIL) * sampleRate));
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const tick = Math.max(2, Math.round(0.0012 * sampleRate));
  const attack = 0.0005 * sampleRate;
  for (let g = 0; g < spec.grains; g++) {
    const start = Math.floor(spec.seconds * rng() ** 1.5 * sampleRate);
    const f0 = 1500 * 2 ** (rng() * 1.7);
    const rise = 1.12 + 0.3 * rng();
    const m = Math.min(n - start, Math.floor((0.012 + 0.028 * rng()) * sampleRate));
    const amp = spec.gain * (0.35 + 0.65 * rng());
    const angle = ((clamp(spec.pan + (rng() - 0.5) * 0.9, -1, 1) + 1) * Math.PI) / 4;
    const gl = Math.cos(angle);
    const gr = Math.sin(angle);
    let phase = 0;
    for (let j = 0; j < m; j++) {
      const u = j / m;
      phase += (2 * Math.PI * f0 * (1 + (rise - 1) * u)) / sampleRate;
      let s = amp * (1 - Math.exp(-j / attack)) * Math.exp(-5.5 * u) * (1 - u) * Math.sin(phase);
      if (j < tick) s += amp * 0.3 * (rng() * 2 - 1) * (1 - j / tick) ** 2;
      left[start + j] = left[start + j]! + s * gl;
      right[start + j] = right[start + j]! + s * gr;
    }
  }
  if (spec.bed > 0) {
    // A band of hiss around 4 kHz from a state-variable filter, shaped like the flick itself.
    const f = 2 * Math.sin((Math.PI * Math.min(4000, sampleRate / 7)) / sampleRate);
    const level = 0.035 * clamp01(spec.bed);
    const body = spec.seconds * sampleRate;
    for (const out of [left, right]) {
      let low = 0;
      let band = 0;
      for (let i = 0; i < n; i++) {
        const high = rng() * 2 - 1 - low - 1.2 * band;
        band += f * high;
        low += f * band;
        const t = i / body;
        const env = t < 1 ? Math.min(1, t * 12) * (1 - t) ** 1.5 : 0;
        out[i] = out[i]! + band * level * env;
      }
    }
  }
  return { left, right };
}

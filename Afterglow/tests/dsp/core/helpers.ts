// Measurement helpers shared by the DSP core tests: rendering a generator into a buffer, the gain
// of a filter at one frequency, and the worst alias of a periodic signal.
// Before changing anything here, know that gainDb measures a steady state: it discards the first
// half second so a filter's start-up transient does not count.

import { magnitudes } from '../../../src/dsp/core';

export const SR = 48000;

export function render(n: number, fn: (i: number) => number): Float64Array {
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = fn(i);
  return out;
}

/** Steady-state gain in dB of `proc` for a sine of amplitude `amp` at `hz` (Hann-weighted projection). */
export function gainDb(proc: (x: number) => number, hz: number, sr = SR, amp = 0.1): number {
  const settle = sr / 2;
  const len = sr;
  const w = (2 * Math.PI * hz) / sr;
  for (let i = 0; i < settle; i++) proc(amp * Math.sin(w * i));
  let re = 0;
  let im = 0;
  let wsum = 0;
  for (let j = 0; j < len; j++) {
    const i = settle + j;
    const y = proc(amp * Math.sin(w * i));
    const win = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / len);
    re += win * y * Math.cos(w * i);
    im += win * y * Math.sin(w * i);
    wsum += win;
  }
  const a = (2 * Math.hypot(re, im)) / wsum;
  return 20 * Math.log10(a / amp);
}

/**
 * For a signal periodic at f0: the fundamental's level and the strongest component that is not
 * a harmonic of f0 (more than `guardHz` from every harmonic), both in dB, using a
 * Blackman-Harris window (sidelobes near -92 dB) over the last `size` samples.
 */
export function aliasReport(signal: Float64Array, f0: number, sr = SR, size = 65536, guardHz = 20): { fundamentalDb: number; worstAliasDb: number; worstAliasHz: number } {
  const mags = magnitudes(signal, size, 'blackmanHarris');
  const binHz = sr / size;
  let fund = 0;
  let worst = 0;
  let worstHz = 0;
  for (let k = 1; k < mags.length; k++) {
    const f = k * binHz;
    const m = mags[k]!;
    const nearest = Math.max(1, Math.round(f / f0)) * f0;
    const isHarmonic = Math.abs(f - nearest) <= guardHz;
    if (Math.abs(f - f0) <= guardHz) fund = Math.max(fund, m);
    else if (!isHarmonic && f > guardHz && m > worst) {
      worst = m;
      worstHz = f;
    }
  }
  return { fundamentalDb: 20 * Math.log10(fund), worstAliasDb: 20 * Math.log10(worst + 1e-30), worstAliasHz: worstHz };
}

export function cents(measured: number, expected: number): number {
  return 1200 * Math.log2(measured / expected);
}

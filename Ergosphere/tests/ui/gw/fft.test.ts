// The wave panel's Fourier transform and spectrogram (plan T27): the FFT against the direct
// transform, Parseval's theorem, a pure tone in the right bin at the right amplitude, and the
// ridge of a chirp following the law of an inspiral.
//
// The one thing to know before changing anything: the chirp test uses the leading-order law
// f ~ (t_c - t)^(-3/8) (Peters and Mathews 1963; e.g. Maggiore 2008, Gravitational Waves vol. 1,
// eq. 4.19), integrated exactly for the phase, so any lag of the ridge is the spectrogram's.
import { describe, expect, it } from 'vitest';
import { dft, fft, hannWindow, isPowerOfTwo, nextPowerOfTwo } from '../../../src/ui/gw/fft';
import { HOP_SAMPLES, WINDOW_SAMPLES, computeSpectrogram, createSpectrogramWorkspace, ridgeFrequency } from '../../../src/ui/gw/spectrogram';

/** A deterministic pseudo-random sequence (a linear congruential generator), so the test needs no seed library. */
function noise(n: number, seed: number): Float64Array {
  const out = new Float64Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = s / 2 ** 32 - 0.5;
  }
  return out;
}

describe('the FFT', () => {
  it('knows its powers of two', () => {
    expect([1, 2, 8, 4096].every(isPowerOfTwo)).toBe(true);
    expect([0, 3, 12, 4095, 1.5].some(isPowerOfTwo)).toBe(false);
    expect(nextPowerOfTwo(100)).toBe(128);
    expect(nextPowerOfTwo(128)).toBe(128);
    expect(() => fft(new Float64Array(12), new Float64Array(12))).toThrow(/power of two/);
  });

  it('agrees with the direct transform for every size from 8 to 4096', () => {
    for (let n = 8; n <= 4096; n *= 2) {
      const re = noise(n, n);
      const im = noise(n, n + 7);
      const want = dft(re, im);
      const r = Float64Array.from(re);
      const i = Float64Array.from(im);
      fft(r, i);
      let err = 0;
      let size = 0;
      for (let k = 0; k < n; k++) {
        err = Math.max(err, Math.hypot(r[k]! - want.re[k]!, i[k]! - want.im[k]!));
        size = Math.max(size, Math.hypot(want.re[k]!, want.im[k]!));
      }
      // Rounding grows about as log N; 1e-12 of the largest coefficient is far above it and far below any real error.
      expect(err / size).toBeLessThan(1e-12);
    }
  });

  it('keeps Parseval to 1e-9 and inverts itself', () => {
    for (const n of [8, 64, 1024, 4096]) {
      const re = noise(n, 3 * n);
      const im = new Float64Array(n);
      let time = 0;
      for (let k = 0; k < n; k++) time += re[k]! * re[k]!;
      const r = Float64Array.from(re);
      const i = Float64Array.from(im);
      fft(r, i);
      let freq = 0;
      for (let k = 0; k < n; k++) freq += r[k]! * r[k]! + i[k]! * i[k]!;
      // Parseval: sum |x|^2 = (1/N) sum |X|^2 for the unnormalised transform.
      expect(Math.abs(freq / n / time - 1)).toBeLessThan(1e-9);
      fft(r, i, true);
      for (let k = 0; k < n; k++) expect(Math.abs(r[k]! - re[k]!)).toBeLessThan(1e-12);
    }
  });

  it('makes a periodic Hann window that sums to half its length', () => {
    const w = hannWindow(128);
    expect(w[0]).toBe(0);
    expect(w[64]).toBeCloseTo(1, 15);
    let sum = 0;
    for (const x of w) sum += x;
    expect(sum).toBeCloseTo(64, 10);
  });
});

describe('the spectrogram', () => {
  it('puts a pure tone in its bin at its amplitude, in every column', () => {
    const n = WINDOW_SAMPLES;
    const bin = 13;
    const amplitude = 2.5e-21;
    const count = 1000;
    const x = new Float64Array(count);
    for (let j = 0; j < count; j++) x[j] = amplitude * Math.cos((2 * Math.PI * bin * j) / n + 0.3);
    const ws = createSpectrogramWorkspace(4096);
    const s = computeSpectrogram(x, count, ws);
    expect(s.cols).toBe(Math.floor((count - n) / HOP_SAMPLES) + 1);
    for (let c = 0; c < s.cols; c++) {
      let best = 0;
      for (let k = 0; k < s.bins; k++) if (s.amp[c * s.bins + k]! > s.amp[c * s.bins + best]!) best = k;
      expect(best).toBe(bin);
      // A sinusoid at a bin's centre reads its own amplitude through the window's normalisation.
      expect(Math.abs(s.amp[c * s.bins + bin]! / amplitude - 1)).toBeLessThan(1e-9);
      // The periodic Hann window's own transform is N/2 at zero and -N/4 one bin either side and
      // zero beyond, so a tone leaks half its amplitude into each neighbour and nothing further.
      expect(s.amp[c * s.bins + bin + 1]! / amplitude).toBeCloseTo(0.5, 9);
      expect(s.amp[c * s.bins + bin + 3]! / amplitude).toBeLessThan(1e-9);
      expect(ridgeFrequency(s, c)).toBeCloseTo(bin / n, 9);
    }
    // The newest column ends at the newest sample.
    expect(s.centre[s.cols - 1]).toBeCloseTo(count - 1 - 0.5 * (n - 1), 12);
  });

  it('gives no columns for fewer samples than one window, and no NaN for NaN input', () => {
    const ws = createSpectrogramWorkspace(4096);
    expect(computeSpectrogram(new Float64Array(100), 100, ws).cols).toBe(0);
    const x = new Float64Array(400).fill(Number.NaN);
    const s = computeSpectrogram(x, 400, ws);
    expect(s.cols).toBeGreaterThan(0);
    for (let k = 0; k < s.cols * s.bins; k++) expect(Number.isFinite(s.amp[k])).toBe(true);
  });

  it('follows the ridge of a chirp f ~ (t_c - t)^(-3/8)', () => {
    // Frequencies in cycles per sample, rising from 0.03 to 0.3 over 4,000 samples: like the
    // history of a pair re-sampled at 32 samples a cycle, then the chirp outrunning it.
    const count = 4096;
    const tc = 4200;
    const f0 = 0.03;
    const A = f0 * Math.pow(tc, 3 / 8);
    const f = (t: number) => A * Math.pow(tc - t, -3 / 8);
    // phase = 2 pi integral of f = 2 pi A (8/5) (tc^(5/8) - (tc - t)^(5/8)).
    const phase = (t: number) => 2 * Math.PI * A * 1.6 * (Math.pow(tc, 5 / 8) - Math.pow(tc - t, 5 / 8));
    const x = new Float64Array(count);
    for (let j = 0; j < count; j++) x[j] = Math.cos(phase(j));
    const ws = createSpectrogramWorkspace(count);
    const s = computeSpectrogram(x, count, ws);
    let worst = 0;
    for (let c = 0; c < s.cols; c++) {
      const want = f(s.centre[c]!);
      if (want > 0.45) continue;
      const got = ridgeFrequency(s, c);
      // Within one bin (1/128 cycle per sample), the resolution of a 128-sample window.
      worst = Math.max(worst, Math.abs(got - want) * s.n);
    }
    console.log(`chirp ridge: worst offset ${worst.toFixed(3)} bins over ${s.cols} columns`);
    expect(worst).toBeLessThan(1);
  });
});

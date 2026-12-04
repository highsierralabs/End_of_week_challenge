// Tests for the FFT and the spectrum measurements (plan T01, Checks: fft).
// Before changing anything here, know that every other DSP test trusts these helpers, so these
// checks use known signals with exact answers.

import { describe, expect, it } from 'vitest';
import { bandLevelDb, fft, magnitudes, peak, peakHz, rms } from '../../../src/dsp/core';
import { SR, render } from './helpers';

describe('fft', () => {
  it('finds a 1 kHz sine at 48 kHz within 0.5 Hz', () => {
    const s = render(65536, (i) => Math.sin((2 * Math.PI * 1000 * i) / SR));
    expect(Math.abs(peakHz(s, SR) - 1000)).toBeLessThan(0.5);
    const off = render(65536, (i) => 0.3 * Math.sin((2 * Math.PI * 1234.56 * i) / SR));
    expect(Math.abs(peakHz(off, SR) - 1234.56)).toBeLessThan(0.5);
  });

  it('satisfies Parseval within 1e-9', () => {
    const n = 4096;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    let seed = 1;
    for (let i = 0; i < n; i++) {
      seed = (seed * 16807) % 2147483647;
      re[i] = seed / 2147483647 - 0.5;
      seed = (seed * 16807) % 2147483647;
      im[i] = seed / 2147483647 - 0.5;
    }
    let time = 0;
    for (let i = 0; i < n; i++) time += re[i]! * re[i]! + im[i]! * im[i]!;
    fft(re, im);
    let freq = 0;
    for (let i = 0; i < n; i++) freq += re[i]! * re[i]! + im[i]! * im[i]!;
    expect(Math.abs(freq / n - time) / time).toBeLessThan(1e-9);
  });

  it('transforms an impulse to a flat spectrum and a cosine to two lines', () => {
    const re = new Float64Array(16);
    const im = new Float64Array(16);
    re[0] = 1;
    fft(re, im);
    for (let k = 0; k < 16; k++) expect(Math.hypot(re[k]!, im[k]!)).toBeCloseTo(1, 12);
    const c = new Float64Array(16).map((_, i) => Math.cos((2 * Math.PI * 3 * i) / 16));
    const ci = new Float64Array(16);
    fft(c, ci);
    expect(c[3]).toBeCloseTo(8, 12);
    expect(c[13]).toBeCloseTo(8, 12);
    expect(Math.abs(c[4]!)).toBeLessThan(1e-12);
    expect(() => fft(new Float64Array(12), new Float64Array(12))).toThrow();
  });

  it('scales magnitudes to amplitude, levels a full-scale sine at 0 dB, and measures rms and peak', () => {
    const s = render(8192, (i) => 0.5 * Math.sin((2 * Math.PI * 750 * i) / SR)); // 750 Hz = bin 128
    const m = magnitudes(s, 8192);
    expect(m[128]).toBeCloseTo(0.5, 6);
    const full = render(65536, (i) => Math.sin((2 * Math.PI * 1000 * i) / SR));
    expect(bandLevelDb(full, SR, 900, 1100)).toBeCloseTo(0, 1);
    expect(bandLevelDb(full, SR, 3000, 5000)).toBeLessThan(-100);
    expect(rms(full)).toBeCloseTo(Math.SQRT1_2, 4);
    expect(peak(full)).toBeCloseTo(1, 6);
    expect(rms(new Float32Array(0))).toBe(0);
  });
});

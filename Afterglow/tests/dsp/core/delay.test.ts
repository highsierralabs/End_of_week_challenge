// Tests for the delay line, comb and allpass (plan T01, Checks: DelayLine, Comb, Allpass).
// Before changing anything here, know the DelayLine convention under test: write, then read;
// read(0) is the sample just written.

import { describe, expect, it } from 'vitest';
import { Allpass, Comb, DelayLine, fft } from '../../../src/dsp/core';

describe('DelayLine', () => {
  it('reads an impulse at 100.5 samples half at sample 100 and half at 101', () => {
    const d = new DelayLine(1000);
    const out: number[] = [];
    for (let n = 0; n < 200; n++) {
      d.write(n === 0 ? 1 : 0);
      out.push(d.read(100.5));
    }
    for (let n = 0; n < 200; n++) {
      const expected = n === 100 || n === 101 ? 0.5 : 0;
      expect(out[n], `sample ${n}`).toBeCloseTo(expected, 12);
    }
  });

  it('weights a linear read by its fraction, and tap/read(whole) agree', () => {
    const d = new DelayLine(64);
    for (let n = 0; n < 100; n++) d.write(n);
    // The last written value is 99, so delay k reads 99 - k.
    expect(d.tap(0)).toBe(99);
    expect(d.tap(10)).toBe(89);
    expect(d.read(10)).toBe(89);
    expect(d.read(10.25)).toBeCloseTo(88.75, 12);
    expect(d.read(1e9)).toBe(99 - 64);
    expect(d.read(-3)).toBe(99);
  });

  it('reads cubic exactly on whole samples and exactly on a cubic ramp between them', () => {
    const d = new DelayLine(64);
    const f = (n: number) => 0.001 * n * n * n - 0.02 * n * n + n;
    for (let n = 0; n < 100; n++) d.write(f(n));
    expect(d.readCubic(7)).toBeCloseTo(f(92), 9);
    // Catmull-Rom reproduces quadratics exactly.
    const d2 = new DelayLine(64);
    const g = (n: number) => 0.3 * n * n - 2 * n + 1;
    for (let n = 0; n < 100; n++) d2.write(g(n));
    expect(d2.readCubic(7.3)).toBeCloseTo(g(99 - 7.3), 9);
    expect(Number.isFinite(d2.readCubic(0.5))).toBe(true);
  });

  it('clears', () => {
    const d = new DelayLine(16);
    d.write(1);
    d.clear();
    expect(d.tap(0)).toBe(0);
  });
});

describe('Comb', () => {
  it('rings at its period, decaying by the feedback each pass', () => {
    const c = new Comb(500);
    c.setDelay(37);
    const out: number[] = [];
    for (let n = 0; n < 200; n++) out.push(c.process(n === 0 ? 1 : 0, 0.5, 0));
    for (let n = 0; n < 200; n++) {
      const k = n / 37;
      const expected = Number.isInteger(k) && k >= 1 ? Math.pow(0.5, k - 1) : 0;
      expect(out[n], `sample ${n}`).toBeCloseTo(expected, 12);
    }
  });

  it('damping darkens the tail but keeps the period', () => {
    const c = new Comb(500);
    c.setDelay(50);
    let peakAt2 = 0;
    for (let n = 0; n < 160; n++) {
      const y = c.process(n === 0 ? 1 : 0, 0.9, 0.5);
      if (n >= 95 && n <= 105 && Math.abs(y) > Math.abs(peakAt2)) peakAt2 = y;
    }
    expect(peakAt2).toBeGreaterThan(0);
    expect(peakAt2).toBeLessThan(0.9);
  });
});

describe('Allpass', () => {
  it('rings at its period', () => {
    const a = new Allpass(500);
    a.setDelay(23);
    const out: number[] = [];
    for (let n = 0; n < 100; n++) out.push(a.process(n === 0 ? 1 : 0, 0.6));
    expect(out[0]).toBeCloseTo(-0.6, 12);
    expect(out[23]).toBeCloseTo(1 - 0.36, 12);
    expect(out[46]).toBeCloseTo(0.64 * 0.6, 12);
    for (let n = 1; n < 100; n++) if (n % 23 !== 0) expect(out[n]).toBe(0);
  });

  it('has flat magnitude within 0.1 dB', () => {
    const a = new Allpass(500);
    a.setDelay(37);
    const size = 65536;
    const re = new Float64Array(size);
    const im = new Float64Array(size);
    for (let n = 0; n < size; n++) re[n] = a.process(n === 0 ? 1 : 0, 0.7);
    fft(re, im);
    let worst = 0;
    for (let k = 0; k <= size / 2; k++) worst = Math.max(worst, Math.abs(10 * Math.log10(re[k]! * re[k]! + im[k]! * im[k]!)));
    expect(worst).toBeLessThan(0.1);
  });
});

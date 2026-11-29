// The measuring instruments themselves: scripts/audio-check.mjs judges the sound by these
// numbers, so they are checked against signals whose level and spectrum are known.
import { describe, expect, it } from 'vitest';
import { difference, fft, hashSamples, largestStep, measure, spectralCentroid, toDb } from '../../../src/audio/measure';

const SR = 44100;
const sine = (hz: number, amplitude: number, seconds = 1, offset = 0): Float32Array => {
  const out = new Float32Array(Math.round(seconds * SR));
  for (let i = 0; i < out.length; i++) out[i] = offset + amplitude * Math.sin((2 * Math.PI * hz * i) / SR);
  return out;
};

describe('measure', () => {
  it('reads a full-scale sine as -3.01 dBFS with a peak of 1', () => {
    const m = measure([sine(1000, 1)]);
    expect(toDb(m.rms)).toBeCloseTo(-3.01, 2);
    expect(m.peak).toBeCloseTo(1, 3);
    expect(m.dc).toBeLessThan(1e-4);
    expect(m.finite).toBe(true);
  });

  it('reads level in decibels', () => {
    expect(toDb(1)).toBe(0);
    expect(toDb(0.1)).toBeCloseTo(-20, 9);
    expect(toDb(0)).toBe(-Infinity);
    expect(toDb(measure([sine(440, 0.1)]).rms)).toBeCloseTo(-23.01, 2);
  });

  it('sees DC, and reports the worse channel', () => {
    expect(measure([sine(1000, 0.2, 1, 0.05)]).dc).toBeCloseTo(0.05, 4);
    expect(measure([sine(1000, 0.2), sine(1000, 0.2, 1, -0.03)]).dc).toBeCloseTo(0.03, 4);
  });

  it('takes the peak and the mean square over all channels', () => {
    const m = measure([sine(1000, 0.5), new Float32Array(SR)]);
    expect(m.peak).toBeCloseTo(0.5, 3);
    expect(m.rms).toBeCloseTo(0.5 / Math.sqrt(2) / Math.sqrt(2), 4);
  });

  it('measures only the window asked for', () => {
    const x = new Float32Array(1000);
    x.fill(0.5, 100, 200);
    expect(measure([x], 0, 100).peak).toBe(0);
    expect(measure([x], 100, 200).rms).toBeCloseTo(0.5, 9);
    expect(measure([x], 200).peak).toBe(0);
    expect(measure([x], 150, 250).rms).toBeCloseTo(0.5 / Math.sqrt(2), 6);
    expect(measure([x], -50, 5000).peak).toBe(0.5);
    expect(measure([x], 600, 500)).toEqual({ peak: 0, rms: 0, dc: 0, finite: true });
    expect(measure([])).toEqual({ peak: 0, rms: 0, dc: 0, finite: true });
  });

  it('notices NaN and infinity', () => {
    const x = sine(1000, 0.5);
    x[10] = NaN;
    expect(measure([x]).finite).toBe(false);
    x[10] = Infinity;
    expect(measure([x]).finite).toBe(false);
    x[10] = 0;
    expect(measure([x]).finite).toBe(true);
  });
});

describe('largestStep', () => {
  it('is small for a smooth tone and about the size of the signal for a click', () => {
    const smooth = sine(440, 0.5);
    expect(largestStep([smooth])).toBeCloseTo(0.5 * 2 * Math.sin((Math.PI * 440) / SR), 4);
    expect(largestStep([smooth]) / 0.5).toBeLessThan(0.07);
    const cut = sine(440, 0.5);
    cut.fill(0, 1000);
    expect(largestStep([cut])).toBeGreaterThan(0.1);
    expect(largestStep([smooth, cut])).toBe(largestStep([cut]));
    expect(largestStep([new Float32Array(10)])).toBe(0);
    expect(largestStep([])).toBe(0);
  });
});

describe('fft', () => {
  it('finds a sine in its own bin', () => {
    const n = 1024;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.cos((2 * Math.PI * 37 * i) / n);
    fft(re, im);
    for (let k = 0; k < n; k++) {
      const mag = Math.hypot(re[k]!, im[k]!);
      if (k === 37 || k === n - 37) expect(mag).toBeCloseTo(n / 2, 6);
      else expect(mag).toBeLessThan(1e-8);
    }
  });

  it('agrees with the definition on an arbitrary signal, and keeps the energy', () => {
    const n = 64;
    const x = Array.from({ length: n }, (_, i) => Math.sin(i * 1.7) + 0.3 * Math.cos(i * 0.31) + (i % 5) * 0.1);
    const re = Float64Array.from(x);
    const im = new Float64Array(n);
    fft(re, im);
    let spectral = 0;
    for (let k = 0; k < n; k++) {
      let sr = 0;
      let si = 0;
      for (let i = 0; i < n; i++) {
        sr += x[i]! * Math.cos((2 * Math.PI * k * i) / n);
        si -= x[i]! * Math.sin((2 * Math.PI * k * i) / n);
      }
      expect(re[k]).toBeCloseTo(sr, 9);
      expect(im[k]).toBeCloseTo(si, 9);
      spectral += re[k]! ** 2 + im[k]! ** 2;
    }
    expect(spectral / n).toBeCloseTo(x.reduce((s, v) => s + v * v, 0), 9);
  });
});

describe('spectralCentroid', () => {
  it('puts a sine at its own frequency', () => {
    for (const hz of [220, 1000, 4321]) expect(spectralCentroid([sine(hz, 0.5)], SR)).toBeCloseTo(hz, -1.5);
  });

  it('puts two equal sines halfway between them, and leans to the louder', () => {
    const mix = (a: number, b: number): Float32Array => {
      const high = sine(3500, b);
      return sine(500, a).map((v, i) => v + high[i]!);
    };
    expect(spectralCentroid([mix(0.3, 0.3)], SR)).toBeCloseTo(2000, -2);
    expect(spectralCentroid([mix(0.3, 0.1)], SR)).toBeLessThan(1500);
  });

  it('ignores DC, uses the mono mix, and gives 0 for silence or too short a signal', () => {
    expect(spectralCentroid([sine(1000, 0.2, 1, 0.5)], SR)).toBeCloseTo(1000, -1.5);
    expect(spectralCentroid([sine(1000, 0.2), sine(1000, 0.2)], SR)).toBeCloseTo(1000, -1.5);
    expect(spectralCentroid([new Float32Array(SR)], SR)).toBe(0);
    expect(spectralCentroid([sine(1000, 0.2, 0.01)], SR)).toBe(0);
    expect(spectralCentroid([], SR)).toBe(0);
  });
});

describe('hashSamples and difference', () => {
  it('hashes equal renders alike and anything else differently', () => {
    const a = sine(1000, 0.5, 0.1);
    const b = sine(1000, 0.5, 0.1);
    expect(hashSamples([a, a])).toBe(hashSamples([b, b]));
    expect(hashSamples([a])).toMatch(/^[0-9a-f]{8}$/);
    b[100] = b[100]! + 1e-7;
    expect(hashSamples([a, a])).not.toBe(hashSamples([b, b]));
    expect(hashSamples([a, b])).not.toBe(hashSamples([b, a]));
  });

  it('subtracts channel by channel', () => {
    const d = difference([sine(1000, 0.5, 0.1), sine(1000, 0.5, 0.1)], [sine(1000, 0.25, 0.1), sine(1000, 0.5, 0.1)]);
    expect(measure([d[0]!]).peak).toBeCloseTo(0.25, 2);
    expect(measure([d[1]!]).peak).toBe(0);
    expect(difference([new Float32Array(10)], [new Float32Array(4)])[0]!.length).toBe(4);
  });
});

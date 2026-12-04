// The tone curve, the sRGB transfer function and the dither as pure TypeScript (the twins of
// the `tonemap` chunk; dev/post.html compares the GLSL with them on the GPU). The plan's checks:
// the curve is monotonic, maps 0 to 0, keeps hue for every colour and tends to white.
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/contracts/math';
import {
  CURVES,
  DEFAULT_CURVE,
  TONEMAP_DESATURATION,
  TONEMAP_MAX_IN,
  TONEMAP_START,
  ditherAmplitude,
  ditherTriangle,
  ditheredCode,
  hash32,
  linearToSrgb,
  tonemap,
  tonemapCurve,
  tonemapCurveFilmic,
  tonemapCurveNeutral,
  type CurveId,
  type Rgb,
} from '../../../src/render/post/tonemap';

const BOTH: readonly CurveId[] = [CURVES.neutral, CURVES.filmic];

/** Hue angle in degrees of an RGB colour, or null for a grey. */
function hue(c: Rgb): number | null {
  const max = Math.max(...c);
  const min = Math.min(...c);
  if (max - min < 1e-12 * Math.max(1, max)) return null;
  const [r, g, b] = c;
  const h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  return (h * 60 + 360) % 360;
}

describe('the scalar curves', () => {
  it('map 0 to 0 and never leave 0 to 1', () => {
    for (const curve of BOTH) {
      expect(tonemapCurve(0, curve)).toBe(0);
      expect(tonemapCurve(-1, curve)).toBe(0);
      expect(tonemapCurve(Number.NaN, curve)).toBe(0);
      for (let e = -12; e <= 20; e += 0.25) {
        const y = tonemapCurve(2 ** e, curve);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThanOrEqual(1);
      }
    }
  });

  it('are monotonic: brighter in is never darker out', () => {
    for (const curve of BOTH) {
      let previous = 0;
      for (let e = -12; e <= 20; e += 1 / 64) {
        const y = tonemapCurve(2 ** e, curve);
        expect(y).toBeGreaterThanOrEqual(previous);
        previous = y;
      }
      // Strictly rising through the range a picture uses. The filmic fit reaches 1 at 7.24
      // (where its numerator and denominator are equal) and is flat from there on.
      const top = curve === CURVES.filmic ? 7 : 64;
      for (let x = 0.001; x < top; x *= 1.01) expect(tonemapCurve(x * 1.01, curve)).toBeGreaterThan(tonemapCurve(x, curve));
    }
  });

  it('neutral: the identity below its start, then the Khronos compression, joined smoothly', () => {
    // Khronos PBR Neutral specification: K_s = 0.8 - F90 = 0.76, p_n = 1 - (1 - K_s)^2 / (p + 1 - 2 K_s).
    expect(TONEMAP_START).toBeCloseTo(0.8 - 0.04, 12);
    for (const x of [1e-6, 0.01, 0.18, 0.5, 0.76]) expect(tonemapCurveNeutral(x)).toBe(x);
    for (const p of [0.8, 1, 2, 10, 1000]) expect(tonemapCurveNeutral(p)).toBeCloseTo(1 - 0.24 ** 2 / (p + 1 - 2 * 0.76), 12);
    // Same value and same slope on both sides of the start.
    const h = 1e-6;
    expect(tonemapCurveNeutral(TONEMAP_START + h) - tonemapCurveNeutral(TONEMAP_START)).toBeCloseTo(h, 10);
    expect(tonemapCurveNeutral(1e9)).toBeCloseTo(1, 8);
  });

  it('filmic: the published fit, with its mid-grey lift and its toe', () => {
    // Narkowicz 2016, ACESFilm: (x (2.51 x + 0.03)) / (x (2.43 x + 0.59) + 0.14), saturated;
    // "1 on input maps to ~0.8 on output".
    expect(tonemapCurveFilmic(1)).toBeCloseTo(2.54 / 3.16, 12);
    expect(tonemapCurveFilmic(1)).toBeCloseTo(0.8, 1);
    expect(tonemapCurveFilmic(0.18)).toBeGreaterThan(0.18);
    expect(tonemapCurveFilmic(0.01)).toBeLessThan(0.01);
    expect(tonemapCurveFilmic(100)).toBe(1);
  });

  it('default to the neutral curve', () => {
    expect(DEFAULT_CURVE).toBe(CURVES.neutral);
    expect(tonemapCurve(0.3)).toBe(0.3);
  });
});

describe('tonemap', () => {
  const rng = createRng(11);
  const colours: Rgb[] = [];
  for (let i = 0; i < 400; i++) {
    const level = 2 ** (rng.next() * 24 - 10);
    colours.push([level * rng.next(), level * rng.next(), level * rng.next()]);
  }

  it('maps black to black and keeps every colour inside 0 to 1', () => {
    for (const curve of BOTH) {
      expect(tonemap([0, 0, 0], curve)).toEqual([0, 0, 0]);
      for (const c of colours) for (const v of tonemap(c, curve)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('keeps hue, for colours in range and for colours far out of it', () => {
    for (const curve of BOTH) {
      for (const c of colours) {
        const before = hue(c);
        const after = hue(tonemap(c, curve));
        if (before === null || after === null) continue;
        const turn = Math.abs(((after - before + 540) % 360) - 180);
        // The tolerance is rounding: a colour that has gone almost white has almost no hue left to measure.
        expect(turn, `${c.join(', ')}`).toBeLessThan(0.5);
      }
    }
  });

  it('leaves in-range colours exactly as they are on the neutral curve', () => {
    for (const c of [[0.1, 0.2, 0.3], [0.76, 0, 0], [0.001, 0.5, 0.75]] as Rgb[]) expect(tonemap(c, CURVES.neutral)).toEqual(c);
  });

  it('tends to white: the brighter a colour, the less saturated, whatever its hue', () => {
    for (const curve of BOTH) {
      for (const base of [[1, 0.3, 0.05], [0.25, 0.45, 1], [1, 0, 0], [0, 0, 1]] as Rgb[]) {
        let previous = Infinity;
        for (let stop = 0; stop <= 16; stop++) {
          const out = tonemap([base[0] * 2 ** stop, base[1] * 2 ** stop, base[2] * 2 ** stop], curve);
          const saturation = (Math.max(...out) - Math.min(...out)) / Math.max(...out);
          expect(saturation).toBeLessThanOrEqual(previous + 1e-12);
          previous = saturation;
        }
        // Sixteen stops over, even a pure primary is within one code value of white.
        expect(previous).toBeLessThan(1 / 255);
        const far = tonemap([base[0] * 1e12, base[1] * 1e12, base[2] * 1e12], curve);
        for (const v of far) expect(v).toBeGreaterThan(0.999);
      }
    }
  });

  it('desaturates by the Khronos formula', () => {
    // g = 1 / (K_d (p - p_n) + 1) is the share of the colour kept (PBR Neutral specification).
    const p = 5;
    const out = tonemap([p, 0, 0], CURVES.neutral);
    const pn = tonemapCurveNeutral(p);
    const kept = 1 / (TONEMAP_DESATURATION * (p - pn) + 1);
    expect(out[0]).toBeCloseTo(pn, 12);
    expect(out[1]).toBeCloseTo(pn * (1 - kept), 12);
  });

  it('is monotonic in every channel along a ray of one colour', () => {
    for (const curve of BOTH) {
      for (const base of [[1, 0.3, 0.05], [0.2, 1, 0.4], [0.25, 0.45, 1]] as Rgb[]) {
        let previous: Rgb = [0, 0, 0];
        for (let e = -10; e <= 16; e += 1 / 16) {
          const k = 2 ** e;
          const out = tonemap([base[0] * k, base[1] * k, base[2] * k], curve);
          for (let i = 0; i < 3; i++) expect(out[i]!).toBeGreaterThanOrEqual(previous[i]! - 1e-15);
          previous = out;
        }
      }
    }
  });

  it('turns what is not a colour into something that is', () => {
    expect(tonemap([Number.NaN, Number.NaN, Number.NaN])).toEqual([0, 0, 0]);
    expect(tonemap([-1, -2, -3])).toEqual([0, 0, 0]);
    for (const v of tonemap([Infinity, 1, 0])) expect(Number.isFinite(v)).toBe(true);
    for (const v of tonemap([TONEMAP_MAX_IN * 10, Number.NaN, -Infinity])) expect(Number.isFinite(v)).toBe(true);
    expect(tonemap([Number.NaN, 0.5, 0.25])).toEqual([0, 0.5, 0.25]);
  });
});

describe('linearToSrgb', () => {
  it('follows IEC 61966-2-1', () => {
    // The standard's two pieces and the values they give: 12.92 c below 0.0031308, 1.055 c^(1/2.4) - 0.055 above.
    expect(linearToSrgb(0)).toBe(0);
    expect(linearToSrgb(1)).toBeCloseTo(1, 12);
    expect(linearToSrgb(0.002)).toBeCloseTo(0.02584, 10);
    expect(linearToSrgb(0.5)).toBeCloseTo(1.055 * 0.5 ** (1 / 2.4) - 0.055, 12);
    // Linear 0.2140 is the encoded mid-point 0.5 (the inverse function at 0.5: ((0.5 + 0.055) / 1.055)^2.4).
    expect(linearToSrgb(((0.5 + 0.055) / 1.055) ** 2.4)).toBeCloseTo(0.5, 12);
    // The two pieces meet to within a part in ten million.
    expect(Math.abs(linearToSrgb(0.0031308) - linearToSrgb(0.0031308 + 1e-12))).toBeLessThan(1e-7);
  });

  it('is monotonic and clamps', () => {
    let previous = -1;
    for (let c = 0; c <= 1; c += 1 / 4096) {
      const v = linearToSrgb(c);
      expect(v).toBeGreaterThan(previous);
      previous = v;
    }
    expect(linearToSrgb(-3)).toBe(0);
    expect(linearToSrgb(7)).toBeCloseTo(1, 12);
  });
});

describe('the dither', () => {
  it('hash32 spreads its bits', () => {
    // Flipping one input bit flips about half the output bits.
    let flipped = 0;
    let trials = 0;
    for (let i = 0; i < 500; i++) {
      for (let bit = 0; bit < 32; bit += 5) {
        let x = hash32(i * 7919) ^ hash32((i * 7919) ^ (1 << bit));
        while (x !== 0) {
          flipped += x & 1;
          x >>>= 1;
        }
        trials++;
      }
    }
    expect(flipped / trials).toBeGreaterThan(15);
    expect(flipped / trials).toBeLessThan(17);
    expect(hash32(0)).toBe(0);
    expect(Number.isInteger(hash32(123456789))).toBe(true);
  });

  it('is triangular: mean 0, variance 1/6, inside -1 to 1, different per channel and per frame', () => {
    let sum = 0;
    let squares = 0;
    let n = 0;
    let same = 0;
    for (let y = 0; y < 200; y++) {
      for (let x = 0; x < 200; x++) {
        const v = ditherTriangle(x, y, 3, 0);
        expect(v).toBeGreaterThanOrEqual(-1);
        expect(v).toBeLessThan(1);
        sum += v;
        squares += v * v;
        n++;
        if (v === ditherTriangle(x, y, 3, 1) || v === ditherTriangle(x, y, 4, 0)) same++;
      }
    }
    expect(Math.abs(sum / n)).toBeLessThan(0.01);
    // The sum of two uniform values on [0, 1) has variance 2/12.
    expect(squares / n).toBeCloseTo(1 / 6, 2);
    expect(same / n).toBeLessThan(0.001);
  });

  it('keeps the mean of the stored value on the signal, where plain rounding is off by up to half a step', () => {
    for (const v of [0.6, 1.25, 7.5, 100.3, 200.7, 254.4]) {
      let sum = 0;
      const n = 40000;
      for (let i = 0; i < n; i++) sum += ditheredCode(v / 255, i % 200, Math.floor(i / 200), 1, 0);
      expect(Math.abs(sum / n - v), `at ${v}`).toBeLessThan(0.02);
    }
  });

  it('leaves black black and white white', () => {
    expect(ditherAmplitude(0)).toBe(0);
    expect(ditherAmplitude(255)).toBe(0);
    expect(ditherAmplitude(0.5)).toBe(1);
    expect(ditherAmplitude(128)).toBe(1);
    for (let i = 0; i < 2000; i++) {
      expect(ditheredCode(0, i, 2 * i, i, 0)).toBe(0);
      expect(ditheredCode(1, i, 2 * i, i, 1)).toBe(255);
      // A quarter of a code value above black never becomes more than one code value.
      expect(ditheredCode(0.25 / 255, i, i, 0, 2)).toBeLessThanOrEqual(1);
    }
  });
});

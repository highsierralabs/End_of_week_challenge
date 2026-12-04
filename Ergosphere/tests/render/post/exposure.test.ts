// Automatic exposure: metering a frame, the exposure that asks for, and easing towards it.
import { describe, expect, it } from 'vitest';
import {
  ADAPT_BRIGHTEN_S,
  ADAPT_DARKEN_S,
  EXPOSURE_KEY,
  EXPOSURE_LIMIT_STOPS,
  METER_RANGE_STOPS,
  clampStops,
  easeExposure,
  exposureFactor,
  exposureStops,
  luminance,
  meterLuminance,
} from '../../../src/render/post/exposure';

/** RGBA texels of the given grey levels. */
const greys = (levels: readonly number[]): Float32Array => {
  const out = new Float32Array(levels.length * 4);
  levels.forEach((v, i) => out.set([v, v, v, 1], i * 4));
  return out;
};
const fill = (n: number, value: number): number[] => Array.from({ length: n }, () => value);

describe('luminance', () => {
  it('uses the BT.709 weights, which sum to one', () => {
    // ITU-R BT.709: Y = 0.2126 R + 0.7152 G + 0.0722 B.
    expect(luminance(1, 1, 1)).toBeCloseTo(1, 12);
    expect(luminance(1, 0, 0)).toBe(0.2126);
    expect(luminance(0, 1, 0)).toBe(0.7152);
    expect(luminance(0, 0, 1)).toBe(0.0722);
  });
});

describe('meterLuminance', () => {
  it('of an evenly lit frame is its luminance, so the exposure puts it at the key', () => {
    // Reinhard et al. 2002, equations 1 and 2: the log-average is scaled to the key value, 0.18.
    for (const level of [1e-6, 0.18, 3, 4000]) {
      const metered = meterLuminance(greys(fill(60, level)))!;
      // The texels are Float32, so the level metered is the level as a Float32 holds it.
      expect(metered / Math.fround(level)).toBeCloseTo(1, 12);
      expect(level * exposureFactor(exposureStops(metered), 0)).toBeCloseTo(EXPOSURE_KEY, 6);
    }
  });

  it('is the log-average where the frame has moderate contrast', () => {
    // Half the texels at 1 and half at 0.25 (two stops down, inside the range): geometric mean 0.5.
    expect(meterLuminance(greys([...fill(30, 1), ...fill(30, 0.25)]))).toBeCloseTo(0.5, 10);
  });

  it('does not let a black sky pull the exposure up without limit', () => {
    // A disk over a third of the frame, the rest black: the dark texels count as METER_RANGE_STOPS below the disk.
    const disk = meterLuminance(greys([...fill(20, 1), ...fill(40, 0)]))!;
    expect(disk).toBeCloseTo(2 ** ((-METER_RANGE_STOPS * 40) / 60), 10);
    // So the disk ends up a little over one after exposure: bright, but short of burnt out.
    const shown = 1 * exposureFactor(exposureStops(disk), 0);
    expect(shown).toBeGreaterThan(0.5);
    expect(shown).toBeLessThan(2);
    // However small the bright part, it is never shown more than 2^METER_RANGE_STOPS above the key.
    const speck = meterLuminance(greys([50, ...fill(199, 0)]))!;
    const speckShown = 50 * exposureFactor(exposureStops(speck), 0);
    expect(speckShown).toBeLessThanOrEqual(EXPOSURE_KEY * 2 ** METER_RANGE_STOPS * (1 + 1e-9));
    expect(speckShown).toBeGreaterThan(EXPOSURE_KEY * 2 ** METER_RANGE_STOPS * 0.95);
    // And the same frame a million times brighter is metered a million times brighter: no absolute scale anywhere.
    expect(meterLuminance(greys([...fill(20, 1e6), ...fill(40, 0)]))! / disk).toBeCloseTo(1e6, 3);
  });

  it('has nothing to say about a frame with no light, and ignores texels that are not numbers', () => {
    expect(meterLuminance(greys(fill(60, 0)))).toBeNull();
    expect(meterLuminance(new Float32Array(0))).toBeNull();
    expect(meterLuminance(greys([Number.NaN, Infinity, -5, ...fill(57, 0)]))).toBeNull();
    const clean = meterLuminance(greys([0, 0, 0, ...fill(57, 2)]))!;
    expect(meterLuminance(greys([Number.NaN, Infinity, -5, ...fill(57, 2)]))).toBeCloseTo(clean, 12);
  });

  it('does not depend on the order of the texels', () => {
    const a = greys([5, 0.1, 0.2, 9, 0.01, 3, 0.5, 0.5, 2, 40]);
    const b = greys([40, 2, 0.5, 0.5, 3, 0.01, 9, 0.2, 0.1, 5]);
    expect(meterLuminance(a)).toBeCloseTo(meterLuminance(b)!, 12);
  });
});

describe('exposure in stops', () => {
  it('is zero for the key itself and one stop per factor of two', () => {
    expect(exposureStops(EXPOSURE_KEY)).toBeCloseTo(0, 12);
    expect(exposureStops(EXPOSURE_KEY / 8)).toBeCloseTo(3, 12);
    expect(exposureStops(EXPOSURE_KEY * 4)).toBeCloseTo(-2, 12);
    expect(exposureFactor(3, 0)).toBe(8);
    expect(exposureFactor(1, -2)).toBe(0.5);
  });

  it('stays finite whatever it is given', () => {
    for (const bad of [0, -1, Number.NaN, Infinity]) expect(exposureStops(bad)).toBe(0);
    expect(exposureStops(1e-300)).toBe(EXPOSURE_LIMIT_STOPS);
    expect(exposureStops(1e300)).toBe(-EXPOSURE_LIMIT_STOPS);
    expect(clampStops(Number.NaN)).toBe(0);
    expect(Number.isFinite(exposureFactor(1e9, 1e9))).toBe(true);
    expect(exposureFactor(Number.NaN, Number.NaN)).toBe(1);
    expect(exposureFactor(2, Number.NaN)).toBe(4);
  });
});

describe('easeExposure', () => {
  it('does nothing in no time and arrives in the end', () => {
    expect(easeExposure(2, -3, 0)).toBe(2);
    expect(easeExposure(2, -3, -1)).toBe(2);
    expect(easeExposure(2, -3, 1e6)).toBeCloseTo(-3, 9);
    expect(easeExposure(2, 2, 0.1)).toBe(2);
  });

  it('covers 63 percent of the way in one time constant, darkening faster than brightening', () => {
    expect(easeExposure(0, -1, ADAPT_DARKEN_S)).toBeCloseTo(-(1 - Math.exp(-1)), 12);
    expect(easeExposure(0, 1, ADAPT_BRIGHTEN_S)).toBeCloseTo(1 - Math.exp(-1), 12);
    expect(ADAPT_DARKEN_S).toBeLessThan(ADAPT_BRIGHTEN_S);
  });

  it('takes the same time at any frame rate', () => {
    const run = (fps: number): number => {
      let stops = 4;
      for (let i = 0; i < fps; i++) stops = easeExposure(stops, 0, 1 / fps);
      return stops;
    };
    expect(run(30)).toBeCloseTo(run(144), 9);
    expect(run(30)).toBeCloseTo(4 * Math.exp(-1 / ADAPT_DARKEN_S), 9);
  });

  it('never overshoots, however long the frame', () => {
    for (const dt of [0.001, 0.016, 0.1, 1, 30]) {
      const up = easeExposure(-2, 5, dt);
      expect(up).toBeGreaterThan(-2);
      expect(up).toBeLessThanOrEqual(5);
      const down = easeExposure(5, -2, dt);
      expect(down).toBeLessThan(5);
      expect(down).toBeGreaterThanOrEqual(-2);
    }
  });
});

// Automatic exposure: metering a frame, the exposure that asks for, and easing towards it.
import { describe, expect, it } from 'vitest';
import {
  ADAPT_BRIGHTEN_S,
  ADAPT_DARKEN_S,
  EXPOSURE_KEY,
  EXPOSURE_LIMIT_STOPS,
  EXPOSURE_SKY_STOPS,
  EXPOSURE_STARS_STOPS,
  STARFIELD_PATCH_MAX,
  meterFrame,
  skyCeilingStops,
  METER_RANGE_STOPS,
  autoExposureStops,
  clampStops,
  easeExposure,
  exposureFactor,
  exposureStops,
  luminance,
  meterLuminance,
  METER_DISPLAY_RANGE_STOPS,
  meterRangeStops,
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

describe('the automatic exposure has a ceiling: the exposure the sky is drawn for', () => {
  it('never opens up past it, however dark the frame', () => {
    // A frame of sky alone. In the app (plan T06 rev 2) the solar-system scene metered 9.86
    // stops up before this limit existed: a luminance of 0.18 / 2^9.86, about 0.0002.
    const sky = 0.18 / 2 ** 9.86;
    expect(exposureStops(sky)).toBeCloseTo(9.86, 10);
    expect(autoExposureStops(sky)).toBe(EXPOSURE_SKY_STOPS);
    expect(autoExposureStops(1e-30)).toBe(EXPOSURE_SKY_STOPS);
    expect(EXPOSURE_SKY_STOPS).toBe(0);
    // At that exposure a star keeps the radiance the sky map gave it: about 5 for magnitude 0
    // and 0.013 for magnitude 6.5 (src/render/sky/splat.ts, SKY_FLUX_V0), not 930 times that.
    expect(5 * exposureFactor(autoExposureStops(sky), 0)).toBe(5);
    expect(0.013 * exposureFactor(autoExposureStops(sky), 0)).toBe(0.013);
  });

  it('still closes down for a bright frame, exactly as far as before', () => {
    // A star's surface at radiance 8 filling the frame (seen in the app: -3.47 stops at the Sun).
    for (const bright of [0.5, 8, 4000]) {
      expect(autoExposureStops(bright)).toBe(exposureStops(bright));
      expect(autoExposureStops(bright)).toBeLessThan(0);
    }
    expect(autoExposureStops(EXPOSURE_KEY)).toBeCloseTo(0, 12);
  });

  it('is what the frame is metered against, with no light at all too', () => {
    for (const bad of [0, -1, Number.NaN, Infinity]) expect(autoExposureStops(bad)).toBe(0);
  });

  it('hands over from a bright scene to the sky in under two seconds, without turning back', () => {
    // Leaving the Sun: 3.5 stops down, heading for the sky's exposure.
    for (const fps of [30, 60, 165]) {
      let stops = -3.5;
      let previous = stops;
      let within = Infinity;
      for (let i = 1; i <= 5 * fps; i++) {
        stops = easeExposure(stops, autoExposureStops(1e-4), 1 / fps);
        expect(stops).toBeGreaterThanOrEqual(previous);
        expect(stops).toBeLessThanOrEqual(EXPOSURE_SKY_STOPS);
        previous = stops;
        if (within === Infinity && Math.abs(stops) < 0.25) within = i / fps;
      }
      expect(within).toBeLessThan(2);
      expect(within).toBeGreaterThan(0.5);
    }
    // And the other way, into the bright scene, in under one second.
    let stops = 0;
    let frames = 0;
    while (Math.abs(stops - -3.5) >= 0.25) {
      stops = easeExposure(stops, -3.5, 1 / 60);
      frames++;
    }
    expect(frames / 60).toBeLessThan(1);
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

describe('the reference exposure of the sky itself (QA rev, 2026-12-05)', () => {
  it('opens up to EXPOSURE_STARS_STOPS for a frame of stars alone', () => {
    // A sky of stars alone meters about 0.001 in its brightest patch (seen in the app); the
    // ceiling is then the stars' exposure, and a dark frame heads for it.
    expect(EXPOSURE_STARS_STOPS).toBe(2.5);
    expect(skyCeilingStops(1e-3)).toBe(EXPOSURE_STARS_STOPS);
    expect(autoExposureStops(1e-4, 1e-3)).toBe(EXPOSURE_STARS_STOPS);
  });

  it('opens only as far as keeps the brightest patch at STARFIELD_PATCH_MAX, never below the old ceiling', () => {
    const high = STARFIELD_PATCH_MAX / 2 ** 1.5;
    expect(skyCeilingStops(high)).toBeCloseTo(1.5, 12);
    // A disk or a star's surface in view: the ceiling is back where it was.
    for (const bright of [STARFIELD_PATCH_MAX, 0.05, 1, 8]) expect(skyCeilingStops(bright)).toBe(EXPOSURE_SKY_STOPS);
    expect(autoExposureStops(1e-4, 0.3)).toBe(EXPOSURE_SKY_STOPS);
    // Unknown patches give the plain ceiling, and a bright frame closes down as before.
    for (const bad of [0, -1, Number.NaN, Infinity]) expect(skyCeilingStops(bad)).toBe(EXPOSURE_SKY_STOPS);
    expect(autoExposureStops(8, 1e-3)).toBe(exposureStops(8));
  });

  it('reads the brightest patch with the metered luminance', () => {
    const texels = new Float32Array([0.004, 0.004, 0.004, 1, 0.001, 0.001, 0.001, 1]);
    const r = meterFrame(texels)!;
    expect(r.high).toBeCloseTo(0.004, 7);
    expect(r.luminance).toBeCloseTo(meterLuminance(texels)!, 12);
    expect(meterFrame(new Float32Array(8))).toBeNull();
  });
});

describe('a star in view in the display view (Rev 9, 2026-12-05)', () => {
  // Fifty patches, as the smallest bloom level of a 1440 by 900 frame has about. A 31,000 K
  // star's surface is about 500 (plan T16's starRadiance), the display view's disk at most a
  // few tenths in a patch (plan T04: its brightest ring face-on at 0.5), the sky about 0.001.
  const frame = (star: number, disk: number): Float32Array => greys([...fill(star, 500), ...fill(disk, 0.2), ...fill(50 - star - disk, 0.001)]);

  it('meters the display view over 16 stops and true colour over 4', () => {
    expect(meterRangeStops(false)).toBe(METER_DISPLAY_RANGE_STOPS);
    expect(meterRangeStops(true)).toBe(METER_RANGE_STOPS);
    expect(METER_DISPLAY_RANGE_STOPS).toBe(16);
  });

  it('lets a star in a corner clip in the display view, and exposes for it in true colour', () => {
    // Six patches of star (12 percent of the frame, as Cygnus X-1's companion is framed).
    const texels = frame(6, 4);
    const display = meterFrame(texels, meterRangeStops(false))!;
    const truth = meterFrame(texels, meterRangeStops(true))!;
    expect(autoExposureStops(display.luminance, display.high)).toBe(EXPOSURE_SKY_STOPS);
    // Log-average with the floor at 500 / 16 (hand-computed): 43.7, so about -7.9 stops.
    expect(autoExposureStops(truth.luminance, truth.high)).toBeCloseTo(Math.log2(EXPOSURE_KEY / 43.72), 2);
    expect(autoExposureStops(truth.luminance, truth.high)).toBeLessThan(-7);
  });

  it('closes down in the display view too once the star fills most of the frame', () => {
    const texels = frame(30, 0);
    const r = meterFrame(texels, METER_DISPLAY_RANGE_STOPS)!;
    // (30 ln 500 + 20 ln(500 / 2^16)) / 50, hand-computed: 5.9, so about -5 stops.
    expect(autoExposureStops(r.luminance, r.high)).toBeLessThan(-4.5);
    // And grows smoothly with the star's share: more star, never more exposure.
    let last = Infinity;
    for (let star = 1; star <= 50; star++) {
      const m = meterFrame(frame(star, 0), METER_DISPLAY_RANGE_STOPS)!;
      const stops = autoExposureStops(m.luminance, m.high);
      expect(stops).toBeLessThanOrEqual(last);
      last = stops;
    }
  });

  it('meters an evenly lit frame the same in both views, and never darker in the display view', () => {
    const even = greys(fill(50, 8));
    expect(meterLuminance(even, METER_DISPLAY_RANGE_STOPS)).toBeCloseTo(meterLuminance(even, METER_RANGE_STOPS)!, 12);
    for (let s = 0; s <= 50; s += 5) {
      const texels = frame(s, Math.min(4, 50 - s));
      expect(meterLuminance(texels, METER_DISPLAY_RANGE_STOPS)!).toBeLessThanOrEqual(meterLuminance(texels, METER_RANGE_STOPS)!);
    }
  });

  it('falls back to the narrow range for a range that is not a positive number', () => {
    const texels = frame(6, 4);
    for (const bad of [0, -3, Number.NaN, Infinity]) expect(meterLuminance(texels, bad)).toBe(meterLuminance(texels));
  });
});

// Tests of the arithmetic behind the slider, the sparkline and the vector's size-and-direction
// form (plan T12). Expected values are worked by hand from the definitions in
// src/ui/kit/scale.ts and src/ui/kit/vector.ts.
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/contracts/math';
import { decadesOf, keyStepValue, roundSig, sliderFraction, sliderValue, sparklineRuns } from '../../../src/ui/kit/scale';
import { fromPolar, toPolar, wrapTurn } from '../../../src/ui/kit/vector';

describe('slider scale', () => {
  it('places a value along a linear track', () => {
    expect(sliderFraction(0, 0, 10)).toBe(0);
    expect(sliderFraction(2.5, 0, 10)).toBe(0.25);
    expect(sliderFraction(10, 0, 10)).toBe(1);
    expect(sliderFraction(-5, 0, 10)).toBe(0);
    expect(sliderFraction(50, 0, 10)).toBe(1);
  });

  it('places a value along a logarithmic track by its decade', () => {
    // A mass slider from 1 to 1e11 solar masses: 1e5.5 is the middle.
    expect(sliderFraction(1, 1, 1e11, 'log')).toBe(0);
    expect(sliderFraction(1e11, 1, 1e11, 'log')).toBe(1);
    expect(sliderFraction(10 ** 5.5, 1, 1e11, 'log')).toBeCloseTo(0.5, 12);
    expect(sliderFraction(1e4, 1e-4, 1, 'log')).toBe(1);
    expect(sliderFraction(1e-2, 1e-4, 1, 'log')).toBeCloseTo(0.5, 12);
  });

  it('reads a value back from the track, rounded to three figures', () => {
    expect(sliderValue(0.5, 1, 1e10, 'log')).toBe(1e5);
    expect(sliderValue(0, 1, 1e10, 'log')).toBe(1);
    expect(sliderValue(1, 1, 1e10, 'log')).toBe(1e10);
    expect(sliderValue(0.123456, 0, 1)).toBe(0.123);
    expect(sliderValue(0.5, 1000, 1001)).toBe(1000.5);
    // 10^(11 * 0.6) = 3981071.7...: three figures.
    expect(sliderValue(0.6, 1, 1e11, 'log')).toBe(3.98e6);
    expect(sliderValue(0.6, 1, 1e11, 'log', 2)).toBe(4e6);
  });

  it('goes there and back within the rounding', () => {
    const rng = createRng(3);
    for (let i = 0; i < 200; i++) {
      const f = rng.next();
      const v = sliderValue(f, 1, 1e11, 'log');
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(1e11);
      // Three figures are within 0.5 percent, which is 0.005 / ln(10) / 11 decades of track.
      expect(Math.abs(sliderFraction(v, 1, 1e11, 'log') - f)).toBeLessThan(0.0003);
    }
  });

  it('never returns NaN for a range a logarithm cannot take, or for no range', () => {
    expect(sliderFraction(5, 0, 10, 'log')).toBe(0.5);
    expect(sliderValue(0.5, 0, 10, 'log')).toBe(5);
    expect(sliderFraction(5, -10, 10, 'log')).toBe(0.75);
    expect(sliderFraction(5, 3, 3)).toBe(0);
    expect(sliderValue(0.5, 3, 3)).toBe(3);
    expect(sliderFraction(Number.NaN, 0, 1)).toBe(0);
    expect(sliderValue(Number.NaN, 2, 4)).toBe(2);
    expect(sliderValue(7, 2, 4)).toBe(4);
  });

  it('counts the decades of a logarithmic range', () => {
    expect(decadesOf(1, 1e11, 'log')).toBeCloseTo(11, 12);
    expect(decadesOf(1e-4, 1, 'log')).toBeCloseTo(4, 12);
    expect(decadesOf(1, 1e11, 'linear')).toBe(0);
    expect(decadesOf(0, 10, 'log')).toBe(0);
  });

  it('rounds to significant figures', () => {
    expect(roundSig(123456, 3)).toBe(123000);
    expect(roundSig(0.00123456, 2)).toBe(0.0012);
    expect(roundSig(-98.76, 1)).toBe(-100);
    expect(roundSig(0, 3)).toBe(0);
    expect(roundSig(Number.NaN, 3)).toBe(0);
  });
});

describe('sparkline points', () => {
  it('spreads values across the width, greatest at the top', () => {
    expect(sparklineRuns([0, 5, 10], 100, 20, 2)).toEqual([[0, 18, 50, 10, 100, 2]]);
  });

  it('draws a series that never changes through the middle', () => {
    expect(sparklineRuns([3, 3, 3], 100, 20)).toEqual([[0, 10, 50, 10, 100, 10]]);
    expect(sparklineRuns([7], 100, 20)).toEqual([[50, 10]]);
  });

  it('breaks the line at a value that is not a number', () => {
    const runs = sparklineRuns([0, 1, Number.NaN, 1, 0], 40, 10, 0);
    expect(runs).toEqual([[0, 10, 10, 0], [30, 0, 40, 10]]);
  });

  it('returns nothing for nothing, and never NaN', () => {
    expect(sparklineRuns([], 100, 20)).toEqual([]);
    expect(sparklineRuns([Number.NaN, Number.POSITIVE_INFINITY], 100, 20)).toEqual([]);
    expect(sparklineRuns([1, 2], 0, 20)).toEqual([]);
    for (const run of sparklineRuns(new Float64Array([1e300, -1e300, 0]), 100, 20)) for (const n of run) expect(Number.isFinite(n)).toBe(true);
  });
});

describe('a vector as size and direction', () => {
  it('measures tilt from +z and turn about +z from +x', () => {
    expect(toPolar([0, 0, 2])).toMatchObject({ size: 2, tilt: 0 });
    expect(toPolar([0, 0, -2]).tilt).toBeCloseTo(Math.PI, 12);
    const x = toPolar([3, 0, 0]);
    expect(x.size).toBe(3);
    expect(x.tilt).toBeCloseTo(Math.PI / 2, 12);
    expect(x.turn).toBe(0);
    expect(toPolar([0, 1, 0]).turn).toBeCloseTo(Math.PI / 2, 12);
    expect(toPolar([0, -1, 0]).turn).toBeCloseTo((3 * Math.PI) / 2, 12);
    expect(toPolar([-1, 0, 0]).turn).toBeCloseTo(Math.PI, 12);
  });

  it('goes there and back', () => {
    const rng = createRng(5);
    for (let i = 0; i < 200; i++) {
      const v = [(rng.next() - 0.5) * 1e8, (rng.next() - 0.5) * 1e8, (rng.next() - 0.5) * 1e8] as const;
      const back = fromPolar(toPolar(v));
      const size = Math.hypot(v[0], v[1], v[2]);
      for (let k = 0; k < 3; k++) expect(Math.abs(back[k]! - v[k]!) / size).toBeLessThan(1e-12);
    }
  });

  it('keeps the direction it is given when the vector has no length or lies along z', () => {
    const keep = { tilt: 1, turn: 2 };
    expect(toPolar([0, 0, 0], keep)).toEqual({ size: 0, tilt: 1, turn: 2 });
    expect(toPolar([0, 0, 5], keep).turn).toBe(2);
    expect(toPolar([Number.NaN, 0, 0], keep)).toEqual({ size: 0, tilt: 1, turn: 2 });
  });

  it('clamps and wraps what it is given, and never returns NaN', () => {
    expect(wrapTurn(-Math.PI / 2)).toBeCloseTo((3 * Math.PI) / 2, 12);
    expect(wrapTurn(5 * Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(wrapTurn(Number.NaN)).toBe(0);
    const down = fromPolar({ size: 2, tilt: 9, turn: 0 });
    expect(down[2]).toBeCloseTo(-2, 12);
    for (const n of fromPolar({ size: Number.NaN, tilt: Number.NaN, turn: Number.NaN })) expect(n).toBe(0);
    expect(fromPolar({ size: -3, tilt: 1, turn: 1 })).toEqual([0, 0, 0]);
  });
});

describe('a key press on a slider (Rev 3)', () => {
  it('always moves a two-digit log slider, where one hundredth of the track rounds back to the same figures', () => {
    // From 0.1 to 10 is 2 decades; 0.01 of the track is a factor 10^0.02 = 1.047, which from
    // 1.0 lands on 1.047 and rounds back to 1.0 at two figures: the plain step is stuck there.
    const min = 0.1;
    const max = 10;
    expect(sliderValue(sliderFraction(1, min, max, 'log') + 0.01, min, max, 'log', 2)).toBe(1);
    expect(keyStepValue(1, 1, 0.01, min, max, 'log', 2)).toBe(1.1);
    // Down from 1.0 is 0.955, which rounds to 0.95 and is not stuck.
    expect(keyStepValue(1, -1, 0.01, min, max, 'log', 2)).toBe(0.95);
    // Arrow up from each of a run of values: the value always grows, and down always shrinks.
    let v = min;
    for (let i = 0; i < 400 && v < max; i++) {
      const up = keyStepValue(v, 1, 0.01, min, max, 'log', 2);
      expect(up).toBeGreaterThan(v);
      expect(keyStepValue(up, -1, 0.01, min, max, 'log', 2)).toBeLessThan(up);
      v = up;
    }
    expect(v).toBe(max);
  });

  it('stays at an end, and steps a fine shift-arrow too', () => {
    expect(keyStepValue(100, 1, 0.01, 0.01, 100, 'log', 2)).toBe(100);
    expect(keyStepValue(0.01, -1, 0.01, 0.01, 100, 'log', 2)).toBe(0.01);
    // One thousandth of a 0..10 linear track is 0.01, which at two figures cannot change 5.0.
    expect(keyStepValue(5, 1, 0.001, 0, 10, 'linear', 2)).toBeGreaterThan(5);
  });
});

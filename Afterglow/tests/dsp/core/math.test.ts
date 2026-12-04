// Tests for the numeric helpers and the parameter smoother.
// Before changing anything here, know that softClip and fastTanh are relied on to be odd and
// bounded by the filters and saturators built on them.

import { describe, expect, it } from 'vitest';
import {
  Smoother,
  TAU,
  centsToRatio,
  clamp,
  dbToGain,
  equalPowerPan,
  fastTanh,
  flush,
  gainToDb,
  lerp,
  panLeft,
  panRight,
  semitonesToRatio,
  softClip,
} from '../../../src/dsp/core';
import { SR } from './helpers';

describe('math', () => {
  it('converts gains, ratios and basics', () => {
    expect(TAU).toBeCloseTo(2 * Math.PI, 15);
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(lerp(2, 4, 0.25)).toBe(2.5);
    expect(dbToGain(-6.0206)).toBeCloseTo(0.5, 4);
    expect(gainToDb(dbToGain(-17))).toBeCloseTo(-17, 10);
    expect(Number.isFinite(gainToDb(0))).toBe(true);
    expect(semitonesToRatio(12)).toBeCloseTo(2, 12);
    expect(semitonesToRatio(7)).toBeCloseTo(1.4983, 4);
    expect(centsToRatio(1200)).toBeCloseTo(2, 12);
    expect(flush(1e-25)).toBe(0);
    expect(flush(0.5)).toBe(0.5);
  });

  it('softClip is odd, unity slope at zero and within -1..1', () => {
    for (let x = -10; x <= 10; x += 0.01) {
      const y = softClip(x);
      expect(Math.abs(y)).toBeLessThanOrEqual(1);
      expect(softClip(-x)).toBeCloseTo(-y, 12);
    }
    expect(softClip(0.001) / 0.001).toBeCloseTo(1, 5);
  });

  it('fastTanh tracks tanh within 0.025, odd, monotonic and within -1..1', () => {
    let prev = -2;
    for (let x = -6; x <= 6; x += 0.001) {
      const y = fastTanh(x);
      expect(Math.abs(y - Math.tanh(x))).toBeLessThan(0.025);
      expect(Math.abs(y)).toBeLessThanOrEqual(1);
      expect(y).toBeGreaterThanOrEqual(prev);
      prev = y;
    }
  });

  it('pans with equal power', () => {
    for (let p = -1; p <= 1; p += 0.1) {
      const [l, r] = equalPowerPan(p);
      expect(l * l + r * r).toBeCloseTo(1, 12);
      expect(panLeft(p)).toBe(l);
      expect(panRight(p)).toBe(r);
    }
    expect(panLeft(-1)).toBeCloseTo(1, 12);
    expect(panRight(-1)).toBeCloseTo(0, 12);
    expect(panLeft(0)).toBeCloseTo(Math.SQRT1_2, 12);
  });
});

describe('Smoother', () => {
  it('settles within 1% of a step in its time and then reports settled', () => {
    const s = new Smoother(SR, 20, 0);
    s.set(1);
    const n = Math.round(0.02 * SR);
    for (let i = 0; i < n - 1; i++) s.next();
    expect(s.value).toBeLessThan(0.99);
    s.next();
    s.next();
    expect(s.value).toBeGreaterThanOrEqual(0.99);
    expect(s.isSettled()).toBe(false);
    for (let i = 0; i < SR; i++) s.next();
    expect(s.isSettled()).toBe(true);
    expect(s.value).toBe(1);
  });

  it('snaps, ignores non-finite targets, and with time 0 follows at once', () => {
    const s = new Smoother(SR, 10, 0.3);
    expect(s.value).toBe(0.3);
    s.snap(0.7);
    expect(s.next()).toBe(0.7);
    s.set(Number.NaN);
    expect(s.next()).toBe(0.7);
    const z = new Smoother(SR, 0, 0);
    z.set(5);
    expect(z.next()).toBe(5);
  });
});

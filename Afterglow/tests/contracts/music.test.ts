import { describe, expect, it } from 'vitest';
import { MIX_PARAMS, clampParam, fromNorm, inScale, midiToHz, secondsPerTick, snapToScale, swingTick, toNorm } from '../../src/contracts';

describe('contracts: music', () => {
  it('tunes A4 to 440 Hz and C4 to middle C', () => {
    expect(midiToHz(69)).toBeCloseTo(440, 9);
    expect(midiToHz(60)).toBeCloseTo(261.6256, 3);
  });
  it('counts 96 ticks to a bar', () => {
    expect(secondsPerTick(120) * 96).toBeCloseTo(2, 12);
  });
  it('swings the off 16th and leaves pair boundaries alone', () => {
    expect(swingTick(0, 0.3)).toBe(0);
    expect(swingTick(12, 0.3)).toBe(12);
    expect(swingTick(6, 1 / 3)).toBeCloseTo(8, 12);
    expect(swingTick(18, 1 / 3)).toBeCloseTo(20, 12);
    expect(swingTick(7, 0)).toBe(7);
    for (let t = 0; t < 48; t++) expect(swingTick(t + 1, 0.5)).toBeGreaterThan(swingTick(t, 0.5));
  });
  it('snaps to the key', () => {
    expect(inScale(57, 9, 'minor')).toBe(true);
    expect(inScale(58, 9, 'minor')).toBe(false);
    expect(snapToScale(58, 9, 'minor')).toBe(57);
    expect(snapToScale(60, 9, 'minor')).toBe(60);
  });
});

describe('contracts: params', () => {
  it('maps values to knob positions and back', () => {
    for (const spec of MIX_PARAMS) {
      for (const n of [0, 0.25, 0.5, 1]) {
        const v = fromNorm(spec, n);
        expect(v).toBeGreaterThanOrEqual(spec.min);
        expect(v).toBeLessThanOrEqual(spec.max);
        if (spec.curve === 'lin' || spec.curve === 'exp') expect(toNorm(spec, v)).toBeCloseTo(n, 9);
      }
      expect(clampParam(spec, Number.NaN)).toBe(spec.def);
    }
  });
});

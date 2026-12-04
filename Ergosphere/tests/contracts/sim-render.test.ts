// The snapshot layout and the frame of reference: the two places where a wrong offset or a
// lost digit would spoil everything downstream without any error being raised.
import { describe, expect, it } from 'vitest';
import { QUALITY_TIERS, TIER_BUDGET, toRender, type RenderFrame } from '../../src/contracts/render';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_TAU, OFF_VEL, holesOf, indexOfBody, numOf, vecOf, type BodyMeta, type SimSnapshot } from '../../src/contracts/sim';
import { toSim } from '../../src/contracts/units';

const meta = (id: string, kind: BodyMeta['kind'], disk: BodyMeta['disk'] = null): BodyMeta =>
  ({ id, kind, name: id, color: null, disk, temperature: null, polytrope: null, type: null, piloted: false, ghost: false });

function snapshot(): SimSnapshot {
  const rows = [
    // pos, vel, mass, chi, radius, tau
    [1, 2, 3, 0.1, 0.2, 0.3, 10, 0, 0, 0.5, 0, 0],
    [4, 5, 6, 0, 0, 0, 1, 0, 0, 0, 470000, 0],
    [7, 8, 9, 0, 0, 0, 4e6, 0.6, 0, 0, 0, 0],
    [0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 42],
  ];
  return {
    t: 5, rev: 1, n: rows.length, state: Float64Array.from(rows.flat()),
    meta: [meta('small', 'blackhole', { mdot: 0.1, outer: 30, displayKelvin: null }), meta('star', 'star'), meta('big', 'blackhole'), meta('ship', 'probe')],
    events: [], warpAchieved: 1, limiter: 'none', diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras: {},
  };
}

describe('snapshot layout', () => {
  it('has offsets that tile the stride without overlap', () => {
    expect([OFF_POS, OFF_VEL, OFF_MASS, OFF_CHI, OFF_RADIUS, OFF_TAU]).toEqual([0, 3, 6, 7, 10, 11]);
    expect(BODY_STRIDE).toBe(OFF_TAU + 1);
  });

  it('reads bodies by index and id', () => {
    const s = snapshot();
    expect(s.state.length).toBe(s.n * BODY_STRIDE);
    expect(indexOfBody(s, 'big')).toBe(2);
    expect(indexOfBody(s, 'nobody')).toBe(-1);
    expect(vecOf(s, 1, OFF_POS)).toEqual([4, 5, 6]);
    expect(vecOf(s, 0, OFF_VEL)).toEqual([0.1, 0.2, 0.3]);
    expect(numOf(s, 1, OFF_RADIUS)).toBe(470000);
    expect(numOf(s, 3, OFF_TAU)).toBe(42);
    expect(vecOf(s, 99, OFF_POS)).toEqual([0, 0, 0]);
  });

  it('lists the black holes, heaviest first, with their disks', () => {
    const holes = holesOf(snapshot());
    expect(holes.map((h) => h.id)).toEqual(['big', 'small']);
    expect(holes[0]!.hole).toEqual({ mass: 4e6, chi: [0.6, 0, 0], pos: [7, 8, 9], vel: [0, 0, 0] });
    expect(holes[1]!.index).toBe(0);
    expect(holes[1]!.disk).toEqual({ mdot: 0.1, outer: 30, displayKelvin: null });
  });
});

describe('toRender', () => {
  it('keeps a kilometre at forty astronomical units when stored as Float32', () => {
    // A hole at Neptune's distance and a point one sim length (about 1.5 km) beside it.
    const far = toSim(40, 'au');
    const frame: RenderFrame = { origin: [far, -far, far], unit: 10, holeId: null };
    const p = toRender(frame, [far + 1, -far, far - 2]);
    expect(p[0]).toBeCloseTo(0.1, 6);
    expect(p[1]).toBe(0);
    expect(p[2]).toBeCloseTo(-0.2, 6);
    // The same subtraction done in Float32 would have lost it entirely.
    expect(Math.fround(far + 1) - Math.fround(far)).not.toBe(1);
    expect(new Float32Array(p)[0]).toBeCloseTo(0.1, 6);
  });
});

describe('TIER_BUDGET', () => {
  it('never asks a lower tier for more than a higher one', () => {
    for (let i = 1; i < QUALITY_TIERS.length; i++) {
      const lo = TIER_BUDGET[QUALITY_TIERS[i - 1]!];
      const hi = TIER_BUDGET[QUALITY_TIERS[i]!];
      for (const key of ['lensScaleMin', 'lensScaleMax', 'maxSteps', 'farLimitM', 'skyCube', 'fluidParticles', 'targetFps', 'maxPixelRatio'] as const) {
        expect(hi[key]).toBeGreaterThanOrEqual(lo[key]);
      }
    }
  });

  it('has sizes the GPU passes can use', () => {
    for (const tier of QUALITY_TIERS) {
      const b = TIER_BUDGET[tier];
      expect(Number.isInteger(Math.log2(b.fluidParticles))).toBe(true);
      expect(Number.isInteger(Math.log2(b.skyCube))).toBe(true);
      expect(b.lensScaleMin).toBeGreaterThan(0);
      expect(b.lensScaleMax).toBeLessThanOrEqual(1);
      expect(b.lensScaleMin).toBeLessThanOrEqual(b.lensScaleMax);
    }
  });
});

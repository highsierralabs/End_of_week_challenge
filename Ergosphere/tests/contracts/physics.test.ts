// The rule that picks a law of motion for a pair (architecture.md section 5.5): its three
// limits, and that nothing jumps as a body crosses a boundary.
import { describe, expect, it } from 'vitest';
import { GEODESIC_BLEND_M, GEODESIC_RANGE_M, LIGHT_RATIO, lawWeights } from '../../src/contracts/physics';
import { toSim } from '../../src/contracts/units';

describe('lawWeights', () => {
  it('gives a planet round a star Newtonian gravity, with post-Newtonian terms where the field is strong enough', () => {
    const mercury = lawWeights(1.66e-7, 'planet', 1, 'star', toSim(0.387, 'au'));
    expect(mercury).toEqual({ newton: 1, geodesic: 0, pn: 1 });
    // Far outside any planet's orbit the compactness is below the switch-off value.
    const far = lawWeights(1e-8, 'planet', 1, 'star', toSim(500, 'au'));
    expect(far).toEqual({ newton: 1, geodesic: 0, pn: 0 });
    const between = lawWeights(5e-5, 'planet', 1, 'star', toSim(30, 'au'));
    expect(between.pn).toBeGreaterThan(0);
    expect(between.pn).toBeLessThan(1);
  });

  it('puts a light body close to a hole on the hole\'s geodesics, and counts nothing twice', () => {
    const star = lawWeights(1, 'star', 4e6, 'blackhole', 100 * 4e6);
    expect(star).toEqual({ newton: 0, geodesic: 1, pn: 0 });
    // The hole, pulled by the star, feels plain Newtonian gravity and no post-Newtonian extra.
    const hole = lawWeights(4e6, 'blackhole', 1, 'star', 100 * 4e6);
    expect(hole).toEqual({ newton: 1, geodesic: 0, pn: 0 });
    // A probe has no mass at all.
    expect(lawWeights(0, 'probe', 10, 'blackhole', 60).geodesic).toBe(1);
  });

  it('hands a light body back to Newtonian plus post-Newtonian gravity far from the hole', () => {
    // S2 at periapsis is near 2,800 M from Sagittarius A*: outside the blend band.
    const s2 = lawWeights(14, 'star', 4.3e6, 'blackhole', 2800 * 4.3e6);
    expect(s2).toEqual({ newton: 1, geodesic: 0, pn: 1 });
  });

  it('treats comparable bodies as a post-Newtonian pair, never a geodesic', () => {
    expect(lawWeights(30, 'blackhole', 35, 'blackhole', 500)).toEqual({ newton: 1, geodesic: 0, pn: 1 });
    // Exactly at the ratio the body is not "light".
    expect(lawWeights(LIGHT_RATIO * 10, 'star', 10, 'blackhole', 100).geodesic).toBe(0);
    // A light body beside a heavy star is not on a geodesic: only holes have that law.
    expect(lawWeights(1e-6, 'planet', 1, 'star', 1e5).geodesic).toBe(0);
  });

  it('always shares one unit of gravity between Newton and the geodesic, and changes smoothly across the band', () => {
    const M = 1e6;
    let last = lawWeights(1, 'star', M, 'blackhole', 0.5 * GEODESIC_RANGE_M * M);
    for (let r = 0.5 * GEODESIC_RANGE_M; r <= 1.5 * GEODESIC_BLEND_M; r += 1) {
      const w = lawWeights(1, 'star', M, 'blackhole', r * M);
      expect(w.newton + w.geodesic).toBeCloseTo(1, 14);
      expect(w.geodesic).toBeLessThanOrEqual(last.geodesic);
      expect(Math.abs(w.geodesic - last.geodesic)).toBeLessThan(2e-3);
      expect(Math.abs(w.pn - last.pn)).toBeLessThan(2e-3);
      last = w;
    }
    expect(last.geodesic).toBe(0);
  });

  it('returns finite weights for a zero separation or a zero mass', () => {
    for (const w of [lawWeights(1, 'star', 1, 'star', 0), lawWeights(0, 'probe', 0, 'probe', 1), lawWeights(1, 'star', 0, 'blackhole', 1)]) {
      expect(Number.isFinite(w.newton) && Number.isFinite(w.geodesic) && Number.isFinite(w.pn)).toBe(true);
    }
  });
});

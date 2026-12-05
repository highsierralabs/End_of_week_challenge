// The special radii and circular orbits of a Kerr hole against the values printed in Bardeen,
// Press and Teukolsky (1972, ApJ 178, 347), and the edge of the shadow against Gralla and
// Lupsasca (arXiv:1910.12881 and 1910.12873).
import { describe, expect, it } from 'vitest';
import {
  captureImpactParameter,
  circularOrbit,
  ergosphereRadius,
  horizonRadius,
  iscoRadius,
  kerrHole,
  marginallyBoundRadius,
  photonOrbitImpact,
  photonOrbitRadius,
  photonShell,
  shadowCurve,
  weakDeflection,
} from '../../../src/physics/kerr/index';

describe('radii of a hole with no spin', () => {
  const h = kerrHole(1, 0);
  it('has its horizon at 2M, photon orbit at 3M, marginally bound orbit at 4M and innermost stable orbit at 6M', () => {
    // BPT 1972: "over the range 0 <= a <= M, r+ varies from 2M to M" (after eq 2.6); "for a = 0,
    // r_ph = 3M" (after eq 2.18); "r_mb = 4M" (after eq 2.19); "r_ms = 6M" (after eq 2.21).
    expect(horizonRadius(h)).toBe(2);
    expect(photonOrbitRadius(h, 1)).toBeCloseTo(3, 13);
    expect(photonOrbitRadius(h, -1)).toBeCloseTo(3, 13);
    expect(marginallyBoundRadius(h, 1)).toBeCloseTo(4, 13);
    expect(iscoRadius(h, 1)).toBeCloseTo(6, 13);
    expect(iscoRadius(h, -1)).toBeCloseTo(6, 13);
  });

  it('scales with the mass', () => {
    const big = kerrHole(4.3e6, 0);
    expect(horizonRadius(big)).toBe(8.6e6);
    expect(iscoRadius(big, 1) / 4.3e6).toBeCloseTo(6, 12);
  });

  it('has the orbit energies of the Schwarzschild solution', () => {
    // BPT eqs 2.12 and 2.13 at a = 0: E = (r - 2M)/sqrt(r (r - 3M)), L = r sqrt(M/(r - 3M)).
    // At 6M these are sqrt(8/9) and 2 sqrt(3) M, which is the 5.72 percent binding energy of
    // architecture.md section 10.
    const o = circularOrbit(6, h, 1);
    expect(o.energy).toBeCloseTo(Math.sqrt(8 / 9), 14);
    expect(o.lz).toBeCloseTo(2 * Math.sqrt(3), 14);
    expect(1 - o.energy).toBeCloseTo(0.0572, 4);
    expect(o.omega).toBeCloseTo(Math.pow(6, -1.5), 15);
    // dtau/dt on a circular orbit is sqrt(1 - 3M/r) (architecture.md section 10).
    expect(1 / o.ut).toBeCloseTo(Math.sqrt(1 - 3 / 6), 14);
  });
});

describe('radii of an extreme hole, a = M', () => {
  const h = kerrHole(1, 1);
  it('has horizon M, photon orbits M and 4M, bound orbits M and 5.83M, stable orbits M and 9M', () => {
    // BPT 1972: "for a = M, r_ph = M (direct) or 4M (retrograde)" (after eq 2.18);
    // "r_mb = M (direct) or 5.83M (retrograde)" (after eq 2.19); "r_ms = M (direct) or 9M
    // (retrograde)" (after eq 2.21).
    expect(horizonRadius(h)).toBe(1);
    expect(photonOrbitRadius(h, 1)).toBeCloseTo(1, 12);
    expect(photonOrbitRadius(h, -1)).toBeCloseTo(4, 12);
    expect(marginallyBoundRadius(h, 1)).toBeCloseTo(1, 12);
    expect(marginallyBoundRadius(h, -1)).toBeCloseTo(5.83, 2);
    expect(marginallyBoundRadius(h, -1)).toBeCloseTo(3 + 2 * Math.SQRT2, 12);
    expect(iscoRadius(h, 1)).toBeCloseTo(1, 12);
    expect(iscoRadius(h, -1)).toBeCloseTo(9, 12);
  });

  it('approaches E = 1/sqrt(3) and L = 2M/sqrt(3) at the innermost stable orbit', () => {
    // BPT eq 2.23. The limit is taken along a -> M with r = r_ms(a): at a = M exactly the
    // formulas are 0/0, so evaluate just below. The approach is slow, as delta^(1/3) (eq 2.22),
    // so with delta = 1e-9 the agreement is to about 1e-3.
    const near = kerrHole(1, 1 - 1e-9);
    const o = circularOrbit(iscoRadius(near, 1), near, 1);
    expect(Math.abs(o.energy - 1 / Math.sqrt(3))).toBeLessThan(2e-3);
    expect(Math.abs(o.lz - 2 / Math.sqrt(3))).toBeLessThan(2e-3);
    // The published binding energy of the extreme hole, 1 - 1/sqrt(3) = 42 percent.
    expect(1 - o.energy).toBeCloseTo(0.42, 2);
  });

  it('means the same orbit whichever way the spin and the orbit are both turned', () => {
    const flipped = kerrHole(1, -1);
    expect(iscoRadius(flipped, -1)).toBeCloseTo(1, 12);
    expect(iscoRadius(flipped, 1)).toBeCloseTo(9, 12);
    expect(photonOrbitRadius(flipped, 1)).toBeCloseTo(4, 12);
  });
});

describe('radii at high spin', () => {
  it('matches the innermost stable orbits BPT quote for a = 0.95M', () => {
    // BPT 1972, section III, caption text of figure 3: "bound stable orbits which exist for
    // r > r_ms = 1.94M (direct) or 8.86 (retrograde)" for a = 0.95M.
    const h = kerrHole(1, 0.95);
    expect(iscoRadius(h, 1)).toBeCloseTo(1.94, 2);
    expect(iscoRadius(h, -1)).toBeCloseTo(8.86, 2);
  });

  it('matches the near-extreme expansions of BPT eq 2.22 at a = 0.998M', () => {
    // With a = M (1 - delta): r+ ~ M[1 + (2 delta)^(1/2)], r_ph ~ M[1 + 2 (2 delta/3)^(1/2)],
    // r_mb ~ M[1 + 2 delta^(1/2)], r_ms ~ M[1 + (4 delta)^(1/3)]. These are leading terms, so
    // the comparison is to the size of the next term: delta for the square-root ones, and
    // delta^(2/3) for the last.
    const delta = 0.002;
    const h = kerrHole(1, 1 - delta);
    expect(Math.abs(horizonRadius(h) - (1 + Math.sqrt(2 * delta)))).toBeLessThan(delta);
    expect(Math.abs(photonOrbitRadius(h, 1) - (1 + 2 * Math.sqrt((2 * delta) / 3)))).toBeLessThan(2 * delta);
    expect(Math.abs(marginallyBoundRadius(h, 1) - (1 + 2 * Math.sqrt(delta)))).toBeLessThan(2 * delta);
    expect(Math.abs(iscoRadius(h, 1) - (1 + Math.cbrt(4 * delta)))).toBeLessThan(3 * Math.pow(delta, 2 / 3));
    // The ordering BPT's figure 1 shows: horizon, photon, bound, stable.
    expect(horizonRadius(h)).toBeLessThan(photonOrbitRadius(h, 1));
    expect(photonOrbitRadius(h, 1)).toBeLessThan(marginallyBoundRadius(h, 1));
    expect(marginallyBoundRadius(h, 1)).toBeLessThan(iscoRadius(h, 1));
  });

  it('puts the innermost stable orbit where the orbit energy is least and the bound orbit where it is 1', () => {
    // BPT eq 2.20: stability is lost where dE/dr = 0; eq 2.19 is the orbit with E = mu.
    for (const chi of [0.3, 0.9, 0.998]) {
      for (const sense of [1, -1] as const) {
        const h = kerrHole(1, chi);
        const r = iscoRadius(h, sense);
        const e = (x: number): number => circularOrbit(x, h, sense).energy;
        expect(e(r)).toBeLessThan(e(r * 1.001));
        expect(e(r)).toBeLessThan(e(r * 0.999));
        expect(e(marginallyBoundRadius(h, sense))).toBeCloseTo(1, 12);
        // 32 percent of the rest mass is released on the way to the last stable orbit at 0.998
        // (architecture.md section 10).
        if (chi === 0.998 && sense === 1) expect(1 - e(r)).toBeCloseTo(0.32, 2);
      }
    }
  });

  it('keeps u^t = 1 / (E - Omega L) on every circular orbit', () => {
    const h = kerrHole(2.5, 0.7);
    for (const r of [8, 20, 300]) {
      for (const sense of [1, -1] as const) {
        const o = circularOrbit(r * h.mass, h, sense);
        expect(o.ut * (o.energy - o.omega * o.lz)).toBeCloseTo(1, 12);
      }
    }
  });

  it('returns infinities, not NaN, where no circular orbit exists', () => {
    const o = circularOrbit(2.5, kerrHole(1, 0), 1);
    expect(o.energy).toBe(Infinity);
    expect(o.ut).toBe(Infinity);
    expect(Number.isNaN(o.omega)).toBe(false);
  });
});

describe('horizon and ergosphere', () => {
  it('has the ergosphere touching the horizon at the poles and reaching 2M at the equator', () => {
    // BPT eqs 2.6 and 2.7.
    const h = kerrHole(1, 0.9);
    expect(ergosphereRadius(h, 1)).toBeCloseTo(horizonRadius(h), 14);
    expect(ergosphereRadius(h, -1)).toBeCloseTo(horizonRadius(h), 14);
    expect(ergosphereRadius(h, 0)).toBe(2);
    expect(horizonRadius(h)).toBeCloseTo(1 + Math.sqrt(1 - 0.81), 14);
  });
});

describe('the edge of the shadow', () => {
  it('is at sqrt(27) M for a hole with no spin', () => {
    // Gralla and Lupsasca, arXiv:1910.12873, eq 71: b = 3 sqrt(3) M.
    const h = kerrHole(1, 0);
    expect(photonOrbitImpact(h, 1)).toBeCloseTo(Math.sqrt(27), 13);
    expect(photonOrbitImpact(h, -1)).toBeCloseTo(-Math.sqrt(27), 13);
  });

  it('is at +2M and -7M for an extreme hole seen from its equatorial plane', () => {
    // Gralla and Lupsasca, arXiv:1910.12881: the critical lambda of eq 107 at the retrograde
    // photon orbit r = 4M (eq 120 at a = M) is M + 4 (4 - 2 * 9/3) M = -7M, and the text after
    // eq 104 gives lambda = 2M for the orbit at r = M of the extreme hole. Bardeen (1973)
    // could not be opened; these two papers cite it for the same curve.
    const h = kerrHole(1, 1);
    expect(photonOrbitImpact(h, 1)).toBeCloseTo(2, 6);
    expect(photonOrbitImpact(h, -1)).toBeCloseTo(-7, 12);
    expect(photonShell(4, h).lambda).toBeCloseTo(-7, 12);
    expect(photonShell(4, h).eta).toBeCloseTo(0, 10);
  });

  it('agrees between the orbit formulas of BPT and the critical curve of Gralla and Lupsasca', () => {
    for (const chi of [0.1, 0.5, 0.9, 0.998]) {
      const h = kerrHole(1.7, chi);
      for (const sense of [1, -1] as const) {
        const shell = photonShell(photonOrbitRadius(h, sense), h);
        expect(shell.lambda / h.mass).toBeCloseTo(photonOrbitImpact(h, sense) / h.mass, 9);
        expect(shell.eta / (h.mass * h.mass)).toBeCloseTo(0, 8);
      }
    }
  });

  it('is a circle of radius sqrt(27) M without spin, and shifted and flattened with it', () => {
    const round = shadowCurve(kerrHole(1, 0), Math.PI / 2, 9);
    for (const [al, be] of round) expect(Math.hypot(al, be)).toBeCloseTo(Math.sqrt(27), 12);
    // Edge-on at a = 0.998 M the curve runs from the prograde edge near -2M to the retrograde
    // edge near +7M (the signs of arXiv:1910.12873 eq 55, alpha = -lambda / sin i).
    const h = kerrHole(1, 0.998);
    const curve = shadowCurve(h, Math.PI / 2, 41);
    expect(curve[0]![0]).toBeCloseTo(-photonOrbitImpact(h, 1), 9);
    expect(curve[curve.length - 1]![0]).toBeCloseTo(-photonOrbitImpact(h, -1), 9);
    expect(curve[0]![0]).toBeGreaterThan(-2.4);
    expect(curve[0]![0]).toBeLessThan(-2);
    expect(curve[curve.length - 1]![0]).toBeGreaterThan(6.9);
    expect(curve[curve.length - 1]![0]).toBeLessThan(7);
    for (const [al, be] of curve) {
      expect(Number.isFinite(al)).toBe(true);
      expect(be).toBeGreaterThanOrEqual(0);
    }
    // Seen down the axis it is a circle again; for a -> 0 its radius tends to sqrt(27) M.
    const pole = shadowCurve(kerrHole(1, 0.01), 0, 5);
    expect(Math.hypot(pole[2]![0], pole[2]![1])).toBeCloseTo(Math.sqrt(27), 3);
  });
});

describe('weak-field bending and capture', () => {
  it('is 4M/b + (15 pi/4)(M/b)^2 + (128/3)(M/b)^3', () => {
    // Keeton and Petters 2005, arXiv:gr-qc/0511019, eq 25: A1 = 4, A2 = 15 pi / 4, A3 = 128/3
    // (Rev 2 added the third term).
    expect(weakDeflection(1000, 1)).toBeCloseTo(4e-3 + (15 * Math.PI) / 4e6 + 128 / 3e9, 15);
    expect(weakDeflection(1e9, 1) * 1e9).toBeCloseTo(4, 6);
    expect(Number.isFinite(weakDeflection(0, 1))).toBe(true);
  });

  it('captures light inside the photon impact parameter and slow bodies inside 4M/v', () => {
    const h = kerrHole(1, 0);
    expect(captureImpactParameter(1, h, 1)).toBeCloseTo(Math.sqrt(27), 12);
    // A body arriving slowly has E -> 1, so it is caught below the angular momentum of the
    // marginally bound orbit, L = 4M (BPT eq 2.13 at r_mb = 4M, a = 0): b -> 4M/v.
    const v = 1e-4;
    expect(captureImpactParameter(v, h, 1) * v).toBeCloseTo(4, 6);
    // Faster bodies need to aim closer, down to the photon value.
    expect(captureImpactParameter(0.5, h, 1)).toBeGreaterThan(captureImpactParameter(0.9, h, 1));
    expect(captureImpactParameter(0.9, h, 1)).toBeGreaterThan(Math.sqrt(27));
    expect(captureImpactParameter(0, h, 1)).toBe(Infinity);
    // With spin, a prograde arrival must come closer than a retrograde one.
    const k = kerrHole(1, 0.9);
    expect(captureImpactParameter(0.3, k, 1)).toBeLessThan(captureImpactParameter(0.3, k, -1));
  });
});

describe('the shadow seen near the axis (Rev 2)', () => {
  it('ends where the curve meets the screen axis, so its width tends to the polar one', () => {
    // Seen down the axis the edge is a circle of radius sqrt(eta + a^2) at lambda = 0
    // (Gralla and Lupsasca, arXiv:1910.12873, eq 61): 9.832 M across at a = 0.9 M. Before Rev 2
    // the curve kept the equatorial orbits as its ends, whose alpha = -lambda / sin(i) ran to
    // 554 M across at one degree off the axis (the editor's width; Codex review).
    const h = kerrHole(1, 0.9);
    const width = (deg: number): { w: number; t: number; ends: number } => {
      const c = shadowCurve(h, (deg * Math.PI) / 180, 65);
      let lo = Infinity;
      let hi = -Infinity;
      let top = 0;
      for (const [al, be] of c) {
        lo = Math.min(lo, al);
        hi = Math.max(hi, al);
        top = Math.max(top, be);
        expect(Number.isFinite(al) && Number.isFinite(be)).toBe(true);
      }
      return { w: hi - lo, t: 2 * top, ends: Math.max(c[0]![1], c[c.length - 1]![1]) };
    };
    const polar = width(0).w;
    expect(polar).toBeCloseTo(9.832, 3);
    for (const deg of [1e-5, 0.01, 1, 5]) {
      const { w, t, ends } = width(deg);
      expect(Math.abs(w / polar - 1)).toBeLessThan(2e-3);
      expect(Math.abs(t / polar - 1)).toBeLessThan(2e-3);
      expect(ends).toBeLessThan(1e-2);
    }
    // Every point lies on the curve: beta^2 = eta + a^2 cos^2 i - lambda^2 cot^2 i >= 0 held,
    // and the width changes smoothly towards edge-on, where it is 9.677 M (measured; the
    // prograde and retrograde edges of BPT's orbits, -lambda at each end).
    let prev = polar;
    for (const deg of [10, 30, 60, 80, 90]) {
      const { w, ends } = width(deg);
      expect(w).toBeLessThanOrEqual(prev + 1e-9);
      expect(ends).toBeLessThan(1e-5);
      prev = w;
    }
    expect(width(90).w).toBeCloseTo(photonOrbitImpact(h, 1) - photonOrbitImpact(h, -1), 9);
    expect(width(179).w).toBeCloseTo(width(1).w, 9);
  });
});

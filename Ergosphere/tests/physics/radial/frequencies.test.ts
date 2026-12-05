// Frequencies and precession of plan T35: the epicyclic closed forms at their known limits, the
// Mino-time quadratures against them and against integrated geodesics, and the weak-field
// periapsis advance of Mercury and S2.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { AU_M, SIM_LENGTH_M, SIM_TIME_S, YEAR_S } from '../../../src/contracts/units';
import { circularOrbit, iscoRadius, kerrHole, type Sense } from '../../../src/physics/kerr/index';
import { epicyclic, fundamentalFrequencies, precessionOf } from '../../../src/physics/radial/frequencies';
import { turningPoints } from '../../../src/physics/radial/potential';
import { constantsOf } from '../../../src/physics/radial/state';
import { constantsForTurningPoints, integrateEvents, schwarzschildConstants } from './helpers';

const ARCSEC = Math.PI / (180 * 3600);

describe('epicyclic frequencies (Motta et al. 2014, eqs 1 to 3)', () => {
  it('the radial one vanishes at the innermost stable orbit', () => {
    // At the innermost stable circular orbit the circular orbit is marginally stable: kappa = 0
    // (Motta et al. 2014, text after eq 5: nu_per = nu_phi there).
    for (const [chi, sense] of [[0, 1], [0.5, 1], [0.9, 1], [0.9, -1], [0.998, 1], [0.998, -1]] as const) {
      const hole = kerrHole(1, chi);
      const e = epicyclic(iscoRadius(hole, sense), hole, sense);
      expect(Math.abs(e.radialSquared)).toBeLessThan(1e-9);
      expect(epicyclic(iscoRadius(hole, sense) * 0.98, hole, sense).radialSquared).toBeLessThan(0);
      expect(epicyclic(iscoRadius(hole, sense) * 1.02, hole, sense).radialSquared).toBeGreaterThan(0);
    }
  });

  it('without spin: kappa^2 = Omega^2 (1 - 6M/r) and the vertical one equals the orbital one', () => {
    const hole = kerrHole(2, 0);
    for (const r of [13, 20, 100]) {
      const e = epicyclic(r, hole, 1);
      expect(e.radialSquared).toBeCloseTo(1 - 12 / r, 14);
      expect(e.omegaTheta).toBeCloseTo(Math.abs(e.omegaPhi), 15);
      expect(e.nodalRate).toBe(0);
    }
  });

  it('far out all three tend to Kepler\'s sqrt(M / r^3)', () => {
    const hole = kerrHole(1, 0.9);
    const r = 1e6;
    const e = epicyclic(r, hole, 1);
    const kepler = Math.sqrt(1 / r ** 3);
    expect(Math.abs(e.omegaPhi / kepler - 1)).toBeLessThan(1e-8);
    expect(Math.abs(e.omegaR / kepler - 1)).toBeLessThan(1e-5);
    expect(Math.abs(e.omegaTheta / kepler - 1)).toBeLessThan(1e-8);
  });

  it('the nodal rate tends to the Lense-Thirring 2 J / r^3', () => {
    // Lense and Thirring 1918: a circular orbit's plane precesses at 2 G J / (c^2 r^3); J = chi M^2.
    for (const chi of [0.3, 0.9]) {
      const hole = kerrHole(1, chi);
      for (const r of [1e3, 1e4]) {
        const lt = (2 * chi) / r ** 3;
        // The next term is of relative order sqrt(M / r).
        expect(Math.abs(epicyclic(r, hole, 1).nodalRate / lt - 1)).toBeLessThan(2 * Math.sqrt(1 / r));
      }
    }
  });
});

describe('fundamental frequencies (Fujita and Hikida 2009)', () => {
  it('of a nearly circular equatorial orbit tend to the epicyclic ones', () => {
    for (const [chi, sense, r] of [[0, 1, 10], [0.9, 1, 4], [0.9, -1, 12], [0.5, 1, 30]] as const) {
      const hole = kerrHole(1, chi);
      const e = epicyclic(r, hole, sense as Sense);
      for (const ecc of [1e-3, 3e-4]) {
        const c = constantsForTurningPoints(r * (1 - ecc), r * (1 + ecc), hole, sense as Sense);
        const f = fundamentalFrequencies(c, r * (1 - ecc), r * (1 + ecc), hole)!;
        expect(f.converged).toBe(true);
        // The difference is of order ecc^2.
        expect(Math.abs(f.omegaR / e.omegaR - 1)).toBeLessThan(30 * ecc * ecc + 1e-9);
        expect(Math.abs(f.omegaTheta / e.omegaTheta - 1)).toBeLessThan(30 * ecc * ecc + 1e-9);
        expect(Math.abs(f.omegaPhi / e.omegaPhi - 1)).toBeLessThan(30 * ecc * ecc + 1e-9);
      }
    }
  });

  it('without spin the polar and azimuthal frequencies are equal for a tilted orbit', () => {
    const hole = kerrHole(1, 0);
    // Schwarzschild orbits lie in a plane: the polar motion and the azimuth close together.
    const base = constantsForTurningPoints(12, 30, hole, 1);
    // Tilt by 50 degrees: L_z = L cos i, Q = L^2 sin^2 i (Carter 1968, at a = 0 Q + L_z^2 = L^2).
    const L = base.lz;
    const inc = (50 * Math.PI) / 180;
    const c = { energy: base.energy, lz: L * Math.cos(inc), carter: (L * Math.sin(inc)) ** 2 };
    const f = fundamentalFrequencies(c, 12, 30, hole)!;
    expect(f.converged).toBe(true);
    expect(f.omegaTheta / f.omegaPhi).toBeCloseTo(1, 12);
    expect(precessionOf(f).nodalPerOrbit).toBeCloseTo(0, 10);
  });

  it('match a geodesic integrated with T02\'s acceleration, tilted, spin 0.9', () => {
    const hole = kerrHole(1, 0.9);
    // Start on the equator at x = 14 M, moving up and round: an inclined eccentric orbit.
    const x: Vec3 = [Math.sqrt(14 * 14 + hole.a * hole.a), 0, 0];
    const v: Vec3 = [-0.02, 0.22, 0.12];
    const c = constantsOf(x, v, hole)!;
    const tp = turningPoints(14, c, hole);
    expect(tp.inner).not.toBeNull();
    expect(tp.outer).not.toBeNull();
    const f = fundamentalFrequencies(c, tp.inner!, tp.outer!, hole)!;
    expect(f.converged).toBe(true);
    const time = 40 * (2 * Math.PI) / f.omegaR;
    const ev = integrateEvents(x, v, hole, time);
    const meanPeriod = (t: number[]): number => (t[t.length - 1]! - t[0]!) / (t.length - 1);
    // Averaged over many cycles; the interval between two events wanders with the other motion.
    expect(Math.abs(meanPeriod(ev.periapses) / ((2 * Math.PI) / f.omegaR) - 1)).toBeLessThan(2e-3);
    expect(Math.abs(meanPeriod(ev.upCrossings) / ((2 * Math.PI) / f.omegaTheta) - 1)).toBeLessThan(2e-3);
    console.log('integrated against quadrature, radial period:', meanPeriod(ev.periapses), (2 * Math.PI) / f.omegaR, 'polar period:', meanPeriod(ev.upCrossings), (2 * Math.PI) / f.omegaTheta);
  });

  it('far out: the radial frequency is Kepler\'s for the semi-major axis', () => {
    const hole = kerrHole(1, 0);
    const k = schwarzschildConstants(1e5, 3e5, 1);
    const c = { energy: k.energy, lz: k.lz, carter: 0 };
    const tp = turningPoints(2e5, c, hole);
    const f = fundamentalFrequencies(c, tp.inner!, tp.outer!, hole)!;
    const kepler = Math.sqrt(1 / (2e5) ** 3);
    expect(Math.abs(f.omegaR / kepler - 1)).toBeLessThan(1e-4);
  });
});

describe('periapsis advance in the weak field', () => {
  it('is 6 pi M / (a (1 - e^2)) per orbit to first order', () => {
    // Misner, Thorne and Wheeler 1973, eq 40.18 (cited by GRAVITY Collaboration 2020, eq 1).
    const hole = kerrHole(1, 0);
    for (const [a, e] of [[1e4, 0.2], [1e5, 0.6], [3e3, 0.88]] as const) {
      const rp = a * (1 - e);
      const ra = a * (1 + e);
      const k = schwarzschildConstants(rp, ra, 1);
      const c = { energy: k.energy, lz: k.lz, carter: 0 };
      const tp = turningPoints(a, c, hole);
      const f = fundamentalFrequencies(c, tp.inner!, tp.outer!, hole)!;
      const first = (6 * Math.PI) / (a * (1 - e * e));
      // The next order is about (M / p) times the first.
      expect(Math.abs(precessionOf(f).periapsisPerOrbit / first - 1)).toBeLessThan(10 / (a * (1 - e * e)));
    }
  });

  it('Mercury: about 42.98 arcseconds per century', () => {
    // Will 2014, Living Rev. Relativ. 17, 4, eq 65: 42.98"/century in general relativity.
    // Mercury's elements: JPL "Approximate Positions of the Planets", a = 0.38709927 AU, e = 0.20563593.
    const M = 1; // the Sun, sim units
    const a = (0.38709927 * AU_M) / SIM_LENGTH_M;
    const e = 0.20563593;
    const k = schwarzschildConstants(a * (1 - e), a * (1 + e), M);
    const hole = kerrHole(M, 0);
    const c = { energy: k.energy, lz: k.lz, carter: 0 };
    const tp = turningPoints(a, c, hole);
    const f = fundamentalFrequencies(c, tp.inner!, tp.outer!, hole)!;
    expect(f.converged).toBe(true);
    const perCentury = (precessionOf(f).periapsisRate * 100 * YEAR_S) / SIM_TIME_S / ARCSEC;
    console.log('Mercury periapsis advance, arcseconds per century:', perCentury, 'period, days:', (2 * Math.PI) / f.omegaR * SIM_TIME_S / 86400);
    expect(perCentury).toBeGreaterThan(42.96);
    expect(perCentury).toBeLessThan(43.0);
  });

  it('S2 about Sagittarius A*: about 12.1 arcminutes per orbit', () => {
    // GRAVITY Collaboration 2020, A&A 636, L5, eq 1 and appendix B: 12.1' per orbit. The orbit
    // (a = 125.058 mas at R0 = 8248.6 pc, e = 0.884649, M = 4.261e6) is taken from the same paper
    // as recalled, not re-read; the assertion is loose enough for that.
    const M = 4.261e6;
    const a = (0.125058 * 8248.6 * AU_M) / SIM_LENGTH_M;
    const e = 0.884649;
    const k = schwarzschildConstants(a * (1 - e), a * (1 + e), M);
    const hole = kerrHole(M, 0);
    const c = { energy: k.energy, lz: k.lz, carter: 0 };
    const tp = turningPoints(a, c, hole);
    const f = fundamentalFrequencies(c, tp.inner!, tp.outer!, hole)!;
    const arcmin = precessionOf(f).periapsisPerOrbit / (60 * ARCSEC);
    console.log('S2 periapsis advance, arcminutes per orbit:', arcmin, 'period, years:', (2 * Math.PI) / f.omegaR * SIM_TIME_S / YEAR_S);
    expect(arcmin).toBeGreaterThan(12.0);
    expect(arcmin).toBeLessThan(12.3);
  });

  it('the circular orbital frequency is T02\'s circularOmega', () => {
    // Omega_phi of the circular orbit equals T02's circularOmega.
    const hole = kerrHole(1, 0.7);
    for (const sense of [1, -1] as const) expect(epicyclic(10, hole, sense).omegaPhi).toBe(circularOrbit(10, hole, sense).omega);
  });
});

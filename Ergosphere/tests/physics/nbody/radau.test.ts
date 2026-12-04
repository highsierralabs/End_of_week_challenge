// The constants of the Gauss-Radau scheme: that the computed spacings are the published ones,
// that they make the quadrature exact to the degree a 15th-order method needs, and that the
// conversion tables are consistent with each other.
import { describe, expect, it } from 'vitest';
import { type World } from '../../../src/contracts/sim';
import { createIntegrator } from '../../../src/physics/nbody';
import { BIN, C, D, H, ORDER, SUBSTEPS } from '../../../src/physics/nbody/radau';
import { makeWorld } from './world';

describe('Gauss-Radau spacings', () => {
  it('are the eight spacings Rein and Spiegel print', () => {
    // Rein and Spiegel 2015, MNRAS 446, 1424, footnote 4: "The numerical values of the spacings
    // including only the four most significant digits are h_n = 0, 0.0562, 0.1802, 0.3526,
    // 0.5471, 0.7342, 0.8853 and 0.9775."
    const published = [0, 0.0562, 0.1802, 0.3526, 0.5471, 0.7342, 0.8853, 0.9775];
    expect(H.length).toBe(SUBSTEPS);
    // The printed digits are cut off, not rounded (0.05626... is printed as 0.0562).
    published.forEach((h, n) => expect(Math.abs(H[n]! - h)).toBeLessThan(1e-4));
    expect(H[0]).toBe(0);
  });

  it('integrate a force that is a polynomial in time exactly up to degree 14, and not beyond', () => {
    // A quadrature with 8 points of which 7 are free is exact for polynomials of degree
    // 2 * 8 - 2 = 14 (Rein and Spiegel 2015, equation 14, with m = 8: the error term holds the
    // 15th derivative). One step of length 1 under the force t^k must therefore give the
    // velocity 1 / (k + 1) to rounding for k <= 14, and the position 1 / ((k + 1)(k + 2)) for
    // k <= 13 (the position is the integral of (1 - s) F(s), one degree higher).
    for (let k = 0; k <= 15; k++) {
      const world = makeWorld([{ mass: 0, pos: [0, 0, 0], vel: [0, 0, 0] }]);
      const force = { accel: (w: World, out: Float64Array): void => { out[0]! += Math.pow(w.t, k); } };
      // An accuracy parameter this large switches the step control off: one step, as asked.
      const integrator = createIntegrator(world, [force], { epsilon: 1e300, initialDt: 1 });
      expect(integrator.step(1)).toBe(1);
      const velocityError = Math.abs(world.vel[0]! - 1 / (k + 1));
      const positionError = Math.abs(world.pos[0]! - 1 / ((k + 1) * (k + 2)));
      if (k <= 14) expect(velocityError).toBeLessThan(1e-14);
      if (k <= 13) expect(positionError).toBeLessThan(1e-14);
      if (k === 15) {
        // The first degree that is not exact: the error is the paper's C_8 = 1.15e-21 times the
        // 15th derivative of the force, 15! = 1.3e12, so about 1.5e-9.
        expect(velocityError).toBeGreaterThan(1e-10);
        expect(velocityError).toBeLessThan(1e-8);
      }
    }
  });
});

describe('the conversion tables', () => {
  it('take b to g and back', () => {
    const b = [0.3, -1.2, 2.5, 0.7, -0.4, 1.9, -2.2];
    const g = b.map((_, k) => { let s = 0; for (let j = k; j < ORDER; j++) s += D[j * ORDER + k]! * b[j]!; return s; });
    const back = g.map((_, k) => { let s = 0; for (let j = k; j < ORDER; j++) s += C[j * ORDER + k]! * g[j]!; return s; });
    back.forEach((x, k) => expect(x).toBeCloseTo(b[k]!, 13));
  });

  it('write the same polynomial in both forms', () => {
    const g = [1.5, -0.5, 2, 0.25, -3, 1, 0.75];
    const b = g.map((_, k) => { let s = 0; for (let j = k; j < ORDER; j++) s += C[j * ORDER + k]! * g[j]!; return s; });
    for (const h of [0.1, 0.37, 0.9, 1]) {
      let viaB = 0;
      for (let k = 0; k < ORDER; k++) viaB += b[k]! * Math.pow(h, k + 1);
      let viaG = 0;
      let basis = h;
      for (let j = 0; j < ORDER; j++) {
        viaG += g[j]! * basis;
        basis *= h - H[j + 1]!;
      }
      expect(viaB).toBeCloseTo(viaG, 13);
    }
  });

  it('shift a polynomial to start at the end of the step', () => {
    const b = [0.3, -1.2, 2.5, 0.7, -0.4, 1.9, -2.2];
    const q = 0.6;
    const e = b.map((_, j) => { let s = 0; for (let k = j; k < ORDER; k++) s += BIN[k * ORDER + j]! * b[k]!; return Math.pow(q, j + 1) * s; });
    const value = (c: number[], h: number): number => c.reduce((s, ck, k) => s + ck * Math.pow(h, k + 1), 0);
    // The old polynomial at 1 + q h' equals its value at 1 plus the new polynomial at h'.
    for (const h of [0.2, 0.5, 1]) expect(value(b, 1 + q * h)).toBeCloseTo(value(b, 1) + value(e, h), 12);
  });
});

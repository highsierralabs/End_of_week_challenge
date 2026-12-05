// The tidal tensor (plan T19's checks): the numerically differenced Riemann tensor of
// src/physics/probe/tidal.ts against the published values it must reproduce.
import { describe, expect, it } from 'vitest';
import { createRng, type Vec3, type Vec4 } from '../../../src/contracts/math';
import { kerrHole, ksRadius, metricAt, metricDot, properTimeRate, tetradFor, type KerrHole } from '../../../src/physics/kerr/index';
import { addNewtonTide, kretschmann, riemann, symmetricEigenvalues, tidalTensor, tides, tidesOf } from '../../../src/physics/probe/tidal';
import { radialInfall, randomState } from './states';

const sceneHole = (h: KerrHole) => [{ mass: h.mass, chi: [0, 0, h.a / h.mass] as Vec3, pos: [0, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3 }];
const AXES = { right: [1, 0, 0] as Vec3, up: [0, 1, 0] as Vec3, forward: [0, 0, 1] as Vec3 };

/** The tides felt by a body at `x` with coordinate velocity `v`. */
function felt(x: Vec3, v: Vec3, hole: KerrHole) {
  return tides(x, tetradFor(x, [1, v[0], v[1], v[2]], AXES, sceneHole(hole)).tetrad, hole);
}

describe('eigenvalues of a symmetric 3 by 3 matrix', () => {
  it('finds them in ascending order', () => {
    expect(symmetricEigenvalues([2, 0, 0, 0, -1, 0, 0, 0, 5])).toEqual([-1, 2, 5]);
    // [[1,2,3],[2,4,5],[3,5,6]]: the characteristic polynomial is x^3 - 11 x^2 - 4 x + 1, and the eigenvalues add up to the trace and multiply to the determinant, -1.
    const f = symmetricEigenvalues([1, 2, 3, 2, 4, 5, 3, 5, 6]);
    expect(f[0] + f[1] + f[2]).toBeCloseTo(11, 12);
    expect(f[0] * f[1] * f[2]).toBeCloseTo(-1, 12);
    for (const x of f) expect(x ** 3 - 11 * x ** 2 - 4 * x + 1).toBeCloseTo(0, 10);
    // [[2,1,0],[1,2,0],[0,0,3]] has eigenvalues 1, 3, 3.
    const e = symmetricEigenvalues([2, 1, 0, 1, 2, 0, 0, 0, 3]);
    expect(e[0]).toBeCloseTo(1, 13);
    expect(e[1]).toBeCloseTo(3, 13);
    expect(e[2]).toBeCloseTo(3, 13);
    expect(symmetricEigenvalues([4, 0, 0, 0, 4, 0, 0, 0, 4])).toEqual([4, 4, 4]);
  });
});

describe('the tides of a hole without spin', () => {
  it('stretch by 2M/r^3 along the radius and squeeze by M/r^3 across it, for a ship that hovers', () => {
    // Misner, Thorne and Wheeler 1973, eq 31.6: in the static observer's frame
    // R_{t r t r} = -2M/r^3 and R_{t theta t theta} = R_{t phi t phi} = M/r^3.
    const hole = kerrHole(3, 0);
    for (const rM of [2.5, 4, 10, 100]) {
      const r = rM * hole.mass;
      const t = felt([0.6 * r, 0, 0.8 * r], [0, 0, 0], hole);
      const unit = hole.mass / r ** 3;
      expect(t.eigen[0] / unit).toBeCloseTo(-2, 8);
      expect(t.eigen[1] / unit).toBeCloseTo(1, 8);
      expect(t.eigen[2] / unit).toBeCloseTo(1, 8);
      expect(t.stretch / unit).toBeCloseTo(2, 8);
      expect(t.squeeze / unit).toBeCloseTo(1, 8);
    }
  });

  it('are the same for a ship falling straight in, outside the horizon and inside it', () => {
    // The same book, section 32.6 (eq 32.24): the radial boost leaves these components unchanged,
    // so a body falling in feels 2M/r^3 and M/r^3 all the way down.
    const hole = kerrHole(2, 0);
    for (const rM of [30, 6, 2.5, 2, 1.5, 0.5, 0.1]) {
      const { x, v } = radialInfall(rM * hole.mass, hole.mass);
      const t = felt(x, v, hole);
      const unit = hole.mass / (rM * hole.mass) ** 3;
      expect(t.stretch / unit).toBeCloseTo(2, 7);
      expect(t.squeeze / unit).toBeCloseTo(1, 7);
      // The stretch is along the fall: the frame's legs here are x (right), y (up), z (forward).
      expect(t.tensor[0]! / unit).toBeCloseTo(-2, 7);
    }
  });

  it('at the horizon go as 1/M^2: 10 solar masses against 6.5 billion', () => {
    // At r = 2M the stretch is 2M/(2M)^3 = 1/(4 M^2).
    const small = kerrHole(10, 0);
    const large = kerrHole(6.5e9, 0);
    const a = felt(radialInfall(2 * small.mass, small.mass).x, radialInfall(2 * small.mass, small.mass).v, small).stretch;
    const b = felt(radialInfall(2 * large.mass, large.mass).x, radialInfall(2 * large.mass, large.mass).v, large).stretch;
    expect(a * 4 * small.mass ** 2).toBeCloseTo(1, 7);
    expect(b * 4 * large.mass ** 2).toBeCloseTo(1, 7);
    expect(a / b / (6.5e8) ** 2).toBeCloseTo(1, 7);
  });
});

describe('the tidal tensor of a spinning hole', () => {
  it('is symmetric, trace-free and orthogonal to the four-velocity to 1e-9 at random states, spins 0 to 0.998', () => {
    const rng = createRng(77);
    let worst = 0;
    for (let k = 0; k < 300; k++) {
      const { x, v, hole } = randomState(rng, k < 20 ? 0.998 : undefined);
      const rate = properTimeRate(x, v, hole);
      const u: Vec4 = [1 / rate, v[0] / rate, v[1] / rate, v[2] / rate];
      const e = tidalTensor(x, u, hole);
      const frame = tetradFor(x, u, AXES, sceneHole(hole));
      const t = tides(x, frame.tetrad, hole);
      const size = Math.max(Math.abs(t.eigen[0]), Math.abs(t.eigen[2]));
      expect(size).toBeGreaterThan(0);
      // Symmetric as a 4 by 4 matrix, and E u = 0.
      let asym = 0;
      let along = 0;
      for (let m = 0; m < 4; m++) {
        let eu = 0;
        for (let n = 0; n < 4; n++) {
          asym = Math.max(asym, Math.abs(e[4 * m + n]! - e[4 * n + m]!));
          eu += e[4 * m + n]! * u[n]!;
        }
        along = Math.max(along, Math.abs(eu));
      }
      // The scale of a component in the coordinate basis grows with (u^t)^2.
      const coordScale = size * u[0] * u[0];
      expect(asym / coordScale).toBeLessThan(1e-9);
      expect(along / (coordScale * u[0])).toBeLessThan(1e-9);
      // Trace-free on the frame: the vacuum field equations, which the differencing does not assume.
      const trace = t.tensor[0]! + t.tensor[4]! + t.tensor[8]!;
      worst = Math.max(worst, Math.abs(trace) / size);
      expect(Math.abs(trace) / size).toBeLessThan(1e-9);
      for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) expect(Math.abs(t.tensor[3 * i + j]! - t.tensor[3 * j + i]!) / size).toBeLessThan(1e-9);
    }
    console.log(`tidal tensor: worst trace / largest eigenvalue over 300 states = ${worst.toExponential(2)}`);
  });

  it('has the Riemann tensor\'s symmetries and no Ricci tensor', () => {
    const hole = kerrHole(1.5, 0.9);
    const x: Vec3 = [4, -2, 3];
    const r = Float64Array.from(riemann(x, hole));
    const at = (a: number, b: number, c: number, d: number): number => r[64 * a + 16 * b + 4 * c + d]!;
    let scale = 0;
    for (const value of r) scale = Math.max(scale, Math.abs(value));
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) for (let d = 0; d < 4; d++) {
      expect(Math.abs(at(a, b, c, d) + at(b, a, c, d)) / scale).toBeLessThan(1e-9);
      expect(Math.abs(at(a, b, c, d) + at(a, b, d, c)) / scale).toBeLessThan(1e-9);
      expect(Math.abs(at(a, b, c, d) - at(c, d, a, b)) / scale).toBeLessThan(1e-9);
      // The first Bianchi identity.
      expect(Math.abs(at(a, b, c, d) + at(a, c, d, b) + at(a, d, b, c)) / scale).toBeLessThan(1e-9);
    }
  });

  it('gives the Kretschmann invariant of Kerr', () => {
    // K = 48 M^2 (r^6 - 15 a^2 r^4 c^2 + 15 a^4 r^2 c^4 - a^6 c^6) / (r^2 + a^2 c^2)^6, c = cos(theta)
    // (Henry 2000, ApJ 535, 350, arXiv:astro-ph/9912320: the unnumbered equation of the section
    // "The Kretschmann Scalar", with Q = 0; read on 2026-12-04). Without spin it is 48 M^2 / r^6.
    const rng = createRng(9);
    for (let k = 0; k < 40; k++) {
      const { x, hole } = randomState(rng, k === 0 ? 0 : undefined);
      const r = ksRadius(x, hole.a);
      const c = x[2] / r;
      const q = hole.a * hole.a * c * c;
      const expected = (48 * hole.mass ** 2 * (r ** 6 - 15 * q * r ** 4 + 15 * q * q * r * r - q ** 3)) / (r * r + q) ** 6;
      const scale = (48 * hole.mass ** 2) / (r * r + q) ** 3;
      expect(Math.abs(kretschmann(x, hole) - expected) / scale).toBeLessThan(1e-8);
    }
  });

  it('on the spin axis, for a ship at rest, stretches by 2 M r (r^2 - 3 a^2) / (r^2 + a^2)^3', () => {
    // The real part of 2M / (r - i a cos(theta))^3 at theta = 0: the "electric" curvature of Kerr
    // in the frame lined up with its principal directions (Marck 1983, Proc. R. Soc. A 385, 431,
    // his I_1). Written from memory: the paper could not be opened. It is here because the
    // differenced tensor reproduces it to nine digits, which a misremembered formula would not.
    const hole = kerrHole(2, 0.7);
    for (const rM of [3, 5, 12]) {
      const r = rM * hole.mass;
      const t = felt([0, 0, r], [0, 0, 0], hole);
      const a = hole.a;
      const expected = (2 * hole.mass * r * (r * r - 3 * a * a)) / (r * r + a * a) ** 3;
      expect(t.stretch / expected).toBeCloseTo(1, 8);
      expect(t.squeeze / (expected / 2)).toBeCloseTo(1, 8);
    }
  });

  it('is finite and zero with no hole', () => {
    const none = { mass: 0, a: 0 };
    const t = tides([1, 2, 3], [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]], none);
    expect(t.stretch).toBe(0);
    expect(t.squeeze).toBe(0);
    const g = metricAt([1, 2, 3], []);
    expect(metricDot(g, [1, 0, 0, 0], [1, 0, 0, 0])).toBe(-1);
  });
});

describe('Newtonian tides of other bodies', () => {
  it('stretch by 2m/d^3 towards the mass and squeeze by m/d^3 across', () => {
    // The second derivatives of Phi = -m/d (Misner, Thorne and Wheeler 1973, section 1.6).
    const tensor = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    addNewtonTide(tensor, 0, 3, 4, 10);
    const t = tidesOf(tensor);
    expect(t.stretch).toBeCloseTo((2 * 10) / 125, 14);
    expect(t.squeeze).toBeCloseTo(10 / 125, 14);
    // Far from a hole the exact tensor tends to this.
    const hole = kerrHole(1, 0);
    const far = felt([0, 3e4, 4e4], [0, 0, 0], hole);
    const near: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    addNewtonTide(near, 0, -3e4, -4e4, 1);
    expect(far.stretch / tidesOf(near).stretch).toBeCloseTo(1, 4);
  });
});

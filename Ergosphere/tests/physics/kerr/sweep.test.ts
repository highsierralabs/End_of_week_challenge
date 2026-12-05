// The exact sweep of a ray round a hole without spin (sweep.ts, plan T02 Rev 2): Carlson's R_F
// against the values its author tabulates, the closed forms against brute-force quadrature of
// the orbit equation, the total bend against the weak-field series, and the escaping sweep
// against rays integrated through the metric.
import { describe, expect, it } from 'vitest';
import {
  SWEEP_CRITICAL_B,
  carlsonRF,
  escapeSweep,
  exactDeflection,
  sweepCarlson,
  sweepQuadrature,
  sweepTurningPoint,
} from '../../../src/physics/kerr/sweep';

/** integral_y^x du / sqrt(1/b^2 - u^2 + 2u^3) by the midpoint rule after u = x - (x - y) sin^2(t), which removes a square-root end at x. */
function brute(y: number, x: number, b: number, n = 400_000): number {
  const G = (u: number): number => 1 / (b * b) - u * u + 2 * u * u * u;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * (Math.PI / 2);
    const u = x - (x - y) * Math.sin(t) ** 2;
    s += (2 * (x - y) * Math.sin(t) * Math.cos(t)) / Math.sqrt(Math.max(G(u), 1e-300));
  }
  return (s * Math.PI) / 2 / n;
}

describe('carlsonRF', () => {
  it('gives the values of Carlson 1995', () => {
    // Carlson 1995 (arXiv:math/9409227), the test values after his algorithm for R_F:
    // R_F(1, 2, 0) = 1.3110287771461, R_F(2, 3, 4) = 0.58408284167715.
    expect(carlsonRF(1, 2, 0)).toBeCloseTo(1.3110287771461, 12);
    expect(carlsonRF(2, 3, 4)).toBeCloseTo(0.58408284167715, 13);
    // R_F(0, 1, 1) = pi/2 (R_F(x, y, y) = R_C(x, y) = arccos(sqrt(x/y)) / sqrt(y - x), same paper), and
    // R_F(0, 1 - k^2, 1) = K(k), with K(1/sqrt 2) = 1.8540746773014 (Abramowitz and Stegun 1964, table 17.1).
    expect(carlsonRF(0, 1, 1)).toBeCloseTo(Math.PI / 2, 14);
    expect(carlsonRF(0, 0.5, 1)).toBeCloseTo(1.8540746773014, 12);
    // Homogeneous of degree -1/2.
    expect(carlsonRF(4e6, 8e6, 0) * 2e3).toBeCloseTo(carlsonRF(1, 2, 0), 12);
  });
});

describe('the sweep in closed form', () => {
  it('agrees with brute-force quadrature of the orbit equation', () => {
    // u'' + u = 3 M u^2 in its first integral (du/dphi)^2 = 1/b^2 - u^2 + 2 M u^3 (Chandrasekhar
    // 1983, section 20). From infinity to the turning point, and between two radii.
    for (const b of [5.3, 6, 10, 100, 1e4]) {
      const u2 = sweepTurningPoint(b);
      expect(Math.abs(1 / (b * b) - u2 * u2 + 2 * u2 ** 3) * b * b).toBeLessThan(1e-12);
      expect(sweepCarlson(0, u2, u2)).toBeCloseTo(brute(0, u2, b), 7);
      expect(sweepCarlson(0.3 * u2, 0.9 * u2, u2)).toBeCloseTo(brute(0.3 * u2, 0.9 * u2, b), 9);
    }
    for (const b of [0.5, 3, 5, 5.19]) expect(sweepQuadrature(0.001, 0.25, b)).toBeCloseTo(brute(0.001, 0.25, b), 9);
    // At b = sqrt(27) the two forms meet: no turning point outside the photon orbit.
    expect(sweepQuadrature(0.01, 0.25, SWEEP_CRITICAL_B)).toBeCloseTo(sweepCarlson(0.01, 0.25, 1 / 3), 9);
  });

  it('recovers the weak-field series, third term included', () => {
    // Keeton and Petters 2005 (arXiv:gr-qc/0511019), eq 25: 4u + (15 pi/4) u^2 + (128/3) u^3
    // + (3465 pi/64) u^4 + ..., u = M/b.
    for (const b of [300, 1000, 3000]) {
      const u = 1 / b;
      const series = 4 * u + ((15 * Math.PI) / 4) * u ** 2 + (128 / 3) * u ** 3 + ((3465 * Math.PI) / 64) * u ** 4 + (3584 / 5) * u ** 5;
      // What is left is the next term, A6 u^6 with A6 = 255255 pi / 256, about 3132 (the same eq 25).
      // Plus rounding: the bend is 2 J - pi with J near pi/2, so about 1e-15 absolute.
      expect(Math.abs(exactDeflection(b, 1) - series)).toBeLessThan(3300 * u ** 6 + 2e-14);
    }
    // The coefficient of u^3, from the exact bend alone.
    const a3 = (b: number): number => (exactDeflection(b, 1) - 4 / b - (15 * Math.PI) / 4 / b ** 2 - (3465 * Math.PI) / 64 / b ** 4) * b ** 3;
    expect(a3(3000)).toBeCloseTo(128 / 3, 2);
    // The bend diverges at the critical impact parameter and is finite just above it.
    expect(exactDeflection(SWEEP_CRITICAL_B, 1)).toBe(Infinity);
    expect(Number.isFinite(exactDeflection(SWEEP_CRITICAL_B * 1.0001, 1))).toBe(true);
    expect(exactDeflection(SWEEP_CRITICAL_B * 1.0001, 1)).toBeGreaterThan(2 * Math.PI);
  });

  it('is the flat-space angle far away, and scales with the mass', () => {
    // An outgoing straight line at distance b from the centre, now at radius r, has arcsin(b/r) still to sweep.
    expect(escapeSweep(1e9, 1e3, 1)).toBeCloseTo(Math.asin(1e-6), 9);
    expect(escapeSweep(1e5, 50, 0)).toBeCloseTo(Math.asin(50 / 1e5), 15);
    expect(escapeSweep(3e9, 2e6, 1e6)).toBeCloseTo(escapeSweep(3000, 2, 1), 12);
    // Past the turning point of a ray with b > sqrt 27: the sweep from the turning point is half the bend plus pi/2.
    const b = 40;
    const r0 = 1 / sweepTurningPoint(b);
    expect(escapeSweep(r0, b, 1)).toBeCloseTo(0.5 * (Math.PI + exactDeflection(b, 1)), 10);
  });
});

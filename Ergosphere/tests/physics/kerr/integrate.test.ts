// The reference integrator. Its tableau was typed, not read from the paper, so these tests are
// what stands behind every digit: the conditions a fifth-order pair must satisfy, and the order
// of convergence measured on problems with known answers.
import { describe, expect, it } from 'vitest';
import { DORMAND_PRINCE, createStepper } from '../../../src/physics/kerr/index';

describe('the Dormand-Prince tableau', () => {
  const { a, b, c, e } = DORMAND_PRINCE;

  it('has rows that sum to their nodes and a last row equal to the weights', () => {
    for (let i = 0; i < 7; i++) expect(a[i]!.reduce((s: number, v: number) => s + v, 0)).toBeCloseTo(c[i]!, 14);
    for (let j = 0; j < 6; j++) expect(a[6]![j]).toBe(b[j]);
    expect(b[6]).toBe(0);
  });

  it('satisfies the quadrature conditions of order 5 (weights) and order 4 (embedded weights)', () => {
    // sum b_i c_i^k = 1/(k+1) for k = 0..4; the embedded fourth-order weights b* = b - e satisfy
    // the same for k = 0..3, so e must integrate 1, c, c^2, c^3 to zero.
    for (let k = 0; k <= 4; k++) {
      let s = 0;
      for (let i = 0; i < 7; i++) s += b[i]! * Math.pow(c[i]!, k);
      expect(s).toBeCloseTo(1 / (k + 1), 14);
    }
    for (let k = 0; k <= 3; k++) {
      let s = 0;
      for (let i = 0; i < 7; i++) s += e[i]! * Math.pow(c[i]!, k);
      expect(s).toBeCloseTo(0, 14);
    }
    // And the embedded weights do differ: the estimate is not identically zero.
    let s4 = 0;
    for (let i = 0; i < 7; i++) s4 += e[i]! * Math.pow(c[i]!, 4);
    expect(Math.abs(s4)).toBeGreaterThan(1e-4);
  });

  it('satisfies the coupled conditions through order 4 that involve the stage matrix', () => {
    // sum b_i a_ij c_j = 1/6, sum b_i c_i a_ij c_j = 1/8, sum b_i a_ij c_j^2 = 1/12,
    // sum b_i a_ij a_jk c_k = 1/24 (the Butcher conditions for the trees of orders 3 and 4
    // that are not pure quadrature).
    let t3 = 0;
    let t4a = 0;
    let t4b = 0;
    let t4c = 0;
    for (let i = 0; i < 7; i++) {
      for (let j = 0; j < i; j++) {
        const aij = a[i]![j]!;
        t3 += b[i]! * aij * c[j]!;
        t4a += b[i]! * c[i]! * aij * c[j]!;
        t4b += b[i]! * aij * c[j]! * c[j]!;
        for (let k = 0; k < j; k++) t4c += b[i]! * aij * a[j]![k]! * c[k]!;
      }
    }
    expect(t3).toBeCloseTo(1 / 6, 14);
    expect(t4a).toBeCloseTo(1 / 8, 14);
    expect(t4b).toBeCloseTo(1 / 12, 14);
    expect(t4c).toBeCloseTo(1 / 24, 14);
  });
});

describe('createStepper', () => {
  // State (t, y, u, v): y' = y cos(t), so y = exp(sin t); and a unit Kepler circle u'' = -u/|u|^3
  // written as a nonlinear pendulum pair, u = cos t, v = -sin t.
  const rhs = (y: Float64Array, out: Float64Array): void => {
    out[0] = 1;
    out[1] = y[1]! * Math.cos(y[0]!);
    const r3 = Math.pow(y[2]! * y[2]! + y[3]! * y[3]!, 1.5);
    out[2] = y[3]!;
    out[3] = -y[2]! / r3;
  };
  const exact = (t: number): number[] => [t, Math.exp(Math.sin(t)), Math.cos(t), -Math.sin(t)];
  const errorWith = (steps: number): number => {
    const ode = createStepper(4, rhs);
    ode.reset(exact(0), 0);
    const h = 3 / steps;
    for (let i = 0; i < steps; i++) ode.stepFixed(h);
    const want = exact(3);
    return Math.max(Math.abs(ode.y[1]! - want[1]!), Math.abs(ode.y[2]! - want[2]!), Math.abs(ode.y[3]! - want[3]!));
  };

  it('converges at fifth order', () => {
    const e1 = errorWith(30);
    const e2 = errorWith(60);
    const e3 = errorWith(120);
    // Halving the step divides the error by 2^5 = 32.
    expect(e1 / e2).toBeGreaterThan(24);
    expect(e1 / e2).toBeLessThan(42);
    expect(e2 / e3).toBeGreaterThan(24);
    expect(e2 / e3).toBeLessThan(42);
    expect(e3).toBeLessThan(1e-9);
  });

  it('meets its tolerance with adaptive steps, forwards and backwards', () => {
    for (const dir of [1, -1]) {
      const ode = createStepper(4, rhs, { rtol: 1e-11, atol: 1e-13 });
      ode.reset(exact(0), dir * 0.1);
      let steps = 0;
      while (Math.abs(ode.s) < 20 && steps++ < 10_000) {
        expect(ode.step()).toBe(true);
        expect(ode.errLast).toBeLessThanOrEqual(1);
      }
      const want = exact(ode.s);
      for (let i = 0; i < 4; i++) expect(ode.y[i]).toBeCloseTo(want[i]!, 8);
      // The state part-way through the last step, from the cubic.
      const mid = new Float64Array(4);
      ode.interpolate(0.5, mid);
      const wantMid = exact(ode.s - 0.5 * ode.hLast);
      for (let i = 0; i < 4; i++) expect(mid[i]).toBeCloseTo(wantMid[i]!, 6);
    }
  });

  it('respects the largest step and reports failure instead of accepting NaN', () => {
    const capped = createStepper(4, rhs, { hMax: 0.01 });
    capped.reset(exact(0), 5);
    capped.step();
    expect(Math.abs(capped.hLast)).toBeLessThanOrEqual(0.01);
    const bad = createStepper(1, (_y, out) => { out[0] = Number.NaN; });
    bad.reset([1], 0.1);
    expect(bad.step()).toBe(false);
    expect(bad.y[0]).toBe(1);
  });
});

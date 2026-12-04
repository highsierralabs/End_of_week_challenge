// The Kerr-Schild fields H and l: their defining properties, their analytic gradients against
// differences, and that nothing is NaN at the ring, on the axis or in flat space.
import { describe, expect, it } from 'vitest';
import { createRng, type Vec3 } from '../../../src/contracts/math';
import { KERR_R_FLOOR, createKerrField, holeFrame, kerrField, kerrHole, ksRadius } from '../../../src/physics/kerr/index';

const fieldAt = (x: Vec3, mass: number, a: number) => {
  const f = kerrField(createKerrField(), x[0], x[1], x[2], mass, a);
  return { r: f.r, H: f.H, l: Array.from(f.l), gradH: Array.from(f.gradH), gradL: Array.from(f.gradL) };
};

describe('ksRadius', () => {
  it('solves (x^2 + y^2)/(r^2 + a^2) + z^2/r^2 = 1', () => {
    // Visser 2007, arXiv:0706.0622, eq 38.
    const rng = createRng(11);
    for (let i = 0; i < 200; i++) {
      const a = rng.next();
      const x: Vec3 = [4 * rng.next() - 2, 4 * rng.next() - 2, 4 * rng.next() - 2];
      const r = ksRadius(x, a);
      if (r < 1e-3) continue;
      expect((x[0] * x[0] + x[1] * x[1]) / (r * r + a * a) + (x[2] * x[2]) / (r * r)).toBeCloseTo(1, 10);
    }
  });

  it('is the ordinary distance without spin, |z| on the axis, and 0 on the disc inside the ring', () => {
    expect(ksRadius([3, 4, 12], 0)).toBeCloseTo(13, 13);
    expect(ksRadius([0, 0, -2.5], 0.9)).toBeCloseTo(2.5, 13);
    expect(ksRadius([0.3, 0.2, 0], 0.9)).toBe(0);
    // On the equator outside the ring, r^2 = x^2 + y^2 - a^2.
    expect(ksRadius([5, 0, 0], 0.9)).toBeCloseTo(Math.sqrt(25 - 0.81), 13);
  });

  it('keeps its digits just above the disc, where the two terms of the plain root cancel', () => {
    // Near (rho << a, small z): r ~ z a / sqrt(a^2 - rho^2).
    const z = 1e-9;
    expect(ksRadius([0.3, 0, z], 0.9) / ((z * 0.9) / Math.sqrt(0.81 - 0.09))).toBeCloseTo(1, 9);
  });
});

describe('kerrField', () => {
  it('gives H = M/r and l = x/r without spin', () => {
    // Visser 2007, eqs 40 and 41.
    const f = fieldAt([3, -4, 12], 2, 0);
    expect(f.r).toBeCloseTo(13, 13);
    expect(f.H).toBeCloseTo(2 / 13, 15);
    expect(f.l[0]).toBeCloseTo(3 / 13, 15);
    expect(f.l[1]).toBeCloseTo(-4 / 13, 15);
    expect(f.l[2]).toBeCloseTo(12 / 13, 15);
  });

  it('matches H = M r^3/(r^4 + a^2 z^2) and the l of Visser eq 44, and l is a unit vector', () => {
    const rng = createRng(5);
    for (let i = 0; i < 100; i++) {
      const M = 0.5 + 3 * rng.next();
      const a = M * (2 * rng.next() - 1);
      const x: Vec3 = [M * (10 * rng.next() - 5), M * (10 * rng.next() - 5), M * (10 * rng.next() - 5)];
      const r = ksRadius(x, a);
      if (r < 0.2 * M) continue;
      const f = fieldAt(x, M, a);
      expect(f.H).toBeCloseTo((M * r * r * r) / (r ** 4 + a * a * x[2] * x[2]), 12);
      expect(f.l[0]).toBeCloseTo((r * x[0] + a * x[1]) / (r * r + a * a), 12);
      expect(f.l[1]).toBeCloseTo((r * x[1] - a * x[0]) / (r * r + a * a), 12);
      expect(f.l[2]).toBeCloseTo(x[2] / r, 12);
      // l is null: with l_t = 1 its spatial part has unit length.
      expect(Math.hypot(f.l[0]!, f.l[1]!, f.l[2]!)).toBeCloseTo(1, 12);
    }
  });

  it('has gradients that agree with central differences', () => {
    const rng = createRng(77);
    for (let i = 0; i < 120; i++) {
      const M = 0.5 + 3 * rng.next();
      const a = M * 0.998 * (2 * rng.next() - 1);
      const x: Vec3 = [M * (12 * rng.next() - 6), M * (12 * rng.next() - 6), M * (12 * rng.next() - 6)];
      if (ksRadius(x, a) < 0.3 * M) continue;
      const f = fieldAt(x, M, a);
      const h = 1e-5 * M;
      for (let j = 0; j < 3; j++) {
        const xp: [number, number, number] = [x[0], x[1], x[2]];
        const xm: [number, number, number] = [x[0], x[1], x[2]];
        xp[j] = xp[j]! + h;
        xm[j] = xm[j]! - h;
        const fp = fieldAt(xp, M, a);
        const fm = fieldAt(xm, M, a);
        const scale = Math.abs(f.gradH[j]!) + f.H / M;
        expect(Math.abs((fp.H - fm.H) / (2 * h) - f.gradH[j]!) / scale).toBeLessThan(1e-6);
        for (let k = 0; k < 3; k++) {
          const num = (fp.l[k]! - fm.l[k]!) / (2 * h);
          expect(Math.abs(num - f.gradL[3 * k + j]!) * M).toBeLessThan(1e-6);
        }
      }
    }
  });

  it('is finite everywhere: on the ring, on the axis, at the centre, far away, and for no mass', () => {
    const points: Vec3[] = [[0.9, 0, 0], [0, 0.9, 0], [0, 0, 0], [0.5, 0.1, 0], [0, 0, 1e-12], [0, 0, 3], [1e12, -2e12, 5e11], [0.9, 0, 1e-9]];
    for (const p of points) {
      for (const a of [0, 0.9, -0.9, 1]) {
        const f = fieldAt(p, 1, a);
        for (const v of [f.r, f.H, ...f.l, ...f.gradH, ...f.gradL]) expect(Number.isFinite(v)).toBe(true);
        expect(f.r).toBeGreaterThanOrEqual(KERR_R_FLOOR);
      }
    }
    const flat = fieldAt([1, 2, 3], 0, 0.5);
    expect(flat.H).toBe(0);
    expect(flat.gradL.every((v) => v === 0)).toBe(true);
  });
});

describe('holeFrame', () => {
  it('turns the spin axis into +z with the build\'s basis rule and clamps the spin', () => {
    const f = holeFrame({ mass: 2, chi: [0, 0.6, 0], pos: [1, 2, 3], vel: [0, 0, 0] });
    expect(f.hole.a).toBeCloseTo(1.2, 14);
    // rot times the spin direction is +z.
    expect(f.rot[6] * 0 + f.rot[7] * 1 + f.rot[8] * 0).toBeCloseTo(1, 14);
    expect(holeFrame({ mass: 1, chi: [0, 0, 5], pos: [0, 0, 0], vel: [0, 0, 0] }).hole.a).toBe(1);
    expect(kerrHole(-3, 0.5).mass).toBe(0);
    expect(kerrHole(1, Number.NaN).a).toBe(0);
  });
});

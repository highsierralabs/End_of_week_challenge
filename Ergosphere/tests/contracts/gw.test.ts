// The strain projection against the textbook pattern of a circular binary: the displays and the
// sound all read strain through this one function.
import { describe, expect, it } from 'vitest';
import { GW_STRIDE, GW_STRIDE3, sampleQ2, strainAt, type GwHistory } from '../../src/contracts/gw';
import { currentQuadrupole2Into, higherStrain, octupole3Into, quadrupole2Into, spinWeightedHarmonic } from '../../src/physics/merger/index';

// Two equal masses m on a circle of diameter r in the xy plane have Q_xx = mu r^2 cos^2(w t)
// and so on, with mu = m / 2. The second derivative has amplitude A = 2 mu r^2 w^2 at twice the
// orbital frequency (Peters and Mathews 1963; Maggiore, Gravitational Waves vol. 1, section 3.3.1).
const mu = 15;
const r = 400;
const w = 2e-4;
const A = 2 * mu * r * r * w * w;
const dt = 5;
const count = 4096;

function binaryHistory(): GwHistory {
  const q2 = new Float32Array(count * GW_STRIDE);
  for (let k = 0; k < count; k++) {
    const ph = 2 * w * k * dt;
    q2[k * GW_STRIDE] = -A * Math.cos(ph); // xx
    q2[k * GW_STRIDE + 1] = -A * Math.sin(ph); // xy
    q2[k * GW_STRIDE + 3] = A * Math.cos(ph); // yy
  }
  return { dt, t0: 100, count, q2, origin: [0, 0, 0] };
}

const history = binaryHistory();
const D = 1e20;
// Times, inside the history, where cos(2 w t) = 1 and where sin(2 w t) = 1.
const tCos = 100 + (2 * Math.PI) / (2 * w);
const tSin = 100 + (2 * Math.PI + Math.PI / 2) / (2 * w);
const rel = (value: number, expected: number): number => Math.abs(value - expected) / Math.abs(expected);

describe('strainAt', () => {
  it('gives h+ = -(4 mu r^2 w^2 / D) (1 + cos^2 i) / 2 and hx = -(4 mu r^2 w^2 / D) cos i for a circular binary', () => {
    for (const inclination of [0, Math.PI / 3, Math.PI / 2, 2.2]) {
      const observer = { distance: D, inclination, azimuth: 0 };
      const plusAmp = ((2 * A) / D) * (1 + Math.cos(inclination) ** 2) / 2;
      const crossAmp = ((2 * A) / D) * Math.cos(inclination);
      expect(rel(strainAt(history, observer, tCos).plus, -plusAmp)).toBeLessThan(1e-4);
      expect(Math.abs(strainAt(history, observer, tCos).cross)).toBeLessThan(1e-4 * plusAmp);
      expect(Math.abs(strainAt(history, observer, tSin).plus)).toBeLessThan(1e-4 * plusAmp);
      if (Math.abs(crossAmp) > 1e-3 * plusAmp) expect(rel(strainAt(history, observer, tSin).cross, -crossAmp)).toBeLessThan(1e-4);
      else expect(Math.abs(strainAt(history, observer, tSin).cross)).toBeLessThan(1e-4 * plusAmp);
    }
  });

  it('is circularly polarised face-on and linear, at half the amplitude, edge-on', () => {
    const faceOn = { distance: D, inclination: 0, azimuth: 0 };
    const edgeOn = { distance: D, inclination: Math.PI / 2, azimuth: 0 };
    const facePlus = Math.abs(strainAt(history, faceOn, tCos).plus);
    const faceCross = Math.abs(strainAt(history, faceOn, tSin).cross);
    expect(rel(faceCross, facePlus)).toBeLessThan(1e-4);
    expect(rel(Math.abs(strainAt(history, edgeOn, tCos).plus), facePlus / 2)).toBeLessThan(1e-4);
  });

  it('turns the phase by twice the azimuth', () => {
    const observer = { distance: D, inclination: 0, azimuth: Math.PI / 4 };
    const s = strainAt(history, observer, tCos);
    expect(Math.abs(s.plus)).toBeLessThan(1e-4 * ((2 * A) / D));
    expect(rel(s.cross, (2 * A) / D)).toBeLessThan(1e-4);
  });

  it('falls as one over the distance', () => {
    const near = strainAt(history, { distance: D, inclination: 0.4, azimuth: 0.3 }, tCos).plus;
    const far = strainAt(history, { distance: 10 * D, inclination: 0.4, azimuth: 0.3 }, tCos).plus;
    expect(rel(far, near / 10)).toBeLessThan(1e-12);
  });

  it('is zero outside the history and for a distance that is not positive', () => {
    const observer = { distance: D, inclination: 0, azimuth: 0 };
    expect(strainAt(history, observer, 99)).toEqual({ plus: 0, cross: 0 });
    expect(strainAt(history, observer, 100 + count * dt)).toEqual({ plus: 0, cross: 0 });
    expect(strainAt(history, { ...observer, distance: 0 }, tCos)).toEqual({ plus: 0, cross: 0 });
    expect(strainAt({ ...history, count: 0 }, observer, tCos)).toEqual({ plus: 0, cross: 0 });
  });
});

describe('sampleQ2', () => {
  it('interpolates linearly between samples and reads the ends exactly', () => {
    const q2 = new Float32Array(3 * GW_STRIDE);
    q2[GW_STRIDE] = 2;
    q2[2 * GW_STRIDE] = 6;
    const h: GwHistory = { dt: 0.5, t0: 10, count: 3, q2, origin: [0, 0, 0] };
    const out = [0, 0, 0, 0, 0, 0];
    expect(sampleQ2(h, 10, out)).toBe(true);
    expect(out[0]).toBe(0);
    sampleQ2(h, 10.25, out);
    expect(out[0]).toBeCloseTo(1, 12);
    sampleQ2(h, 10.75, out);
    expect(out[0]).toBeCloseTo(4, 12);
    expect(sampleQ2(h, 11, out)).toBe(true);
    expect(out[0]).toBe(6);
    expect(sampleQ2(h, 11.01, out)).toBe(false);
    expect(out[0]).toBe(0);
  });
});

describe('sampleQ2 at the ends (CCR-9)', () => {
  it('samples the last value at exactly t0 + (count - 1) dt despite rounding', async () => {
    const { sampleQ2, GW_STRIDE } = await import('../../src/contracts/gw');
    const count = 1000;
    const dt = 0.1;
    const t0 = 12345.678;
    const q2 = new Float64Array(count * GW_STRIDE).fill(1);
    const out = new Float64Array(GW_STRIDE);
    const ok = sampleQ2({ t0, dt, count, q2 } as never, t0 + (count - 1) * dt, out);
    expect(ok).toBe(true);
    expect(out[0]).toBe(1);
  });
});

describe('strainAt with the octupole and current quadrupole (CCR-11)', () => {
  /** The strain strainAt gave before CCR-11, written out from its old body. */
  function oldStrain(h: GwHistory, inclination: number, azimuth: number, distance: number, t: number): { plus: number; cross: number } {
    const s: number[] = [0, 0, 0, 0, 0, 0];
    if (!sampleQ2(h, t, s) || !(distance > 0)) return { plus: 0, cross: 0 };
    const [xx, xy, xz, yy, yz, zz] = s as [number, number, number, number, number, number];
    const ci = Math.cos(inclination);
    const si = Math.sin(inclination);
    const ca = Math.cos(azimuth);
    const sa = Math.sin(azimuth);
    const p = [ci * ca, ci * sa, -si] as const;
    const q = [-sa, ca, 0] as const;
    const form = (a: readonly number[], b: readonly number[]): number =>
      a[0]! * (xx * b[0]! + xy * b[1]! + xz * b[2]!) + a[1]! * (xy * b[0]! + yy * b[1]! + yz * b[2]!) + a[2]! * (xz * b[0]! + yz * b[1]! + zz * b[2]!);
    return { plus: (form(p, p) - form(q, q)) / distance, cross: (2 * form(p, q)) / distance };
  }

  it('gives exactly the old strain for a history of the quadrupole alone, or with only one of the two', () => {
    const blank = new Float32Array(count * GW_STRIDE3);
    for (const [inclination, azimuth] of [[0, 0], [0.7, 0.3], [Math.PI / 2, 2], [2.5, -1]] as const) {
      for (const t of [tCos, tSin, 100 + 7.3 * dt, 100 + (count - 1) * dt]) {
        const want = oldStrain(history, inclination, azimuth, D, t);
        expect(strainAt(history, { distance: D, inclination, azimuth }, t)).toEqual(want);
        expect(strainAt({ ...history, i3: blank }, { distance: D, inclination, azimuth }, t)).toEqual(want);
      }
    }
  });

  /** A circular binary at a fixed moment: one sample of each tensor, scaled to order one. */
  function binary(m1: number, m2: number, r: number, psi: number): { h: GwHistory; scale: number; x: number; mu: number } {
    const total = m1 + m2;
    const omega = Math.sqrt(total / r ** 3);
    const f1 = m2 / total;
    const f2 = -m1 / total;
    const c = Math.cos(psi);
    const s = Math.sin(psi);
    const pos = [f1 * r * c, f1 * r * s, 0, f2 * r * c, f2 * r * s, 0];
    const vel = [-f1 * r * omega * s, f1 * r * omega * c, 0, -f2 * r * omega * s, f2 * r * omega * c, 0];
    const acc = pos.map((v) => -omega * omega * v);
    const jerk = vel.map((v) => -omega * omega * v);
    const q2 = quadrupole2Into([0, 0, 0, 0, 0, 0], 2, [m1, m2], pos, vel, acc) as number[];
    const i3 = octupole3Into(new Array<number>(GW_STRIDE3).fill(0), 2, [m1, m2], pos, vel, acc, jerk) as number[];
    const j2 = currentQuadrupole2Into([0, 0, 0, 0, 0, 0], 2, [m1, m2], pos, vel, acc, jerk) as number[];
    const scale = Math.max(...q2.map(Math.abs));
    const h: GwHistory = {
      dt: 1, t0: 0, count: 2, origin: [0, 0, 0],
      q2: Float32Array.from([...q2, ...q2], (v) => v / scale),
      i3: Float32Array.from([...i3, ...i3], (v) => v / scale),
      j2: Float32Array.from([...j2, ...j2], (v) => v / scale),
    };
    return { h, scale, x: total * omega > 0 ? Math.pow(total * omega, 2 / 3) : 0, mu: (m1 * m2) / total };
  }

  it('adds plan T24\'s higherStrain exactly, and carries Blanchet\'s mode ratios H21 / H22 and H33 / H22 (equations 490, 492, 493)', () => {
    const m1 = 30.1;
    const m2 = 8.3;
    const b = binary(m1, m2, 20 * (m1 + m2), 0.6);
    const i3 = Array.from(b.h.i3!.subarray(0, GW_STRIDE3));
    const j2 = Array.from(b.h.j2!.subarray(0, GW_STRIDE));
    for (const [inc, az] of [[0.3, 0.2], [1.2, 2.0], [2.6, -0.4]] as const) {
      const all = strainAt(b.h, { distance: 3, inclination: inc, azimuth: az }, 0.5);
      const quad = strainAt({ ...b.h, i3: undefined, j2: undefined }, { distance: 3, inclination: inc, azimuth: az }, 0.5);
      const high = higherStrain(i3, j2, inc, az, 3);
      expect(all.plus).toBeCloseTo(quad.plus + high.plus, 14);
      expect(all.cross).toBeCloseTo(quad.cross + high.cross, 14);
    }
    // Project the strain through strainAt onto the spin-weighted harmonics (Gauss-Legendre in cos theta).
    const nodes = 32;
    const xs: number[] = [];
    const ws: number[] = [];
    for (let i = 0; i < nodes; i++) {
      let z = Math.cos((Math.PI * (i + 0.75)) / (nodes + 0.5));
      let dp = 1;
      for (let it = 0; it < 100; it++) {
        let p0 = 1;
        let p1 = z;
        for (let k = 2; k <= nodes; k++) [p0, p1] = [p1, ((2 * k - 1) * z * p1 - (k - 1) * p0) / k];
        dp = (nodes * (z * p1 - p0)) / (z * z - 1);
        const dz = p1 / dp;
        z -= dz;
        if (Math.abs(dz) < 1e-15) break;
      }
      xs.push(z);
      ws.push(2 / ((1 - z * z) * dp * dp));
    }
    const mode = (l: number, m: number): [number, number] => {
      let re = 0;
      let im = 0;
      for (let a = 0; a < nodes; a++) {
        const theta = Math.acos(xs[a]!);
        for (let k = 0; k < 32; k++) {
          const phi = (k * 2 * Math.PI) / 32;
          const s = strainAt(b.h, { distance: 1, inclination: theta, azimuth: phi }, 0.5);
          const [yr, yi] = spinWeightedHarmonic(l, m, theta, phi);
          const w = ws[a]! * ((2 * Math.PI) / 32);
          re += w * (s.plus * yr - s.cross * yi);
          im += w * (-s.cross * yr - s.plus * yi);
        }
      }
      return [re, im];
    };
    const div = (u: [number, number], v: [number, number]): [number, number] => {
      const d = v[0] ** 2 + v[1] ** 2;
      return [(u[0] * v[0] + u[1] * v[1]) / d, (u[1] * v[0] - u[0] * v[1]) / d];
    };
    const rot = (u: [number, number], angle: number): [number, number] => [u[0] * Math.cos(angle) - u[1] * Math.sin(angle), u[0] * Math.sin(angle) + u[1] * Math.cos(angle)];
    const h22 = mode(2, 2);
    // With h_lm proportional to H_lm e^(-i m psi): H21 / H22 = (h21 / h22) e^(-i psi), H33 / H22 = (h33 / h22) e^(i psi).
    const r21 = rot(div(mode(2, 1), h22), -0.6);
    const r33 = rot(div(mode(3, 3), h22), 0.6);
    const delta = (m1 - m2) / (m1 + m2);
    const root = Math.sqrt(b.x);
    expect(r21[0]).toBeCloseTo(0, 6);
    expect(r21[1]).toBeCloseTo((delta * root) / 3, 6);
    expect(r33[0]).toBeCloseTo(0, 6);
    expect(r33[1]).toBeCloseTo(-0.75 * Math.sqrt(15 / 14) * delta * root, 6);
    // And |h22| itself, equation 490 at R = 1: 2 mu x sqrt(16 pi / 5), here divided by the scale.
    expect(Math.hypot(...h22) * b.scale / (2 * b.mu * b.x * Math.sqrt((16 * Math.PI) / 5))).toBeCloseTo(1, 6);
  });

  it('reads i3 and j2 at the ends like q2 (CCR-9) and gives the quadrupole alone outside them', () => {
    const b = binary(30, 10, 600, 0);
    const end = strainAt(b.h, { distance: 1, inclination: 1, azimuth: 0 }, 1 + 1e-12);
    const inside = strainAt(b.h, { distance: 1, inclination: 1, azimuth: 0 }, 1);
    expect(end).toEqual(inside);
    expect(strainAt(b.h, { distance: 1, inclination: 1, azimuth: 0 }, 1.5)).toEqual({ plus: 0, cross: 0 });
  });
});
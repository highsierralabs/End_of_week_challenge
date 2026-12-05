// The ship's clock, engine and local measurements (plan T19's checks): each non-allocating
// function of src/physics/probe/frame.ts against T02's metric and against the closed forms of
// the literature.
import { describe, expect, it } from 'vitest';
import { createRng, type Vec3, type Vec4 } from '../../../src/contracts/math';
import {
  circularOrbit, circularOrbitState, geodesicAccel, iscoRadius, kerrHole, metricAt, metricDot, properTimeRate, sliceObserver, type KerrHole,
} from '../../../src/physics/kerr/index';
import { clockRate, hoverGravity, orbitalFrameInto, planeNormalInto, properAccel, sliceSpeed, thrustAccelInto } from '../../../src/physics/probe/frame';
import { randomState } from './states';

const sceneHole = (h: KerrHole) => [{ mass: h.mass, chi: [0, 0, h.a / h.mass] as Vec3, pos: [0, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3 }];

describe('the clock', () => {
  it('is T02\'s dtau/dt at random states, spins 0 to 0.998', () => {
    const rng = createRng(11);
    for (let k = 0; k < 400; k++) {
      const { x, v, hole } = randomState(rng);
      expect(clockRate(x[0], x[1], x[2], v[0], v[1], v[2], hole.mass, hole.a)).toBeCloseTo(properTimeRate(x, v, hole), 14);
    }
  });

  it('hovering without spin runs at sqrt(1 - 2M/r)', () => {
    // The static observer of the Schwarzschild metric: dtau/dt = sqrt(-g_tt) = sqrt(1 - 2M/r)
    // (Misner, Thorne and Wheeler 1973, eq 31.1 with dr = dphi = 0).
    const M = 3;
    for (const r of [2.2, 3, 6, 10, 100, 1e6]) {
      expect(clockRate(0, r * M, 0, 0, 0, 0, M, 0)).toBeCloseTo(Math.sqrt(1 - 2 / r), 14);
    }
  });

  it('on a circular orbit without spin runs at sqrt(1 - 3M/r)', () => {
    // u^t = 1 / sqrt(1 - 3M/r) for a circular geodesic of Schwarzschild (Bardeen, Press and
    // Teukolsky 1972, ApJ 178, 347, eqs 2.12 and 2.16 with a = 0: E = (1 - 2M/r) u^t).
    const hole = kerrHole(5, 0);
    for (const rM of [3.5, 6, 10, 40, 1000]) {
      const { pos, vel } = circularOrbitState(rM * hole.mass, hole, 1, 0.7);
      expect(clockRate(pos[0], pos[1], pos[2], vel[0], vel[1], vel[2], hole.mass, hole.a)).toBeCloseTo(Math.sqrt(1 - 3 / rM), 13);
    }
  });

  it('at the innermost stable orbit of a spin-0.998 hole matches T02\'s 1 / u^t', () => {
    const hole = kerrHole(2, 0.998);
    for (const sense of [1, -1] as const) {
      const r = iscoRadius(hole, sense);
      const { pos, vel } = circularOrbitState(r, hole, sense, 1.3);
      const rate = clockRate(pos[0], pos[1], pos[2], vel[0], vel[1], vel[2], hole.mass, hole.a);
      expect(rate).toBeCloseTo(1 / circularOrbit(r, hole, sense).ut, 12);
      // Bardeen, Press and Teukolsky 1972, eq 2.21: 1.237 M prograde at a = 0.998 M; the clock there runs at under a fifth of the far rate.
      if (sense === 1) expect(rate).toBeLessThan(0.2);
    }
  });

  it('takes the weak-field term of other bodies and never returns NaN', () => {
    // dtau/dt = sqrt(1 + 2 Phi - v^2) to first order (Misner, Thorne and Wheeler 1973, section 18.4).
    expect(clockRate(0, 0, 0, 0.1, 0, 0, 0, 0, -1e-3)).toBeCloseTo(Math.sqrt(1 - 0.01 - 2e-3), 15);
    expect(clockRate(0, 0, 0, 2, 0, 0, 0, 0)).toBe(0);
    expect(clockRate(0, 1, 0, 0, 0, 0, 1, 0)).toBe(0);
  });
});

describe('speed against the slice observer', () => {
  it('is the Lorentz factor between the two four-velocities in T02\'s metric', () => {
    const rng = createRng(5);
    for (let k = 0; k < 200; k++) {
      const { x, v, hole } = randomState(rng);
      const holes = sceneHole(hole);
      const g = metricAt(x, holes);
      const rate = properTimeRate(x, v, hole);
      const u: Vec4 = [1 / rate, v[0] / rate, v[1] / rate, v[2] / rate];
      const n = sliceObserver(x, holes, { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, 1] }).u;
      const gamma = -metricDot(g, u, n);
      expect(sliceSpeed(x[0], x[1], x[2], v[0], v[1], v[2], hole.mass, hole.a)).toBeCloseTo(Math.sqrt(1 - 1 / (gamma * gamma)), 9);
    }
  });

  it('is the plain speed in flat space', () => {
    expect(sliceSpeed(0, 0, 0, 0.3, 0.4, 0, 0, 0)).toBeCloseTo(0.5, 15);
  });
});

describe('the engine', () => {
  it('in flat space gives a / gamma^3 along the motion and a / gamma^2 across it', () => {
    // Misner, Thorne and Wheeler 1973, section 6.2 (hyperbolic motion): d^2x/dt^2 = a / gamma^3.
    const out = new Float64Array(3);
    const v = 0.6;
    const gamma = 1.25;
    thrustAccelInto(out, 0, 0, 0, 0, v, 0, 0, 1, 0, 0, 2, 0, 0);
    expect(out[0]).toBeCloseTo(2 / gamma ** 3, 14);
    out.fill(0);
    thrustAccelInto(out, 0, 0, 0, 0, v, 0, 0, 0, 3, 0, 2, 0, 0);
    expect(out[1]).toBeCloseTo(2 / gamma ** 2, 14);
    expect(out[0]).toBe(0);
  });

  it('produces a four-acceleration orthogonal to the four-velocity, of the length asked for', () => {
    const rng = createRng(21);
    const out = new Float64Array(3);
    for (let k = 0; k < 300; k++) {
      const { x, v, hole } = randomState(rng);
      const n: Vec3 = [rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5];
      const accel = 0.01 + rng.next();
      out.fill(0);
      const rate = thrustAccelInto(out, 0, x[0], x[1], x[2], v[0], v[1], v[2], n[0], n[1], n[2], accel, hole.mass, hole.a);
      expect(rate).toBeCloseTo(properTimeRate(x, v, hole), 13);
      // Rebuild A from the coordinate acceleration: A^i - A^0 v^i = (u^t)^2 d^i and A.u = 0.
      const g = metricAt(x, sceneHole(hole));
      const ut = 1 / rate;
      const u: Vec4 = [ut, ut * v[0], ut * v[1], ut * v[2]];
      const D: Vec4 = [0, ut * ut * out[0]!, ut * ut * out[1]!, ut * ut * out[2]!];
      const du = metricDot(g, D, u);
      const A: Vec4 = [D[0] + du * u[0], D[1] + du * u[1], D[2] + du * u[2], D[3] + du * u[3]];
      expect(Math.abs(metricDot(g, A, u))).toBeLessThan(1e-9 * accel * ut);
      expect(Math.sqrt(metricDot(g, A, A))).toBeCloseTo(accel, 9);
      // And the inverse function reads the same number back.
      expect(properAccel(x[0], x[1], x[2], v[0], v[1], v[2], out[0]!, out[1]!, out[2]!, hole.mass, hole.a)).toBeCloseTo(accel, 9);
    }
  });

  it('adds nothing for a direction of no length or a motion not slower than light', () => {
    const out = new Float64Array(3);
    expect(thrustAccelInto(out, 0, 10, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0)).toBe(0);
    expect(thrustAccelInto(out, 0, 10, 0, 0, 0, 1.5, 0, 1, 0, 0, 1, 1, 0)).toBe(0);
    expect(Array.from(out)).toEqual([0, 0, 0]);
  });
});

describe('the weight of a hovering ship', () => {
  it('without spin is M / (r^2 sqrt(1 - 2M/r))', () => {
    // The static observer of Schwarzschild has u = (1 - 2M/r)^(-1/2) d_t, so its acceleration is
    // a^r = Gamma^r_tt (u^t)^2 = M/r^2 and its length sqrt(g_rr) a^r = M / (r^2 sqrt(1 - 2M/r)).
    // A textbook result (for example Misner, Thorne and Wheeler 1973, chapter 25); the two lines
    // above are the whole derivation, so no equation number is leaned on.
    const M = 4;
    for (const rM of [2.05, 3, 6, 50, 1e5]) {
      const r = rM * M;
      const expected = M / (r * r * Math.sqrt(1 - 2 / rM));
      for (const dir of [[1, 0, 0], [0.6, 0, 0.8], [0, 0, -1]] as const) {
        expect(hoverGravity(dir[0] * r, dir[1] * r, dir[2] * r, M, 0) / expected).toBeCloseTo(1, 11);
      }
    }
  });

  it('cancels free fall exactly, also with spin', () => {
    const hole = kerrHole(1, 0.9);
    const x: Vec3 = [6, 2, 3];
    const fall = geodesicAccel(x, [0, 0, 0], hole);
    expect(hoverGravity(x[0], x[1], x[2], hole.mass, hole.a)).toBeCloseTo(properAccel(x[0], x[1], x[2], 0, 0, 0, -fall[0], -fall[1], -fall[2], hole.mass, hole.a), 14);
  });

  it('is infinite inside the static limit and zero with no hole', () => {
    // The ergosphere reaches 2M on the equator (Bardeen, Press and Teukolsky 1972, eq 2.7).
    expect(hoverGravity(1.9, 0.9, 0, 1, 0.9)).toBe(Infinity);
    expect(hoverGravity(1.5, 0, 0, 1, 0)).toBe(Infinity);
    expect(hoverGravity(5, 0, 0, 0, 0)).toBe(0);
  });
});

describe('the orbital frame', () => {
  const frame = (x: Vec3, v: Vec3, normal: Vec3 = [0, 0, 1]): number[] => {
    const out = new Float64Array(9);
    orbitalFrameInto(out, x[0], x[1], x[2], v[0], v[1], v[2], normal[0], normal[1], normal[2]);
    return Array.from(out);
  };
  const dot = (f: number[], i: number, j: number): number => f[3 * i]! * f[3 * j]! + f[3 * i + 1]! * f[3 * j + 1]! + f[3 * i + 2]! * f[3 * j + 2]!;
  const normalOf = (x: Vec3, v: Vec3): number[] | null => {
    const out = new Float64Array(3);
    return planeNormalInto(out, 0, x[0], x[1], x[2], v[0], v[1], v[2]) ? Array.from(out) : null;
  };

  it('is orthonormal and right-handed (forward x left = up) for any state and any normal', () => {
    const rng = createRng(3);
    const cases: [Vec3, Vec3, Vec3][] = [
      [[1, 0, 0], [0, 0, 0], [0, 0, 1]], [[0, 0, 5], [0, 0, 0], [0, 0, 1]], [[0, 0, 0], [0, 0, 0], [0, 0, 1]], [[3, 0, 0], [-0.2, 0, 0], [1, 0, 0]],
      [[0, 0, 2], [0, 0, 0.1], [0, 0, 1]], [[0, 0, 0], [0.1, 0.2, 0], [0, 0, 0]], [[0, 0, 0], [1, 0, 0], [1, 0, 0]],
    ];
    for (let k = 0; k < 100; k++) cases.push([[rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5], [rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5], [rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5]]);
    for (const [x, v, n] of cases) {
      const f = frame(x, v, n);
      for (const value of f) expect(Number.isFinite(value)).toBe(true);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) expect(dot(f, i, j)).toBeCloseTo(i === j ? 1 : 0, 12);
      const cross = [f[1]! * f[5]! - f[2]! * f[4]!, f[2]! * f[3]! - f[0]! * f[5]!, f[0]! * f[4]! - f[1]! * f[3]!];
      for (let c = 0; c < 3; c++) expect(cross[c]).toBeCloseTo(f[6 + c]!, 12);
    }
  });

  it('on a circular orbit has forward along the motion, up along the normal and left at the hole', () => {
    const x: Vec3 = [10, 0, 0];
    expect(normalOf(x, [0, 0.3, 0])).toEqual([0, 0, 1]);
    const f = frame(x, [0, 0.3, 0], [0, 0, 1]);
    expect(f.map((n) => Math.round(n * 1e7) / 1e7 + 0)).toEqual([0, 1, 0, -1, 0, 0, 0, 0, 1]);
    // Clockwise: the normal points the other way, and left still points at the hole.
    expect(normalOf(x, [0, -0.3, 0])).toEqual([0, 0, -1]);
    const g = frame(x, [0, -0.3, 0], [0, 0, -1]);
    expect(g.map((n) => Math.round(n * 1e7) / 1e7 + 0)).toEqual([0, -1, 0, -1, 0, 0, 0, 0, -1]);
  });

  it('at rest points forward straight down, the way a released ship starts to move', () => {
    const f = frame([10, 0, 0], [0, 0, 0]);
    expect(f.map((n) => Math.round(n * 1e12) / 1e12 + 0)).toEqual([-1, 0, 0, 0, -1, 0, 0, 0, 1]);
    // The same frame a moment after release: nothing swings round.
    const g = frame([10, 0, 0], [-1e-3, 0, 0]);
    expect(g.map((n) => Math.round(n * 1e12) / 1e12 + 0)).toEqual([-1, 0, 0, 0, -1, 0, 0, 0, 1]);
    // With nothing to orbit: the scene's x, and up along the normal given.
    expect(frame([0, 0, 0], [0, 0, 0]).map((n) => n + 0)).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it('has no plane for a ship at rest or moving straight in, and does not make one from rounding noise', () => {
    expect(normalOf([10, 0, 0], [0, 0, 0])).toBeNull();
    expect(normalOf([10, 0, 0], [-0.2, 0, 0])).toBeNull();
    expect(normalOf([0, 50, 0], [1e-15, -1e-10, -2e-15])).toBeNull();
    expect(normalOf([0, 0, 0], [0.1, 0, 0])).toBeNull();
    // Two states that differ by rounding noise in a sideways velocity get the same frame to a part in a million.
    const a = frame([0, 50, 0], [1e-15, -1e-10, -2e-15]);
    const b = frame([0, 50, 0], [-2e-15, -1e-10, 1e-15]);
    for (let i = 0; i < 9; i++) expect(Math.abs(a[i]! - b[i]!)).toBeLessThan(1e-5);
  });
});

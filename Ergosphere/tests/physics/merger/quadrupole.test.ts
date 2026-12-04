// The quadrupole formula against Peters' results for a two-body orbit and against the textbook
// strain of a circular binary, read through the contract's `strainAt` (plan T24, Checks).
import { describe, expect, it } from 'vitest';
import { GW_STRIDE, strainAt, type GwHistory } from '../../../src/contracts/gw';
import { type GwObserver } from '../../../src/contracts/scene';
import { angularMomentumFlux, contract6, pointMassJerkInto, quadrupole, quadrupole2Into, quadrupole3Into, radiatedPower } from '../../../src/physics/merger';
import { newton } from '../../../src/physics/nbody';
import { petersDaDt, petersDeDt, stateFromElements, type OrbitElements } from '../../../src/physics/orbits';
import { makeWorld, pairWorld } from '../nbody/world';

/** Third derivative of the quadrupole of a test world under Newtonian gravity. */
function q3Of(world: ReturnType<typeof makeWorld>): { q2: number[]; q3: number[] } {
  const n = world.count;
  const acc = new Float64Array(3 * n);
  newton().accel(world, acc);
  const jerk = pointMassJerkInto(new Float64Array(3 * n), n, world.mass, world.pos, world.vel);
  const q2 = quadrupole2Into([0, 0, 0, 0, 0, 0], n, world.mass, world.pos, world.vel, acc) as number[];
  const q3 = quadrupole3Into([0, 0, 0, 0, 0, 0], n, world.mass, world.pos, world.vel, acc, jerk) as number[];
  return { q2, q3 };
}

const planar = (a: number, e: number, nu: number): OrbitElements => ({ p: a * (1 - e * e), e, inc: 0, node: 0, argp: 0, nu });

describe('quadrupole moment and its derivatives', () => {
  it('is trace-free and what the definition says', () => {
    const q = quadrupole([2, 3], [1, 0, 0, 0, 2, 0]);
    // sum m x_i x_j = diag(2, 12, 0), trace 14.
    expect(q[0]).toBeCloseTo(2 - 14 / 3, 14);
    expect(q[3]).toBeCloseTo(12 - 14 / 3, 14);
    expect(q[5]).toBeCloseTo(-14 / 3, 14);
    expect(q[0]! + q[3]! + q[5]!).toBeCloseTo(0, 14);
    expect(contract6([1, 2, 3, 4, 5, 6], [1, 1, 1, 1, 1, 1])).toBe(1 + 4 + 6 + 2 * (2 + 3 + 5));
  });

  it('has derivatives that agree with differences along a simulated motion', () => {
    // Three bodies under Newton's law, advanced by a small leapfrog step either way.
    const bodies = [
      { mass: 3, pos: [1, 0.2, -0.1] as const, vel: [0.01, 0.3, 0.05] as const },
      { mass: 2, pos: [-1.5, 0.4, 0.3] as const, vel: [-0.02, -0.35, 0.02] as const },
      { mass: 0.5, pos: [0.3, 2.5, -0.4] as const, vel: [0.4, 0.05, -0.1] as const },
    ];
    const at = (dt: number): { q2: number[]; q3: number[]; acc: Float64Array } => {
      const world = makeWorld(bodies);
      const acc = new Float64Array(9);
      newton().accel(world, acc);
      const jerk = pointMassJerkInto(new Float64Array(9), 3, world.mass, world.pos, world.vel);
      // Taylor step to third order: enough for a difference over 2 dt to be good to dt^2.
      for (let i = 0; i < 9; i++) {
        world.pos[i]! += dt * world.vel[i]! + 0.5 * dt * dt * acc[i]! + (dt * dt * dt * jerk[i]!) / 6;
        world.vel[i]! += dt * acc[i]! + 0.5 * dt * dt * jerk[i]!;
      }
      const moved = new Float64Array(9);
      newton().accel(world, moved);
      return { ...q3Of(world), acc: moved };
    };
    const h = 1e-4;
    const here = at(0);
    const plus = at(h);
    const minus = at(-h);
    // The jerk is the rate of change of Newton's acceleration.
    const world = makeWorld(bodies);
    const jerk = pointMassJerkInto(new Float64Array(9), 3, world.mass, world.pos, world.vel);
    for (let i = 0; i < 9; i++) expect(jerk[i]).toBeCloseTo((plus.acc[i]! - minus.acc[i]!) / (2 * h), 5);
    // The third derivative is the rate of change of the second.
    for (let c = 0; c < GW_STRIDE; c++) expect(here.q3[c]).toBeCloseTo((plus.q2[c]! - minus.q2[c]!) / (2 * h), 5);
  });
});

describe('radiated power and angular momentum', () => {
  it('gives Peters\' power for a circular binary to 1e-6', () => {
    // Peters' decay rate (plan T07's petersDaDt, from Weisberg and Huang 2016, equation 22) with
    // the orbital energy E = -m1 m2 / (2a): dE/dt = (m1 m2 / 2a^2) da/dt, which for a circle is
    // the classic (32/5) m1^2 m2^2 (m1 + m2) / a^5.
    for (const [m1, m2, a] of [[1.4, 1.4, 200], [30, 10, 500], [1, 1e-3, 50]] as const) {
      const world = pairWorld({ mass: m1 }, { mass: m2 }, stateFromElements(planar(a, 0, 0.7), m1 + m2));
      const { q2, q3 } = q3Of(world);
      const power = radiatedPower(q3);
      const peters = (-m1 * m2 * petersDaDt(a, 0, m1, m2)) / (2 * a * a);
      expect(Math.abs(power / peters - 1)).toBeLessThan(1e-6);
      expect(peters).toBeCloseTo((6.4 * m1 * m1 * m2 * m2 * (m1 + m2)) / a ** 5, 20);
      // The waves carry angular momentum about the orbit's axis at the rate power / Omega.
      const flux = angularMomentumFlux(q2, q3);
      const omega = Math.sqrt((m1 + m2) / a ** 3);
      expect(Math.abs((flux[2] * omega) / power - 1)).toBeLessThan(1e-6);
      expect(Math.abs(flux[0]) + Math.abs(flux[1])).toBeLessThan(1e-12 * Math.abs(flux[2]));
    }
  });

  it('gives Peters\' orbit-averaged power for an eccentric binary', () => {
    // The same rate with its eccentricity factor (1 + 73/24 e^2 + 37/96 e^4) / (1 - e^2)^(7/2).
    // The average over time is taken over the true anomaly with Kepler's weight r^2.
    const m1 = 1.44;
    const m2 = 1.39;
    const a = 1e5;
    const e = 0.617;
    let sum = 0;
    let weight = 0;
    let torque = 0;
    const steps = 4000;
    for (let i = 0; i < steps; i++) {
      const state = stateFromElements(planar(a, e, (2 * Math.PI * (i + 0.5)) / steps), m1 + m2);
      const { q2, q3 } = q3Of(pairWorld({ mass: m1 }, { mass: m2 }, state));
      const r2 = state.pos[0] ** 2 + state.pos[1] ** 2 + state.pos[2] ** 2;
      sum += radiatedPower(q3) * r2;
      torque += angularMomentumFlux(q2, q3)[2] * r2;
      weight += r2;
    }
    const peters = (-m1 * m2 * petersDaDt(a, e, m1, m2)) / (2 * a * a);
    expect(Math.abs(sum / weight / peters - 1)).toBeLessThan(1e-6);
    // Angular momentum: the orbit's L = mu sqrt(M a (1 - e^2)) must fall at the rate the waves
    // carry it off, with a and e changing at Peters' two rates. No coefficient is typed here.
    const total = m1 + m2;
    const mu = (m1 * m2) / total;
    const l = mu * Math.sqrt(total * a * (1 - e * e));
    // dL/dt = dL/da da/dt + dL/de de/dt with plan T07's two rates.
    const dLda = l / (2 * a);
    const dLde = (-l * e) / (1 - e * e);
    const dLdt = dLda * petersDaDt(a, e, m1, m2) + dLde * petersDeDt(a, e, m1, m2);
    expect(Math.abs(torque / weight / -dLdt - 1)).toBeLessThan(1e-6);
  });
});

describe('strain through the wave history', () => {
  /** A history of a circular binary in the xy plane, sampled finely over a little more than one orbit. */
  function history(m1: number, m2: number, a: number): { h: GwHistory; omega: number } {
    const total = m1 + m2;
    const omega = Math.sqrt(total / a ** 3);
    const count = 257;
    const dt = (1.05 * 2 * Math.PI) / omega / (count - 1);
    const q2 = new Float32Array(GW_STRIDE * count);
    const out = [0, 0, 0, 0, 0, 0];
    for (let k = 0; k < count; k++) {
      const world = pairWorld({ mass: m1 }, { mass: m2 }, stateFromElements(planar(a, 0, omega * k * dt), total));
      const acc = new Float64Array(6);
      newton().accel(world, acc);
      quadrupole2Into(out, 2, world.mass, world.pos, world.vel, acc);
      q2.set(out, GW_STRIDE * k);
    }
    return { h: { dt, t0: 0, count, q2, origin: [0, 0, 0] }, omega };
  }
  const amplitudes = (h: GwHistory, observer: GwObserver): { plus: number; cross: number } => {
    let plus = 0;
    let cross = 0;
    for (let k = 0; k < h.count; k++) {
      const s = strainAt(h, observer, k * h.dt);
      plus = Math.max(plus, Math.abs(s.plus));
      cross = Math.max(cross, Math.abs(s.cross));
    }
    return { plus, cross };
  };

  it('has the textbook amplitude 4 Mc^(5/3) (pi f)^(2/3) / D face-on, in both polarisations', () => {
    // The quadrupole formula h_ij = (2 / D) Q2_ij (Blanchet's equation 2 with G = c = 1) for a
    // circular orbit gives 4 mu (M Omega)^(2/3) / D; with the chirp mass Mc = mu^(3/5) M^(2/5)
    // and the wave frequency f = Omega / pi this is the form plan T24 names.
    const m1 = 36;
    const m2 = 29;
    const a = 40 * (m1 + m2);
    const distance = 1e22;
    const { h, omega } = history(m1, m2, a);
    const chirp = Math.pow(m1 * m2, 0.6) / Math.pow(m1 + m2, 0.2);
    const textbook = (4 * Math.pow(chirp, 5 / 3) * Math.pow(omega, 2 / 3)) / distance;
    const faceOn = amplitudes(h, { distance, inclination: 0, azimuth: 0 });
    // The history is Float32 and linearly interpolated: good to a few parts in ten thousand.
    expect(Math.abs(faceOn.plus / textbook - 1)).toBeLessThan(5e-4);
    expect(Math.abs(faceOn.cross / textbook - 1)).toBeLessThan(5e-4);
  });

  it('depends on inclination as (1 + cos^2 i) / 2 and cos i', () => {
    const { h } = history(10, 10, 800);
    const distance = 1e20;
    const faceOn = amplitudes(h, { distance, inclination: 0, azimuth: 0 });
    for (const inclination of [0.4, 1.0, Math.PI / 2, 2.2]) {
      for (const azimuth of [0, 1.3]) {
        const seen = amplitudes(h, { distance, inclination, azimuth });
        const c = Math.cos(inclination);
        expect(Math.abs(seen.plus / faceOn.plus - (1 + c * c) / 2)).toBeLessThan(2e-3);
        expect(Math.abs(seen.cross / faceOn.cross - Math.abs(c))).toBeLessThan(2e-3);
      }
    }
  });
});

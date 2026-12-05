// What the path will do, and the autopilot's burns (plan T19's checks): the radial potential
// against T02's metric, turning points against published orbits and against integration, the
// time of a fall against its closed form.
import { describe, expect, it } from 'vitest';
import { createRng, type Vec3 } from '../../../src/contracts/math';
import {
  circularOrbit, circularOrbitState, createStepper, geodesicAccelInto, horizonRadius, iscoRadius, kerrHole, ksRadius, momentumFromVelocity, photonOrbitRadius, properTimeRate, type KerrHole,
} from '../../../src/physics/kerr/index';
import { circularizeBurn, periapsisBurn, rapidity, relativeSpeed, stopBurn } from '../../../src/physics/probe/autopilot';
import { orbitConstants, orbitFacts, radialPotential, timeToRadius } from '../../../src/physics/probe/orbit';
import { radialInfall, randomState } from './states';

/** Follow a geodesic for `time` and return the smallest and largest radius it reached. */
function radialRange(x: Vec3, v: Vec3, hole: KerrHole, time: number): { min: number; max: number } {
  const acc = new Float64Array(3);
  const stepper = createStepper(6, (y, out) => {
    out[0] = y[3]!; out[1] = y[4]!; out[2] = y[5]!;
    geodesicAccelInto(acc, 0, y[0]!, y[1]!, y[2]!, y[3]!, y[4]!, y[5]!, hole.mass, hole.a);
    out[3] = acc[0]!; out[4] = acc[1]!; out[5] = acc[2]!;
  }, { rtol: 1e-11, atol: 1e-13, hMax: time / 4000 });
  stepper.reset([...x, ...v], time / 1e5);
  let min = Infinity;
  let max = 0;
  while (stepper.s < time) {
    if (!stepper.step()) break;
    const r = ksRadius([stepper.y[0]!, stepper.y[1]!, stepper.y[2]!], hole.a);
    min = Math.min(min, r);
    max = Math.max(max, r);
  }
  return { min, max };
}

describe('the radial potential', () => {
  it('equals (Sigma dr/dtau)^2 computed from T02\'s metric at random states', () => {
    // Bardeen, Press and Teukolsky 1972, ApJ 178, 347, eqs 2.9a and 2.10: Sigma dr/dtau = +-sqrt(R).
    // dr/dtau = u^t grad r . v, with grad r = (r^3 x, r^3 y, r (r^2 + a^2) z) / (r^4 + a^2 z^2)
    // from T02's field.ts, and Sigma = r^2 + a^2 z^2 / r^2.
    const rng = createRng(31);
    for (let k = 0; k < 300; k++) {
      const { x, v, hole } = randomState(rng);
      const a = hole.a;
      const r = ksRadius(x, a);
      const S = r ** 4 + a * a * x[2] * x[2];
      const drdt = (r ** 3 * (x[0] * v[0] + x[1] * v[1]) + r * (r * r + a * a) * x[2] * v[2]) / S;
      const sigma = r * r + (a * a * x[2] * x[2]) / (r * r);
      const lhs = (sigma * drdt / properTimeRate(x, v, hole)) ** 2;
      const c = orbitConstants(x, v, hole);
      const R = radialPotential(r, c, hole);
      // Both sides are of the size E^2 r^4.
      expect(Math.abs(lhs - R) / (c.energy * c.energy * r ** 4)).toBeLessThan(1e-9);
    }
  });
});

describe('turning points', () => {
  it('of a circular orbit are both its own radius', () => {
    for (const [chi, sense] of [[0, 1], [0.9, 1], [0.9, -1]] as const) {
      const hole = kerrHole(2, chi);
      const r = 2 * iscoRadius(hole, sense);
      const { pos, vel } = circularOrbitState(r, hole, sense, 0.4);
      const f = orbitFacts(pos, vel, hole);
      expect(f.kind).toBe('bound');
      expect(f.periapsis! / r).toBeCloseTo(1, 6);
      expect(f.apoapsis! / r).toBeCloseTo(1, 6);
      expect(f.energy).toBeCloseTo(circularOrbit(r, hole, sense).energy, 12);
    }
  });

  it('of an eccentric orbit without spin are p/(1+e) and p/(1-e)', () => {
    // Cutler, Kennefick and Poisson 1994, Phys. Rev. D 50, 3816, eq 2.5: an orbit of semi-latus
    // rectum p M and eccentricity e has E^2 = ((p-2)^2 - 4 e^2) / (p (p - 3 - e^2)) and
    // L^2 = p^2 M^2 / (p - 3 - e^2), and turns at p M / (1 + e) and p M / (1 - e). (Written from
    // memory; the two radii are roots of this file's potential only if both formulas are right.)
    const hole = kerrHole(1, 0);
    for (const [p, e] of [[10, 0.3], [20, 0.7], [8, 0.1]] as const) {
      const E = Math.sqrt(((p - 2) ** 2 - 4 * e * e) / (p * (p - 3 - e * e)));
      const L = p / Math.sqrt(p - 3 - e * e);
      const rp = p / (1 + e);
      // At a turning point the motion is tangential: dphi/dt = (L / r^2) / u^t, u^t = E / (1 - 2M/r).
      const speed = ((L / rp) * (1 - 2 / rp)) / E;
      const f = orbitFacts([rp, 0, 0], [0, speed, 0], hole);
      expect(f.energy).toBeCloseTo(E, 12);
      expect(f.lz).toBeCloseTo(L, 12);
      expect(f.kind).toBe('bound');
      expect(f.periapsis! / rp).toBeCloseTo(1, 6);
      expect(f.apoapsis! / (p / (1 - e))).toBeCloseTo(1, 9);
    }
  });

  it('are where an integrated path turns, for tilted orbits round a spinning hole', () => {
    const hole = kerrHole(1, 0.8);
    const cases: [Vec3, Vec3][] = [[[12, 0, 3], [0.02, 0.3, 0.08]], [[9, 2, -4], [-0.03, 0.3, 0.12]]];
    for (const [x, v] of cases) {
      const f = orbitFacts(x, v, hole);
      expect(f.kind).toBe('bound');
      const seen = radialRange(x, v, hole, 6000);
      expect(seen.min / f.periapsis!).toBeGreaterThan(1 - 1e-9);
      expect(seen.min / f.periapsis!).toBeLessThan(1.002);
      expect(seen.max / f.apoapsis!).toBeLessThan(1 + 1e-9);
      expect(seen.max / f.apoapsis!).toBeGreaterThan(0.998);
    }
  });

  it('tell a plunge from a passage from an orbit', () => {
    const hole = kerrHole(1, 0);
    // From rest: straight in.
    expect(orbitFacts([20, 0, 0], [0, 0, 0], hole).kind).toBe('plunging');
    // Fast and wide: it passes and leaves, with its closest approach inside the starting radius.
    const pass = orbitFacts([200, 30, 0], [-0.5, 0, 0], hole);
    expect(pass.kind).toBe('unbound');
    expect(pass.energy).toBeGreaterThan(1);
    expect(pass.periapsis!).toBeLessThan(40);
    expect(pass.periapsis!).toBeGreaterThan(3);
    // Leaving at more than the escape speed: nothing turns it either way.
    expect(orbitFacts([20, 0, 0], [0.6, 0, 0], hole).kind).toBe('unbound');
    // Angular momentum below 4 M at energy 1 is captured (Bardeen, Press and Teukolsky 1972, eq 2.19: the marginally bound orbit, L = 4M).
    const w = radialInfall(50, 1).v[0];
    const captured = momentumFromVelocity([50, 0, 0], [w, 0.0014, 0], hole);
    expect(50 * captured[2]).toBeLessThan(4);
    expect(orbitFacts([50, 0, 0], [w, 0.0014, 0], hole).kind).toBe('plunging');
    expect(orbitFacts([1.5, 0, 0], [-0.3, 0, 0], hole).kind).toBe('inside');
  });
});

describe('the time left', () => {
  it('for a fall from rest far away is (2/3)(r1^(3/2) - r2^(3/2)) / sqrt(2M) on the ship\'s clock', () => {
    // dr/dtau = -sqrt(2M/r) for E = 1 (Misner, Thorne and Wheeler 1973, section 25.5).
    const hole = kerrHole(3, 0);
    const M = hole.mass;
    const tau = (r1: number, r2: number): number => ((2 / 3) * (r1 ** 1.5 - r2 ** 1.5)) / Math.sqrt(2 * M);
    for (const [from, to] of [[10, 2], [50, 2], [2, 0.05], [6, 0.05], [1.5, 0.1]] as const) {
      const { x, v } = radialInfall(from * M, M);
      const left = timeToRadius(x, v, hole, to * M)!;
      expect(left.proper / tau(from * M, to * M)).toBeCloseTo(1, 7);
      expect(left.coordinate).toBeGreaterThan(left.proper);
    }
    // From the horizon to the floor it approaches (4/3) M: within half a percent at a twentieth of M.
    const { x, v } = radialInfall(2 * M, M);
    const last = timeToRadius(x, v, hole, 0.05 * M)!.proper;
    expect(last / ((4 / 3) * M)).toBeCloseTo(1 - 0.025 ** 1.5, 7);
    expect(last / ((4 / 3) * M)).toBeGreaterThan(0.995);
    console.log(`fall from 2M to 0.05M: ${(last / M).toFixed(9)} M against (4/3)(1 - 0.025^1.5) = ${((4 / 3) * (1 - 0.025 ** 1.5)).toFixed(9)} M`);
  });

  it('is null for a path that never gets there, and zero when already there', () => {
    const hole = kerrHole(1, 0);
    const { pos, vel } = circularOrbitState(10, hole, 1);
    expect(timeToRadius(pos, vel, hole, 2, 300)).toBeNull();
    expect(timeToRadius([20, 0, 0], [0.6, 0, 0], hole, 2)).toBeNull();
    expect(timeToRadius([1, 0, 0], [-0.5, 0, 0], hole, 2)).toEqual({ proper: 0, coordinate: 0 });
    expect(timeToRadius([10, 0, 0], [0, 2, 0], hole, 2)).toBeNull();
  });
});

describe('the autopilot\'s burns', () => {
  it('measure a change of velocity as special relativity does, far from the hole', () => {
    // Collinear velocities compose as (v2 - v1) / (1 - v1 v2) (Einstein 1905, section 5).
    const hole = kerrHole(1, 0);
    const far: Vec3 = [1e9, 0, 0];
    expect(relativeSpeed(far, [0, 0.3, 0], [0, 0.8, 0], hole)).toBeCloseTo((0.8 - 0.3) / (1 - 0.24), 8);
    expect(relativeSpeed(far, [0, 0.3, 0], [0, 0.3, 0], hole)).toBeCloseTo(0, 7);
    expect(relativeSpeed(far, [0, 0, 0], [0, 2, 0], hole)).toBeNull();
    expect(rapidity(Math.tanh(1.7))).toBeCloseTo(1.7, 12);
    expect(Number.isFinite(rapidity(1))).toBe(true);
  });

  it('circularize: the path afterwards turns nowhere', () => {
    for (const chi of [0, 0.7]) {
      const hole = kerrHole(2, chi);
      for (const [x, v] of [[[20, 0, 0], [-0.1, 0.05, 0]], [[0, -14, 0], [0.3, 0.02, 0]], [[24, 0, 0], [0, -0.1, 0]]] as [Vec3, Vec3][]) {
        // All three are outside the innermost stable orbit, 6 M without spin and 8.1 M retrograde at spin 0.7 (Bardeen, Press and Teukolsky 1972, eq 2.21): inside it a circular orbit has no inner turning point.
        const burn = circularizeBurn(x, v, hole)!;
        const f = orbitFacts(x, burn.vel, hole);
        const r = ksRadius(x, hole.a);
        expect(f.kind).toBe('bound');
        expect(f.periapsis! / r).toBeCloseTo(1, 5);
        expect(f.apoapsis! / r).toBeCloseTo(1, 5);
        expect(burn.deltaV).toBeGreaterThan(0);
        expect(burn.deltaV).toBeLessThan(1);
        // It keeps the sense of the motion: angular momentum has the sign it had.
        expect(Math.sign(f.lz)).toBe(Math.sign(x[0] * v[1] - x[1] * v[0]));
      }
    }
    // In any plane of a hole without spin.
    const hole = kerrHole(1, 0);
    const x: Vec3 = [6, 3, 8];
    const f = orbitFacts(x, circularizeBurn(x, [0.1, -0.2, 0.05], hole)!.vel, hole);
    expect(f.apoapsis! / f.periapsis!).toBeCloseTo(1, 5);
    // And from rest, where the plane is taken through the spin axis.
    expect(circularizeBurn([10, 0, 0], [0, 0, 0], hole)!.vel[1]).toBeCloseTo(Math.sqrt(1 / 10), 12);
  });

  it('circularize: refuses at and inside the photon orbit', () => {
    const hole = kerrHole(1, 0);
    expect(photonOrbitRadius(hole, 1)).toBeCloseTo(3, 12);
    expect(circularizeBurn([3, 0, 0], [0, 0.1, 0], hole)).toBeNull();
    expect(circularizeBurn([2.5, 0, 0], [0, 0.1, 0], hole)).toBeNull();
    expect(circularizeBurn([3.2, 0, 0], [0, 0.1, 0], hole)).not.toBeNull();
  });

  it('periapsis: the path afterwards comes exactly that close', () => {
    const hole = kerrHole(1, 0.5);
    const { pos, vel } = circularOrbitState(30, hole, 1);
    for (const target of [8, 15, 25]) {
      const burn = periapsisBurn(pos, vel, hole, target)!;
      const f = orbitFacts(pos, burn.vel, hole);
      expect(f.periapsis! / target).toBeCloseTo(1, 6);
      expect(f.apoapsis! / 30).toBeCloseTo(1, 6);
      // A retrograde burn: slower than before, same direction.
      expect(Math.hypot(...burn.vel)).toBeLessThan(Math.hypot(...vel));
    }
    expect(periapsisBurn(pos, vel, hole, 40)).toBeNull();
    expect(periapsisBurn(pos, [0, 0, 0], hole, 10)).toBeNull();
    // Below the horizon there is no closest approach to set.
    expect(periapsisBurn(pos, vel, hole, 0.5 * horizonRadius(hole))).toBeNull();
  });

  it('stop: costs the speed the slice of hovering observers sees, and is refused in the ergosphere', () => {
    const hole = kerrHole(1, 0);
    // A static observer in Schwarzschild sees a circular orbit pass at sqrt(M / (r - 2M)) (Bardeen, Press and Teukolsky 1972, eq 2.15 with a = 0 is this speed in the static frame).
    const { pos, vel } = circularOrbitState(10, hole, 1);
    expect(stopBurn(pos, vel, hole)!.deltaV).toBeCloseTo(Math.sqrt(1 / 8), 12);
    const spun = kerrHole(1, 0.95);
    expect(stopBurn([1.8, 0.95, 0], [0, 0.3, 0], spun)).toBeNull();
  });
});

describe('a velocity no body can have (Rev 2)', () => {
  it('gives orbit facts with timelike false and no NaN', () => {
    // Inside the ergosphere of a hole with a = 0.9 a slow prograde velocity is outside the light
    // cone (nothing can stand still there); since T02's Rev 2 its momentum is NaN.
    const hole = kerrHole(1, 0.9);
    const x: Vec3 = [1.9, 0.9, 0];
    const v: Vec3 = [0, 0.3, 0];
    expect(properTimeRate(x, v, hole)).toBe(0);
    const f = orbitFacts(x, v, hole);
    expect(f.timelike).toBe(false);
    for (const n of [f.r, f.energy, f.lz, f.carter]) expect(Number.isFinite(n)).toBe(true);
    expect(orbitFacts([30, 0, 0], [0, 0.18, 0], hole).timelike).toBe(true);
  });
});

// Kepler orbits in closed form: Kepler's equation, elements and state vectors both ways for
// every orbit shape, and the helpers that place one body in orbit round another (plan T07,
// Checks, "Orbits").
import { describe, expect, it } from 'vitest';
import { createRng, cross, dot, norm, sub, type Vec3 } from '../../../src/contracts/math';
import { AU_M, SIM_LENGTH_M, SIM_TIME_S, YEAR_S } from '../../../src/contracts/units';
import { kerrHole } from '../../../src/physics/kerr/field';
import { circularOrbit, iscoRadius } from '../../../src/physics/kerr/radii';
import { createIntegrator, newton } from '../../../src/physics/nbody';
import {
  apoapsisDistance, circularSpeed, circularSpeedAboutHole, circularStateAbout, circularStateAboutHole, eccentricAnomaly, elementsFromClassical, elementsFromState,
  escapeSpeed, hillRadius, hyperbolicAnomaly, meanFromTrue, meanMotion, orbitalPeriod, parabolicAnomaly, periapsisDistance, propagateKepler, semiMajorAxis,
  semiMajorAxisForPeriod, specificEnergy, sphereOfInfluence, stateAbout, stateFromElements, trueFromMean, visVivaSpeed, wrapAngle, type OrbitElements,
} from '../../../src/physics/orbits';
import { pairWorld, relPos, relVel } from '../nbody/world';

const angleBetween = (a: number, b: number): number => Math.abs(wrapAngle(a - b + Math.PI) - Math.PI);

describe('Kepler\'s equation', () => {
  it('is solved for ellipses of every eccentricity', () => {
    for (const e of [0, 1e-9, 0.1, 0.5, 0.9, 0.99, 0.999999, 1 - 1e-12]) {
      for (const M of [-7, -3.1, -1e-9, 0, 1e-12, 1e-3, 0.5, 2, 3.14159, 6.2, 100.5]) {
        const E = eccentricAnomaly(M, e);
        expect(E - e * Math.sin(E)).toBeCloseTo(M, 12);
      }
    }
  });

  it('is solved for hyperbolas and for the parabola', () => {
    for (const e of [1 + 1e-9, 1.001, 1.5, 3, 50]) {
      for (const M of [-200, -3, -1e-6, 0, 1e-9, 0.2, 5, 1e4]) {
        const F = hyperbolicAnomaly(M, e);
        expect((e * Math.sinh(F) - F - M) / Math.max(1, Math.abs(M))).toBeCloseTo(0, 11);
      }
    }
    for (const Mp of [-50, -0.3, 0, 1e-8, 2, 1e5]) {
      const D = parabolicAnomaly(Mp);
      expect((D + (D * D * D) / 3 - Mp) / Math.max(1, Math.abs(Mp))).toBeCloseTo(0, 12);
    }
  });

  it('takes mean anomaly to true anomaly and back', () => {
    for (const e of [0, 0.3, 0.95, 1, 1.2, 4]) {
      for (const M of [-2, -0.1, 0.4, 1.7]) {
        const nu = trueFromMean(M, e);
        expect(meanFromTrue(nu, e)).toBeCloseTo(M, 10);
      }
    }
    // A quarter of the way round a circle is a quarter of the period.
    expect(trueFromMean(Math.PI / 2, 0)).toBeCloseTo(Math.PI / 2, 14);
  });
});

describe('elements and state vectors', () => {
  it('round-trip for 1,000 random orbits, near-circular and near-parabolic ones included', () => {
    // Plan T07, Checks. State to elements to state must return the same state for any orbit,
    // degenerate or not; elements to state to elements must return the same elements wherever
    // every angle is defined.
    const rng = createRng(7);
    const pick = (): number => {
      const u = rng.next();
      // A fifth each: nearly circular, nearly parabolic from below, from above, exactly parabolic; the rest anything up to 3.
      if (u < 0.2) return 1e-7 * rng.next();
      if (u < 0.4) return 1 - 1e-7 * rng.next();
      if (u < 0.6) return 1 + 1e-7 * rng.next();
      if (u < 0.65) return 1;
      return 3 * rng.next();
    };
    let general = 0;
    for (let n = 0; n < 1000; n++) {
      const e = pick();
      const mu = Math.pow(10, 6 * rng.next() - 3);
      const p = Math.pow(10, 8 * rng.next() - 2);
      // For an open orbit keep the true anomaly inside the asymptotes.
      const limit = e >= 1 ? Math.acos(-1 / Math.max(e, 1 + 1e-12)) * 0.9 : Math.PI;
      const el: OrbitElements = { p, e, inc: Math.acos(2 * rng.next() - 1), node: 2 * Math.PI * rng.next(), argp: 2 * Math.PI * rng.next(), nu: (2 * rng.next() - 1) * limit };
      const state = stateFromElements(el, mu);
      const back = elementsFromState(state.pos, state.vel, mu);
      const again = stateFromElements(back, mu);
      const r = norm(state.pos);
      const v = norm(state.vel);
      expect(norm(sub(again.pos, state.pos)) / r).toBeLessThan(1e-9);
      expect(norm(sub(again.vel, state.vel)) / v).toBeLessThan(1e-9);
      expect(back.p / p).toBeCloseTo(1, 10);
      expect(back.e).toBeCloseTo(e, 9);
      expect(back.inc).toBeCloseTo(el.inc, 9);
      if (e > 1e-3 && Math.sin(el.inc) > 1e-3) {
        general++;
        expect(angleBetween(back.node, el.node)).toBeLessThan(1e-8);
        expect(angleBetween(back.argp, el.argp)).toBeLessThan(1e-6 / Math.min(1, e));
        expect(angleBetween(back.nu, el.nu)).toBeLessThan(1e-6 / Math.min(1, e));
      }
    }
    expect(general).toBeGreaterThan(300);
  });

  it('use the stated conventions where an angle is not defined', () => {
    // A circle in the x-y plane: node 0, argument of periapsis 0, anomaly measured from +x.
    const flat = elementsFromState([0, 2, 0], [-Math.sqrt(0.5), 0, 0], 1);
    expect(flat.e).toBeCloseTo(0, 12);
    expect(flat.node).toBe(0);
    expect(flat.argp).toBe(0);
    expect(flat.nu).toBeCloseTo(Math.PI / 2, 12);
    // The same circle run backwards is an orbit of inclination pi.
    expect(elementsFromState([0, 2, 0], [Math.sqrt(0.5), 0, 0], 1).inc).toBeCloseTo(Math.PI, 12);
    // Straight in or out: no orbit plane, and no NaN.
    const radial = elementsFromState([3, 0, 0], [-1, 0, 0], 1);
    expect(radial.p).toBe(0);
    expect(Object.values(radial).every(Number.isFinite)).toBe(true);
  });

  it('give the sizes and speeds of the textbook orbit', () => {
    const el = elementsFromClassical(4, 0.5, 0, 0, 0, 0);
    expect(semiMajorAxis(el)).toBeCloseTo(4, 14);
    expect(periapsisDistance(el)).toBeCloseTo(2, 14);
    expect(apoapsisDistance(el)).toBeCloseTo(6, 14);
    const state = stateFromElements(el, 9);
    // At periapsis the body is 2 from the centre moving at the vis-viva speed, sideways.
    expect(norm(state.pos)).toBeCloseTo(2, 14);
    expect(norm(state.vel)).toBeCloseTo(visVivaSpeed(2, 4, 9), 14);
    expect(dot(state.pos, state.vel)).toBeCloseTo(0, 14);
    expect(specificEnergy(state.pos, state.vel, 9)).toBeCloseTo(-9 / 8, 14);
    expect(escapeSpeed(2, 9) / circularSpeed(2, 9)).toBeCloseTo(Math.SQRT2, 14);
    expect(apoapsisDistance(elementsFromClassical(-4, 1.5, 0, 0, 0, 0))).toBe(Infinity);
    expect(semiMajorAxis({ ...el, e: 1 })).toBe(Infinity);
  });

  it('give the Earth a year', () => {
    // One astronomical unit round one solar mass: Kepler's third law in sim units must give a
    // Julian year to the accuracy of Gauss's constant (the sidereal year is 365.2564 days,
    // 1.00002 Julian years).
    const a = AU_M / SIM_LENGTH_M;
    const years = (orbitalPeriod(a, 1) * SIM_TIME_S) / YEAR_S;
    expect(years).toBeCloseTo(1.00002, 4);
    expect(semiMajorAxisForPeriod(orbitalPeriod(a, 1), 1) / a).toBeCloseTo(1, 13);
    expect(meanMotion(a, 1) * orbitalPeriod(a, 1)).toBeCloseTo(2 * Math.PI, 13);
  });
});

describe('moving along an orbit', () => {
  it('agrees with the integrator on an ellipse and on a hyperbola', () => {
    for (const el of [
      { p: 0.75, e: 0.5, inc: 0.4, node: 1, argp: 2, nu: 0.3 },
      { p: 5, e: 1.5, inc: 2, node: 0.2, argp: 4, nu: -1.9 },
    ]) {
      const mu = 1.5;
      const start = stateFromElements(el, mu);
      const world = pairWorld({ mass: 1 }, { mass: 0.5 }, start);
      createIntegrator(world, [newton()]).step(11);
      const exact = propagateKepler(start.pos, start.vel, mu, 11);
      const got = relPos(world, 1, 0);
      const gotVel = relVel(world, 1, 0);
      for (let c = 0; c < 3; c++) {
        expect(got[c]!).toBeCloseTo(exact.pos[c]!, 10);
        expect(gotVel[c]!).toBeCloseTo(exact.vel[c]!, 10);
      }
    }
  });

  it('returns to the start after one period and coasts in a straight line with no orbit', () => {
    const start = stateFromElements({ p: 1.2, e: 0.7, inc: 1, node: 2, argp: 3, nu: 2.5 }, 2);
    const a = 1.2 / (1 - 0.49);
    const back = propagateKepler(start.pos, start.vel, 2, orbitalPeriod(a, 2));
    for (let c = 0; c < 3; c++) expect(back.pos[c]!).toBeCloseTo(start.pos[c]!, 11);
    const radial = propagateKepler([1, 0, 0], [0, 0, 0], 1, 5);
    expect(radial.pos).toEqual([1, 0, 0]);
  });
});

describe('placing a body in orbit', () => {
  it('puts a satellite on a circular orbit in the plane asked for', () => {
    const centre = { mass: 5, pos: [10, -4, 2] as Vec3, vel: [0.1, 0, -0.2] as Vec3 };
    const normal: Vec3 = [1, 2, 2];
    const state = circularStateAbout(centre, 0.5, 3, normal, 1.1);
    const r = sub(state.pos, centre.pos);
    const v = sub(state.vel, centre.vel);
    expect(norm(r)).toBeCloseTo(3, 13);
    // The relative speed is that of a circle about the sum of the two masses.
    expect(norm(v)).toBeCloseTo(circularSpeed(3, 5.5), 13);
    expect(dot(r, v)).toBeCloseTo(0, 13);
    // It turns anticlockwise about the normal.
    const h = cross(r, v);
    expect(dot(h, normal) / (norm(h) * norm(normal))).toBeCloseTo(1, 13);
    // The general form with elements gives the same thing for the same orbit.
    const viaElements = stateAbout(centre, 0.5, elementsFromState(r, v, 5.5));
    for (let c = 0; c < 3; c++) expect(viaElements.pos[c]!).toBeCloseTo(state.pos[c]!, 11);
  });

  it('uses the hole\'s own orbits close to a hole', () => {
    // Far from the hole Kepler's speed is right; at 8 M it is off by a tenth, and inside the
    // innermost stable orbit the helper says so. The numbers are T02's (Bardeen, Press and
    // Teukolsky 1972, equation 2.16: Omega = sqrt(M) / (r^(3/2) + a sqrt(M))).
    const hole = { mass: 3, chi: [0, 0, 0] as Vec3, pos: [1, 2, 3] as Vec3, vel: [0, 0, 0] as Vec3 };
    expect(circularSpeedAboutHole(hole, 3e6) / circularSpeed(3e6, 3)).toBeCloseTo(1, 12);
    // Without spin the coordinate speed is exactly Kepler's, sqrt(M / r): 1 / sqrt(8) at 8 M.
    expect(circularSpeedAboutHole(hole, 24)).toBeCloseTo(Math.sqrt(1 / 8), 13);
    const spinning = { ...hole, chi: [0, 0, 0.9] as Vec3 };
    const own = kerrHole(3, 0.9);
    expect(circularSpeedAboutHole(spinning, 24, 1)).toBeCloseTo(circularOrbit(24, own, 1).omega * Math.hypot(24, 2.7), 13);
    expect(circularSpeedAboutHole(spinning, 24, 1)).toBeLessThan(circularSpeedAboutHole(spinning, 24, -1));
    const state = circularStateAboutHole(spinning, 24, 1, 0.5);
    expect(norm(sub(state.pos, hole.pos))).toBeCloseTo(Math.hypot(24, 2.7), 12);
    expect(state.stable).toBe(true);
    expect(circularStateAboutHole(spinning, 0.9 * iscoRadius(own, 1), 1).stable).toBe(false);
  });

  it('knows the Earth\'s sphere of influence and Hill radius', () => {
    // Laplace's sphere of influence a (m / M)^(2/5) and the Hill radius a (m / 3M)^(1/3), with
    // the Earth's mass ratio 3.003e-6: 0.0062 au (925,000 km) and 0.0100 au (1.5 million km),
    // the textbook figures.
    const ratio = 3.00348935e-6;
    expect(sphereOfInfluence(1, ratio, 1)).toBeCloseTo(0.00618, 4);
    expect(hillRadius(1, 0, ratio, 1)).toBeCloseTo(0.01, 4);
  });
});

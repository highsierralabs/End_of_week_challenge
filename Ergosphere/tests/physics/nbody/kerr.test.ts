// Law 2: light bodies on the geodesics of a black hole, as the world's forces and integrator
// move them (plan T07, Checks). The metric itself is plan T02's and has its own tests in
// tests/physics/kerr; these are tests of carrying a body into the hole's frame and back, of the
// integrator on a geodesic, and of the join between the laws.
import { describe, expect, it } from 'vitest';
import { basisFromAxis, cross, scale, add, type Vec3 } from '../../../src/contracts/math';
import { GEODESIC_BLEND_M, GEODESIC_RANGE_M } from '../../../src/contracts/physics';
import { type World } from '../../../src/contracts/sim';
import { DAY_S, SIM_TIME_S } from '../../../src/contracts/units';
import { DAYS_PER_CENTURY, planet } from '../../../src/data/solarsystem';
import { inSimUnits } from '../../../src/data/types';
import { kerrHole } from '../../../src/physics/kerr/field';
import { constantsOfMotion, momentumFromVelocity } from '../../../src/physics/kerr/geodesic';
import { circularOrbitState } from '../../../src/physics/kerr/radii';
import { createDetectors, createIntegrator, geodesicShare, kerrGeodesic, newton, pairEnergy1pn, pnPairs, standardForces, type ShareRule } from '../../../src/physics/nbody';
import { circularStateAboutHole, orbitalPeriod, stateFromElements, type OrbitElements } from '../../../src/physics/orbits';
import { meanStep, trackPassages } from './track';
import { makeWorld, pairWorld, relPos, relVel, separation } from './world';

const ARCSEC = Math.PI / 648000;
const planar = (a: number, e: number, nu: number): OrbitElements => ({ p: a * (1 - e * e), e, inc: 0, node: 0, argp: 0, nu });

/** A hole of mass 1 at rest at the origin and one probe. */
function holeAndProbe(pos: Vec3, vel: Vec3, chi: Vec3 = [0, 0, 0]): World {
  return makeWorld([
    { kind: 'blackhole', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0], chi },
    { kind: 'probe', mass: 0, pos, vel },
  ]);
}

describe('the geodesic law in a weak field', () => {
  it('gives Mercury the same perihelion advance as the post-Newtonian law', () => {
    // Plan T07, Checks: "The same orbit under law 2 (Sun as a non-spinning hole) agrees." The
    // contract's rule would never choose law 2 this far out (Mercury is 4e7 gravitational radii
    // from the Sun), so the rule is replaced for this test: every light body is on the hole's
    // geodesics at any distance. The expected value is again 42.98 arcseconds per century
    // (Will 2014, arXiv:1403.7377, equation 65).
    const mercury = planet('mercury');
    const a = inSimUnits({ value: mercury.elements.a.at, unit: 'au', source: mercury.elementsSource, status: 'measured' });
    const e = mercury.elements.e.at;
    const mass = inSimUnits(mercury.gm);
    const always: ShareRule = (mi, _ki, mj, kj) => (kj === 'blackhole' && mi < mj ? 1 : 0);
    const world = pairWorld({ kind: 'blackhole', mass: 1 }, { kind: 'planet', mass }, stateFromElements(planar(a, e, Math.PI), 1 + mass));
    const passages = trackPassages(world, [newton({ geodesic: always }), kerrGeodesic({ geodesic: always })], 1, 0, 20.6 * orbitalPeriod(a, 1 + mass));
    const orbitsPerCentury = (DAYS_PER_CENTURY * DAY_S) / SIM_TIME_S / meanStep(passages.times);
    const arcsecPerCentury = (meanStep(passages.angles) * orbitsPerCentury) / ARCSEC;
    expect(Math.abs(arcsecPerCentury / 42.98 - 1)).toBeLessThan(1e-3);

    const other = pairWorld({ kind: 'star', mass: 1 }, { kind: 'planet', mass }, stateFromElements(planar(a, e, Math.PI), 1 + mass));
    const pn = trackPassages(other, [newton(), pnPairs()], 1, 0, 20.6 * orbitalPeriod(a, 1 + mass));
    expect(meanStep(passages.angles) / meanStep(pn.angles)).toBeCloseTo(1, 5);
  });
});

describe('the geodesic law close to a hole', () => {
  it('keeps a circular orbit at 6.1 M for 100 orbits and loses one at 5.9 M', () => {
    // Bardeen, Press and Teukolsky 1972 (ApJ 178, 347): the innermost stable circular orbit of
    // a hole without spin is at 6 M. Both orbits start exactly circular (T02's
    // `circularOrbitState`) and are then slowed by one part in a million: outside 6 M that
    // leaves a slightly eccentric orbit, inside it the body falls in.
    const hole = kerrHole(1, 0);
    const run = (r: number): { world: World; crossed: number; rMin: number; rMax: number } => {
      const start = circularOrbitState(r, hole, 1);
      const world = holeAndProbe(start.pos, scale(start.vel, 1 - 1e-6));
      const det = createDetectors(world);
      const hit = new Int32Array(2);
      let crossed = NaN;
      let rMin = Infinity;
      let rMax = 0;
      const integrator = createIntegrator(world, standardForces(), {
        onStep: () => {
          const d = separation(world, 1, 0);
          rMin = Math.min(rMin, d);
          rMax = Math.max(rMax, d);
          if (!det.horizonCrossing(hit)) return false;
          crossed = det.locate(integrator, det.horizonDepth, hit[0]!, hit[1]!);
          return true;
        },
      });
      integrator.step(100 * 2 * Math.PI * Math.pow(r, 1.5));
      return { world, crossed, rMin, rMax };
    };
    const outside = run(6.1);
    expect(outside.crossed).toBeNaN();
    expect(outside.world.t).toBe(100 * 2 * Math.PI * Math.pow(6.1, 1.5));
    expect(outside.rMin).toBeGreaterThan(6.09);
    expect(outside.rMax).toBeLessThan(6.1001);
    const inside = run(5.9);
    // It crossed the horizon, r = 2 M, after a few orbits, and the crossing was timed inside a step.
    expect(inside.crossed).toBeGreaterThan(0);
    expect(inside.crossed).toBeLessThan(50 * 2 * Math.PI * Math.pow(5.9, 1.5));
    expect(inside.rMin).toBeLessThan(2);
    expect(inside.crossed).toBeLessThanOrEqual(inside.world.t);
  });

  it('captures a body falling from far away exactly when its angular momentum is below 4 M', () => {
    // A body arriving from rest at infinity (energy 1 per unit mass) is captured by a hole
    // without spin when its angular momentum per unit mass is below 4 M: the unstable circular
    // orbit of that energy is the marginally bound one at 4 M (Bardeen, Press and Teukolsky
    // 1972, equation 2.19 for the radius; plan T07, Checks, for the test).
    const hole = kerrHole(1, 0);
    const r0 = 900;
    const constants = (vr: number, vt: number): { energy: number; lz: number } => constantsOfMotion([r0, 0, 0], momentumFromVelocity([r0, 0, 0], [vr, vt, 0], hole), hole);
    const outcome = (angMom: number): { fate: string; closest: number; energyDrift: number } => {
      // The velocity at r0 that has energy 1 and this angular momentum, by Newton's method.
      let vt = angMom / r0;
      let vr = -Math.sqrt(2 / r0 - vt * vt);
      for (let it = 0; it < 30; it++) {
        const h = 1e-7;
        const c = constants(vr, vt);
        const cr = constants(vr + h, vt);
        const ct = constants(vr, vt + h);
        const f0 = c.energy - 1;
        const f1 = c.lz - angMom;
        const j00 = (cr.energy - c.energy) / h;
        const j10 = (cr.lz - c.lz) / h;
        const j01 = (ct.energy - c.energy) / h;
        const j11 = (ct.lz - c.lz) / h;
        const det = j00 * j11 - j01 * j10;
        vr -= (f0 * j11 - f1 * j01) / det;
        vt -= (j00 * f1 - j10 * f0) / det;
      }
      const world = holeAndProbe([r0, 0, 0], [vr, vt, 0]);
      // Inside 1,000 M of the hole the contract's own rule puts the probe on geodesics.
      expect(geodesicShare(0, 'probe', 1, 'blackhole', r0)).toBe(1);
      const det = createDetectors(world);
      const hit = new Int32Array(2);
      let fate = 'still falling';
      let closest = Infinity;
      const integrator = createIntegrator(world, standardForces(), {
        onStep: () => {
          const d = separation(world, 1, 0);
          closest = Math.min(closest, d);
          if (det.horizonCrossing(hit)) fate = 'captured';
          else if (d > 50 && det.approachRate(world, world.pos, world.vel, 1, 0) > 0) fate = 'escaped';
          return fate !== 'still falling';
        },
      });
      integrator.step(1e6);
      const end = constantsOfMotion(relPos(world, 1, 0), momentumFromVelocity(relPos(world, 1, 0), relVel(world, 1, 0), hole), hole);
      return { fate, closest, energyDrift: Math.abs(end.energy - 1) + Math.abs(end.lz - angMom) };
    };
    for (const angMom of [3.9, 3.99, 3.999]) expect(outcome(angMom).fate).toBe('captured');
    for (const angMom of [4.001, 4.01, 4.1]) {
      const result = outcome(angMom);
      expect(result.fate).toBe('escaped');
      // It turned round outside the marginally bound orbit and kept its constants of motion.
      expect(result.closest).toBeGreaterThan(4);
      expect(result.energyDrift).toBeLessThan(1e-12);
    }
  });

  it('gives the same orbit whichever way the spin points and however the hole moves', () => {
    // A prograde circular orbit at 4 M round a hole of spin 0.9, where frame dragging is strong
    // (its innermost stable orbit is at 2.32 M; a hole without spin has none inside 6 M). The
    // same physical orbit is run with the spin along z, and with the spin along a tilted axis
    // while the whole system moves at 1 percent of light speed. The separation must stay
    // constant in both, and the tilted run must be the first one rotated.
    const chi = 0.9;
    const axis: Vec3 = [0.36, -0.48, 0.8];
    const drift: Vec3 = [0.006, 0.008, 0];
    const period = (2 * Math.PI) / circularOrbitState(4, kerrHole(1, chi), 1).vel[1]! * 4;
    const until = 10 * Math.abs(period);

    const straight = circularOrbitState(4, kerrHole(1, chi), 1);
    const worldA = holeAndProbe(straight.pos, straight.vel, [0, 0, chi]);
    const tilted = circularStateAboutHole({ mass: 1, chi: scale(axis, chi), pos: [0, 0, 0], vel: drift }, 4, 1);
    const worldB = makeWorld([
      { kind: 'blackhole', mass: 1, pos: [0, 0, 0], vel: drift, chi: scale(axis, chi) },
      { kind: 'probe', mass: 0, pos: tilted.pos, vel: tilted.vel },
    ]);
    const r0 = separation(worldA, 1, 0);
    let spreadA = 0;
    let spreadB = 0;
    createIntegrator(worldA, standardForces(), { onStep: () => { spreadA = Math.max(spreadA, Math.abs(separation(worldA, 1, 0) - r0)); } }).step(until);
    createIntegrator(worldB, standardForces(), { onStep: () => { spreadB = Math.max(spreadB, Math.abs(separation(worldB, 1, 0) - r0)); } }).step(until);
    // In Kerr-Schild coordinates the circle of Boyer-Lindquist radius 4 has radius sqrt(16 + a^2).
    expect(r0).toBeCloseTo(Math.hypot(4, chi), 12);
    expect(spreadA).toBeLessThan(1e-9);
    expect(spreadB).toBeLessThan(1e-9);
    // Rotate run A's final position into the tilted frame with the one basis rule.
    const [ex, ey, ez] = basisFromAxis(axis);
    const a = relPos(worldA, 1, 0);
    const rotated = add(add(scale(ex, a[0]), scale(ey, a[1])), scale(ez, a[2]));
    const b = relPos(worldB, 1, 0);
    for (let c = 0; c < 3; c++) expect(b[c]!).toBeCloseTo(rotated[c]!, 8);
    // The orbit is in the hole's equatorial plane: perpendicular to the spin axis throughout.
    const normal = cross(b, relVel(worldB, 1, 0));
    expect(Math.abs(normal[0] * axis[1] - normal[1] * axis[0])).toBeLessThan(1e-9);
    // And the hole, pulled by nothing, has drifted in a straight line.
    expect(worldB.pos[0]!).toBeCloseTo(drift[0] * until, 9);
  });
});

describe('the join between the laws', () => {
  /** Total acceleration of a probe at rest-frame position (r, 0, 0) with a given velocity, under all three laws. */
  function accelerationAt(r: number, vel: Vec3): Vec3 {
    const world = holeAndProbe([r, 0, 0], vel);
    const out = new Float64Array(6);
    for (const f of standardForces()) f.accel(world, out);
    return [out[3]!, out[4]!, out[5]!];
  }

  it('has no jump in the acceleration at either edge of the blend band', () => {
    // Plan T07, Checks: "shows no velocity kink". The velocity has a kink where the
    // acceleration jumps. Either side of each edge the acceleration must agree to rounding,
    // although the two laws being blended differ there by a part in a thousand.
    const vel: Vec3 = [-0.01, 0.02, 0.005];
    for (const edge of [GEODESIC_RANGE_M, GEODESIC_BLEND_M]) {
      const inside = accelerationAt(edge * (1 - 1e-9), vel);
      const outside = accelerationAt(edge * (1 + 1e-9), vel);
      const size = Math.hypot(...inside);
      for (let c = 0; c < 3; c++) expect(Math.abs(inside[c]! - outside[c]!)).toBeLessThan(1e-8 * size);
    }
    // The two laws really are different functions of the same numbers in the band.
    const world = holeAndProbe([1500, 0, 0], vel);
    const geodesic = new Float64Array(6);
    const postNewtonian = new Float64Array(6);
    const all: ShareRule = () => 1;
    kerrGeodesic({ geodesic: all }).accel(world, geodesic);
    newton().accel(world, postNewtonian);
    pnPairs({ weight: all }).accel(world, postNewtonian);
    expect(Math.abs(geodesic[3]! / postNewtonian[3]! - 1)).toBeGreaterThan(1e-4);
  });

  it('carries a body across the band and back with its energy changed by less than 1e-6 of its rest mass', () => {
    // Plan T07, Checks: "a body crossing the blend band conserves energy to 1e-6 relative".
    // An orbit from 500 M to 3,000 M crosses the band (1,000 M to 2,000 M) twice per turn.
    // Inside, the conserved energy is the geodesic one (T02's `constantsOfMotion`); outside,
    // the first post-Newtonian one. Each is compared with itself one orbit later, and with the
    // other. What is found, and why it is not zero, is in the plan's Decision log: the two laws
    // use different coordinates, so each crossing shifts the energy by about 2e-8 of the rest
    // mass, which is about 1e-4 of the orbit's binding energy.
    const hole = kerrHole(1, 0);
    const a = 1750;
    const e = 2500 / 3500;
    const start = stateFromElements(planar(a, e, 0), 1);
    const world = holeAndProbe(start.pos, start.vel);
    const det = createDetectors(world);
    const inner = (): number => constantsOfMotion(relPos(world, 1, 0), momentumFromVelocity(relPos(world, 1, 0), relVel(world, 1, 0), hole), hole).energy - 1;
    const outer = (): number => {
      const x = relPos(world, 1, 0);
      const v = relVel(world, 1, 0);
      const r = Math.hypot(...x);
      const v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
      const rdot = (x[0] * v[0] + x[1] * v[1] + x[2] * v[2]) / r;
      return 0.5 * v2 - 1 / r + pairEnergy1pn(1, 0, r, v2, rdot);
    };
    // The energies are read at the first step after each near point and each far point.
    const atPeriapsis: number[] = [inner()];
    const atApoapsis: number[] = [];
    let before = 1;
    const integrator = createIntegrator(world, standardForces(), {
      onStep: () => {
        const rate = det.approachRate(world, world.pos, world.vel, 1, 0);
        const r = separation(world, 1, 0);
        if (before > 0 && rate <= 0) {
          expect(r).toBeGreaterThan(GEODESIC_BLEND_M);
          atApoapsis.push(outer());
        } else if (before < 0 && rate >= 0) {
          expect(r).toBeLessThan(GEODESIC_RANGE_M);
          atPeriapsis.push(inner());
        }
        before = rate;
      },
    });
    integrator.step(4.6 * orbitalPeriod(a, 1));
    expect(atApoapsis.length).toBeGreaterThanOrEqual(3);
    expect(atPeriapsis.length).toBeGreaterThanOrEqual(4);
    const binding = Math.abs(atPeriapsis[0]!);
    expect(binding).toBeCloseTo(1 / (2 * a), 4);
    for (let k = 1; k < atPeriapsis.length; k++) expect(Math.abs(atPeriapsis[k]! - atPeriapsis[k - 1]!)).toBeLessThan(1e-6);
    for (let k = 1; k < atApoapsis.length; k++) expect(Math.abs(atApoapsis[k]! - atApoapsis[k - 1]!)).toBeLessThan(1e-6);
    expect(Math.abs(atApoapsis[0]! - atPeriapsis[0]!)).toBeLessThan(1e-6);
    // The measured size of the effect, so that a change in it is noticed: between 1e-8 and 1e-7
    // of the rest mass per orbit.
    const perOrbit = Math.abs(atApoapsis[2]! - atApoapsis[0]!) / 2;
    expect(perOrbit).toBeGreaterThan(1e-8);
    expect(perOrbit).toBeLessThan(1e-7);
  });
});

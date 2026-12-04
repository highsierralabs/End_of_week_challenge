// The integrator by itself, on problems whose answers are known in closed form: Kepler orbits,
// a damped oscillator, a close encounter (plan T07, Checks). The long runs are in
// ias15.slow.test.ts.
import { describe, expect, it } from 'vitest';
import { type World } from '../../../src/contracts/sim';
import { createDetectors, createIntegrator, newton, type Force } from '../../../src/physics/nbody';
import { elementsFromState, meanFromTrue, orbitalPeriod, propagateKepler, stateFromElements, type OrbitElements } from '../../../src/physics/orbits';
import { makeWorld, newtonianEnergy, pairWorld, relPos, relVel, separation } from './world';

const planar = (p: number, e: number, nu = 0): OrbitElements => ({ p, e, inc: 0, node: 0, argp: 0, nu });

/** How far the orbit's phase (mean anomaly) is from `expected`, in radians. */
function phaseError(world: World, mu: number, expected: number): number {
  const el = elementsFromState(relPos(world, 1, 0), relVel(world, 1, 0), mu);
  let d = meanFromTrue(el.nu, el.e) - expected;
  d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
  return d;
}

describe('IAS15 on a Kepler orbit', () => {
  it('keeps energy to 1e-12 and phase to 1e-8 rad over 10 periods at eccentricity 0.9', () => {
    // Plan T07, Checks: "Two-body Kepler orbit, eccentricity 0.9 ... relative energy error below
    // 1e-12, phase error below 1e-8 rad (... 10 periods in the ordinary suite)". The exact
    // answer is Kepler's: after a whole number of periods the body is back where it started.
    const a = 1;
    const mu = 1.3;
    const world = pairWorld({ mass: 1 }, { mass: 0.3 }, stateFromElements(planar(a * (1 - 0.81), 0.9), mu));
    const integrator = createIntegrator(world, [newton()]);
    const e0 = newtonianEnergy(world);
    const until = 10 * orbitalPeriod(a, mu);
    integrator.step(until);
    expect(world.t).toBe(until);
    expect(Math.abs((newtonianEnergy(world) - e0) / e0)).toBeLessThan(1e-12);
    expect(Math.abs(phaseError(world, mu, 0))).toBeLessThan(1e-8);
    // "Chooses its own step": a few hundred per orbit at this eccentricity, none thrown away.
    expect(integrator.steps / 10).toBeLessThan(400);
    expect(integrator.rejected).toBeLessThan(integrator.steps / 20);
  });

  it('takes about the paper\'s number of steps round a circle', () => {
    // Rein and Spiegel 2015, equation 24: dt / T = epsilon_b^(1/7) / 1.86, which for the default
    // 1e-9 is 1 / 36.
    const world = pairWorld({ mass: 1 }, { mass: 1e-3 }, stateFromElements(planar(1, 0), 1.001));
    const integrator = createIntegrator(world, [newton()]);
    integrator.step(20 * orbitalPeriod(1, 1.001));
    expect(integrator.steps / 20).toBeGreaterThan(25);
    expect(integrator.steps / 20).toBeLessThan(50);
  });

  it('gives the state between steps from the step\'s own polynomial', () => {
    const mu = 1.5;
    const start = stateFromElements(planar(0.75, 0.5, 1), mu);
    const world = pairWorld({ mass: 1 }, { mass: 0.5 }, start);
    const integrator = createIntegrator(world, [newton()]);
    const pos = new Float64Array(6);
    const vel = new Float64Array(6);
    integrator.step(3);
    for (const f of [0, 0.13, 0.5, 0.82, 1]) {
      const t = integrator.lastT + f * integrator.lastDt;
      integrator.denseState(t, pos, vel);
      const exact = propagateKepler(start.pos, start.vel, mu, t);
      for (let c = 0; c < 3; c++) {
        expect(pos[3 + c]! - pos[c]!).toBeCloseTo(exact.pos[c]!, 11);
        expect(vel[3 + c]! - vel[c]!).toBeCloseTo(exact.vel[c]!, 11);
      }
    }
    // Outside the step the time is clamped to it: no extrapolation.
    integrator.denseState(world.t + 100, pos, vel);
    expect(pos[3]!).toBeCloseTo(world.pos[3]!, 14);
  });

  it('lands on the target time however the interval is cut up', () => {
    const mu = 1.2;
    const make = (): World => pairWorld({ mass: 1 }, { mass: 0.2 }, stateFromElements(planar(0.84, 0.4), mu));
    const whole = make();
    const sliced = make();
    const period = orbitalPeriod(1, mu);
    const a = createIntegrator(whole, [newton()]);
    const b = createIntegrator(sliced, [newton()]);
    a.step(2 * period);
    // As the worker calls it: a small advance per animation frame.
    const frames = 1000;
    for (let k = 1; k <= frames; k++) b.step((2 * period * k) / frames);
    expect(sliced.t).toBe(2 * period);
    expect(whole.t).toBe(2 * period);
    for (let i = 0; i < 6; i++) expect(sliced.pos[i]!).toBeCloseTo(whole.pos[i]!, 11);
    // A frame shorter than the natural step costs one step, not a collapse of the step size.
    expect(b.steps).toBeLessThanOrEqual(frames + a.steps);
    expect(b.nextDt).toBeGreaterThan(0.2 * a.nextDt);
    // Time does not run backwards.
    expect(b.step(period)).toBe(0);
  });
});

describe('IAS15 with other forces and state', () => {
  it('follows a velocity-dependent force: the damped oscillator', () => {
    // x'' = -x - 2 g x' has the solution exp(-g t) (cos(w t) + (g / w) sin(w t)), w^2 = 1 - g^2,
    // for x(0) = 1, x'(0) = 0.
    const g = 0.1;
    const w = Math.sqrt(1 - g * g);
    const world = makeWorld([{ mass: 0, pos: [1, 0, 0], vel: [0, 0, 0] }]);
    const force: Force = { accel: (wd, out) => { out[0]! += -wd.pos[0]! - 2 * g * wd.vel[0]!; } };
    const integrator = createIntegrator(world, [force]);
    const t = 25;
    integrator.step(t);
    const decay = Math.exp(-g * t);
    expect(world.pos[0]!).toBeCloseTo(decay * (Math.cos(w * t) + (g / w) * Math.sin(w * t)), 13);
    expect(world.vel[0]!).toBeCloseTo((-decay * Math.sin(w * t)) / w, 13);
  });

  it('carries extra first-order state with the same substeps', () => {
    // The rate is the radial velocity of the orbit, so the extra state must come out equal to
    // the change of the separation: an integral whose answer is known without integrating.
    const mu = 1.4;
    const world = pairWorld({ mass: 1 }, { mass: 0.4 }, stateFromElements(planar(0.64, 0.6, 0.3), mu));
    const det = createDetectors(world);
    const state = new Float64Array(1);
    const integrator = createIntegrator(world, [newton()], {
      extra: { state, size: () => 1, rate: (wd, out) => { out[0] = det.approachRate(wd, wd.pos, wd.vel, 1, 0); } },
    });
    const r0 = separation(world, 1, 0);
    integrator.step(7.3);
    expect(state[0]!).toBeCloseTo(separation(world, 1, 0) - r0, 12);
  });

  it('resolves a close encounter without help', () => {
    // Plan T07, Checks: "a hyperbolic flyby at 1e-6 of the initial separation is resolved
    // without manual step control and energy holds to 1e-10". Two equal masses start one unit
    // apart on a hyperbola whose closest approach is 1e-6; the exact closest approach is the
    // periapsis distance of the hyperbola, p / (1 + e).
    const q = 1e-6;
    const mu = 2;
    const vInf = 2;
    const e = 1 + (q * vInf * vInf) / mu;
    const p = q * (1 + e);
    const inbound = -Math.acos((p - 1) / e);
    const world = pairWorld({ mass: 1 }, { mass: 1 }, stateFromElements({ p, e, inc: 0.3, node: 1, argp: 2, nu: inbound }, mu));
    const det = createDetectors(world);
    const e0 = newtonianEnergy(world);
    let closest = NaN;
    let before = det.approachRate(world, world.pos, world.vel, 1, 0);
    const pos = new Float64Array(6);
    const vel = new Float64Array(6);
    const integrator = createIntegrator(world, [newton()], {
      onStep: () => {
        const now = det.approachRate(world, world.pos, world.vel, 1, 0);
        if (before < 0 && now >= 0) {
          integrator.denseState(det.locate(integrator, det.approachRate, 1, 0), pos, vel);
          closest = Math.hypot(pos[3]! - pos[0]!, pos[4]! - pos[1]!, pos[5]! - pos[2]!);
        }
        before = now;
      },
    });
    integrator.step(1);
    // It went in, came out and is leaving.
    expect(separation(world, 1, 0)).toBeGreaterThan(1);
    expect(closest / q).toBeCloseTo(1, 8);
    expect(Math.abs((newtonianEnergy(world) - e0) / e0)).toBeLessThan(1e-10);
    expect(integrator.steps).toBeLessThan(2000);
    // The two bodies' speeds reach 1,000 each at closest approach; the centre of mass must not have moved.
    expect(Math.hypot(world.pos[0]! + world.pos[3]!, world.pos[1]! + world.pos[4]!, world.pos[2]! + world.pos[5]!)).toBeLessThan(1e-12);
  });

  it('notices a change made to the world from outside', () => {
    const mu = 1.1;
    const world = pairWorld({ mass: 1 }, { mass: 0.1 }, stateFromElements(planar(1, 0.2), mu));
    const integrator = createIntegrator(world, [newton()]);
    integrator.step(2);
    // A kick, as an edit or a collision would give.
    world.vel[4]! += 0.05;
    const copy = makeWorld([
      { mass: 1, pos: [world.pos[0]!, world.pos[1]!, world.pos[2]!], vel: [world.vel[0]!, world.vel[1]!, world.vel[2]!] },
      { mass: 0.1, pos: [world.pos[3]!, world.pos[4]!, world.pos[5]!], vel: [world.vel[3]!, world.vel[4]!, world.vel[5]!] },
    ]);
    copy.t = world.t;
    const fresh = createIntegrator(copy, [newton()]);
    integrator.step(9);
    fresh.step(9);
    for (let i = 0; i < 6; i++) expect(world.pos[i]!).toBeCloseTo(copy.pos[i]!, 12);
  });

  it('stops when its time budget is spent, if it was given a clock', () => {
    const world = pairWorld({ mass: 1 }, { mass: 0.1 }, stateFromElements(planar(1, 0), 1.1));
    let clock = 0;
    // A clock that advances one millisecond every time it is read.
    const integrator = createIntegrator(world, [newton()], { now: () => clock++ });
    const taken = integrator.step(1e6, 5);
    expect(taken).toBeGreaterThan(0);
    expect(taken).toBeLessThanOrEqual(5);
    expect(world.t).toBeLessThan(1e6);
    // Without a clock the budget cannot be kept and is ignored.
    const other = pairWorld({ mass: 1 }, { mass: 0.1 }, stateFromElements(planar(1, 0), 1.1));
    createIntegrator(other, [newton()]).step(50, 0);
    expect(other.t).toBe(50);
  });

  it('moves free bodies in straight lines and an empty world not at all', () => {
    const world = makeWorld([{ mass: 0, pos: [1, 2, 3], vel: [0.5, -0.25, 0] }]);
    const integrator = createIntegrator(world, [newton()]);
    integrator.step(8);
    expect(Array.from(world.pos.slice(0, 3))).toEqual([5, 0, 3]);
    expect(integrator.steps).toBeLessThan(5);
    const empty = makeWorld([]);
    createIntegrator(empty, [newton()]).step(3);
    expect(empty.t).toBe(3);
  });

  it('lets no NaN into the world when a force returns one', () => {
    const world = pairWorld({ mass: 1 }, { mass: 0.1 }, stateFromElements(planar(1, 0), 1.1));
    const before = Array.from(world.pos);
    const broken: Force = { accel: (_w, out) => { out[0] = NaN; } };
    const integrator = createIntegrator(world, [newton(), broken]);
    integrator.step(10);
    expect(integrator.stalled).toBe(true);
    expect(Array.from(world.pos)).toEqual(before);
    expect(world.t).toBe(0);
  });
});

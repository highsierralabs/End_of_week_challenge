// The step-size control where positions run out of digits: bodies close to each other and far
// from the origin (Rev 2 of plan T07; the case was found by plan T08, whose scene this is).
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/contracts/math';
import { type World } from '../../../src/contracts/sim';
import { createIntegrator, newton, standardForces } from '../../../src/physics/nbody';
import { orbitalPeriod, stateFromElements } from '../../../src/physics/orbits';
import { makeWorld, newtonianEnergy, pairWorld, separation, type TestBody } from './world';

/**
 * Plan T08's scene `closePassFarOut` (tests/sim/core/core.test.ts): sixty-four stars in a loose
 * ball 2e9 across, almost at rest. At t = 1.15348e11 two of them (30 and 33) pass 3,800 apart,
 * 4.85e8 from the origin, where a position has nine digits left after the decimal point's worth
 * of separation is taken off.
 */
function looseBall(shift: readonly [number, number, number]): World {
  const rng = createRng(7);
  const bodies: TestBody[] = [];
  for (let i = 0; i < 64; i++) {
    const x = (rng.next() - 0.5) * 2e9;
    const y = (rng.next() - 0.5) * 2e9;
    const z = (rng.next() - 0.5) * 2e9;
    const vel = [(rng.next() - 0.5) * 2e-5, (rng.next() - 0.5) * 2e-5, (rng.next() - 0.5) * 2e-5] as const;
    bodies.push({ kind: 'star', mass: 0.5 + rng.next(), pos: [x - shift[0], y - shift[1], z - shift[2]], vel, radius: 400 });
  }
  return makeWorld(bodies);
}

interface Run { steps: number; rejected: number; shortest: number; closest: number; where: [number, number, number]; noiseSeen: boolean; reached: number }

function run(world: World, until: number): Run {
  const out: Run = { steps: 0, rejected: 0, shortest: Infinity, closest: Infinity, where: [0, 0, 0], noiseSeen: false, reached: 0 };
  const integrator = createIntegrator(world, standardForces(), {
    onStep: (dt) => {
      out.shortest = Math.min(out.shortest, dt);
      out.noiseSeen = out.noiseSeen || integrator.noiseLimited;
      const d = separation(world, 30, 33);
      if (d < out.closest) {
        out.closest = d;
        out.where = [world.pos[90]!, world.pos[91]!, world.pos[92]!];
      }
      // A guard for the test itself: the first version never came back from this call.
      return integrator.steps > 50_000;
    },
  });
  integrator.step(until);
  out.steps = integrator.steps;
  out.rejected = integrator.rejected;
  out.reached = world.t;
  return out;
}

describe('a close pass far from the origin', () => {
  it('is stepped through as it would be at the origin', () => {
    // First version: the step fell without limit from t = 1.1534e11 and `step` never returned.
    // Measured now: 570 steps to 1.2e11 against 560 with the pair moved to the origin, the
    // shortest step 3,300 against 6,000.
    const until = 1.2e11;
    const far = run(looseBall([0, 0, 0]), until);
    expect(far.reached).toBe(until);
    expect(Math.hypot(...far.where)).toBeGreaterThan(4e8);
    expect(far.closest).toBeGreaterThan(3000);
    expect(far.closest).toBeLessThan(5000);
    // The same stars with the place of the encounter moved to the origin.
    const near = run(looseBall(far.where), until);
    expect(near.reached).toBe(until);
    expect(near.noiseSeen).toBe(false);
    expect(near.closest / far.closest).toBeCloseTo(1, 2);
    // Far from the origin the noise was met, said, and stepped through at a similar pace.
    expect(far.noiseSeen).toBe(true);
    expect(far.steps).toBeLessThan(3 * near.steps);
    expect(far.shortest).toBeGreaterThan(near.shortest / 10);
  });

  it('is not seen where there is none: an eccentric orbit at the origin', () => {
    const mu = 1.3;
    const world = pairWorld({ mass: 1 }, { mass: 0.3 }, stateFromElements({ p: 0.19, e: 0.9, inc: 0, node: 0, argp: 0, nu: 0 }, mu));
    const e0 = newtonianEnergy(world);
    let noise = 0;
    const integrator = createIntegrator(world, [newton()], { onStep: () => { if (integrator.noiseLimited) noise++; } });
    integrator.step(20 * orbitalPeriod(1, mu));
    expect(noise).toBe(0);
    // The deliberate probes for noise cost a few rejected steps in a hundred, no more.
    expect(integrator.rejected).toBeLessThan(integrator.steps / 20);
    expect(Math.abs(newtonianEnergy(world) / e0 - 1)).toBeLessThan(1e-12);
  });

  it('lets two bodies released from rest far from the origin fall together correctly', () => {
    // No body "moves" at first, and the separation has only seven digits: the fall must still
    // follow the free-fall law. Two unit masses 1e3 apart, 1e12 from the origin.
    const d = 1e3;
    const world = makeWorld([
      { mass: 1, pos: [1e12, 0, 0], vel: [0, 0, 0] },
      { mass: 1, pos: [1e12 + d, 0, 0], vel: [0, 0, 0] },
    ]);
    // Radial Kepler fall from rest at d under total mass M = 2: the time to reach r is
    // sqrt(d^3 / (2 M)) (acos(sqrt(r / d)) + sqrt((r / d)(1 - r / d))). To r = d / 2:
    const t = Math.sqrt((d * d * d) / 4) * (Math.PI / 4 + 0.5);
    const integrator = createIntegrator(world, [newton()]);
    integrator.step(t);
    expect(world.t).toBe(t);
    expect(separation(world, 1, 0) / (d / 2)).toBeCloseTo(1, 5);
    expect(integrator.steps).toBeLessThan(2000);
  });
});

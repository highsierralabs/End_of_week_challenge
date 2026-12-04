// The event detectors: a horizon crossing, an overlap, a closest approach, an escape, and the
// search that finds when inside a step each happened (plan T07, Approach, "Events").
import { describe, expect, it } from 'vitest';
import { createDetectors, createIntegrator, newton, standardForces } from '../../../src/physics/nbody';
import { stateFromElements } from '../../../src/physics/orbits';
import { makeWorld, pairWorld, separation } from './world';

describe('horizon crossing', () => {
  it('is seen for a body dropped into a hole, and timed to where the radius is the horizon\'s', () => {
    // A hole of spin 0.6 along a tilted axis: its horizon is at M + sqrt(M^2 - a^2) = 1.8 M
    // (Bardeen, Press and Teukolsky 1972, equation 2.6, in T02's radii).
    const world = makeWorld([
      { kind: 'blackhole', mass: 2, pos: [10, 0, 0], vel: [0, 0, 0], chi: [0, 0.36, 0.48] },
      // On the spin axis, 16 from the hole: it stays on the axis as it falls.
      { kind: 'probe', mass: 0, pos: [10, 9.6, 12.8], vel: [0, 0, 0] },
      { kind: 'star', mass: 1e-4, pos: [10, 4000, 0], vel: [0.02, 0, 0], radius: 1 },
    ]);
    const det = createDetectors(world);
    const hit = new Int32Array(2);
    expect(det.horizonCrossing(hit)).toBe(false);
    let when = NaN;
    const integrator = createIntegrator(world, standardForces(), {
      onStep: () => {
        if (!det.horizonCrossing(hit)) return false;
        when = det.locate(integrator, det.horizonDepth, hit[0]!, hit[1]!);
        return true;
      },
    });
    integrator.step(1e4);
    expect(Array.from(hit)).toEqual([1, 0]);
    expect(when).toBeGreaterThan(integrator.lastT);
    expect(when).toBeLessThanOrEqual(world.t);
    // At that moment the body is on the horizon: depth zero.
    const pos = new Float64Array(9);
    const vel = new Float64Array(9);
    integrator.denseState(when, pos, vel);
    expect(Math.abs(det.horizonDepth(world, pos, vel, 1, 0))).toBeLessThan(1e-9);
    // On the spin axis the Kerr-Schild radius is the distance: 1.8 M = 3.6 for M = 2.
    expect(Math.hypot(pos[3]! - pos[0]!, pos[4]! - pos[1]!, pos[5]! - pos[2]!)).toBeCloseTo(3.6, 2);
    // And no NaN has got into the world on the way in.
    expect(Array.from(world.pos).every(Number.isFinite)).toBe(true);
  });

  it('counts only the lighter of two holes as inside the other', () => {
    const world = makeWorld([
      { kind: 'blackhole', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] },
      { kind: 'blackhole', mass: 10, pos: [1.5, 0, 0], vel: [0, 0, 0] },
    ]);
    const hit = new Int32Array(2);
    expect(createDetectors(world).horizonCrossing(hit)).toBe(true);
    expect(Array.from(hit)).toEqual([0, 1]);
  });
});

describe('overlap', () => {
  it('reports two ordinary bodies that touch, heavier first, and never a hole', () => {
    const world = makeWorld([
      { kind: 'blackhole', mass: 5, pos: [0, 0, 0], vel: [0, 0, 0], radius: 100 },
      { kind: 'planet', mass: 1e-3, pos: [50, 0, 0], vel: [0, 0, 0], radius: 2 },
      { kind: 'star', mass: 1, pos: [59, 0, 0], vel: [0, 0, 0], radius: 8 },
    ]);
    const det = createDetectors(world);
    const hit = new Int32Array(2);
    expect(det.overlap(hit)).toBe(true);
    expect(Array.from(hit)).toEqual([2, 1]);
    world.pos[6] = 61;
    expect(det.overlap(hit)).toBe(false);
  });

  it('is caught and timed even when two bodies pass through each other within one step', () => {
    // Two bodies too light to pull on each other: nothing tells the integrator that an
    // encounter is happening, so it crosses the whole of it in one long step, and at the end
    // of that step they are apart again. (Bodies that do pull on each other shorten the steps
    // by themselves as they close in.)
    const world = makeWorld([
      { kind: 'cloud', mass: 0, pos: [0, 0, 0], vel: [0, 0, 0], radius: 3 },
      { kind: 'cloud', mass: 0, pos: [100, 1, 0], vel: [-1e-3, 0, 0], radius: 2 },
    ]);
    const det = createDetectors(world);
    const hit = new Int32Array(2);
    let closestAt = NaN;
    let touchedAt = NaN;
    const integrator = createIntegrator(world, [newton()], {
      onStep: () => {
        if (!det.overlapDuring(integrator, hit)) return false;
        closestAt = det.locate(integrator, det.approachRate, hit[0]!, hit[1]!);
        touchedAt = det.locate(integrator, det.gap, hit[0]!, hit[1]!, integrator.lastT, closestAt);
        return true;
      },
    });
    integrator.step(1e6);
    expect(Array.from(hit)).toEqual([0, 1]);
    // At the end of the step that caught them they do not overlap: only the look inside saw it.
    expect(det.overlap(hit)).toBe(false);
    // Straight lines: closest when the x offset is zero, touching when it is sqrt(5^2 - 1^2).
    expect(closestAt / 1e5).toBeCloseTo(1, 6);
    expect(touchedAt / ((100 - Math.sqrt(24)) / 1e-3)).toBeCloseTo(1, 6);
  });
});

describe('closest approach and escape', () => {
  it('finds the closest approach of a flyby and tells leaving from arriving', () => {
    // A hyperbola with eccentricity 1.5 and closest approach 2, started far out on the way in.
    const mu = 1;
    const e = 1.5;
    const q = 2;
    const world = pairWorld({ kind: 'star', mass: 1 }, { kind: 'planet', mass: 0 }, stateFromElements({ p: q * (1 + e), e, inc: 0.4, node: 0.5, argp: 0.6, nu: -2.2 }, mu));
    const det = createDetectors(world);
    // Arriving: unbound but moving inward, so not "escaping".
    expect(det.escaping(1, 5)).toBe(false);
    let closest = NaN;
    let before = det.approachRate(world, world.pos, world.vel, 1, 0);
    const pos = new Float64Array(6);
    const vel = new Float64Array(6);
    const integrator = createIntegrator(world, [newton()], {
      onStep: () => {
        const rate = det.approachRate(world, world.pos, world.vel, 1, 0);
        if (before < 0 && rate >= 0) {
          integrator.denseState(det.locate(integrator, det.approachRate, 1, 0), pos, vel);
          closest = Math.hypot(pos[3]! - pos[0]!, pos[4]! - pos[1]!, pos[5]! - pos[2]!);
        }
        before = rate;
      },
    });
    integrator.step(400);
    expect(closest).toBeCloseTo(q, 10);
    expect(separation(world, 1, 0)).toBeGreaterThan(50);
    expect(det.escaping(1, 5)).toBe(true);
    // Not yet beyond a larger radius.
    expect(det.escaping(1, 1e6)).toBe(false);
    // No sign change in the last step: nothing to locate.
    expect(det.locate(integrator, det.approachRate, 1, 0)).toBeNaN();
  });

  it('does not call a bound body escaping, however far out it is', () => {
    const world = pairWorld({ kind: 'star', mass: 1 }, { kind: 'planet', mass: 1e-3 }, stateFromElements({ p: 19, e: 0.9, inc: 0, node: 0, argp: 0, nu: 2 }, 1.001));
    const det = createDetectors(world);
    expect(separation(world, 1, 0)).toBeGreaterThan(20);
    expect(det.escaping(1, 5)).toBe(false);
    // A body alone has nothing to escape from.
    expect(createDetectors(makeWorld([{ mass: 1, pos: [0, 0, 0], vel: [1, 0, 0] }])).escaping(0, 0)).toBe(false);
  });
});

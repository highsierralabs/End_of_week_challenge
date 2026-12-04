// What the core does when bodies meet or leave: capture by a hole, collision of ordinary bodies,
// two holes touching, escape (plan T08's checks; architecture.md section 5.5).
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { SPIN_MAX } from '../../../src/contracts/physics';
import { OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, indexOfBody, numOf, vecOf, type SimEvent, type World } from '../../../src/contracts/sim';
import { kerrHole } from '../../../src/physics/kerr/field';
import { momentumFromVelocity } from '../../../src/physics/kerr/geodesic';
import { collide, combineHoles, feed, swallow } from '../../../src/sim/core/absorb';
import { ESCAPE_EXTENTS } from '../../../src/sim/core/core';
import { createWorld } from '../../../src/sim/core/world';
import { coreWith, hole, planet, probe, run, runGathering, sceneOf, star } from './scenes';

const M = 10;
const LIGHT = 1e-5;

/**
 * A body falling towards a hole of mass `M` at the origin from 500 M, with the speed of a fall
 * from rest far away (v^2 = 2M/r) and angular momentum `l` M per unit mass about the z axis.
 */
function infall(l: number): { pos: Vec3; vel: Vec3 } {
  const r = 500 * M;
  const vt = (l * M) / r;
  const vr = -Math.sqrt((2 * M) / r - vt * vt);
  return { pos: [r, 0, 0], vel: [vr, vt, 0] };
}

/** Energy and angular momentum per unit mass of that fall, by plan T02's constants of motion (spin along +z). */
function constants(pos: Vec3, vel: Vec3, chi: number): { energy: number; l: Vec3 } {
  const p = momentumFromVelocity(pos, vel, kerrHole(M, chi));
  return {
    energy: -p[0],
    l: [pos[1] * p[3] - pos[2] * p[2], pos[2] * p[1] - pos[0] * p[3], pos[0] * p[2] - pos[1] * p[1]],
  };
}

describe('capture by a black hole', () => {
  it('removes a light body aimed at the hole, and the hole gains its energy and angular momentum', () => {
    // A body falling from rest far away is captured by a hole without spin when its angular
    // momentum is below 4M per unit mass (the marginally bound orbit: Bardeen, Press and
    // Teukolsky 1972, ApJ 178, 347, eq 2.19 with a = 0 gives r_mb = 4M, where L = 4M).
    const { pos, vel } = infall(3);
    const core = coreWith(sceneOf([hole('h', M), planet('rock', LIGHT, pos, vel)]));
    const revBefore = core.snapshot().rev;
    const expected = constants(pos, vel, 0);
    expect(expected.energy).toBeCloseTo(1, 3);
    // The conserved angular momentum is u^t times r x v: within half a percent of 3M this far out.
    expect(expected.l[2] / (3 * M)).toBeCloseTo(1, 2);

    const { last, events } = runGathering(core, 8000 * M);
    expect(events.map((e) => e.type)).toEqual(['capture']);
    const capture = events[0] as Extract<SimEvent, { type: 'capture' }>;
    expect(capture.bodyId).toBe('rock');
    expect(capture.holeId).toBe('h');
    expect(capture.t).toBeGreaterThan(0);
    expect(last.n).toBe(1);
    expect(last.meta.map((m) => m.id)).toEqual(['h']);
    expect(last.rev).toBeGreaterThan(revBefore);

    // dM = E dm and dJ = L dm, with E and L the constants of the geodesic it fell along.
    const gained = numOf(last, 0, OFF_MASS) - M;
    console.log(`capture: mass gained / m = ${(gained / LIGHT).toFixed(9)} (E = ${expected.energy.toFixed(9)}), spin ${vecOf(last, 0, OFF_CHI)[2].toExponential(6)}`);
    expect(gained / LIGHT).toBeCloseTo(expected.energy, 5);
    expect(Math.abs(capture.mass - gained)).toBeLessThan(1e-14);
    const massNow = numOf(last, 0, OFF_MASS);
    const chi = vecOf(last, 0, OFF_CHI);
    expect(chi[2] * massNow * massNow).toBeCloseTo(LIGHT * expected.l[2], 9);
    expect((chi[2] * massNow * massNow) / (LIGHT * expected.l[2])).toBeCloseTo(1, 5);
    expect(Math.abs(chi[0])).toBeLessThan(1e-15);
    expect(Math.abs(chi[1])).toBeLessThan(1e-15);
    for (const x of last.state) expect(Number.isFinite(x)).toBe(true);
  });

  it('lets a body with more angular momentum than 4M swing past', () => {
    const { pos, vel } = infall(5);
    const core = coreWith(sceneOf([hole('h', M), planet('rock', LIGHT, pos, vel)]));
    const { last, events } = runGathering(core, 12000 * M);
    expect(events.filter((e) => e.type === 'capture')).toEqual([]);
    expect(last.n).toBe(2);
    expect(numOf(last, 0, OFF_MASS)).toBe(M);
  });

  it('adds what falls in along the spin to the spin, and what falls in against it takes spin away', () => {
    for (const sense of [1, -1] as const) {
      const { pos, vel } = infall(1.5 * sense);
      const core = coreWith(sceneOf([hole('h', M, [0, 0, 0], [0, 0, 0], [0, 0, 0.5]), planet('rock', LIGHT, pos, vel)]));
      const expected = constants(pos, vel, 0.5);
      const { last, events } = runGathering(core, 8000 * M);
      expect(events.map((e) => e.type)).toEqual(['capture']);
      const massNow = numOf(last, 0, OFF_MASS);
      const jz = vecOf(last, 0, OFF_CHI)[2] * massNow * massNow;
      // The axial angular momentum is conserved exactly along a Kerr geodesic.
      expect((jz - 0.5 * M * M) / (LIGHT * expected.l[2])).toBeCloseTo(1, 5);
      expect(Math.sign(jz - 0.5 * M * M)).toBe(sense);
    }
  });

  it('swallows a probe without the hole changing', () => {
    const { pos, vel } = infall(2);
    const core = coreWith(sceneOf([hole('h', M), probe('p', pos, vel)]));
    const { last, events } = runGathering(core, 8000 * M);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'capture', bodyId: 'p', holeId: 'h', mass: 0 });
    expect(numOf(last, 0, OFF_MASS)).toBe(M);
    expect(vecOf(last, 0, OFF_CHI)).toEqual([0, 0, 0]);
    expect(vecOf(last, 0, OFF_POS)).toEqual([0, 0, 0]);
  });

  it('conserves mass and momentum when a hole swallows a star of comparable mass', () => {
    // Too heavy for the geodesic law, and bound: it counts as swallowed at the innermost stable
    // orbit of the pair, 6 total masses (Bardeen, Press and Teukolsky 1972, eq 2.21 with a = 0).
    const core = coreWith(sceneOf([hole('h', M, [0, 0, 0], [0, 0, 0]), star('s', 1, [3000, 40, 0], [-0.02, 0, 0], 5)]));
    const before = core.snapshot();
    let closest = Infinity;
    for (let t = 1e3; t < 1.2e5 && core.world.count === 2; t += 1e3) {
      run(core, t);
      if (core.world.count === 2) closest = Math.min(closest, Math.hypot(core.world.pos[3]! - core.world.pos[0]!, core.world.pos[4]! - core.world.pos[1]!));
    }
    expect(closest).toBeGreaterThan(6 * (M + 1));
    const { last, events } = runGathering(core, 4e5, 20);
    expect(events.map((e) => e.type)).toEqual([]);
    expect(core.world.count).toBe(1);
    expect(last.n).toBe(1);
    expect(numOf(last, 0, OFF_MASS)).toBe(M + 1);
    for (let c = 0; c < 3; c++) expect(last.diag.momentum[c]).toBeCloseTo(before.diag.momentum[c]!, 10);
    const chi = vecOf(last, 0, OFF_CHI);
    expect(Math.hypot(...chi)).toBeLessThanOrEqual(SPIN_MAX);
    // It came in anticlockwise about -z (above the x axis, moving towards -x).
    expect(chi[2]).toBeGreaterThan(0);
  });
});

describe('the rules of absorb.ts, on a world by hand', () => {
  function worldOf(...bodies: Parameters<World['addBody']>[0][]): World {
    const w = createWorld();
    for (const b of bodies) w.addBody(b);
    return w;
  }

  it('gives a hole the Newtonian sums when the body is too heavy to be a test body', () => {
    const w = worldOf(hole('h', 10, [0, 0, 0], [0, 0, 0], [0, 0, 0.2]), star('s', 2, [15, 0, 0], [0, 0.3, 0.1]));
    expect(swallow(w, 0, 1)).toBe(2);
    expect(w.mass[0]).toBe(12);
    // Momentum 2 * (0, 0.3, 0.1) over mass 12; centre of mass at x = 30/12.
    expect(Array.from(w.vel.subarray(0, 3))).toEqual([0, 0.6 / 12, 0.2 / 12]);
    expect(w.pos[0]).toBe(30 / 12);
    // J = chi M^2 z + mu r x v, mu = 20/12, r x v = (0, -1.5, 4.5).
    const mu = 20 / 12;
    expect(w.chi[0]! * 144).toBeCloseTo(0, 14);
    expect(w.chi[1]! * 144).toBeCloseTo(mu * -1.5, 13);
    expect(w.chi[2]! * 144).toBeCloseTo(20 + mu * 4.5, 13);
  });

  it('combines two holes: masses, spins and orbital angular momentum add, capped at the spin limit', () => {
    const w = worldOf(hole('a', 30, [-10, 0, 0], [0, -0.1, 0], [0, 0, 0.5]), hole('b', 20, [15, 0, 0], [0, 0.15, 0], [0.3, 0, 0]));
    const info = combineHoles(w, 0, 1);
    expect(info).toMatchObject({ mass: 50, radiated: 0, kick: [0, 0, 0], modelled: false, outsideCalibration: false });
    expect(w.mass[0]).toBe(50);
    // The pair's momentum was zero and its centre of mass at the origin.
    expect(Math.hypot(w.vel[0]!, w.vel[1]!, w.vel[2]!)).toBeLessThan(1e-16);
    expect(Math.hypot(w.pos[0]!, w.pos[1]!, w.pos[2]!)).toBeLessThan(1e-14);
    // J = 0.5 * 900 z + 0.3 * 400 x + mu * 25 * 0.25 z, mu = 12.
    expect(w.chi[0]! * 2500).toBeCloseTo(120, 11);
    expect(w.chi[2]! * 2500).toBeCloseTo(450 + 12 * 6.25, 11);
    expect(info.chi).toEqual([w.chi[0], w.chi[1], w.chi[2]]);

    const fast = worldOf(hole('a', 10, [-5, 0, 0], [0, -0.45, 0]), hole('b', 10, [5, 0, 0], [0, 0.45, 0]));
    const capped = combineHoles(fast, 0, 1);
    // mu r x v = 5 * 10 * 0.9 = 45, over M^2 = 400, would be 0.1125; make it large instead.
    expect(Math.hypot(...capped.chi)).toBeCloseTo(45 / 400, 12);
    feed(fast, 0, 0, [0, 0, 1e6]);
    expect(Math.hypot(fast.chi[0]!, fast.chi[1]!, fast.chi[2]!)).toBeCloseTo(SPIN_MAX, 12);
  });

  it('sticks two ordinary bodies together with their volumes added', () => {
    const w = worldOf(planet('a', 3, [0, 0, 0], [0.01, 0, 0], 2), planet('b', 1, [4, 0, 0], [-0.03, 0.04, 0], 1));
    collide(w, 0, 1);
    expect(w.mass[0]).toBe(4);
    expect(w.pos[0]).toBe(1);
    expect(Array.from(w.vel.subarray(0, 3))).toEqual([0, 0.01, 0]);
    expect(w.radius[0]).toBeCloseTo(Math.cbrt(9), 14);
  });
});

describe('collisions of ordinary bodies', () => {
  it('merges two bodies that run into each other; the heavier keeps its identity', () => {
    const core = coreWith(sceneOf([
      planet('small', 1e-6, [-2000, 0, 0], [1e-3, 0, 0], 3),
      planet('big', 3e-6, [2000, 0.5, 0], [-1e-3, 0, 0], 5),
    ]));
    const before = core.snapshot();
    const { last, events } = runGathering(core, 4e6, 20);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'collision', survivorId: 'big', absorbedId: 'small' });
    expect(last.n).toBe(1);
    expect(last.meta[0]!.id).toBe('big');
    expect(last.rev).toBeGreaterThan(before.rev);
    expect(numOf(last, 0, OFF_MASS)).toBe(4e-6);
    expect(numOf(last, 0, OFF_RADIUS)).toBeCloseTo(Math.cbrt(27 + 125), 12);
    // Momentum (1e-6 - 3e-6) * 1e-3 over 4e-6.
    expect(vecOf(last, 0, OFF_VEL)[0]).toBeCloseTo(-0.5e-3, 12);
    for (let c = 0; c < 3; c++) expect(last.diag.momentum[c]).toBeCloseTo(before.diag.momentum[c]!, 20);
  });

  // Two pebbles far too light to shorten the step, and a distant star that sets it: the
  // integrator crosses the pebbles' whole encounter inside its first step.
  const pebbles = (miss: number) => sceneOf([
    star('far', 1, [0, 1e7, 0], [0, 0, 0], 1),
    planet('a', 1e-25, [-5e5, 0, 0], [1e-3, 0, 0], 1),
    planet('b', 2e-25, [5e5, miss, 0], [-1e-3, 0, 0], 1),
  ]);

  it('catches two light bodies that pass through each other inside one step', () => {
    const snap = run(coreWith(pebbles(0.3)), 1e9);
    expect(snap.diag.steps).toBeLessThanOrEqual(4);
    expect(snap.events.map((e) => e.type)).toEqual(['collision']);
    expect(snap.events[0]).toMatchObject({ survivorId: 'b', absorbedId: 'a' });
    expect(snap.n).toBe(2);
  });

  it('leaves alone two that pass at more than the sum of their radii', () => {
    const snap = run(coreWith(pebbles(2.5)), 1e9);
    expect(snap.diag.steps).toBeLessThanOrEqual(4);
    expect(snap.events).toEqual([]);
    expect(snap.n).toBe(3);
  });

  it('lets a star absorb a probe that flies into it', () => {
    const core = coreWith(sceneOf([star('s', 1, [0, 0, 0], [0, 0, 0], 471), probe('p', [3e4, 0, 0], [-0.01, 0, 0])]));
    const { last, events } = runGathering(core, 5e6, 20);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'collision', survivorId: 's', absorbedId: 'p' });
    expect(last.n).toBe(1);
    expect(numOf(last, 0, OFF_MASS)).toBe(1);
  });
});

describe('two holes touching, with no merger model', () => {
  it('combines them into the heavier one and says the model was not used', () => {
    const core = coreWith(sceneOf([
      hole('a', 30, [-300, 0, 0], [0, -0.004, 0], [0, 0, 0.3]),
      hole('b', 20, [450, 0, 0], [0, 0.006, 0]),
    ]));
    const before = core.snapshot();
    // They fall together from rest, bound: combined at 6 total masses, where a circular orbit of
    // the pair would stop being stable.
    const { last, events } = runGathering(core, 2e6, 40);
    const remnants = events.filter((e) => e.type === 'remnant');
    expect(events.map((e) => e.type)).toEqual(['remnant']);
    const remnant = remnants[0] as Extract<SimEvent, { type: 'remnant' }>;
    expect(remnant.id).toBe('a');
    expect(remnant.from).toEqual(['a', 'b']);
    expect(remnant.info.modelled).toBe(false);
    expect(remnant.info.mass).toBe(50);
    expect(remnant.info.radiated).toBe(0);
    expect(remnant.info.kick).toEqual([0, 0, 0]);
    expect(last.n).toBe(1);
    expect(last.meta[0]).toMatchObject({ id: 'a', kind: 'blackhole' });
    expect(numOf(last, 0, OFF_MASS)).toBe(50);
    expect(vecOf(last, 0, OFF_CHI)).toEqual(remnant.info.chi);
    const spin = Math.hypot(...remnant.info.chi);
    expect(spin).toBeGreaterThan(0);
    expect(spin).toBeLessThanOrEqual(SPIN_MAX);
    // The pair started with no momentum; the laws of motion and the rule both keep it so.
    expect(Math.hypot(...last.diag.momentum)).toBeLessThan(1e-9);
    expect(last.rev).toBeGreaterThan(before.rev);
  });
});

describe('leaving', () => {
  it('reports a placed body that leaves for good, once, and keeps it', () => {
    // Escape speed from a solar mass at 1e6 is sqrt(2e-6) = 1.4e-3; this one has 4e-3.
    const core = coreWith(sceneOf([star('s', 1, [0, 0, 0]), planet('p', 1e-6, [1e6, 0, 0], [4e-3, 1e-3, 0])]));
    const { last, events } = runGathering(core, 5e10, 30);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'escape', bodyId: 'p' });
    expect(last.n).toBe(2);
    const i = indexOfBody(last, 'p');
    expect(Math.hypot(...vecOf(last, i, OFF_POS))).toBeGreaterThan(ESCAPE_EXTENTS * 1e6);
  });

  it('does not report a body on a wide bound orbit', () => {
    // Circular speed at 1e6 is 1e-3; apoapsis far out but bound.
    const core = coreWith(sceneOf([star('s', 1, [0, 0, 0]), planet('p', 1e-6, [1e6, 0, 0], [0, 1.39e-3, 0])]));
    const { last, events } = runGathering(core, 2e12, 30);
    expect(events).toEqual([]);
    expect(last.n).toBe(2);
  });
});

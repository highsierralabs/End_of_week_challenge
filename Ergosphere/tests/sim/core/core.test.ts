// The simulation core as a plain class in Node: time, determinism, the budget, edits, export
// and the snapshot's layout (plan T08's checks).
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/contracts/math';
import { MAX_MASSIVE_BODIES, MAX_PROBES, SPIN_MAX } from '../../../src/contracts/physics';
import { validateScene, type Body, type Scene } from '../../../src/contracts/scene';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_TAU, holesOf, indexOfBody, numOf, vecOf, type SimEvent, type SimSnapshot } from '../../../src/contracts/sim';
import { SIM_TIME_S } from '../../../src/contracts/units';
import { EXTRA_DISABLED, SimCore } from '../../../src/sim/core/core';
import { TWO_BODY, coreWith, hole, planet, probe, run, sceneOf, star, tickingClock } from './scenes';

/** The largest difference between two state arrays, as a fraction of the largest number in them. */
function relativeDifference(a: Float64Array, b: Float64Array): number {
  expect(a.length).toBe(b.length);
  let worst = 0;
  let scale = 0;
  for (let i = 0; i < a.length; i++) {
    worst = Math.max(worst, Math.abs(a[i]! - b[i]!));
    scale = Math.max(scale, Math.abs(a[i]!));
  }
  return worst / scale;
}

/** A star with sixty-three small planets on circular orbits: an advance over many orbits takes many steps. */
function heavyScene(): Scene {
  const bodies: Body[] = [star('sun', 1, [0, 0, 0], [0, 0, 0], 471)];
  for (let i = 1; i < MAX_MASSIVE_BODIES; i++) {
    const r = 1e8 * (1 + 0.15 * i);
    const angle = 2.4 * i;
    const v = Math.sqrt(1 / r);
    bodies.push(planet(`p${i}`, 1e-9, [r * Math.cos(angle), r * Math.sin(angle), 0], [-v * Math.sin(angle), v * Math.cos(angle), 0], 4));
  }
  return sceneOf(bodies);
}

/**
 * Sixty-four stars in a loose ball, almost at rest. After about 1.15e11 time units two of them
 * pass within 7e4 of each other, 5e8 from the origin. Plan T07's first integrator shrank its
 * step without limit there (observed 2026-12-04); its Rev 2 gets through. The test holds either
 * way: an advance comes back. The give-up itself is tested in systems.test.ts.
 */
function closePassFarOut(): Scene {
  const rng = createRng(7);
  const bodies: Body[] = [];
  for (let i = 0; i < MAX_MASSIVE_BODIES; i++) {
    const pos = [(rng.next() - 0.5) * 2e9, (rng.next() - 0.5) * 2e9, (rng.next() - 0.5) * 2e9] as const;
    const vel = [(rng.next() - 0.5) * 2e-5, (rng.next() - 0.5) * 2e-5, (rng.next() - 0.5) * 2e-5] as const;
    bodies.push(star(`s${i}`, 0.5 + rng.next(), pos, vel, 400));
  }
  return sceneOf(bodies);
}

describe('SimCore: time', () => {
  it('reaches the same state in 1,000 uneven slices as in one long advance, to 1e-12', () => {
    const until = 2.5 * TWO_BODY.period;
    const whole = run(coreWith(TWO_BODY.scene), until);

    const sliced = coreWith(TWO_BODY.scene);
    const rng = createRng(3);
    const cuts = Array.from({ length: 999 }, () => rng.next() * until).sort((a, b) => a - b);
    let last: SimSnapshot | null = null;
    let before = 0;
    for (const t of [...cuts, until]) {
      last = run(sliced, t);
      expect(last.t).toBe(t);
      expect(last.t).toBeGreaterThanOrEqual(before);
      before = last.t;
    }
    expect(whole.t).toBe(until);
    const difference = relativeDifference(whole.state, last!.state);
    console.log(`1,000 slices against one advance over 2.5 orbits: relative difference ${difference.toExponential(2)}`);
    expect(difference).toBeLessThan(1e-12);
  });

  it('gives identical numbers for the same list of commands', () => {
    const commands = (core: SimCore): Float64Array => {
      core.handle({ type: 'load', scene: TWO_BODY.scene });
      run(core, 0.3 * TWO_BODY.period);
      core.handle({ type: 'editBody', id: 'world', patch: { mass: 2e-3 } });
      run(core, 0.7 * TWO_BODY.period);
      core.handle({ type: 'addBody', body: planet('moon', 1e-8, [1.6e8, 0, 0], [0, 1e-4, 1e-5]) });
      run(core, 1.1 * TWO_BODY.period);
      core.handle({ type: 'removeBody', id: 'moon' });
      return run(core, 1.4 * TWO_BODY.period).state;
    };
    const a = commands(new SimCore());
    const b = commands(new SimCore());
    expect(a.length).toBe(2 * BODY_STRIDE);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it('gives the same numbers with a clock as without one, when the budget is unlimited', () => {
    const plain = run(coreWith(TWO_BODY.scene), TWO_BODY.period);
    const clocked = run(coreWith(TWO_BODY.scene, { now: tickingClock(5) }), TWO_BODY.period);
    expect(Array.from(clocked.state)).toEqual(Array.from(plain.state));
    expect(clocked.limiter).toBe('none');
  });

  it('stops at the budget, says the processor is the limit, and keeps moving forward', () => {
    // The clock moves 0.4 ms each time it is read, so a budget of 1 ms is spent after a few steps
    // on any machine.
    const core = coreWith(heavyScene(), { now: tickingClock(0.4) });
    const until = 6 * 2 * Math.PI * 1e12;
    let t = 0;
    let limited = 0;
    let advances = 0;
    for (; advances < 2000; advances++) {
      const snap = core.handle({ type: 'advance', until, budgetMs: 1 }) as SimSnapshot;
      expect(snap.t).toBeGreaterThan(t);
      expect(snap.t).toBeLessThanOrEqual(until);
      if (snap.t < until) {
        expect(snap.limiter).toBe('cpu');
        expect(snap.diag.steps).toBeGreaterThanOrEqual(1);
        expect(snap.diag.steps).toBeLessThanOrEqual(3);
        limited++;
      }
      t = snap.t;
      if (snap.t === until) {
        expect(snap.limiter).toBe('none');
        break;
      }
    }
    console.log(`budget of 1 ms on 64 bodies: ${limited} advances were cut short before the target was reached`);
    expect(limited).toBeGreaterThan(5);
    expect(t).toBe(until);
  });

  it('takes one step even when the budget is zero or not a number', () => {
    const core = coreWith(heavyScene(), { now: tickingClock(0.4) });
    const a = core.handle({ type: 'advance', until: 1e15, budgetMs: 0 }) as SimSnapshot;
    expect(a.diag.steps).toBe(1);
    expect(a.t).toBeGreaterThan(0);
    const b = core.handle({ type: 'advance', until: 1e15, budgetMs: Number.NaN }) as SimSnapshot;
    expect(b.diag.steps).toBe(1);
    expect(b.t).toBeGreaterThan(a.t);
  });

  it('always comes back from an advance, even when the integrator can no longer move the clock', () => {
    const core = coreWith(closePassFarOut());
    const until = 1.2e11;
    const first = run(core, until);
    if (first.t < until) {
      // Stuck: said once, with the processor named as the limit, and not said again every frame.
      expect(first.limiter).toBe('cpu');
      expect(first.events.map((e) => e.type)).toEqual(['notice']);
      const second = run(core, until);
      expect(second.t).toBeGreaterThanOrEqual(first.t);
      expect(second.events).toEqual([]);
      // An edit is a way out: the report may be made again afterwards.
      core.handle({ type: 'editBody', id: 's0', patch: { mass: 1 } });
      expect(() => run(core, until)).not.toThrow();
    }
    console.log(`close pass far from the origin: reached t = ${first.t.toExponential(6)} of ${until.toExponential(2)}, limiter ${first.limiter}`);
    for (const x of first.state) expect(Number.isFinite(x)).toBe(true);
  });

  it('does not mistake very short pieces of time, late in a long run, for being stuck', () => {
    // At t = 1e13 the clock's smallest difference is about 0.002: these pieces are a few of them.
    const core = coreWith({ ...TWO_BODY.scene, t: 1e13 });
    let t = 1e13;
    for (let k = 0; k < 200; k++) {
      t += 0.01;
      const snap = run(core, t);
      expect(snap.t).toBe(t);
      expect(snap.limiter).toBe('none');
      expect(snap.events).toEqual([]);
    }
  });

  it('answers while paused, and reports the warp it reached in simulation seconds per wall second', () => {
    // The clock moves 10 ms per reading.
    const core = coreWith(TWO_BODY.scene, { now: tickingClock(10) });
    const paused = core.handle({ type: 'advance', until: 0, budgetMs: 8 }) as SimSnapshot;
    expect(paused.limiter).toBe('paused');
    expect(paused.warpAchieved).toBe(0);
    expect(paused.n).toBe(2);
    expect(paused.t).toBe(0);
    const backwards = core.handle({ type: 'advance', until: -5, budgetMs: 8 }) as SimSnapshot;
    expect(backwards.t).toBe(0);
    expect(backwards.limiter).toBe('paused');
    const notANumber = core.handle({ type: 'advance', until: Number.NaN, budgetMs: 8 }) as SimSnapshot;
    expect(notANumber.t).toBe(0);

    // With an unlimited budget the clock is read once per advance, at its end: 10 ms after the
    // previous answer. One sim time unit in 10 ms is 100 units per second.
    const moving = core.handle({ type: 'advance', until: 1, budgetMs: Infinity }) as SimSnapshot;
    expect(moving.t).toBe(1);
    expect(moving.limiter).toBe('none');
    expect(moving.warpAchieved).toBeCloseTo(100 * SIM_TIME_S, 15);
  });

  it('lets time pass in an empty world', () => {
    const core = new SimCore();
    const snap = run(core, 12.5);
    expect(snap.t).toBe(12.5);
    expect(snap.n).toBe(0);
    expect(snap.state.length).toBe(0);
    expect(snap.limiter).toBe('none');
  });

  it('starts from the time of the scene it loads', () => {
    const core = coreWith({ ...TWO_BODY.scene, t: 5e11 });
    expect(core.world.t).toBe(5e11);
    expect(run(core, 5e11 + 1e10).t).toBe(5e11 + 1e10);
  });
});

describe('SimCore: snapshots', () => {
  it('lays the state out by the contract\'s offsets', () => {
    const scene = sceneOf([
      hole('h', 10, [1, 2, 3], [0.01, 0.02, 0.03], [0, 0.3, 0.4]),
      star('s', 1, [1e6, 0, 0], [0, 1e-3, 0], 470),
      probe('p', [0, 2e6, 0], [1e-3, 0, 0], true),
    ]);
    const snap = coreWith(scene).snapshot();
    expect(snap.n).toBe(3);
    expect(snap.state.length).toBe(3 * BODY_STRIDE);
    expect(snap.meta.map((m) => m.id)).toEqual(['h', 's', 'p']);
    expect(vecOf(snap, 0, OFF_POS)).toEqual([1, 2, 3]);
    expect(vecOf(snap, 0, OFF_CHI)).toEqual([0, 0.3, 0.4]);
    expect(numOf(snap, 0, OFF_MASS)).toBe(10);
    expect(numOf(snap, 1, OFF_RADIUS)).toBe(470);
    expect(numOf(snap, 2, OFF_TAU)).toBe(0);
    expect(snap.meta[1]).toMatchObject({ kind: 'star', temperature: 5772, polytrope: 3, ghost: false, piloted: false });
    expect(snap.meta[2]).toMatchObject({ kind: 'probe', piloted: true });
    expect(holesOf(snap).map((h) => h.id)).toEqual(['h']);
    expect(snap.extras[EXTRA_DISABLED]).toEqual([]);
    for (const x of snap.state) expect(Number.isFinite(x)).toBe(true);
    expect(Number.isFinite(snap.diag.energy)).toBe(true);
  });

  it('bumps the revision when a body is added, removed or its meta changes, and not when it only moves', () => {
    const core = coreWith(TWO_BODY.scene);
    const first = core.snapshot();
    const moved = run(core, 1e10);
    expect(moved.rev).toBe(first.rev);
    // The same list object while the revision stands: the worker's shell sends it only once.
    expect(moved.meta).toBe(first.meta);

    core.handle({ type: 'editBody', id: 'world', patch: { pos: [2e8, 0, 0], mass: 2e-3 } });
    expect(core.snapshot().rev).toBe(first.rev);
    core.handle({ type: 'editBody', id: 'world', patch: { name: 'Earth' } });
    const renamed = core.snapshot();
    expect(renamed.rev).toBe(first.rev + 1);
    expect(renamed.meta[1]!.name).toBe('Earth');
    core.handle({ type: 'addBody', body: probe('p', [3e8, 0, 0]) });
    expect(core.snapshot().rev).toBe(first.rev + 2);
    core.handle({ type: 'removeBody', id: 'p' });
    expect(core.snapshot().rev).toBe(first.rev + 3);
  });

  it('hands each event over once', () => {
    const core = coreWith(TWO_BODY.scene);
    core.handle({ type: 'removeBody', id: 'nobody' });
    expect(core.snapshot().events.map((e) => e.type)).toEqual(['refused']);
    expect(core.snapshot().events).toEqual([]);
  });
});

describe('SimCore: edits', () => {
  it('applies edits between advances', () => {
    const core = coreWith(TWO_BODY.scene);
    run(core, 1e10);
    core.handle({ type: 'editBody', id: 'world', patch: { pos: [3e8, 1, 2], vel: [0, 0, 1e-5], mass: 5e-3, radius: 9 } });
    const snap = core.snapshot();
    const i = indexOfBody(snap, 'world');
    expect(vecOf(snap, i, OFF_POS)).toEqual([3e8, 1, 2]);
    expect(numOf(snap, i, OFF_MASS)).toBe(5e-3);
    expect(numOf(snap, i, OFF_RADIUS)).toBe(9);
    expect(snap.events).toEqual([]);
    // And the world goes on from the edited state.
    const later = run(core, 2e10);
    expect(vecOf(later, i, OFF_POS)[2]).toBeGreaterThan(2);
    expect(later.t).toBe(2e10);
  });

  it('changes a hole\'s mass and spin at once, and caps the spin', () => {
    const core = coreWith(sceneOf([hole('h', 10)]));
    core.handle({ type: 'editBody', id: 'h', patch: { mass: 25, chi: [0, 0, 5] } });
    const snap = core.snapshot();
    expect(numOf(snap, 0, OFF_MASS)).toBe(25);
    expect(Math.hypot(...vecOf(snap, 0, OFF_CHI))).toBeCloseTo(SPIN_MAX, 12);
    core.handle({ type: 'editBody', id: 'h', patch: { disk: { mdot: 0.2, outer: 40, displayKelvin: null } } });
    expect(core.snapshot().meta[0]!.disk).toEqual({ mdot: 0.2, outer: 40, displayKelvin: null });
  });

  it('changes the temperature, model and type of a star, and ignores the model and type on anything else', () => {
    const core = coreWith(TWO_BODY.scene);
    const rev = core.snapshot().rev;
    core.handle({ type: 'editBody', id: 'sun', patch: { temperature: 9700, polytrope: 1.5, type: 'A0V' } });
    let snap = core.snapshot();
    expect(snap.events).toEqual([]);
    expect(snap.meta[0]).toMatchObject({ temperature: 9700, polytrope: 1.5, type: 'A0V' });
    expect(snap.rev).toBe(rev + 1);
    const exported = core.handle({ type: 'exportScene' }) as Scene;
    expect(exported.bodies[0]).toMatchObject({ kind: 'star', teff: 9700, polytrope: 1.5, type: 'A0V' });
    expect(validateScene(exported).repairs).toEqual([]);

    // On a planet they change nothing and are not an error.
    core.handle({ type: 'editBody', id: 'world', patch: { polytrope: 1.5, type: 'A0V', temperature: 300 } });
    snap = core.snapshot();
    expect(snap.events).toEqual([]);
    expect(snap.meta[1]).toMatchObject({ kind: 'planet', temperature: null, polytrope: null, type: null });
    expect(snap.rev).toBe(rev + 1);

    // A model the build does not have is refused, not quietly replaced.
    core.handle({ type: 'editBody', id: 'sun', patch: { polytrope: 2 as never } });
    core.handle({ type: 'editBody', id: 'sun', patch: { type: 'x'.repeat(81) } });
    snap = core.snapshot();
    expect(snap.events.map((e) => e.type)).toEqual(['refused', 'refused']);
    expect(snap.meta[0]).toMatchObject({ polytrope: 1.5, type: 'A0V' });
  });

  it('applies a batch of edits in order as one step: one new revision, the same world as the edits one by one', () => {
    const edits = [
      { type: 'addBody', body: planet('moon', 1e-8, [1.6e8, 0, 0], [0, 1e-4, 1e-5]) },
      { type: 'editBody', id: 'moon', patch: { name: 'Luna', mass: 2e-8 } },
      { type: 'addBody', body: probe('ship', [0, 3e8, 0], [1e-4, 0, 0]) },
      { type: 'removeBody', id: 'world' },
    ] as const;
    const batched = coreWith(TWO_BODY.scene);
    const rev = batched.snapshot().rev;
    expect(batched.handle({ type: 'batch', edits })).toBeUndefined();
    const snap = batched.snapshot();
    expect(snap.events).toEqual([]);
    expect(snap.rev).toBe(rev + 1);
    expect(snap.meta.map((m) => [m.id, m.name])).toEqual([['sun', 'sun'], ['ship', 'ship'], ['moon', 'Luna']]);

    const single = coreWith(TWO_BODY.scene);
    for (const e of edits) single.handle(e);
    expect(Array.from(single.snapshot().state)).toEqual(Array.from(snap.state));
    expect(Array.from(run(single, 1e10).state)).toEqual(Array.from(run(batched, 1e10).state));
  });

  it('refuses only the edits of a batch that cannot be made, and makes the rest', () => {
    const core = coreWith(TWO_BODY.scene);
    core.handle({ type: 'batch', edits: [
      { type: 'editBody', id: 'nobody', patch: { mass: 2 } },
      { type: 'editBody', id: 'world', patch: { mass: 7e-3 } },
      { type: 'addBody', body: planet('sun', 1, [5e8, 0, 0]) },
      // A batch within a batch is a batch.
      { type: 'batch', edits: [{ type: 'removeBody', id: 'nobody' }, { type: 'addBody', body: planet('moon', 1e-8, [1.6e8, 0, 0]) }] },
    ] });
    const snap = core.snapshot();
    expect(snap.events.map((e) => e.type)).toEqual(['refused', 'refused', 'refused']);
    expect(snap.meta.map((m) => m.id)).toEqual(['sun', 'world', 'moon']);
    expect(numOf(snap, 1, OFF_MASS)).toBe(7e-3);
  });

  it('does not throw for a batch that is not one', () => {
    const core = coreWith(TWO_BODY.scene);
    const before = Array.from(core.snapshot().state);
    const endless: { type: 'batch'; edits: unknown[] } = { type: 'batch', edits: [] };
    endless.edits.push(endless);
    const bad: unknown[] = [
      { type: 'batch', edits: 'all of them' },
      { type: 'batch', edits: [null, 7, { type: 'load', scene: TWO_BODY.scene }, { type: 'advance', until: 1e9, budgetMs: 5 }] },
      endless,
    ];
    for (const command of bad) expect(() => core.handle(command as never)).not.toThrow();
    const snap = core.snapshot();
    expect(snap.events.map((e) => e.type)).toEqual(['refused', 'refused', 'refused', 'refused', 'refused', 'refused']);
    expect(snap.t).toBe(0);
    expect(Array.from(snap.state)).toEqual(before);
  });

  it('refuses an edit to an unknown id, and bad numbers, without throwing or changing anything', () => {
    const core = coreWith(TWO_BODY.scene);
    const before = Array.from(core.snapshot().state);
    const bad: unknown[] = [
      { type: 'editBody', id: 'nobody', patch: { mass: 2 } },
      { type: 'editBody', id: 'world', patch: { mass: Number.NaN } },
      { type: 'editBody', id: 'world', patch: { mass: -1 } },
      { type: 'editBody', id: 'world', patch: { pos: [0, Number.POSITIVE_INFINITY, 0] } },
      { type: 'editBody', id: 'world', patch: { vel: [0, 0] } },
      { type: 'editBody', id: 'world', patch: { radius: 0 } },
      { type: 'editBody', id: 'world', patch: null },
      { type: 'removeBody', id: 'nobody' },
      { type: 'removeBody', id: 17 },
      { type: 'addBody', body: planet('world', 1, [5e8, 0, 0]) },
      { type: 'addBody', body: { kind: 'planet', id: 'x', name: 'x', mass: Number.NaN, pos: [0, 0, 0], vel: [0, 0, 0], radius: 1 } },
      { type: 'addBody', body: 'a planet, please' },
      { type: 'accrete', holeId: 'sun', mass: 1, angMom: [0, 0, 0] },
      { type: 'load', scene: 42 },
    ];
    // A refused load still answers with a snapshot, which carries the events up to then.
    const events: SimEvent[] = [];
    for (const command of bad) {
      const answer = core.handle(command as never) as SimSnapshot | undefined;
      if (answer) events.push(...answer.events);
    }
    const snap = core.snapshot();
    events.push(...snap.events);
    expect(events.map((e) => e.type)).toEqual(bad.map(() => 'refused'));
    for (const e of events) expect(e.type === 'refused' && e.reason.length > 10).toBe(true);
    expect(Array.from(snap.state)).toEqual(before);
    expect(snap.n).toBe(2);
  });

  it('slows an edit that asks for more than the speed of light, as the scene validator does', () => {
    const core = coreWith(TWO_BODY.scene);
    core.handle({ type: 'editBody', id: 'world', patch: { vel: [3, 0, 0] } });
    const snap = core.snapshot();
    expect(snap.events).toEqual([]);
    expect(snap.state[BODY_STRIDE + 3]).toBeLessThan(1);
    expect(snap.state[BODY_STRIDE + 3]).toBeGreaterThan(0.99);
  });

  it('refuses a body beyond the limits with a reason that can be shown', () => {
    const bodies: Body[] = [];
    for (let i = 0; i < MAX_MASSIVE_BODIES; i++) bodies.push(planet(`m${i}`, 1e-6, [1e9 * (i + 1), 0, 0]));
    const core = coreWith(sceneOf(bodies));
    expect(core.snapshot().n).toBe(MAX_MASSIVE_BODIES);
    core.handle({ type: 'addBody', body: planet('one-too-many', 1e-6, [0, 5e9, 0]) });
    let snap = core.snapshot();
    expect(snap.n).toBe(MAX_MASSIVE_BODIES);
    expect(snap.events).toHaveLength(1);
    expect(snap.events[0]).toMatchObject({ type: 'refused', reason: 'A scene holds at most 64 bodies with mass.' });

    for (let i = 0; i < MAX_PROBES; i++) core.handle({ type: 'addBody', body: probe(`p${i}`, [0, 1e9 * (i + 1), 0]) });
    snap = core.snapshot();
    expect(snap.events).toEqual([]);
    expect(snap.n).toBe(MAX_MASSIVE_BODIES + MAX_PROBES);
    core.handle({ type: 'addBody', body: probe('one-too-many', [0, 0, 5e9]) });
    snap = core.snapshot();
    expect(snap.n).toBe(MAX_MASSIVE_BODIES + MAX_PROBES);
    expect(snap.events[0]).toMatchObject({ type: 'refused', reason: 'A scene holds at most 256 probes.' });
  });

  it('keeps only one probe piloted', () => {
    const core = coreWith(sceneOf([hole('h', 10), probe('a', [1e3, 0, 0], [0, 0.1, 0], true)]));
    core.handle({ type: 'addBody', body: probe('b', [2e3, 0, 0], [0, 0.07, 0], true) });
    expect(core.snapshot().meta.map((m) => m.piloted)).toEqual([false, true, false]);
  });

  it('feeds a hole mass and angular momentum', () => {
    const core = coreWith(sceneOf([hole('h', 10, [0, 0, 0], [0, 0, 0], [0, 0, 0.5])]));
    core.handle({ type: 'accrete', holeId: 'h', mass: 1, angMom: [0, 12, 0] });
    const snap = core.snapshot();
    expect(snap.events).toEqual([]);
    expect(numOf(snap, 0, OFF_MASS)).toBe(11);
    // J = chi M^2 = 50 along z, plus 12 along y, over the new M^2 = 121.
    expect(vecOf(snap, 0, OFF_CHI)[1]).toBeCloseTo(12 / 121, 14);
    expect(vecOf(snap, 0, OFF_CHI)[2]).toBeCloseTo(50 / 121, 14);
  });

  it('feeds a hole negative energy from its ergosphere, as the point-body capture does, but never more than the hole (T22 Rev 5)', () => {
    // The gas's swallowed energy has its sign (src/sph/reduce.ts, review finding 4): a particle of
    // 1e-6 with E = -0.4484314 and L_z = -4.550150 per unit rest mass (chi 0.99, (1.5, 0, 0),
    // v = (-0.5, 0, 0)) lowers the mass and the spin of a unit hole (Penrose 1969; Christodoulou 1970).
    const core = coreWith(sceneOf([hole('h', 1, [0, 0, 0], [0, 0, 0], [0, 0, 0.99])]));
    core.handle({ type: 'accrete', holeId: 'h', mass: -4.484314e-7, angMom: [0, 0, -4.550150e-6] });
    let snap = core.snapshot();
    expect(snap.events).toEqual([]);
    expect(numOf(snap, 0, OFF_MASS)).toBeCloseTo(1 - 4.484314e-7, 15);
    expect(vecOf(snap, 0, OFF_CHI)[2]).toBeCloseTo((0.99 - 4.550150e-6) / (1 - 4.484314e-7) ** 2, 12);
    core.handle({ type: 'accrete', holeId: 'h', mass: -2, angMom: [0, 0, 0] });
    snap = core.snapshot();
    expect(snap.events[0]).toMatchObject({ type: 'refused' });
    expect(numOf(snap, 0, OFF_MASS)).toBeCloseTo(1 - 4.484314e-7, 15);
  });
});

describe('SimCore: export', () => {
  it('exports a scene that loads back to the same state', () => {
    const scene: Scene = {
      ...sceneOf([
        hole('h', 1e6, [0, 0, 0], [0, 0, 0], [0.1, 0.2, 0.3]),
        { ...star('s', 2, [4e9, 0, 0], [0, 1.5e-2, 0], 900), color: '#ffcc88', type: 'G2V' },
        planet('p', 1e-3, [0, 9e9, 0], [-1e-2, 0, 1e-3]),
        { kind: 'cloud', id: 'c', name: 'c', mass: 0.1, pos: [0, 0, 7e9], vel: [0, 1e-2, 0], radius: 5e4, temperature: 1e4 },
        { ...probe('ship', [2e9, 2e9, 0], [1e-2, 0, 0], true), tau: 3 },
      ]),
      name: 'Round trip',
      focus: 'h',
    };
    const core = coreWith(scene);
    run(core, 3e10);
    const exported = core.handle({ type: 'exportScene' }) as Scene;
    expect(exported.t).toBe(3e10);
    expect(exported.name).toBe('Round trip');
    expect(exported.focus).toBe('h');
    expect(exported.view).toEqual(scene.view);
    // A scene the validator has nothing to say about.
    expect(validateScene(exported).repairs).toEqual([]);
    expect(validateScene(exported).scene).toEqual(exported);
    // It survives being written out and read back, as a file or a link does.
    const copy = JSON.parse(JSON.stringify(exported)) as Scene;

    const again = coreWith(copy);
    const a = core.snapshot();
    const b = again.snapshot();
    expect(b.t).toBe(a.t);
    expect(Array.from(b.state)).toEqual(Array.from(a.state));
    expect(b.meta).toEqual(a.meta);
    // And both go on to the same future, to rounding: the first core carries its step size over,
    // the second starts cold.
    expect(relativeDifference(run(again, 6e10).state, run(core, 6e10).state)).toBeLessThan(1e-12);
  });

  it('clears a focus or a camera target that no longer exists', () => {
    const scene: Scene = {
      ...TWO_BODY.scene,
      focus: 'world',
      camera: { rig: 'orbit', target: 'world', offset: [0, 0, 0], distance: 1e6, orientation: [0, 0, 0, 1], fovY: 1 },
    };
    const core = coreWith(scene);
    expect((core.handle({ type: 'exportScene' }) as Scene).camera?.target).toBe('world');
    core.handle({ type: 'removeBody', id: 'world' });
    const exported = core.handle({ type: 'exportScene' }) as Scene;
    expect(exported.focus).toBeNull();
    expect(exported.camera).toBeNull();
    expect(validateScene(exported).repairs).toEqual([]);
  });

  it('repairs a hostile scene on the way in, as the validator would', () => {
    const core = new SimCore();
    const snap = core.handle({ type: 'load', scene: { v: 1, name: 'x', t: 0, bodies: [{ kind: 'planet', id: 'a', name: 'a', mass: 1, pos: [0, 0, 0], vel: [9, 0, 0], radius: 1 }, 'junk'] } as never }) as SimSnapshot;
    expect(snap.n).toBe(1);
    expect(snap.state[3]).toBeLessThan(1);
  });
});

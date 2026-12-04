// The core as a host of plug-in systems: every hook is called, a system that throws is switched
// off and named, and a claimed body is left to its system (plan T08's checks; `SimSystemDef` in
// src/contracts/sim.ts).
import { describe, expect, it } from 'vitest';
import { OFF_MASS, OFF_POS, OFF_VEL, indexOfBody, numOf, vecOf, type SimCommand, type SimSystemDef, type World } from '../../../src/contracts/sim';
import { EXTRA_DISABLED, MERGER_SYSTEM_ID, SimCore } from '../../../src/sim/core/core';
import { TWO_BODY, coreWith, hole, planet, probe, run, runGathering, sceneOf, star } from './scenes';

describe('systems: hooks', () => {
  it('calls every hook, in the order of the definitions', () => {
    const calls: string[] = [];
    const steps: number[] = [];
    const commands: SimCommand['type'][] = [];
    const make = (id: string, order: number): SimSystemDef => ({
      id,
      order,
      create(world) {
        calls.push(`create ${id} ${world.count}`);
        return {
          afterStep(_w, dt) { if (id === 'first') steps.push(dt); if (steps.length === 1) calls.push(`afterStep ${id}`); },
          onCommand(cmd) { if (id === 'first') commands.push(cmd.type); },
          onReport(payload) { calls.push(`report ${id} ${JSON.stringify(payload)}`); },
          snapshot(w, extras) { extras[id] = { t: w.t, n: w.count }; },
        };
      },
    });
    // Given out of order: the core sorts by `order`, then id.
    const core = new SimCore({ systems: [make('second', 20), make('first', 10)] });
    expect(calls).toEqual(['create first 0', 'create second 0']);
    calls.length = 0;

    core.handle({ type: 'load', scene: TWO_BODY.scene });
    // A load starts every system afresh, on the loaded world.
    expect(calls).toEqual(['create first 2', 'create second 2']);
    calls.length = 0;

    const snap = run(core, 1e11);
    expect(calls).toEqual(['afterStep first', 'afterStep second']);
    expect(steps.length).toBe(snap.diag.steps);
    expect(steps.reduce((a, b) => a + b, 0)).toBeCloseTo(1e11, 0);
    expect(snap.extras['first']).toEqual({ t: 1e11, n: 2 });
    expect(snap.extras['second']).toEqual({ t: 1e11, n: 2 });

    calls.length = 0;
    core.handle({ type: 'report', system: 'second', payload: { fed: 3 } });
    core.handle({ type: 'report', system: 'nobody', payload: 1 });
    expect(calls).toEqual(['report second {"fed":3}']);

    core.handle({ type: 'thrust', id: 'ship', accel: [1, 0, 0] });
    core.handle({ type: 'setOption', key: 'skipToOrbits', value: 5 });
    core.handle({ type: 'editBody', id: 'world', patch: { mass: 2e-3 } });
    core.handle({ type: 'exportScene' });
    // The load too; not `advance`, `report` or `exportScene`.
    expect(commands).toEqual(['load', 'thrust', 'setOption', 'editBody']);
    expect(core.snapshot().events).toEqual([]);
  });

  it('tells the systems each edit of a batch, not the batch', () => {
    const heard: string[] = [];
    const listener: SimSystemDef = { id: 'listener', order: 0, create: () => ({ onCommand(cmd, w) { heard.push(`${cmd.type} ${w.count}`); } }) };
    const core = coreWith(TWO_BODY.scene, { systems: [listener] });
    heard.length = 0;
    core.handle({ type: 'batch', edits: [
      { type: 'addBody', body: planet('moon', 1e-8, [1.6e8, 0, 0]) },
      { type: 'removeBody', id: 'nobody' },
      { type: 'removeBody', id: 'world' },
    ] });
    // Each is heard after it was applied, with the world as that edit left it; a refused one too.
    expect(heard).toEqual(['addBody 3', 'removeBody 3', 'removeBody 2']);
  });

  it('adds a system\'s acceleration inside every force evaluation', () => {
    // A steady push along +z on body 1, as a thruster would give.
    const push = 1e-12;
    const thruster: SimSystemDef = {
      id: 'thruster',
      order: 0,
      create: () => ({ accel(_w, out) { out[5]! += push; } }),
    };
    const free = coreWith(TWO_BODY.scene);
    const pushed = coreWith(TWO_BODY.scene, { systems: [thruster] });
    const T = 1e9;
    const a = run(free, T);
    const b = run(pushed, T);
    expect(vecOf(a, 1, OFF_VEL)[2]).toBe(0);
    // v = a t and z = a t^2 / 2, the star's answering pull being far smaller over this time.
    expect(vecOf(b, 1, OFF_VEL)[2] / (push * T)).toBeCloseTo(1, 6);
    expect(vecOf(b, 1, OFF_POS)[2] / (0.5 * push * T * T)).toBeCloseTo(1, 6);
  });
});

describe('systems: errors', () => {
  it('disables a system that throws in afterStep, names it, and goes on', () => {
    let calls = 0;
    const faulty: SimSystemDef = {
      id: 'faulty',
      order: 5,
      create: () => ({
        afterStep() {
          calls++;
          if (calls === 3) throw new Error('lost my footing');
        },
        snapshot(_w, extras) { extras['faulty'] = calls; },
      }),
    };
    const healthy: SimSystemDef = { id: 'healthy', order: 6, create: () => ({ snapshot(_w, extras) { extras['healthy'] = true; } }) };
    const core = coreWith(TWO_BODY.scene, { systems: [faulty, healthy] });
    const reference = run(coreWith(TWO_BODY.scene), TWO_BODY.period);

    const snap = run(core, TWO_BODY.period);
    expect(calls).toBe(3);
    expect(snap.t).toBe(TWO_BODY.period);
    expect(snap.extras[EXTRA_DISABLED]).toEqual(['faulty']);
    expect(core.disabled).toEqual(['faulty']);
    expect(snap.events).toEqual([{ type: 'system-disabled', t: expect.any(Number) as number, system: 'faulty', reason: 'lost my footing' }]);
    expect('faulty' in snap.extras).toBe(false);
    expect(snap.extras['healthy']).toBe(true);
    // The world itself is where it would have been without the system, to rounding.
    let worst = 0;
    let scale = 0;
    for (let i = 0; i < snap.state.length; i++) {
      worst = Math.max(worst, Math.abs(snap.state[i]! - reference.state[i]!));
      scale = Math.max(scale, Math.abs(reference.state[i]!));
    }
    console.log(`after a system was disabled mid-orbit: relative difference from the undisturbed run ${(worst / scale).toExponential(2)}`);
    expect(worst / scale).toBeLessThan(1e-11);

    // It stays named, and is not reported twice.
    const later = run(core, 1.5 * TWO_BODY.period);
    expect(later.extras[EXTRA_DISABLED]).toEqual(['faulty']);
    expect(later.events).toEqual([]);
    expect(calls).toBe(3);

    // A new scene gives it another chance.
    core.handle({ type: 'load', scene: TWO_BODY.scene });
    expect(core.disabled).toEqual([]);
  });

  it('survives a system that throws anywhere else', () => {
    const thrower = (id: string, hook: 'create' | 'accel' | 'onCommand' | 'onReport' | 'snapshot' | 'claims'): SimSystemDef => ({
      id,
      order: 0,
      create() {
        const fail = (): never => { throw new Error(`${hook} failed`); };
        if (hook === 'create') fail();
        return { [hook]: fail };
      },
    });
    const hooks = ['create', 'accel', 'onCommand', 'onReport', 'snapshot', 'claims'] as const;
    const core = new SimCore({ systems: hooks.map((h) => thrower(`bad-${h}`, h)) });
    expect(() => {
      core.handle({ type: 'load', scene: TWO_BODY.scene });
      core.handle({ type: 'report', system: 'bad-onReport', payload: null });
      run(core, 1e10);
    }).not.toThrow();
    expect([...core.disabled].sort()).toEqual(hooks.map((h) => `bad-${h}`).sort());
    const snap = run(core, 2e10);
    expect(snap.t).toBe(2e10);
    for (const x of snap.state) expect(Number.isFinite(x)).toBe(true);
  });
});

describe('systems: a force no step can follow', () => {
  it('gives up with one notice instead of stepping for ever, and goes on when the cause is gone', () => {
    // A push that changes sign at every evaluation: no step is short enough to make it smooth,
    // so the integrator's step shrinks to the least the clock can hold.
    let sign = 1;
    let on = true;
    const jitter: SimSystemDef = {
      id: 'jitter',
      order: 0,
      create: () => ({
        accel(_w, out) { if (on) { sign = -sign; out[4]! += sign * 1e-15; } },
        onReport() { on = false; },
      }),
    };
    const core = coreWith(TWO_BODY.scene, { systems: [jitter] });
    const first = run(core, 1e9);
    expect(first.t).toBeLessThan(1e9);
    expect(first.limiter).toBe('cpu');
    expect(first.events).toEqual([{ type: 'notice', t: first.t, reason: expect.stringContaining('cannot get past this moment') as string }]);
    // Not said again at every frame.
    const second = run(core, 1e9);
    expect(second.events).toEqual([]);
    expect(second.t).toBeGreaterThanOrEqual(first.t);
    for (const x of second.state) expect(Number.isFinite(x)).toBe(true);
    // With the cause gone the world goes on.
    core.handle({ type: 'report', system: 'jitter', payload: null });
    const third = run(core, 1e9);
    expect(third.t).toBe(1e9);
    expect(third.limiter).toBe('none');
  });
});

describe('systems: claimed bodies', () => {
  const claimer = (id: string, bodyId: string, extra: Partial<ReturnType<SimSystemDef['create']>> = {}): SimSystemDef => ({
    id,
    order: 0,
    create: () => ({ claims: (w: World, i: number) => w.meta[i]!.id === bodyId, ...extra }),
  });

  it('gives a claimed body no ordinary force, while others still feel its pull', () => {
    // The planet is claimed: nothing accelerates it, so it flies straight; the star still falls
    // towards it.
    const scene = sceneOf([star('s', 1, [0, 0, 0]), planet('p', 0.5, [1e6, 0, 0], [0, 1e-3, 0])]);
    const core = coreWith(scene, { systems: [claimer('holder', 'p')] });
    const snap = run(core, 1e8);
    const p = indexOfBody(snap, 'p');
    expect(vecOf(snap, p, OFF_VEL)).toEqual([0, 1e-3, 0]);
    expect(vecOf(snap, p, OFF_POS)[0]).toBe(1e6);
    expect(vecOf(snap, p, OFF_POS)[1]).toBeCloseTo(1e5, 6);
    expect(vecOf(snap, indexOfBody(snap, 's'), OFF_VEL)[0]).toBeGreaterThan(0);
  });

  it('moves a claimed body by its system\'s own acceleration', () => {
    const scene = sceneOf([star('s', 1, [0, 0, 0]), planet('p', 0.5, [1e6, 0, 0], [0, 1e-3, 0])]);
    const core = coreWith(scene, { systems: [claimer('holder', 'p', { accel(w, out) { out[3 * w.indexOf('p') + 2]! += 1e-12; } })] });
    const snap = run(core, 1e8);
    expect(vecOf(snap, indexOfBody(snap, 'p'), OFF_VEL)[2]).toBeCloseTo(1e-4, 12);
  });

  it('does not capture a claimed probe that is inside a horizon, and still captures the others', () => {
    // The ship sits inside the horizon, held by its system; a second probe falls in behind it.
    const scene = sceneOf([hole('h', 10), probe('ship', [5, 0, 0], [0, 0, 0], true), probe('other', [100, 0, 0], [-0.3, 0, 0])]);
    const core = coreWith(scene, { systems: [claimer('probe', 'ship')] });
    const { last, events } = runGathering(core, 2000, 20);
    expect(events.map((e) => e.type)).toEqual(['capture']);
    expect(events[0]).toMatchObject({ bodyId: 'other' });
    expect(last.meta.map((m) => m.id).sort()).toEqual(['h', 'ship']);
    expect(vecOf(last, indexOfBody(last, 'ship'), OFF_POS)).toEqual([5, 0, 0]);

    // The same scene with nobody holding the ship: it is captured at once.
    const plain = coreWith(scene);
    const all = runGathering(plain, 2000, 20);
    expect(all.events.map((e) => e.type)).toEqual(['capture', 'capture']);
    expect(all.last.n).toBe(1);
  });

  it('leaves two holes to a merger system that claims them, and combines an unclaimed pair only when their horizons touch', () => {
    const pair = sceneOf([hole('a', 30, [-300, 0, 0]), hole('b', 20, [450, 0, 0])]);
    // Claimed from the start: they are never combined, and (with no acceleration from the system) never move.
    const claimed = coreWith(pair, { systems: [{ id: MERGER_SYSTEM_ID, order: 0, create: () => ({ claims: () => true }) }] });
    const held = runGathering(claimed, 1e5, 10);
    expect(held.events).toEqual([]);
    expect(held.last.n).toBe(2);

    // Without a merger system they are combined at 6 total masses, 300 apart.
    const plain = runGathering(coreWith(pair), 3e4, 30);
    expect(plain.events.map((e) => e.type)).toEqual(['remnant']);
    expect(numOf(plain.last, 0, OFF_MASS)).toBe(50);
    // A merger system that claims nothing: the plain rule waits for the horizons to touch
    // (100 apart here), so at the moment the pair above was combined these two are still two.
    const watching = coreWith(pair, { systems: [{ id: MERGER_SYSTEM_ID, order: 0, create: () => ({}) }] });
    const then = run(watching, plain.events[0]!.t);
    expect(then.events).toEqual([]);
    expect(then.n).toBe(2);
    const gap = Math.hypot(watching.world.pos[3]! - watching.world.pos[0]!, watching.world.pos[4]! - watching.world.pos[1]!);
    expect(gap).toBeGreaterThan(100);
    expect(gap).toBeLessThanOrEqual(300);
  });
});

describe('systems: bodies of their own', () => {
  it('removes a body a system made once it has left for good, and reports it', () => {
    let made = false;
    const launcher: SimSystemDef = {
      id: 'launcher',
      order: 0,
      create: () => ({
        afterStep(w) {
          if (made) return;
          made = true;
          w.addBody(probe('debris', [2e6, 0, 0], [5e-3, 0, 0]));
        },
      }),
    };
    const core = coreWith(sceneOf([star('s', 1, [0, 0, 0]), planet('p', 1e-6, [1e6, 0, 0], [0, 1e-3, 0])]), { systems: [launcher] });
    const first = run(core, 1e6);
    expect(first.meta.map((m) => m.id)).toContain('debris');
    const { last, events } = runGathering(core, 2e10, 20);
    expect(events).toEqual([{ type: 'escape', t: expect.any(Number) as number, bodyId: 'debris' }]);
    expect(last.meta.map((m) => m.id).sort()).toEqual(['p', 's']);
  });

  it('notices when a system changes a body\'s meta, and bumps the revision', () => {
    const ghoster: SimSystemDef = {
      id: 'ghoster',
      order: 0,
      create: () => ({
        onReport(_payload, w) {
          const i = w.indexOf('world');
          w.meta[i] = { ...w.meta[i]!, ghost: true };
        },
      }),
    };
    const core = coreWith(TWO_BODY.scene, { systems: [ghoster] });
    const before = core.snapshot();
    core.handle({ type: 'report', system: 'ghoster', payload: null });
    const after = core.snapshot();
    expect(after.rev).toBe(before.rev + 1);
    expect(after.meta[1]!.ghost).toBe(true);
    expect(before.meta[1]!.ghost).toBe(false);
  });
});

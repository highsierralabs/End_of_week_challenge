// Systems' extra first-order state (`SimSystem.rates`, contract change CCR-4): the core joins
// every system's set into the one the integrator carries on its own substeps (plan T08 Rev 2).
import { describe, expect, it } from 'vitest';
import { OFF_POS, OFF_VEL, vecOf, type SimSystem, type SimSystemDef, type World } from '../../../src/contracts/sim';
import { SimCore } from '../../../src/sim/core/core';
import { createSystemRates, type LiveSystem } from '../../../src/sim/core/rates';
import { createWorld } from '../../../src/sim/core/world';
import { TWO_BODY, coreWith, planet, probe, run, sceneOf, star } from './scenes';

/** A system with one number per body whose rate is `rateOf(world, body)`. */
function perBody(id: string, order: number, rateOf: (w: World, i: number) => number, more: Partial<SimSystem> = {}): SimSystemDef & { state: Float64Array } {
  const state = new Float64Array(320);
  return {
    id,
    order,
    state,
    create: () => ({
      rates: {
        state,
        size: (w) => w.count,
        rate(w, out) { for (let i = 0; i < w.count; i++) out[i] = rateOf(w, i); },
      },
      ...more,
    }),
  };
}

describe('rates: integrated beside the bodies', () => {
  it('integrates a system\'s state to the integrator\'s own accuracy', () => {
    // d(state)/dt = x velocity of the body, so the state is the distance it has gone along x:
    // a quantity the integrator knows independently.
    const odometer = perBody('odometer', 0, (w, i) => w.vel[3 * i]!);
    const core = coreWith(TWO_BODY.scene, { systems: [odometer] });
    const x0 = [core.world.pos[0]!, core.world.pos[3]!];
    let snap = run(core, 0.37 * TWO_BODY.period);
    for (const slice of [0.5, 0.9, 1.3]) snap = run(core, slice * TWO_BODY.period);
    for (let i = 0; i < 2; i++) {
      const gone = vecOf(snap, i, OFF_POS)[0] - x0[i]!;
      // The planet has gone about 1e8 along x and back; the two agree to a part in 1e13 of that.
      expect(Math.abs(odometer.state[i]! - gone)).toBeLessThan(1e-5);
    }
    console.log(`odometer against position after 1.3 orbits: planet ${Math.abs(odometer.state[1]! - (vecOf(snap, 1, OFF_POS)[0] - x0[1]!)).toExponential(2)} of ${Math.abs(vecOf(snap, 1, OFF_POS)[0] - x0[1]!).toExponential(2)} sim lengths`);
  });

  it('carries several systems\' states side by side, each in its own array', () => {
    const clock = perBody('clock', 10, () => 1);
    const half = perBody('half', 20, () => 0.5);
    // One with no rates at all between them in the order.
    const plain: SimSystemDef = { id: 'plain', order: 15, create: () => ({}) };
    const core = coreWith(TWO_BODY.scene, { systems: [half, plain, clock] });
    run(core, 1e9);
    run(core, 3e9);
    expect(Array.from(clock.state.subarray(0, 3))).toEqual([3e9, 3e9, 0]);
    expect(Array.from(half.state.subarray(0, 3))).toEqual([1.5e9, 1.5e9, 0]);
  });

  it('does not disturb the bodies: the world is the same with and without a system that only watches', () => {
    const clock = perBody('clock', 0, () => 1);
    const a = run(coreWith(TWO_BODY.scene), TWO_BODY.period);
    const b = run(coreWith(TWO_BODY.scene, { systems: [clock] }), TWO_BODY.period);
    let worst = 0;
    for (let i = 0; i < a.state.length; i++) worst = Math.max(worst, Math.abs(a.state[i]! - b.state[i]!));
    // Not bit for bit: the integrator weighs the extra state when it chooses its step.
    expect(worst / 1e8).toBeLessThan(1e-12);
    expect(clock.state[0]).toBeCloseTo(TWO_BODY.period, 2);
  });

  it('lets a hook read the state as it is at the substep, and lets the rate depend on the state', () => {
    // dy/dt = -k y: y = exp(-k t). The rate reads the system's own array, which must hold the
    // substep's value for the answer to come out right. The decay is slow against the orbit:
    // the integrator chooses its step for the bodies alone and does not check the extra state,
    // so a state that changes faster than the bodies do is not integrated well (with k dt = 2
    // in one step the answer was 28 percent off, 2026-12-04).
    const k = 1e-13;
    const state = new Float64Array(1);
    const seen: number[] = [];
    const decay: SimSystemDef = {
      id: 'decay',
      order: 0,
      create: () => {
        state[0] = 1;
        return {
          rates: { state, size: () => 1, rate(_w, out) { out[0] = -k * state[0]!; } },
          accel() { seen.push(state[0]!); },
        };
      },
    };
    const core = coreWith(TWO_BODY.scene, { systems: [decay] });
    const snap = run(core, 2e13);
    console.log(`dy/dt = -k y over ${snap.diag.steps} steps: y / exp(-2) - 1 = ${(state[0]! / Math.exp(-2) - 1).toExponential(2)}`);
    expect(state[0]! / Math.exp(-2)).toBeCloseTo(1, 9);
    // The force hook saw values between the start and the end, not one frozen value.
    expect(new Set(seen).size).toBeGreaterThan(10);
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(Math.exp(-2) * (1 - 1e-9));
    expect(Math.max(...seen)).toBeLessThanOrEqual(1);
  });
});

describe('rates: changes between steps', () => {
  it('follows a system that resets its own state on a command', () => {
    const clock = perBody('clock', 0, () => 1, { onReport(_p, _w) { clock.state.fill(0); } });
    const core = coreWith(TWO_BODY.scene, { systems: [clock] });
    run(core, 5e9);
    expect(clock.state[0]).toBe(5e9);
    core.handle({ type: 'report', system: 'clock', payload: null });
    run(core, 7e9);
    expect(clock.state[0]).toBe(2e9);
    expect(clock.state[1]).toBe(2e9);
  });

  it('takes a change of size as a change of the world: a body added or removed keeps every state with its slot', () => {
    // The state follows the system's own layout; this one keeps one clock per probe, in the
    // order of the probes in the world, and starts a new probe's clock at zero.
    const state = new Float64Array(8);
    const probes = (w: World): number => w.meta.filter((m) => m.kind === 'probe').length;
    let known = 0;
    const clocks: SimSystemDef = {
      id: 'clocks',
      order: 0,
      create: () => {
        known = 0;
        state.fill(0);
        return {
          rates: { state, size: probes, rate(w, out) { for (let i = 0; i < probes(w); i++) out[i] = 1; } },
          onCommand(_c, w) {
            for (let i = known; i < probes(w); i++) state[i] = 0;
            known = probes(w);
          },
        };
      },
    };
    const core = coreWith(sceneOf([star('s', 1, [0, 0, 0]), probe('a', [1e8, 0, 0], [0, 1e-4, 0])]), { systems: [clocks] });
    run(core, 4e9);
    expect(Array.from(state.subarray(0, 3))).toEqual([4e9, 0, 0]);
    core.handle({ type: 'addBody', body: probe('b', [0, 2e8, 0], [-7e-5, 0, 0]) });
    const snap = run(core, 6e9);
    expect(Array.from(state.subarray(0, 3))).toEqual([6e9, 2e9, 0]);
    expect(snap.t).toBe(6e9);
    expect(snap.events).toEqual([]);
  });

  it('starts every system\'s state afresh at a load, whatever its size was before', () => {
    const small: SimSystemDef = { id: 'grows', order: 0, create: (w) => {
      // A different array at every load, as large as the scene needs.
      const state = new Float64Array(Math.max(1, w.count));
      sizes.push(state.length);
      latest = state;
      return { rates: { state, size: (world) => world.count, rate(world, out) { for (let i = 0; i < world.count; i++) out[i] = 2; } } };
    } };
    const sizes: number[] = [];
    let latest = new Float64Array(0);
    const core = new SimCore({ systems: [small] });
    core.handle({ type: 'load', scene: TWO_BODY.scene });
    run(core, 1e9);
    expect(Array.from(latest)).toEqual([2e9, 2e9]);
    core.handle({ type: 'load', scene: sceneOf([star('s', 1, [0, 0, 0]), planet('a', 1e-6, [1e8, 0, 0], [0, 1e-4, 0]), planet('b', 1e-6, [2e8, 0, 0], [0, 7e-5, 0])]) });
    run(core, 1e9);
    expect(sizes).toEqual([1, 2, 3]);
    expect(Array.from(latest)).toEqual([2e9, 2e9, 2e9]);
  });
});

describe('rates: errors', () => {
  it('disables a system whose rate throws, keeps the others\' states right, and goes on', () => {
    let calls = 0;
    const clock = perBody('clock', 10, () => 1);
    const faulty = perBody('faulty', 5, () => {
      if (++calls > 40) throw new Error('rate failed');
      return 1;
    });
    const core = coreWith(TWO_BODY.scene, { systems: [clock, faulty] });
    const snap = run(core, TWO_BODY.period);
    expect(snap.t).toBe(TWO_BODY.period);
    expect(core.disabled).toEqual(['faulty']);
    expect(snap.events.map((e) => e.type)).toEqual(['system-disabled']);
    expect(clock.state[0]! / TWO_BODY.period).toBeCloseTo(1, 12);
    for (const x of snap.state) expect(Number.isFinite(x)).toBe(true);
    const reference = run(coreWith(TWO_BODY.scene), TWO_BODY.period);
    expect(Math.abs(vecOf(snap, 1, OFF_VEL)[1] - vecOf(reference, 1, OFF_VEL)[1])).toBeLessThan(1e-15);
  });

  it('holds a state still whose rate is not a number, and survives a size that throws or lies', () => {
    const nan = perBody('nan', 0, () => Number.NaN);
    const core = coreWith(TWO_BODY.scene, { systems: [nan] });
    const snap = run(core, 1e9);
    expect(snap.t).toBe(1e9);
    expect(Array.from(nan.state.subarray(0, 2))).toEqual([0, 0]);

    // Asking for more than the array holds is cut to the array; a negative size is none.
    const world = createWorld();
    const tiny = new Float64Array([7, 8]);
    const lying: LiveSystem = { id: 'lying', dead: false, system: { rates: { state: tiny, size: () => 99, rate(_w, out) { out[0] = 1; out[1] = 1; } } } };
    const negative: LiveSystem = { id: 'negative', dead: false, system: { rates: { state: new Float64Array(4), size: () => -3, rate() { /* never asked */ } } } };
    const throwing: LiveSystem = { id: 'throwing', dead: false, system: { rates: { state: new Float64Array(4), size: () => { throw new Error('no size'); }, rate() { /* never asked */ } } } };
    const disabled: string[] = [];
    const rates = createSystemRates([lying, negative, throwing], (s) => { s.dead = true; disabled.push(s.id); });
    expect(rates.set.state.length).toBe(10);
    expect(rates.fromSystems(world)).toBe(true);
    expect(rates.set.size(world)).toBe(2);
    expect(Array.from(rates.set.state.subarray(0, 2))).toEqual([7, 8]);
    expect(disabled).toEqual(['throwing']);
    // Nothing changed since: the integrator is not asked to start afresh.
    expect(rates.fromSystems(world)).toBe(false);
    const out = new Float64Array(10);
    rates.set.rate(world, out);
    expect(Array.from(out.subarray(0, 3))).toEqual([1, 1, 0]);
    rates.set.state[0] = 42;
    rates.toSystems();
    expect(tiny[0]).toBe(42);
  });
});

// Speed and the real clock: how long a step of a full world takes, whether an advance keeps to
// its budget, and a long run in frame-sized pieces (plan T08). Slow suite: run on the
// development machine, numbers printed, timings asserted only with a wide margin.
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { MAX_MASSIVE_BODIES, MAX_PROBES } from '../../../src/contracts/physics';
import { type Body, type Scene } from '../../../src/contracts/scene';
import { type SimSnapshot } from '../../../src/contracts/sim';
import { SimCore } from '../../../src/sim/core/core';
import { TWO_BODY, coreWith, planet, probe, run, sceneOf, star } from './scenes';

/** A star, 63 planets on circles and 256 probes on wider circles: every slot of the world in use. */
function fullWorld(): Scene {
  const bodies: Body[] = [star('sun', 1, [0, 0, 0], [0, 0, 0], 471)];
  const ring = (r: number, angle: number) => {
    const v = Math.sqrt(1 / r);
    return { pos: [r * Math.cos(angle), r * Math.sin(angle), 0] as const, vel: [-v * Math.sin(angle), v * Math.cos(angle), 0] as const };
  };
  for (let i = 1; i < MAX_MASSIVE_BODIES; i++) {
    const { pos, vel } = ring(1e8 * (1 + 0.15 * i), 2.4 * i);
    bodies.push(planet(`p${i}`, 1e-9, pos, vel, 4));
  }
  for (let i = 0; i < MAX_PROBES; i++) {
    const { pos, vel } = ring(1.2e9 * (1 + 0.01 * i), 0.7 * i);
    bodies.push(probe(`probe${i}`, pos, vel));
  }
  return sceneOf(bodies);
}

describe('SimCore: speed', () => {
  it('steps a full world of 320 bodies, and keeps an advance close to its budget', () => {
    const core = coreWith(fullWorld(), { now: () => performance.now() });
    expect(core.world.count).toBe(MAX_MASSIVE_BODIES + MAX_PROBES);
    // Warm up, then time whole steps.
    core.handle({ type: 'advance', until: 1e9, budgetMs: 200 });
    const began = performance.now();
    let steps = 0;
    let t = core.world.t;
    for (let k = 0; k < 40; k++) {
      const snap = core.handle({ type: 'advance', until: 1e15, budgetMs: 0 }) as SimSnapshot;
      steps += snap.diag.steps;
      expect(snap.t).toBeGreaterThan(t);
      t = snap.t;
    }
    const perStep = (performance.now() - began) / steps;
    console.log(`320 bodies: ${perStep.toFixed(2)} ms per integrator step with its bookkeeping and snapshot (${steps} steps)`);

    // A budget of 8 ms, as the frame gives the worker: the advance may overrun by one step.
    const times: number[] = [];
    for (let k = 0; k < 30; k++) {
      const start = performance.now();
      const snap = core.handle({ type: 'advance', until: 1e15, budgetMs: 8 }) as SimSnapshot;
      times.push(performance.now() - start);
      expect(snap.limiter).toBe('cpu');
      expect(snap.warpAchieved).toBeGreaterThan(0);
    }
    times.sort((a, b) => a - b);
    console.log(`budget 8 ms: advances took ${times[0]!.toFixed(1)} to ${times[times.length - 1]!.toFixed(1)} ms, median ${times[15]!.toFixed(1)} ms`);
    // Wide margin: the budget plus a few steps, on a loaded machine.
    expect(times[15]).toBeLessThan(8 + 10 * perStep + 20);
  });

  it('answers a paused world of 320 bodies quickly', () => {
    const core = coreWith(fullWorld(), { now: () => performance.now() });
    core.handle({ type: 'advance', until: 0, budgetMs: 8 });
    const began = performance.now();
    for (let k = 0; k < 200; k++) core.handle({ type: 'advance', until: 0, budgetMs: 8 });
    const each = (performance.now() - began) / 200;
    console.log(`320 bodies, paused: ${each.toFixed(3)} ms per snapshot (state, diagnostics, trails payload)`);
    expect(each).toBeLessThan(20);
  });
});

describe('SimCore: long runs', () => {
  it('runs 200 orbits in 20,000 frame-sized pieces and agrees with one long advance', () => {
    const until = 200 * TWO_BODY.period;
    const began = performance.now();
    const whole = run(coreWith(TWO_BODY.scene), until);
    const wholeMs = performance.now() - began;
    const sliced = new SimCore();
    sliced.handle({ type: 'load', scene: TWO_BODY.scene });
    const energy0 = sliced.snapshot().diag.energy;
    let last: SimSnapshot | null = null;
    let steps = 0;
    const began2 = performance.now();
    for (let k = 1; k <= 20000; k++) {
      last = run(sliced, (until * k) / 20000);
      steps += last.diag.steps;
    }
    const slicedMs = performance.now() - began2;
    let worst = 0;
    let scale = 0;
    for (let i = 0; i < whole.state.length; i++) {
      worst = Math.max(worst, Math.abs(whole.state[i]! - last!.state[i]!));
      scale = Math.max(scale, Math.abs(whole.state[i]!));
    }
    const drift = Math.abs((last!.diag.energy - energy0) / energy0);
    console.log(`200 orbits (e = 0.5): one advance ${whole.diag.steps} steps in ${wholeMs.toFixed(0)} ms; 20,000 pieces ${steps} steps in ${slicedMs.toFixed(0)} ms; relative difference ${(worst / scale).toExponential(2)}; energy drift ${drift.toExponential(2)}`);
    expect(worst / scale).toBeLessThan(1e-10);
    // The energy of the diagnostics includes the first post-Newtonian term and is conserved by
    // the forces only to the order left out; gravitational-wave loss is far below this.
    expect(drift).toBeLessThan(1e-9);
  });
});

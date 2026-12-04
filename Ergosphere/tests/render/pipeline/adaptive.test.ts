// The adaptive-resolution controller against a model of a GPU: frame time is a fixed part plus
// a part that goes with lens pixels and with the step cap, seen either through the GPU's own
// timer (noisy but continuous) or through the time between frames on a display (which only
// ever shows whole refresh intervals). The checks are the plan's: it settles, it does not
// oscillate, and it never leaves the tier's range.
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/contracts/math';
import { QUALITY_TIERS, TIER_BUDGET, type TierBudget } from '../../../src/contracts/render';
import {
  GPU_HIGH,
  GPU_LOW,
  HITCH_MS,
  REST_LOAD_LIMIT,
  createAdaptive,
  isFixedTier,
  restScale,
  stepFloor,
  updateAdaptive,
  type AdaptiveState,
  type TimeSource,
} from '../../../src/render/pipeline/adaptive';

interface Model {
  /** Milliseconds that do not depend on the lens settings. */
  readonly fixed: number;
  /** Milliseconds of the lens stage at scale 1 and the tier's full step cap. */
  readonly lens: number;
  /** Refresh interval of the display, for the wall clock. */
  readonly refresh?: number;
}

interface Run {
  readonly scales: number[];
  readonly steps: number[];
  /** What the visitor would see: the time each frame really took. */
  readonly times: number[];
  /** The frame at which the controller last changed anything. */
  lastChange: number;
  readonly state: AdaptiveState;
}

const cost = (m: Model, budget: TierBudget, s: AdaptiveState): number => m.fixed + (m.lens * s.scale * s.scale * s.steps) / budget.maxSteps;

/** Run the controller in a closed loop for `frames` frames. `model` may change with the frame number. */
function simulate(budget: TierBudget, model: (frame: number) => Model, source: TimeSource, frames: number, seed = 1, state = createAdaptive(budget)): Run {
  const rng = createRng(seed);
  const run: Run = { scales: [], steps: [], times: [], lastChange: -1, state };
  for (let f = 0; f < frames; f++) {
    const m = model(f);
    const gpu = cost(m, budget, state) * (1 + 0.03 * (rng.next() * 2 - 1));
    const refresh = m.refresh ?? 1000 / 60;
    // On a display a frame takes a whole number of refresh intervals; the timer jitters a little.
    const wall = Math.max(1, Math.ceil(gpu / refresh)) * refresh + 0.3 * (rng.next() * 2 - 1);
    const before = state.changes;
    updateAdaptive(state, budget, source === 'gpu' ? gpu : wall, source);
    if (state.changes !== before) run.lastChange = f;
    run.scales.push(state.scale);
    run.steps.push(state.steps);
    run.times.push(source === 'gpu' ? gpu : wall);
  }
  return run;
}

/** Times the scale or the step cap turned round (went up after going down, or the reverse) from frame `from` on. */
function reversals(run: Run, budget: TierBudget, from: number): number {
  const level = (i: number): number => run.scales[i]! * run.scales[i]! * (run.steps[i]! / budget.maxSteps);
  let count = 0;
  let direction = 0;
  for (let i = Math.max(1, from); i < run.scales.length; i++) {
    const d = Math.sign(level(i) - level(i - 1));
    if (d === 0) continue;
    if (direction !== 0 && d !== direction) count++;
    direction = d;
  }
  return count;
}

const inRange = (run: Run, budget: TierBudget): boolean =>
  run.scales.every((s) => s >= budget.lensScaleMin - 1e-12 && s <= budget.lensScaleMax + 1e-12) && run.steps.every((n) => Number.isInteger(n) && n >= stepFloor(budget) && n <= budget.maxSteps);

const desktop = TIER_BUDGET.desktop;
const budgetMs = (b: TierBudget): number => 1000 / b.targetFps;

describe('the controller with a GPU timer', () => {
  it('leaves a GPU with headroom at the tier maximum and never touches it', () => {
    const run = simulate(desktop, () => ({ fixed: 2, lens: 5 }), 'gpu', 2000);
    expect(run.state.scale).toBe(desktop.lensScaleMax);
    expect(run.state.steps).toBe(desktop.maxSteps);
    expect(run.state.changes).toBe(0);
  });

  it('settles inside its band when full scale costs twice the budget, and then holds still', () => {
    // 2 + 34 ms at full scale: the load dev/post.html produced on the development GPU.
    const run = simulate(desktop, () => ({ fixed: 2, lens: 34 }), 'gpu', 3000);
    expect(inRange(run, desktop)).toBe(true);
    expect(run.lastChange).toBeLessThan(400);
    expect(reversals(run, desktop, 400)).toBe(0);
    const load = (2 + 34 * run.state.scale * run.state.scale) / budgetMs(desktop);
    expect(load).toBeGreaterThan(GPU_LOW - 0.05);
    expect(load).toBeLessThan(GPU_HIGH + 0.05);
    expect(run.state.steps).toBe(desktop.maxSteps);
    console.log(`gpu clock, 36 ms at full scale: settled at scale ${run.state.scale.toFixed(3)} after frame ${run.lastChange}, ${run.state.changes} changes, load ${load.toFixed(2)} of budget`);
  });

  it('goes to the lowest scale and then lowers the step cap, to its floor and no further', () => {
    const run = simulate(desktop, () => ({ fixed: 2, lens: 400 }), 'gpu', 3000);
    expect(inRange(run, desktop)).toBe(true);
    expect(run.state.scale).toBe(desktop.lensScaleMin);
    expect(run.state.steps).toBe(stepFloor(desktop));
    expect(run.state.action).toBe('floor');
    // The scale reached its minimum before the step cap moved at all.
    const firstStepCut = run.steps.findIndex((n) => n < desktop.maxSteps);
    expect(run.scales[firstStepCut - 1]).toBe(desktop.lensScaleMin);
  });

  it('uses the step cap when the lowest scale is not quite enough, and stops there', () => {
    // At scale 0.5 the lens stage is 20 ms: over. A step cap of about two thirds brings it in.
    const run = simulate(desktop, () => ({ fixed: 1, lens: 80 }), 'gpu', 3000);
    expect(run.state.scale).toBe(desktop.lensScaleMin);
    expect(run.state.steps).toBeLessThan(desktop.maxSteps);
    expect(run.state.steps).toBeGreaterThan(stepFloor(desktop));
    expect(reversals(run, desktop, 600)).toBe(0);
    console.log(`gpu clock, 81 ms at full scale: scale ${run.state.scale}, step cap ${run.state.steps} of ${desktop.maxSteps}`);
  });

  it('climbs back when the load goes away: steps first, then scale, slowly', () => {
    const run = simulate(desktop, (f) => ({ fixed: 1, lens: f < 1000 ? 80 : 4 }), 'gpu', 3000);
    expect(run.state.scale).toBe(desktop.lensScaleMax);
    expect(run.state.steps).toBe(desktop.maxSteps);
    // Steps were back at the cap before the scale left its minimum.
    const firstScaleRise = run.scales.findIndex((s, i) => i > 1000 && s > desktop.lensScaleMin);
    expect(run.steps[firstScaleRise - 1]).toBe(desktop.maxSteps);
    // Slowly: no single change raises the scale by more than a twentieth.
    for (let i = 1001; i < run.scales.length; i++) expect(run.scales[i]! / run.scales[i - 1]!).toBeLessThan(1.05);
    expect(reversals(run, desktop, 1000)).toBe(0);
  });

  it('is not moved by one long frame', () => {
    const run = simulate(desktop, (f) => ({ fixed: 2, lens: f % 200 === 150 ? 60 : 5 }), 'gpu', 3000);
    expect(run.state.changes).toBe(0);
  });
});

describe('the controller on the time between frames', () => {
  it('finds the scale that fits a 60 Hz display and stops probing it', () => {
    const run = simulate(desktop, () => ({ fixed: 2, lens: 34 }), 'wall', 12000);
    expect(inRange(run, desktop)).toBe(true);
    // What fits: 2 + 34 s^2 under 16.7 ms, so s under 0.657.
    expect(run.state.scale).toBeLessThan(0.657);
    expect(run.state.scale).toBeGreaterThan(0.55);
    // In the last two minutes at most two probes were tried and undone: no oscillation.
    const late = run.scales.slice(4800);
    let changes = 0;
    for (let i = 1; i < late.length; i++) if (late[i] !== late[i - 1]) changes++;
    expect(changes).toBeLessThanOrEqual(4);
    const missed = run.times.slice(4800).filter((ms) => ms > 20).length;
    expect(missed / 7200).toBeLessThan(0.01);
    console.log(`wall clock, 36 ms at full scale: settled near scale ${run.state.scale.toFixed(3)}; ${changes} changes and ${missed} missed frames in the last 7200 frames`);
  });

  it('waits twice as long before trying a level that has just failed again', () => {
    const run = simulate(desktop, () => ({ fixed: 2, lens: 34 }), 'wall', 30000);
    const undone: number[] = [];
    let previous = run.scales[0]!;
    let rising = false;
    run.scales.forEach((s, i) => {
      if (s > previous) rising = true;
      else if (s < previous && rising) {
        undone.push(i);
        rising = false;
      }
      previous = s;
    });
    // Gaps between failed probes grow: the later ones are at least as far apart as the earlier.
    expect(undone.length).toBeGreaterThan(2);
    const gaps = undone.slice(1).map((f, i) => f - undone[i]!);
    expect(gaps[gaps.length - 1]!).toBeGreaterThan(gaps[0]! * 1.5);
  });

  it('is not moved by single hitches, however long', () => {
    const run = simulate(desktop, (f) => ({ fixed: f % 100 === 50 ? 90 : 4, lens: 3 }), 'wall', 5000);
    expect(run.state.changes).toBe(0);
    const frozen = createAdaptive(desktop);
    for (let i = 0; i < 100; i++) updateAdaptive(frozen, desktop, i % 10 === 0 ? HITCH_MS * 4 : 16.7, 'wall');
    expect(frozen.changes).toBe(0);
  });

  it('does react when every frame is longer than a hitch', () => {
    const state = createAdaptive(desktop);
    for (let i = 0; i < 200; i++) updateAdaptive(state, desktop, HITCH_MS * 2, 'wall');
    expect(state.scale).toBe(desktop.lensScaleMin);
    expect(state.steps).toBe(stepFloor(desktop));
  });

  it('on a recorded trace that only ever fits, creeps to the maximum and stays there', () => {
    const state = createAdaptive(desktop);
    state.scale = 0.6;
    const rng = createRng(7);
    for (let i = 0; i < 6000; i++) updateAdaptive(state, desktop, 16.67 + 0.4 * (rng.next() * 2 - 1), 'wall');
    expect(state.scale).toBe(desktop.lensScaleMax);
  });

  it('on a recorded trace that never fits, goes to the floor and stays in range', () => {
    const state = createAdaptive(desktop);
    const rng = createRng(8);
    for (let i = 0; i < 3000; i++) {
      updateAdaptive(state, desktop, 33.3 + 0.4 * (rng.next() * 2 - 1), 'wall');
      expect(state.scale).toBeGreaterThanOrEqual(desktop.lensScaleMin);
      expect(state.steps).toBeGreaterThanOrEqual(stepFloor(desktop));
    }
    expect(state.scale).toBe(desktop.lensScaleMin);
    expect(state.steps).toBe(stepFloor(desktop));
  });

  it('on a fast display, sees the headroom when the load goes away and climbs back at once', () => {
    // 165 Hz: a light frame is one refresh, 0.36 of the budget, which a 60 Hz display could never show.
    const run = simulate(desktop, (f) => ({ fixed: 2, lens: f < 1500 ? 60 : 1, refresh: 1000 / 165 }), 'wall', 4500);
    const loaded = run.scales[1499]!;
    expect(loaded).toBeLessThan(0.6);
    expect(run.state.scale).toBe(desktop.lensScaleMax);
    // Well inside the time a ceiling from the loaded phase would have lasted, and without
    // waiting ninety frames between steps as a blind probe must.
    expect(run.scales[1500 + 600]).toBe(desktop.lensScaleMax);
    console.log(`wall clock at 165 Hz: scale ${loaded.toFixed(3)} under load, back at ${run.state.scale} ${run.scales.findIndex((s, i) => i > 1500 && s === 1) - 1500} frames after the load went`);
  });

  it('on a fast display, does not sit a little over the budget for ever', () => {
    // 2 + 16 ms at full scale is three refreshes of 6.06 ms: 18.2 ms, 9 percent over, every frame.
    const run = simulate(desktop, () => ({ fixed: 2, lens: 16, refresh: 1000 / 165 }), 'wall', 6000);
    // Left alone it would stay there: 1.09 of the budget is under the threshold for a plain miss.
    const late = run.times.slice(3000);
    const mean = late.reduce((sum, ms) => sum + ms, 0) / late.length;
    expect(mean).toBeLessThan(budgetMs(desktop) * 1.02);
    expect(run.state.scale).toBeLessThan(1);
    expect(run.state.scale).toBeGreaterThan(0.7);
    expect(reversals(run, desktop, 3000)).toBeLessThanOrEqual(2);
    console.log(`wall clock at 165 Hz, 18 ms at full scale: scale ${run.state.scale.toFixed(3)}, mean frame ${mean.toFixed(2)} ms`);
  });

  it('on a 165 Hz display holds 60 frames a second, not 165', () => {
    // The development machine's display. 12 ms of GPU work is two refreshes there: still on budget.
    const run = simulate(desktop, () => ({ fixed: 2, lens: 10, refresh: 1000 / 165 }), 'wall', 3000);
    expect(run.state.scale).toBe(desktop.lensScaleMax);
    expect(run.state.changes).toBe(0);
  });
});

describe('every tier, any GPU', () => {
  it('never leaves the tier range, on either clock', () => {
    const rng = createRng(20261204);
    for (const tier of QUALITY_TIERS) {
      const budget = TIER_BUDGET[tier];
      for (let k = 0; k < 24; k++) {
        const lens = 2 ** (rng.next() * 10 - 1);
        const fixed = rng.next() * 6;
        const swing = rng.next() > 0.5;
        for (const source of ['gpu', 'wall'] as const) {
          const run = simulate(budget, (f) => ({ fixed, lens: swing && f % 800 > 400 ? lens / 6 : lens }), source, 2400, k + 1);
          expect(inRange(run, budget), `${tier} ${source} lens ${lens.toFixed(1)} ms`).toBe(true);
        }
      }
    }
  });

  it('does not adapt a tier whose range is a single value', () => {
    const ultra = TIER_BUDGET.ultra;
    expect(isFixedTier(ultra)).toBe(true);
    expect(stepFloor(ultra)).toBe(ultra.maxSteps);
    const run = simulate(ultra, () => ({ fixed: 2, lens: 200 }), 'gpu', 1000);
    expect(run.state.scale).toBe(1);
    expect(run.state.steps).toBe(ultra.maxSteps);
    expect(run.state.action).toBe('fixed');
    for (const tier of ['phone', 'laptop', 'desktop'] as const) expect(isFixedTier(TIER_BUDGET[tier])).toBe(false);
  });
});

describe('the scale at rest', () => {
  it('is the tier maximum when the controller is already there or has no measurement', () => {
    expect(restScale(createAdaptive(desktop), desktop)).toBe(desktop.lensScaleMax);
  });

  it('is the tier maximum when a frame there would take a few budgets at most', () => {
    const state = createAdaptive(desktop);
    state.scale = 0.5;
    state.load = 0.9;
    // Predicted at full scale: 0.9 * 4 = 3.6 budgets.
    expect(restScale(state, desktop)).toBe(1);
  });

  it('stops short of the maximum when a frame there would take too long to answer a touch', () => {
    const state = createAdaptive(desktop);
    state.scale = 0.5;
    state.load = 2;
    const rest = restScale(state, desktop);
    // 2 * (rest / 0.5)^2 is exactly the limit.
    expect(2 * (rest / 0.5) ** 2).toBeCloseTo(REST_LOAD_LIMIT, 9);
    expect(rest).toBeGreaterThan(0.5);
    expect(rest).toBeLessThan(1);
    state.steps = stepFloor(desktop);
    expect(restScale(state, desktop)).toBe(0.5);
  });
});

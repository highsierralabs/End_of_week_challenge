// The adaptive-resolution controller (architecture.md section 7): it watches the frame time
// and moves the lens stage's resolution inside the tier's range, then the step cap. Pure: it
// is given numbers and keeps numbers, so the Node tests run it against a model of a GPU.
//
// The one thing to know before changing anything: the controller must never chase its own
// tail. Three things keep it from oscillating, and each was put in for a failure the tests
// reproduce: (1) after every change it ignores samples for some frames, because GPU timings
// arrive late and still describe the old resolution; (2) a raise that is followed at once by a
// frame-time miss is undone exactly, and the level that failed becomes a ceiling for a while;
// (3) the ceiling lasts twice as long each time the same probe fails again. On a clock that is
// quantised by the display (no GPU timer), a frame that fits has no visible headroom, so the
// only way to find the limit is to probe it, and (2) and (3) are what make probing rare.
import { type TierBudget } from '../../contracts/render';

/** Where the frame time came from: the GPU's own timer, or the wall time between frames. */
export type TimeSource = 'gpu' | 'wall';

export type AdaptiveAction = 'hold' | 'lower' | 'raise' | 'undo' | 'wait' | 'floor' | 'fixed';

export interface AdaptiveState {
  /** Lens resolution as a fraction of the canvas, per axis, inside the tier's range. */
  scale: number;
  /** Most integration steps a ray may take. */
  steps: number;
  /** Smoothed frame time as a fraction of the budget (1 is exactly on budget). One long frame barely moves it. */
  load: number;
  /** The same, smoothed over only a couple of frames: how far over the budget a miss really is. */
  fast: number;
  /** Frames still to ignore after the last change. */
  cooldown: number;
  /** Frames in a row that fitted the budget (wall clock only). */
  calm: number;
  /** Frames in a row that missed it by a little (wall clock only). */
  strain: number;
  /** The cost level that last failed, or Infinity. A raise may not reach it. */
  ceiling: number;
  /** Frames until the ceiling is lifted. */
  ceilingLeft: number;
  /** How long the next ceiling will last, in frames. */
  ceilingSpan: number;
  /** Frames since the last raise, and what was in force before it. */
  sinceRaise: number;
  beforeScale: number;
  beforeSteps: number;
  /** Frames in a row that were longer than `HITCH_MS`. */
  hitches: number;
  /** Changes made so far, for the debug display and the tests. */
  changes: number;
  /** What the last update did. */
  action: AdaptiveAction;
}

/** With a GPU timer: lower above this share of the budget, raise below `GPU_LOW`, aim for `GPU_AIM`. */
export const GPU_HIGH = 0.85;
export const GPU_LOW = 0.6;
export const GPU_AIM = 0.72;
/** With the wall clock: lower when the smoothed interval is this far over, probe upward when it has stayed under `WALL_CALM`. */
export const WALL_HIGH = 1.12;
export const WALL_CALM = 1.04;
/**
 * Between the two the budget is missed a little, steadily (a display faster than the target
 * shows this: three refreshes of 6 ms where two were wanted). That many frames of it in a row
 * is also a reason to lower.
 */
export const STRAIN_FRAMES = 90;
/**
 * A load this low is headroom that can be seen, on either clock: whatever made an earlier
 * raise fail is over, the ceiling it left is lifted, and a raise need not wait. The wall value
 * must stay under half of `WALL_CALM`: frame intervals come in whole refreshes, so a raise from
 * a load L can at worst land on 2 L, and from under 0.52 that still fits. (At 0.8 a 165 Hz
 * display, whose loads are 0.36, 0.73 and 1.09, lifted its ceiling at 0.73 and tried 1.09
 * again every two seconds, for ever: seen in the tests before this was lowered.)
 */
export const GPU_LIFT = 0.4;
export const WALL_LIFT = 0.52;
/**
 * Weight of a new sample in the smoothed load, and the most one sample may count as. Together
 * they mean one long frame (a garbage collection, a compile) never triggers a change, and two
 * long frames close together do.
 */
const ATTACK = 0.1;
const RELEASE = 0.05;
const SAMPLE_CAP = 2;
/** The quick average follows half of each sample, up to this many budgets. */
const FAST_BLEND = 0.5;
const FAST_CAP = 4;
/** Frames ignored after a change. GPU timings are a few frames old when they arrive. */
export const COOLDOWN_FRAMES = 12;
/** A raise multiplies the scale by this, or the step cap by `STEP_RAISE`. */
const SCALE_RAISE = 1.04;
const STEP_RAISE = 1.08;
/** One lowering takes the cost down to between these fractions of what it was. */
const LOWER_MOST = 0.5;
const LOWER_LEAST = 0.92;
/** On the wall clock, frames that must fit in a row before a probe upward. */
export const PROBE_FRAMES = 90;
/** A miss within this many frames of a raise is blamed on the raise. Longer than `STRAIN_FRAMES` plus the cooldown. */
export const BLAME_FRAMES = 150;
/** A ceiling lasts this long the first time and doubles up to the second value. */
export const CEILING_FRAMES = 1800;
export const CEILING_FRAMES_MAX = 14400;
/** The step cap never goes below this share of the tier's cap. */
export const STEP_FLOOR = 0.5;
/**
 * A frame longer than this is a hitch (a hidden tab, a compile), not a measurement, unless
 * `HITCH_FRAMES` of them come in a row: then the GPU really is that slow and they count.
 */
export const HITCH_MS = 250;
export const HITCH_FRAMES = 3;
/** While nothing moves the picture may take this many frame budgets per frame to refine. */
export const REST_LOAD_LIMIT = 4;

/** A tier whose lens range is a single value was chosen for its quality: nothing adapts. */
export function isFixedTier(budget: TierBudget): boolean {
  return budget.lensScaleMin >= budget.lensScaleMax;
}

/** The lowest step cap the controller may set. */
export function stepFloor(budget: TierBudget): number {
  return isFixedTier(budget) ? budget.maxSteps : Math.max(1, Math.round(budget.maxSteps * STEP_FLOOR));
}

/** Relative cost of a setting: lens pixels times steps. */
function level(scale: number, steps: number): number {
  return scale * scale * steps;
}

/** A controller at the tier's best quality. A slow GPU is found out within a few frames. */
export function createAdaptive(budget: TierBudget): AdaptiveState {
  return {
    scale: budget.lensScaleMax,
    steps: budget.maxSteps,
    load: 0,
    fast: 0,
    cooldown: COOLDOWN_FRAMES,
    calm: 0,
    strain: 0,
    ceiling: Infinity,
    ceilingLeft: 0,
    ceilingSpan: CEILING_FRAMES,
    sinceRaise: Infinity,
    beforeScale: budget.lensScaleMax,
    beforeSteps: budget.maxSteps,
    hitches: 0,
    changes: 0,
    action: isFixedTier(budget) ? 'fixed' : 'hold',
  };
}

function lower(s: AdaptiveState, budget: TierBudget, aim: number): void {
  const floor = stepFloor(budget);
  if (s.sinceRaise <= BLAME_FRAMES) {
    // The raise did it: go back to exactly what worked and do not try that level again soon.
    s.ceiling = level(s.scale, s.steps);
    s.ceilingLeft = s.ceilingSpan;
    s.ceilingSpan = Math.min(s.ceilingSpan * 2, CEILING_FRAMES_MAX);
    s.scale = s.beforeScale;
    s.steps = s.beforeSteps;
    s.sinceRaise = Infinity;
    s.load = aim;
    s.fast = aim;
    s.cooldown = COOLDOWN_FRAMES;
    s.calm = 0;
    s.changes++;
    s.action = 'undo';
    return;
  }
  // Cost goes with lens pixels and with steps, so the cut wanted is a cut in their product.
  // Its size comes from the quick average: the slow one says that the budget is missed, not by how much.
  const cut = Math.min(LOWER_LEAST, Math.max(LOWER_MOST, aim / Math.max(s.fast, s.load)));
  if (s.scale > budget.lensScaleMin) {
    s.scale = Math.max(budget.lensScaleMin, s.scale * Math.sqrt(cut));
  } else if (s.steps > floor) {
    s.steps = Math.max(floor, Math.floor(s.steps * cut));
  } else {
    s.action = 'floor';
    return;
  }
  s.load = aim;
  s.fast = aim;
  s.cooldown = COOLDOWN_FRAMES;
  s.calm = 0;
  s.changes++;
  s.action = 'lower';
}

function raise(s: AdaptiveState, budget: TierBudget, source: TimeSource): void {
  let scale = s.scale;
  let steps = s.steps;
  // In the reverse order of lowering: the step cap comes back first, then the resolution.
  if (steps < budget.maxSteps) steps = Math.min(budget.maxSteps, Math.ceil(steps * STEP_RAISE));
  else if (scale < budget.lensScaleMax) scale = Math.min(budget.lensScaleMax, scale * SCALE_RAISE);
  else {
    s.action = 'hold';
    return;
  }
  if (level(scale, steps) >= s.ceiling * 0.999) {
    s.action = 'hold';
    return;
  }
  const ratio = level(scale, steps) / level(s.scale, s.steps);
  s.beforeScale = s.scale;
  s.beforeSteps = s.steps;
  s.scale = scale;
  s.steps = steps;
  s.sinceRaise = 0;
  // A GPU time can be predicted; a display-quantised interval cannot, so it is left to be measured.
  if (source === 'gpu') {
    s.load *= ratio;
    s.fast = s.load;
  }
  s.cooldown = COOLDOWN_FRAMES;
  s.calm = 0;
  s.changes++;
  s.action = 'raise';
}

/**
 * Feed one frame's time in milliseconds. Changes `state.scale` and `state.steps` in place, at
 * most one of them and at most once per `COOLDOWN_FRAMES`. Allocates nothing.
 */
export function updateAdaptive(s: AdaptiveState, budget: TierBudget, ms: number, source: TimeSource): void {
  if (isFixedTier(budget)) {
    s.scale = budget.lensScaleMax;
    s.steps = budget.maxSteps;
    s.action = 'fixed';
    return;
  }
  if (!(ms > 0)) return;
  if (ms > HITCH_MS) {
    if (++s.hitches < HITCH_FRAMES) return;
  } else s.hitches = 0;
  if (s.sinceRaise < Infinity) s.sinceRaise++;
  if (s.ceilingLeft > 0 && --s.ceilingLeft === 0) s.ceiling = Infinity;
  // A raise that outlived the blame window worked. If it was made with no ceiling in force,
  // the conditions have really changed and the next ceiling starts short again.
  if (s.sinceRaise > BLAME_FRAMES && s.sinceRaise < Infinity) {
    if (s.ceiling === Infinity) s.ceilingSpan = CEILING_FRAMES;
    s.sinceRaise = Infinity;
  }
  if (s.cooldown > 0) {
    s.cooldown--;
    s.action = 'wait';
    return;
  }

  const raw = ms / (1000 / budget.targetFps);
  const load = Math.min(raw, SAMPLE_CAP);
  s.load = s.load === 0 ? load : s.load + (load > s.load ? ATTACK : RELEASE) * (load - s.load);
  s.fast = s.fast === 0 ? Math.min(raw, FAST_CAP) : s.fast + FAST_BLEND * (Math.min(raw, FAST_CAP) - s.fast);
  const high = source === 'gpu' ? GPU_HIGH : WALL_HIGH;
  const aim = source === 'gpu' ? GPU_AIM : 1;
  if (s.ceiling !== Infinity && s.load < (source === 'gpu' ? GPU_LIFT : WALL_LIFT)) {
    s.ceiling = Infinity;
    s.ceilingLeft = 0;
    s.ceilingSpan = CEILING_FRAMES;
  }
  if (s.load > high) {
    s.strain = 0;
    lower(s, budget, aim);
    return;
  }
  if (source === 'gpu') {
    if (s.load < GPU_LOW) raise(s, budget, source);
    else s.action = 'hold';
    return;
  }
  if (s.load < WALL_CALM) {
    s.strain = 0;
    s.calm++;
    if (s.calm >= PROBE_FRAMES || s.load < WALL_LIFT) raise(s, budget, source);
    else s.action = 'hold';
  } else if (++s.strain >= STRAIN_FRAMES) {
    s.strain = 0;
    lower(s, budget, aim);
  } else {
    s.calm = 0;
    s.action = 'hold';
  }
}

/**
 * The lens scale to use while nothing moves: the tier's maximum, unless a frame at the maximum
 * would be predicted to take more than `REST_LOAD_LIMIT` frame budgets, in which case the
 * largest scale that stays under that. Never below the scale in force. The step cap at rest is
 * the tier's own.
 */
export function restScale(s: AdaptiveState, budget: TierBudget): number {
  const max = budget.lensScaleMax;
  if (s.scale >= max || !(s.load > 0)) return max;
  const predicted = s.load * level(max, budget.maxSteps) / level(s.scale, s.steps);
  if (predicted <= REST_LOAD_LIMIT) return max;
  return Math.min(max, Math.max(s.scale, max * Math.sqrt(REST_LOAD_LIMIT / predicted)));
}

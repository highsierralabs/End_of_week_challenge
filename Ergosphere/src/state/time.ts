// Time controls: the warp ladder and the clock that turns each animation frame into the
// simulation time the worker is asked to reach (architecture.md section 4, "the frame is the
// clock").
//
// The one thing to know before changing anything: the clock counts forward by itself and uses
// the snapshot's time only as a ceiling, never as a floor. A snapshot can be stale: one that
// left the worker before an undo arrives after it and carries a later time than the scene just
// loaded. Raising the target to a snapshot's time would then throw the world forward past the
// moment the visitor undid to. The floor is the time of the scene last loaded instead.
import { SIM_TIME_S } from '../contracts/units';

/** The range of the time warp, in simulation seconds per wall second (architecture.md section 4). */
export const WARP_MIN = 1e-6;
export const WARP_MAX = 1e9;

/** The longest frame that counts, in wall seconds: a tab that was in the background does not leap ahead. */
export const MAX_FRAME_S = 0.1;

/** How much wall time one press of "step" stands for. */
export const STEP_WALL_S = 1 / 60;

/** A warp inside the allowed range; anything that is not a positive number becomes 1. */
export function clampWarp(warp: number): number {
  if (!Number.isFinite(warp) || warp <= 0) return 1;
  return Math.min(Math.max(warp, WARP_MIN), WARP_MAX);
}

/**
 * The next warp up (`direction` 1) or down (-1) on the ladder 1, 2, 5, 10, ... of each decade.
 * A warp that is between two rungs moves to the nearest rung in that direction.
 */
export function nextWarp(warp: number, direction: 1 | -1): number {
  const from = clampWarp(warp);
  const decade = Math.floor(Math.log10(from));
  let best: number | null = null;
  for (let e = decade - 1; e <= decade + 1; e++) {
    for (const mantissa of [1, 2, 5]) {
      // Written as decimal text so a rung is the exact double of "2e-6", not 2 * 1e-6.
      const rung = Number(`${mantissa}e${e}`);
      if (direction === 1 ? rung > from * (1 + 1e-9) && (best === null || rung < best) : rung < from * (1 - 1e-9) && (best === null || rung > best)) best = rung;
    }
  }
  return clampWarp(best ?? from);
}

/** Simulation time units per wall second at this warp. */
export function simRate(warp: number): number {
  return clampWarp(warp) / SIM_TIME_S;
}

export interface Clock {
  /** A scene with this simulation time was just loaded: start counting from it. */
  reset(t: number): void;
  /** Ask for one step; the next `target` call while paused returns a time one step ahead. */
  requestStep(): void;
  /**
   * The simulation time to ask the worker for this frame. Call it once per animation frame.
   * `frameDt` is the frame's wall time in seconds, `reached` the time of the newest snapshot
   * (null before the first one).
   */
  target(frameDt: number, reached: number | null, paused: boolean, warp: number): number;
}

export function createClock(): Clock {
  let loadT = 0;
  let target = 0;
  let stepPending = false;
  /** While paused after a step, the time that step asked for: the world may still be on its way there. */
  let stepTarget = -Infinity;
  /** The latest time asked for since the scene was loaded: the world may be on its way there (T22 Rev 5). */
  let asked = 0;

  return {
    reset(t) {
      loadT = Number.isFinite(t) ? t : 0;
      target = loadT;
      asked = loadT;
      stepPending = false;
      stepTarget = -Infinity;
    },
    requestStep() {
      stepPending = true;
    },
    target(frameDt, reached, paused, warp) {
      const rate = simRate(warp);
      const base = reached !== null && Number.isFinite(reached) ? Math.max(reached, loadT) : loadT;
      if (paused) {
        // Stop where the world is, or where the last step is taking it. `min` and not
        // assignment: see the note at the top.
        target = Math.min(target, Math.max(base, stepTarget));
        if (stepPending) {
          stepPending = false;
          target += STEP_WALL_S * rate;
          stepTarget = target;
        }
        asked = Math.max(asked, target);
        return target;
      }
      stepPending = false;
      stepTarget = -Infinity;
      const dt = Number.isFinite(frameDt) ? Math.min(Math.max(frameDt, 0), MAX_FRAME_S) : 0;
      // The lead over what the worker reached is capped too, so a worker that cannot keep up
      // builds no debt: lowering the warp or pausing takes effect at once. A world ahead of the
      // clock that this clock asked for (an advance sent at the old warp, answered after the warp
      // was lowered) is where counting goes on from: otherwise every later request falls behind
      // the world and time stands still (T22 Rev 5, review finding 3). A snapshot later than
      // anything asked since the load is stale and is still not followed (see the note at the top).
      const from = reached !== null && Number.isFinite(reached) && reached > target && reached <= asked ? reached : target;
      target = Math.min(from + dt * rate, base + MAX_FRAME_S * rate);
      asked = Math.max(asked, target);
      return target;
    },
  };
}

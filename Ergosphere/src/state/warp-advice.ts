// Time warp that follows the scene (plan T13 Rev 6, visitor QA): the warp a throw should run at
// so its closest approach comes in a watchable time, and the factor a hole's natural time scale
// changed by when its mass is edited. Pure: no page, no clock.
//
// The one thing to know before changing anything: nothing here changes the warp. The store
// (store.ts) applies or offers what these functions suggest, always with a visible note and a
// one-step undo, and only offers while a guided panel (a mission, the tour) is on screen, because
// a mission's warp is part of the mission. The time scale used for a hole is the period of its
// innermost stable circular orbit, which grows in proportion to the mass at a fixed spin.
import { SIM_TIME_S } from '../contracts/units';
import { type KerrHole } from '../physics/kerr/field';
import { circularOmega, iscoRadius } from '../physics/kerr/radii';
import { clampWarp } from './time';

/** Wall seconds a throw's closest approach is brought to when the warp is adapted. */
export const APPROACH_WALL_S = 15;
/** Above this many wall seconds to the closest approach, the warp is raised (the visitor would see nothing happen). */
export const APPROACH_SLOW_S = 30;
/** Below this many wall seconds, a slower warp is offered, never applied: some visitors want it quick. */
export const APPROACH_FAST_S = 2;
/** A hole's time scale must change by at least this factor before the warp follows it. */
export const RESCALE_FACTOR = 10;

/** What the store suggests about the warp, for the time bar to show. */
export interface WarpAdvice {
  /** Counts suggestions, so a view can tell a new one from the last. */
  readonly id: number;
  /** Why: a throw (`waitS` is its closest approach, in simulation seconds) or a hole's mass edited (`factor` is how much slower its time scale became). */
  readonly reason: { readonly kind: 'throw'; readonly waitS: number; readonly name: string } | { readonly kind: 'mass'; readonly factor: number; readonly name: string };
  /** The warp suggested, simulation seconds per wall second. */
  readonly warp: number;
  /** The warp before it: what Undo goes back to. */
  readonly previous: number;
  /** True when the warp was changed; false when it is only offered. */
  readonly applied: boolean;
}

/**
 * The part of the store a tool asks for advice through. Not in the frozen contract: the shell
 * spreads the store into the services it hands tools, so a tool looks for this method and does
 * without it when it is missing (a test's stand-in services).
 */
export interface ApproachAdvisor {
  /** A body was thrown whose closest approach is `waitS` simulation seconds away. */
  adviseApproach(waitS: number, name: string): WarpAdvice | null;
}

/** The advisor in a services object, or null when it has none. */
export function approachAdvisorOf(app: object): ApproachAdvisor | null {
  const f = (app as Partial<ApproachAdvisor>).adviseApproach;
  return typeof f === 'function' ? (app as ApproachAdvisor) : null;
}

/** The rung of the 1, 2, 5 ladder nearest `warp` in ratio, inside the warp's range. */
export function nearestRung(warp: number): number {
  const w = clampWarp(warp);
  const decade = Math.floor(Math.log10(w));
  let best = w;
  let bestGap = Infinity;
  for (let e = decade - 1; e <= decade + 1; e++) {
    for (const m of [1, 2, 5]) {
      // Written as text so the rung is the exact double of "2e-6", as the ladder in time.ts does.
      const rung = Number(`${m}e${e}`);
      const gap = Math.abs(Math.log(rung / w));
      if (gap < bestGap) { best = rung; bestGap = gap; }
    }
  }
  return clampWarp(best);
}

/**
 * The warp to suggest for a closest approach `waitS` simulation seconds away, when the warp now
 * is `warp`; null when the approach already comes in a watchable time or the wait is unusable.
 * `apply` says whether to change the warp (too slow) or only offer it (too fast).
 */
export function warpForApproach(waitS: number, warp: number): { readonly warp: number; readonly apply: boolean } | null {
  if (!(waitS > 0) || !Number.isFinite(waitS) || !(warp > 0)) return null;
  const wall = waitS / warp;
  if (wall >= APPROACH_FAST_S && wall <= APPROACH_SLOW_S) return null;
  const next = nearestRung(waitS / APPROACH_WALL_S);
  if (Math.abs(Math.log(next / warp)) < 1e-9) return null;
  return { warp: next, apply: wall > APPROACH_SLOW_S };
}

/**
 * A hole's natural time scale in seconds: the period of its prograde innermost stable circular
 * orbit, 2 pi / Omega at r_isco (Bardeen, Press and Teukolsky 1972, ApJ 178, 347, eqs 2.16 and
 * 2.21, through src/physics/kerr). About 92 M without spin, about 15 M at a spin of 0.998.
 * Null for a mass that is not a positive number.
 */
export function holeTimeScaleS(mass: number, spin: number): number | null {
  if (!(mass > 0) || !Number.isFinite(mass)) return null;
  const chi = Number.isFinite(spin) ? Math.min(Math.max(Math.abs(spin), 0), 1) : 0;
  const hole: KerrHole = { mass, a: chi * mass };
  const r = iscoRadius(hole, 1);
  const omega = Math.abs(circularOmega(r, hole, 1));
  if (!(omega > 0)) return null;
  return ((2 * Math.PI) / omega) * SIM_TIME_S;
}

/**
 * How close to RESCALE_FACTOR counts as reaching it (Rev 8, final review finding 5): an exact
 * tenfold mass edit gives periods whose ratio rounds to a hair under ten (9.999999999999998 for
 * 10 to 100 solar masses), and the visitor asked for exactly ten.
 */
const RESCALE_TOLERANCE = 1e-9;

/** The factor to scale the warp by when a hole's time scale went from `before` to `after`; null below `RESCALE_FACTOR` either way. */
export function rescaleFactor(before: number, after: number): number | null {
  if (!(before > 0) || !(after > 0)) return null;
  const f = after / before;
  return f >= RESCALE_FACTOR * (1 - RESCALE_TOLERANCE) || f <= (1 + RESCALE_TOLERANCE) / RESCALE_FACTOR ? f : null;
}

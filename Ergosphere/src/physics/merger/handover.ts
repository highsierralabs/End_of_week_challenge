// When the simulated inspiral of two black holes ends and the merger model takes over
// (architecture.md section 5.6, plan T24): the post-Newtonian equations that shrink the orbit
// are an expansion in the orbital speed, and they stop meaning anything where the last stable
// orbit ends.
//
// The one thing to know before changing anything: the hand-over is tied to the dynamics, not
// chosen freely. Plan T07 (Rev 2) carries the 3.5PN and tail terms at full weight down to a
// separation of 12 total masses and fades them out between 12 M and 8 M, "so that a close pair
// keeps falling in" when no merger model is running. At 12 M an equal-mass pair closes,
// averaged over eight orbits, within 4 percent of Peters' rate for its frequency; left to the
// simulation it is closing at three times Peters' rate by 8.16 M and touches one orbit later
// (tests/physics/merger/handover.test.ts measures both). The first detected merger took about
// 0.2 s from 35 Hz to its peak; handed over at 12 M the chain gives 0.16 s (the slow test), at
// 8.16 M between 0.06 and 0.10 s depending on how the rate is read off the orbit (measured
// while this was written). So the pair is taken over at 12 M, where the
// simulation is last at its full order. The test is on the post-Newtonian expansion parameter,
// the larger of the relative speed v/c and sqrt(M / r): on a circular orbit sqrt(M / r) is the
// larger and passes the threshold exactly at 12 M; a fast close pass of an eccentric pair
// trips the other half.
import { cross, dot, norm, type Vec3, ZERO3 } from '../../contracts/math';
import { LIGHT_RATIO } from '../../contracts/physics';
import { kerrHole } from '../kerr/field';
import { circularOmega, iscoRadius } from '../kerr/radii';
import { remnant } from './remnant';

/** Two holes at one moment: masses, dimensionless spins, and hole 1 relative to hole 2. */
export interface PairState {
  readonly m1: number;
  readonly m2: number;
  readonly chi1?: Vec3;
  readonly chi2?: Vec3;
  readonly pos: Vec3;
  readonly vel: Vec3;
}

/** The separation, in gravitational radii of the total mass, at which a circular pair is handed over: where plan T07's highest orders begin to be faded out (its `FADE_FROM`, 1/12). */
export const HANDOVER_RADII = 12;
/**
 * The value of the post-Newtonian expansion parameter, max(v/c, sqrt(M / r)), above which the
 * simulated orbit is handed over: sqrt(1/12) = 0.289. (Plan T24 first said "a threshold near
 * 0.35", which is 8.16 M; Rev 2 moved it, for the reason at the top of this file.)
 */
export const HANDOVER_SPEED = Math.sqrt(1 / HANDOVER_RADII);
/** Closer than this many gravitational radii of the total mass, the two horizons touch: 2 M is the sum of the horizon radii of two holes without spin. */
export const CONTACT_RADII = 2;

export type HandOverReason = 'contact' | 'isco-frequency' | 'speed';

/** Angular velocity of the line joining the two holes: |r x v| / r^2. */
export function orbitalFrequency(pos: Vec3, vel: Vec3): number {
  const r2 = dot(pos, pos);
  return r2 > 0 ? norm(cross(pos, vel)) / r2 : 0;
}

/**
 * The orbital frequency of the innermost stable circular orbit of the hole this pair will
 * become: the remnant's mass and spin from the fits (remnant.ts), the spin taken along the
 * orbit's axis, and plan T02's formulas for the orbit.
 */
export function remnantIscoFrequency(state: PairState): number {
  const rem = remnant(state.m1, state.m2, state.chi1 ?? ZERO3, state.chi2 ?? ZERO3, state);
  if (!(rem.mass > 0)) return Infinity;
  const hole = kerrHole(rem.mass, dot(rem.chi, rem.orbitAxis));
  return Math.abs(circularOmega(iscoRadius(hole, 1), hole, 1));
}

/**
 * Why the merger model should take this pair over now, or null if the simulation should keep
 * it. In order: the horizons touch; or the pair is bound and its orbital frequency has reached
 * that of the remnant's innermost stable orbit; or it is bound and the expansion parameter
 * max(v/c, sqrt(M / r)) has passed `HANDOVER_SPEED`.
 *
 * A hole less than a thousandth of its partner's mass is never handed over: it moves on the
 * partner's geodesics and is absorbed at the horizon by the dynamics' own detectors. An
 * unbound pair is handed over only on contact, so a fast fly-by is left alone. Call this
 * between integrator steps, not inside a force loop: it allocates.
 */
export function handOverReason(state: PairState): HandOverReason | null {
  const { m1, m2, pos, vel } = state;
  if (!(m1 > 0) || !(m2 > 0)) return null;
  if (Math.min(m1, m2) < LIGHT_RATIO * Math.max(m1, m2)) return null;
  const total = m1 + m2;
  const r = norm(pos);
  if (!Number.isFinite(r)) return null;
  if (r <= CONTACT_RADII * total) return 'contact';
  const v2 = dot(vel, vel);
  if (!(v2 < (2 * total) / r)) return null;
  if (orbitalFrequency(pos, vel) >= remnantIscoFrequency(state)) return 'isco-frequency';
  if (Math.max(v2, total / r) >= HANDOVER_SPEED * HANDOVER_SPEED) return 'speed';
  return null;
}

/** True when the merger model should take this pair over now (see `handOverReason`). */
export function shouldHandOver(state: PairState): boolean {
  return handOverReason(state) !== null;
}

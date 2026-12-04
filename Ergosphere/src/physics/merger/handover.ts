// When the simulated inspiral of two black holes ends and the merger model takes over
// (architecture.md section 5.6, plan T24): the post-Newtonian equations that shrink the orbit
// are an expansion in the orbital speed, and they stop meaning anything where the last stable
// orbit ends.
//
// The one thing to know before changing anything: the "speed" that is tested is the
// post-Newtonian expansion parameter, the larger of the relative speed v/c and sqrt(M / r), not
// the speed alone. On a circular orbit the two agree in Newton's theory, but with the orders of
// the expansion the dynamics carry today (1PN and 2.5PN, plan T07) an equal-mass pair never
// moves faster than 0.265 c: its speed peaks near 8 M of separation, and below that the
// truncated 1PN force weakens until the pair stalls near 4.5 M, where it changes sign (measured
// while this was written; tests/physics/merger/handover.test.ts keeps the numbers). The
// sqrt(M / r) half of the test takes the pair over at 8.16 M, just before that. For comparable
// masses this is early for the merger waveform (waveform.ts bridges the gap and says so), and
// the tests of the waveform's energy and of `skipTo` were measured at this value.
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

/**
 * The value of the post-Newtonian expansion parameter, max(v/c, sqrt(M / r)), above which the
 * simulated orbit is handed over (plan T24: "a threshold near 0.35"). For a circular pair that
 * is a separation of M / 0.35^2 = 8.16 gravitational radii of the total mass.
 */
export const HANDOVER_SPEED = 0.35;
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

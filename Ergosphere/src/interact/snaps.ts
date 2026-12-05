// The throw tool's snaps (plan T20): turn a free drag into a circular orbit, an escape
// (parabolic) orbit, an orbit with a chosen closest approach, or a head-on fall.
//
// The one thing to know before changing anything: the snaps choose a velocity *relative to the
// body the throw goes round*, and they use the same two descriptions of an orbit the simulation
// uses. Far from a hole, or about anything that is not a hole, that is Kepler's (plan T07's
// formulas, with the sum of the two masses). For a light body close to a hole it is the hole's
// geodesics: the closest approach is the place where a body with the same conserved energy and
// angular momentum (plan T02's `momentumFromVelocity`) has no radial motion, about a hole of
// the same mass without spin. No formula for the orbit is written here: the two constants and
// the meaning of a turning point are all it uses. That is exact for a hole without spin and
// only about right for one with spin; the predicted path, which uses the real forces, shows the
// visitor what the throw will actually do.
import { add, dot, norm, normalize, scale, sub, type Vec3 } from '../contracts/math';
import { kerrHole } from '../physics/kerr/field';
import { momentumFromVelocity, properTimeRate } from '../physics/kerr/geodesic';
import { tangentAbout } from './geometry';

export const SNAPS = ['free', 'circular', 'parabolic', 'periapsis', 'head-on'] as const;
export type Snap = (typeof SNAPS)[number];

export const SNAP_LABELS: Readonly<Record<Snap, string>> = {
  free: 'Free',
  circular: 'Circular orbit',
  parabolic: 'Escape speed',
  periapsis: 'Closest approach',
  'head-on': 'Head-on',
};

export interface SnapInput {
  /** Where the body is, relative to the centre it goes round. */
  readonly rel: Vec3;
  /** The way the visitor dragged, as a unit vector in the scene; null for no drag. */
  readonly dir: Vec3 | null;
  /** The speed the drag's length asks for, relative to the centre. */
  readonly speed: number;
  /** Unit normal of the working plane. */
  readonly normal: Vec3;
  /** Sum of the two masses. */
  readonly mu: number;
  /** The local circular speed (speed.ts). */
  readonly circular: number;
  /** True when the body would move on the centre's geodesics (a light body near a hole). */
  readonly geodesic: boolean;
  /** The closest approach the 'periapsis' snap aims for, as a distance from the centre. */
  readonly periapsis: number;
}

export interface Snapped {
  /** Velocity relative to the centre. */
  readonly vel: Vec3;
  /** The snap that was applied; 'free' when the one asked for could not be. */
  readonly applied: Snap;
  /** Why a snap could not be applied, in a visitor's words; null otherwise. */
  readonly note: string | null;
}

/** The velocity of a free throw: the drag's direction at the drag's speed. */
function free(input: SnapInput): Vec3 {
  return input.dir ? scale(input.dir, input.speed) : [0, 0, 0];
}

/** The way round the working plane's normal the drag goes: +1 with it, -1 against; +1 for no drag. */
function senseOf(input: SnapInput, tangent: Vec3): 1 | -1 {
  return input.dir && dot(input.dir, tangent) < 0 ? -1 : 1;
}

/**
 * sin^2 of the angle between the velocity and the line to the centre that gives a Kepler orbit
 * its closest approach at `q`, for a body at distance `r` moving at `speed`. From the two
 * conserved quantities: the angular momentum r v sin(phi) equals q v_q, and v_q^2 is
 * v^2 + 2 mu (1/q - 1/r), which is the conservation of plan T07's `specificEnergy`
 * (v^2 / 2 - mu / r) between the two places. The test checks the result against T07's
 * `elementsFromState`. Above 1 or not a number: no such orbit.
 */
export function keplerAimSin2(r: number, speed: number, q: number, mu: number): number {
  if (!(r > 0) || !(speed > 0) || !(q > 0) || !(mu >= 0)) return NaN;
  return ((q * q) / (r * r)) * (1 + (2 * mu * (1 / q - 1 / r)) / (speed * speed));
}

/** Energy and angular momentum per unit rest mass of a body at (r, 0, 0) with velocity (vr, vt, 0) about a hole of mass `mass` without spin; null where the velocity is not slower than light there. */
function constants(r: number, vr: number, vt: number, mass: number): { readonly energy: number; readonly angMom: number } | null {
  const hole = kerrHole(mass, 0);
  const x: Vec3 = [r, 0, 0];
  const v: Vec3 = [vr, vt, 0];
  if (!(properTimeRate(x, v, hole) > 0)) return null;
  const p = momentumFromVelocity(x, v, hole);
  const energy = -p[0];
  const angMom = r * p[2];
  return Number.isFinite(energy) && Number.isFinite(angMom) ? { energy, angMom } : null;
}

/**
 * The energy per unit rest mass of a body at radius `r` about a hole without spin that has
 * angular momentum `angMom` and no radial motion: the least energy with which a body of that
 * angular momentum can be at `r` at all. Found by trying sideways speeds until plan T02's
 * momentum gives the angular momentum asked for, so no orbit formula is repeated here. Infinity
 * where no speed below light's reaches that angular momentum (inside the horizon, or too much
 * angular momentum for the place).
 */
export function turningEnergy(r: number, angMom: number, mass: number): number {
  const want = Math.abs(angMom);
  let lo = 0;
  let hi = 1;
  let found = false;
  for (let i = 0; i < 70; i++) {
    const mid = 0.5 * (lo + hi);
    const c = constants(r, 0, mid, mass);
    // Faster than light can go there: more angular momentum than any body could have.
    if (!c || c.angMom > want) hi = mid;
    else {
      lo = mid;
      found = true;
    }
  }
  if (!found && want > 0) return Infinity;
  const c = constants(r, 0, lo, mass);
  if (!c) return Infinity;
  // The speed found must really carry the angular momentum asked for (it cannot when the
  // search ran into light speed first).
  return Math.abs(c.angMom - want) <= 1e-9 * Math.max(want, 1e-300) + 1e-12 * mass ? c.energy : Infinity;
}

/**
 * The angle between the velocity and the inward line to a hole (radians, 0 to pi/2) that puts
 * the closest approach of a light body's geodesic at `q`. `inward` is whether the body starts
 * out moving towards the hole. Null when no angle does: the body is already inside `q`, is too
 * slow to hold off that far out, or would fall in before turning.
 */
export function geodesicAimAngle(r: number, speed: number, q: number, mass: number, inward: boolean): number | null {
  if (!(q > 0) || !(q < r) || !(speed > 0) || !(mass > 0)) return null;
  const sign = inward ? -1 : 1;
  // How much more energy the throw has than a body resting radially at `q` with its angular
  // momentum: positive means it passes `q`, zero means it turns round exactly there.
  const spare = (phi: number): number => {
    const c = constants(r, sign * speed * Math.cos(phi), speed * Math.sin(phi), mass);
    if (!c) return NaN;
    const least = turningEnergy(q, c.angMom, mass);
    return least === Infinity ? -1 : c.energy - least;
  };
  // Aimed straight at the hole the body passes `q`; thrown sideways it must turn before it.
  let lo = 0;
  let hi = Math.PI / 2;
  if (!(spare(lo) > 0) || !(spare(hi) < 0)) return null;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    const f = spare(mid);
    if (!Number.isFinite(f)) return null;
    if (f > 0) lo = mid;
    else hi = mid;
  }
  const phi = 0.5 * (lo + hi);
  const c = constants(r, sign * speed * Math.cos(phi), speed * Math.sin(phi), mass);
  if (!c) return null;
  // `q` must be the turning point the body meets on the way in, not the one on the far side of
  // the barrier that turns it (the two lie close together when the throw nearly falls in): just
  // outside `q` the throw must have energy to spare, and so everywhere from there out to r.
  if (!(c.energy > turningEnergy(q * (1 + 1e-4), c.angMom, mass))) return null;
  for (let k = 1; k < 24; k++) {
    const rr = q * Math.pow(r / q, k / 24);
    if (!(c.energy > turningEnergy(rr, c.angMom, mass))) return null;
  }
  return phi;
}

/** Apply a snap to a drag. A snap that cannot be applied falls back to the free throw and says why. */
export function applySnap(snap: Snap, input: SnapInput): Snapped {
  const r = norm(input.rel);
  if (snap === 'free' || !(r > 0) || !(input.mu > 0)) return { vel: free(input), applied: 'free', note: null };
  const rHat = scale(input.rel, 1 / r);
  const tangent = tangentAbout(input.normal, rHat);
  const sense = senseOf(input, tangent);

  if (snap === 'circular') {
    if (!(input.circular > 0)) return { vel: free(input), applied: 'free', note: 'There is no circular orbit from here.' };
    return { vel: scale(tangent, sense * input.circular), applied: 'circular', note: null };
  }
  if (snap === 'parabolic') {
    // Newton's escape speed along the drag: eccentricity exactly 1 whatever the direction.
    const along = input.dir ?? scale(tangent, sense);
    return { vel: scale(along, Math.sqrt((2 * input.mu) / r)), applied: 'parabolic', note: null };
  }
  if (snap === 'head-on') {
    const speed = input.speed > 0 ? input.speed : input.circular;
    return { vel: scale(rHat, -speed), applied: 'head-on', note: null };
  }

  // Closest approach: keep the drag's speed, turn the aim.
  const speed = input.speed;
  const q = input.periapsis;
  if (!(speed > 0)) return { vel: free(input), applied: 'free', note: 'Drag to set a speed: the closest approach depends on it.' };
  if (!(q > 0) || !(q < r)) return { vel: free(input), applied: 'free', note: 'The body is already inside that closest approach.' };
  const inward = !input.dir || dot(input.dir, rHat) <= 0;
  let phi: number | null;
  if (input.geodesic) {
    phi = geodesicAimAngle(r, speed, q, input.mu, inward);
    if (phi === null) return { vel: free(input), applied: 'free', note: 'No aim at this speed turns round at that distance: the body falls in, or is too slow to hold off that far out.' };
  } else {
    const s2 = keplerAimSin2(r, speed, q, input.mu);
    if (!(s2 >= 0) || !(s2 <= 1)) return { vel: free(input), applied: 'free', note: 'At this speed the body cannot stay that far out. Drag further, or ask for a closer approach.' };
    phi = Math.asin(Math.sqrt(s2));
  }
  const radialPart = scale(rHat, (inward ? -1 : 1) * speed * Math.cos(phi));
  const sideways = scale(tangent, sense * speed * Math.sin(phi));
  return { vel: add(radialPart, sideways), applied: 'periapsis', note: null };
}

/** The drag direction made to lie in the working plane, or null when it has no part in it. */
export function planarDirection(from: Vec3, to: Vec3, normal: Vec3): Vec3 | null {
  const d = sub(to, from);
  const flat = sub(d, scale(normal, dot(d, normal)));
  return norm(flat) > 0 ? normalize(flat) : null;
}

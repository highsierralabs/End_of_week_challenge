// What the ship's present path will do if the engines stay off (plan T19): its constants of
// motion, where it turns round, whether it is bound, passing or plunging, and how much of its
// own time is left before it reaches a given radius.
//
// The one thing to know before changing anything: two independent routes are used on purpose.
// The turning points come from the constants of motion and the radial potential of Kerr, a
// closed form; the time left comes from integrating the same geodesic equation the worker
// integrates (T02's `geodesicAccelInto`), with T02's own Runge-Kutta stepper. The tests check
// each against the other: a path the potential calls bound must turn where the integration
// turns. Everything is in the hole's own frame; every radius is the Boyer-Lindquist r, which is
// also the Kerr-Schild r.
//
// Sources: section and equation numbers of Misner, Thorne and Wheeler (1973) in this file are
// cited from memory; the book was not at hand. Each formula so cited is held by a test against
// T02's metric or a closed form, named beside it.
import { type Vec3 } from '../../contracts/math';
import { ksRadius, type KerrHole } from '../kerr/field';
import { constantsOfMotion, geodesicAccelInto, momentumFromVelocity, type ConstantsOfMotion } from '../kerr/geodesic';
import { createStepper } from '../kerr/integrate';
import { horizonRadius } from '../kerr/radii';
import { clockRate } from './frame';

/** The constants of the geodesic through `x` with coordinate velocity `v`, per unit rest mass (T02's functions, joined). */
export function orbitConstants(x: Vec3, v: Vec3, hole: KerrHole): ConstantsOfMotion {
  return constantsOfMotion(x, momentumFromVelocity(x, v, hole), hole);
}

/**
 * The radial potential of a timelike Kerr geodesic of unit rest mass:
 *   R(r) = [E (r^2 + a^2) - a L]^2 - Delta [r^2 + (L - a E)^2 + Q],  Delta = r^2 - 2 M r + a^2,
 * with (Sigma dr/dtau)^2 = R (Bardeen, Press and Teukolsky 1972, ApJ 178, 347, eqs 2.9a and
 * 2.10; Carter 1968). The motion is where R >= 0 and turns round where R = 0. The paper could
 * not be opened while this was written: the formula is from memory and is therefore held by
 * tests/physics/probe/orbit.test.ts, which compares R with (Sigma dr/dtau)^2 computed from
 * T02's metric at random states, and its roots with the turning points of integrated paths.
 *
 * Written out as a quartic, so that a root search does not subtract large squares:
 *   R = (E^2 - 1) r^4 + 2 M r^3 + [a^2 (E^2 - 1) - L^2 - Q] r^2 + 2 M [(L - a E)^2 + Q] r - a^2 Q.
 */
export function radialPotential(r: number, c: ConstantsOfMotion, hole: KerrHole): number {
  const M = hole.mass;
  const a = hole.a;
  const e2 = c.energy * c.energy - 1;
  const k = (c.lz - a * c.energy) * (c.lz - a * c.energy) + c.carter;
  return (((e2 * r + 2 * M) * r + (a * a * e2 - c.lz * c.lz - c.carter)) * r + 2 * M * k) * r - a * a * c.carter;
}

export type OrbitKind =
  /** Turns round on both sides: it stays. */
  | 'bound'
  /** Turns round on the inside only: it passes the hole and leaves. */
  | 'unbound'
  /** Nothing between it and the horizon turns it round: it will cross. */
  | 'plunging'
  /** Already inside the horizon. */
  | 'inside';

export interface OrbitFacts {
  readonly kind: OrbitKind;
  /** Boyer-Lindquist radius now. */
  readonly r: number;
  /** The inner turning point, or null when the path reaches the horizon. */
  readonly periapsis: number | null;
  /** The outer turning point, or null when the path leaves for good (or has none before the edge of the search). */
  readonly apoapsis: number | null;
  /** Energy per unit rest mass: below 1 is bound to the hole. */
  readonly energy: number;
  /** Angular momentum about the spin axis per unit rest mass. */
  readonly lz: number;
  readonly carter: number;
  /**
   * False when the velocity is at or beyond the local light cone (plan T02's
   * `isTimelikeVelocity`): no body can move so, there is no geodesic, and the constants are
   * reported as 0 and the kind as 'unbound' only so that no NaN leaves (Rev 2). Callers that
   * show the facts check this first.
   */
  readonly timelike: boolean;
}

/** How many times the present radius the search for an outer turning point goes. */
const FAR = 1e7;
/** Points per search, spaced geometrically. */
const SCAN = 240;

/** The root of the potential between `lo` and `hi`, which have opposite signs of R: bisection to rounding. */
function rootBetween(lo: number, hi: number, c: ConstantsOfMotion, hole: KerrHole): number {
  const sign = radialPotential(lo, c, hole) >= 0;
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lo + hi);
    if (!(mid > lo && mid < hi)) break;
    if (radialPotential(mid, c, hole) >= 0 === sign) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * The turning points of the geodesic through `x` with coordinate velocity `v`, and what kind of
 * path it is. The potential is searched for its first sign change going inwards from the
 * present radius to the horizon, and outwards to ten million times the present radius, on
 * points spaced geometrically; a path that is circular to rounding (R at the present radius
 * not positive) turns at the present radius on both sides.
 */
export function orbitFacts(x: Vec3, v: Vec3, hole: KerrHole): OrbitFacts {
  const c = orbitConstants(x, v, hole);
  const r = ksRadius(x, hole.a);
  const horizon = horizonRadius(hole);
  // Since plan T02's Rev 2 a velocity outside the light cone has NaN for a momentum (Rev 2 here).
  if (!Number.isFinite(c.energy) || !Number.isFinite(c.lz) || !Number.isFinite(c.carter)) {
    return { r: Number.isFinite(r) ? r : 0, energy: 0, lz: 0, carter: 0, timelike: false, kind: 'unbound', periapsis: null, apoapsis: null };
  }
  const base = { r, energy: c.energy, lz: c.lz, carter: c.carter, timelike: true };
  if (!(hole.mass > 0) || !Number.isFinite(r)) return { ...base, kind: 'unbound', periapsis: null, apoapsis: null };
  if (r <= horizon) return { ...base, kind: 'inside', periapsis: null, apoapsis: null };

  const here = radialPotential(r, c, hole);
  let periapsis: number | null = null;
  let apoapsis: number | null = null;
  if (!(here > 0)) {
    // On a turning point to rounding. Which side the motion lies on is the side R is positive.
    const inner = radialPotential(r * (1 - 1e-6), c, hole) > 0;
    const outer = radialPotential(r * (1 + 1e-6), c, hole) > 0;
    if (!inner) periapsis = r;
    if (!outer) apoapsis = r;
  }
  if (periapsis === null) {
    const ratio = Math.pow(horizon / r, 1 / SCAN);
    let prev = r;
    for (let i = 1; i <= SCAN; i++) {
      const next = i === SCAN ? horizon : r * Math.pow(ratio, i);
      if (radialPotential(next, c, hole) < 0) {
        periapsis = rootBetween(next, prev, c, hole);
        break;
      }
      prev = next;
    }
  }
  if (apoapsis === null) {
    const ratio = Math.pow(FAR, 1 / SCAN);
    let prev = r;
    for (let i = 1; i <= SCAN; i++) {
      const next = r * Math.pow(ratio, i);
      if (radialPotential(next, c, hole) < 0) {
        apoapsis = rootBetween(prev, next, c, hole);
        break;
      }
      prev = next;
    }
  }
  // With nothing to turn it on either side, the direction decides: outwards it leaves, inwards
  // it crosses. dr/dt has the sign of grad r . v, and grad r is along (x, y, (1 + a^2/r^2) z).
  const outward = x[0] * v[0] + x[1] * v[1] + (1 + (hole.a * hole.a) / (r * r)) * x[2] * v[2] > 0;
  const kind: OrbitKind = periapsis !== null ? (apoapsis === null ? 'unbound' : 'bound') : apoapsis === null && outward ? 'unbound' : 'plunging';
  return { ...base, kind, periapsis, apoapsis };
}

// ----- the time left on the present path -----

let rhsMass = 0;
let rhsA = 0;
const ACC = new Float64Array(3);
/** State: x, y, z, vx, vy, vz, tau; the parameter is coordinate time. */
const stepper = createStepper(7, (y, out) => {
  out[0] = y[3]!;
  out[1] = y[4]!;
  out[2] = y[5]!;
  geodesicAccelInto(ACC, 0, y[0]!, y[1]!, y[2]!, y[3]!, y[4]!, y[5]!, rhsMass, rhsA);
  out[3] = ACC[0]!;
  out[4] = ACC[1]!;
  out[5] = ACC[2]!;
  out[6] = clockRate(y[0]!, y[1]!, y[2]!, y[3]!, y[4]!, y[5]!, rhsMass, rhsA);
}, { rtol: 1e-9, atol: 1e-13 });
const AT = new Float64Array(7);

export interface TimeLeft {
  /** Time on the ship's own clock until the radius is reached. */
  readonly proper: number;
  /** Simulation (Kerr-Schild coordinate) time until then. */
  readonly coordinate: number;
}

/**
 * How long a freely falling body at `x` with coordinate velocity `v` takes to come down to the
 * radius `rTarget`, on its own clock and in simulation time: the geodesic integrated forwards
 * with a fifth-order Runge-Kutta pair (T02's stepper), the crossing found inside the step by
 * bisection on its cubic interpolant. Null when the path does not get there within `maxSteps`
 * steps or turns away first (it has climbed past twice its starting radius), or when the state
 * is not a possible motion.
 *
 * For a fall from rest far away into a hole without spin the answer is known:
 * dr/dtau = -sqrt(2M/r) (E = 1 in (dr/dtau)^2 = E^2 - (1 - 2M/r)), so the proper time from r1
 * down to r2 is (2/3)(r1^(3/2) - r2^(3/2)) / sqrt(2M), which is (4/3) M from the horizon to the
 * centre (Misner, Thorne and Wheeler 1973, section 25.5). The test checks that.
 */
export function timeToRadius(x: Vec3, v: Vec3, hole: KerrHole, rTarget: number, maxSteps = 4000): TimeLeft | null {
  const { mass, a } = hole;
  const r0 = ksRadius(x, a);
  if (!(mass > 0) || !(rTarget > 0) || !Number.isFinite(r0)) return null;
  if (r0 <= rTarget) return { proper: 0, coordinate: 0 };
  if (!(clockRate(x[0], x[1], x[2], v[0], v[1], v[2], mass, a) > 0)) return null;
  rhsMass = mass;
  rhsA = a;
  // A first step of a thousandth of the local free-fall time; the stepper finds its own from there.
  stepper.reset([x[0], x[1], x[2], v[0], v[1], v[2], 0], 1e-3 * Math.sqrt((r0 * r0 * r0) / mass));
  const radiusOf = (y: Float64Array): number => ksRadius([y[0]!, y[1]!, y[2]!], a);
  for (let i = 0; i < maxSteps; i++) {
    const sPrev = stepper.s;
    if (!stepper.step()) return null;
    const r = radiusOf(stepper.y);
    if (!Number.isFinite(r) || r > 2 * r0) return null;
    if (r > rTarget) continue;
    let lo = 0;
    let hi = 1;
    for (let k = 0; k < 60; k++) {
      const mid = 0.5 * (lo + hi);
      stepper.interpolate(mid, AT);
      if (radiusOf(AT) > rTarget) lo = mid;
      else hi = mid;
    }
    stepper.interpolate(hi, AT);
    return { proper: AT[6]!, coordinate: sPrev + hi * stepper.hLast };
  }
  return null;
}

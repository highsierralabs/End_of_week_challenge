// The radial motion of a body about one Kerr hole, told from its constants of motion alone
// (plan T35): the effective potential, where the motion turns round, and what kind of orbit
// that makes. The orbit explorer panel draws and explains these.
//
// The one thing to know before changing anything: R(r) itself is T02's `radialPotential`, the
// one implementation of Bardeen, Press and Teukolsky's eq 2.9 in this build; this file only
// rearranges it (as a quartic in r for root work, as a quadratic in E for the potential) and the
// tests hold every rearrangement equal to T02's function. Radii are Boyer-Lindquist r (also the
// Kerr-Schild r); energies and angular momenta are per unit rest mass; mu^2 = 1 throughout.
import { type KerrHole } from '../kerr/field';
import { radialPotential } from '../kerr/geodesic';
import { horizonRadius } from '../kerr/radii';

/** The constants that fix a geodesic's radial motion. */
export interface RadialConstants {
  /** E = -p_t per unit rest mass: 1 is a body at rest far away. */
  readonly energy: number;
  /** L_z, the angular momentum about the spin axis per unit rest mass. */
  readonly lz: number;
  /** Carter's constant Q: 0 for an orbit in the equatorial plane. */
  readonly carter: number;
}

/** R(r) for a body of unit rest mass (T02's function, mu^2 = 1). */
export function radialR(r: number, c: RadialConstants, hole: KerrHole): number {
  return radialPotential(r, c.energy, c.lz, c.carter, 1, hole);
}

/**
 * The coefficients of R(r) = A4 r^4 + A3 r^3 + A2 r^2 + A1 r + A0 for mu^2 = 1, from expanding
 * Bardeen, Press and Teukolsky (1972, ApJ 178, 347) eq 2.9:
 *   A4 = E^2 - 1, A3 = 2M, A2 = a^2 (E^2 - 1) - L^2 - Q, A1 = 2M [(L - aE)^2 + Q], A0 = -a^2 Q.
 * E^2 - 1 is formed as (E - 1)(E + 1), which keeps its digits when E is close to 1 (a planet's
 * E - 1 is about 1e-8). The test compares the polynomial with T02's `radialPotential`.
 */
export function radialQuartic(c: RadialConstants, hole: KerrHole): readonly [number, number, number, number, number] {
  const M = hole.mass;
  const a = hole.a;
  const e21 = (c.energy - 1) * (c.energy + 1);
  const k = c.lz - a * c.energy;
  return [e21, 2 * M, a * a * e21 - c.lz * c.lz - c.carter, 2 * M * (k * k + c.carter), -a * a * c.carter];
}

/**
 * The effective potential: the energy E at which radius r is a turning point, holding L_z and
 * Q. Eq 2.9 of Bardeen, Press and Teukolsky (1972) is a quadratic in E,
 *   R = A E^2 - 2 B E - C,  A = r^4 + a^2 r^2 + 2 M a^2 r,  B = 2 M a r L,
 *   C = r (r - 2M) L^2 + Delta (r^2 + Q),  Delta = r^2 - 2 M r + a^2,
 * and the motion of a body (future-directed, outside the horizon) is where E >= V(r), the upper
 * root V = (B + sqrt(B^2 + A C)) / A. With a = Q = 0 this is the familiar
 * sqrt((1 - 2M/r)(1 + L^2/r^2)) (Misner, Thorne and Wheeler 1973, eq 25.16, cited from memory;
 * the test checks both forms against T02's R).
 */
export function effectivePotential(r: number, lz: number, carter: number, hole: KerrHole): number {
  const M = hole.mass;
  const a = hole.a;
  const rr = Math.max(r, 1e-12 * Math.max(M, 1e-300));
  const A = rr * rr * rr * rr + a * a * rr * rr + 2 * M * a * a * rr;
  const B = 2 * M * a * rr * lz;
  const delta = rr * rr - 2 * M * rr + a * a;
  const C = rr * (rr - 2 * M) * lz * lz + delta * (rr * rr + carter);
  const disc = B * B + A * C;
  return (B + Math.sqrt(Math.max(0, disc))) / A;
}

/** How many points each radial search takes, spaced geometrically. */
const SCAN = 1200;
/** How far out, as a multiple of the starting radius, the search for an outer turning point goes. */
const FAR = 1e7;

/** A root of `f` between `a` and `b` (either order), which have opposite signs: bisection to rounding. */
function bisect(f: (r: number) => number, a: number, b: number): number {
  let lo = Math.min(a, b);
  let hi = Math.max(a, b);
  const sLo = f(lo) >= 0;
  for (let i = 0; i < 200; i++) {
    const mid = 0.5 * (lo + hi);
    if (!(mid > lo && mid < hi)) break;
    if (f(mid) >= 0 === sLo) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** The first radius going from `from` towards `to` (geometric steps) where `f` turns negative, or null. */
function firstNegative(f: (r: number) => number, from: number, to: number): number | null {
  const ratio = Math.pow(to / from, 1 / SCAN);
  let prev = from;
  for (let i = 1; i <= SCAN; i++) {
    const next = i === SCAN ? to : from * Math.pow(ratio, i);
    if (f(next) < 0) return bisect(f, prev, next);
    prev = next;
  }
  return null;
}

/**
 * R(r) evaluated from `radialQuartic` by Horner's rule. Far from the hole this keeps digits that
 * T02's form, [E (r^2 + a^2) - a L]^2 - Delta [...], loses: there E^2 r^4 and r^4 cancel to
 * about one part in M / r, so at a planet's distance (r about 4e7 M) a root found from T02's form
 * is good to about 1e-9 of r, and from this one to rounding. The turning points of a weak-field
 * orbit set its periapsis advance to one part in 1e8, so they are found from this form.
 */
export function radialRHorner(r: number, q: readonly [number, number, number, number, number]): number {
  return (((q[0] * r + q[1]) * r + q[2]) * r + q[3]) * r + q[4];
}

/**
 * The size of the terms that cancel in R at r, E^2 r^4 against r^4 and so on: what "zero to
 * rounding" is measured against. Constants that come from a state carry rounding of about 1e-16
 * of E itself, and E^2 r^4 is far larger than R for a body far out (by r / M), so R near a turning
 * point is known only to about 1e-16 of this, not of R's own size.
 */
function radialScale(r: number, c: RadialConstants, hole: KerrHole): number {
  const r2 = r * r;
  const a2 = hole.a * hole.a;
  const k = c.lz - hole.a * c.energy;
  const e2 = c.energy * c.energy;
  return (e2 + 1) * r2 * r2 + 2 * hole.mass * r2 * r + (c.lz * c.lz + Math.abs(c.carter) + a2 * (e2 + 1)) * r2 + 2 * hole.mass * (k * k + Math.abs(c.carter)) * r + a2 * Math.abs(c.carter);
}

export interface TurningPoints {
  /** R(r) < 0 beyond rounding at the given radius: no body with these constants can be there. */
  readonly forbidden: boolean;
  /** The inner turning point of the allowed interval that holds r; null when it reaches the horizon. */
  readonly inner: number | null;
  /** The outer turning point; null when the interval runs to infinity (or past FAR times r). */
  readonly outer: number | null;
  /**
   * Rev 2 (final review finding 3): r is an unstable circular orbit to rounding. R has a double
   * root there (R = 0 and R' = 0) with R'' > 0: the body sits on the top of the potential barrier,
   * R is positive on both sides, and `inner` and `outer` are both r.
   */
  readonly unstable: boolean;
}

/** R'(r) and R''(r) from the quartic's coefficients. */
function radialSlopes(r: number, q: readonly [number, number, number, number, number]): { readonly d1: number; readonly d2: number } {
  return { d1: ((4 * q[0] * r + 3 * q[1]) * r + 2 * q[2]) * r + q[3], d2: (12 * q[0] * r + 6 * q[1]) * r + 2 * q[2] };
}

/**
 * The interval of R >= 0 that holds radius `r`: its inner and outer ends. Searched on SCAN
 * geometrically spaced points from r in to the horizon and out to FAR times r, each sign change
 * refined by bisection; T19's `orbitFacts` searches the same way from a state, and the test
 * holds the two equal. A gap in the potential narrower than one step of the scan (about 1.2
 * percent of the radius inwards) would be missed. At a turning point to rounding (R not
 * positive at r) the side that R is positive on is the allowed one.
 */
export function turningPoints(r: number, c: RadialConstants, hole: KerrHole): TurningPoints {
  const quartic = radialQuartic(c, hole);
  const f = (x: number): number => radialRHorner(x, quartic);
  const horizon = horizonRadius(hole);
  const here = f(r);
  const tol = 1e-13 * radialScale(r, c, hole);
  if (here < -tol) return { forbidden: true, inner: null, outer: null, unstable: false };
  let inner: number | null = null;
  let outer: number | null = null;
  if (!(here > tol)) {
    // At a turning point to rounding. The side on which R climbs clear of rounding first, looking
    // ever further out, is the side the motion lies on; if neither does within a percent of r the
    // orbit is circular as far as these digits can tell (near the innermost stable orbit, where
    // the well is very flat, or for a planet whose eccentricity is below about 1e-2).
    let inOk = false;
    let outOk = false;
    for (let d = 1e-7; d <= 1.001e-2; d *= 10) {
      const fi = f(r * (1 - d));
      const fo = f(r * (1 + d));
      if (fi > tol || fo > tol) { inOk = fi > tol; outOk = fo > tol; break; }
      if (fi < -tol && fo < -tol) break;
    }
    if (!inOk && !outOk) return { forbidden: false, inner: r, outer: r, unstable: false };
    if (inOk && outOk) {
      // R is zero at r to rounding and positive on both sides: a stationary double root. Its
      // curvature decides: R'' > 0 is the top of the barrier, a circular orbit that a nudge either
      // way ends (Rev 2). The slope is checked against the same rounding, times the step that
      // found the two sides, so a simple root (R' clear of zero) cannot pass.
      const { d1, d2 } = radialSlopes(r, quartic);
      if (d2 > 0 && Math.abs(d1) * r <= 1e3 * tol) return { forbidden: false, inner: r, outer: r, unstable: true };
    }
    if (!inOk) inner = r;
    if (!outOk) outer = r;
  }
  const floor = Math.max(horizon, 1e-9 * r);
  if (inner === null && r > floor) inner = firstNegative(f, r, floor * (1 + 1e-12));
  if (outer === null) outer = firstNegative(f, r, r * FAR);
  return { forbidden: false, inner, outer, unstable: false };
}

/** The largest value of `f` on [lo, hi], by a scan in log r and a golden-section polish. */
export function maxInLogRange(f: (r: number) => number, lo: number, hi: number, points = 400): { r: number; value: number } {
  if (!(hi > lo) || !(lo > 0)) return { r: lo, value: f(lo) };
  const ratio = Math.pow(hi / lo, 1 / points);
  let best = 0;
  let bestV = -Infinity;
  for (let i = 0; i <= points; i++) {
    const v = f(lo * Math.pow(ratio, i));
    if (v > bestV) { bestV = v; best = i; }
  }
  let a = Math.log(lo * Math.pow(ratio, Math.max(0, best - 1)));
  let b = Math.log(lo * Math.pow(ratio, Math.min(points, best + 1)));
  const g = (Math.sqrt(5) - 1) / 2;
  for (let k = 0; k < 80; k++) {
    const x1 = b - g * (b - a);
    const x2 = a + g * (b - a);
    if (f(Math.exp(x1)) >= f(Math.exp(x2))) b = x2;
    else a = x1;
  }
  const rBest = Math.exp(0.5 * (a + b));
  const v = f(rBest);
  return v >= bestV ? { r: rBest, value: v } : { r: lo * Math.pow(ratio, best), value: bestV };
}

/**
 * The potential barrier between the horizon and radius `hi`: the highest local maximum of V
 * strictly inside that range (a scan of 600 points in log r, polished by golden section). The
 * largest value over the range is not the same thing: outside the innermost stable orbit V can
 * climb past the barrier's top again on its way to 1. Null when V has no interior maximum there.
 */
export function barrierOf(c: RadialConstants, hole: KerrHole, horizon: number, hi: number): { r: number; energy: number } | null {
  const lo = horizon * (1 + 1e-6);
  if (!(hi > lo * 1.0001)) return null;
  const V = (x: number): number => effectivePotential(x, c.lz, c.carter, hole);
  const n = 600;
  const ratio = Math.pow(hi / lo, 1 / n);
  let best: { r: number; energy: number } | null = null;
  let prev = V(lo);
  let here = V(lo * ratio);
  for (let i = 1; i < n; i++) {
    const next = V(lo * Math.pow(ratio, i + 1));
    if (here > prev && here >= next) {
      const top = maxInLogRange(V, lo * Math.pow(ratio, i - 1), lo * Math.pow(ratio, i + 1), 8);
      if (!best || top.value > best.energy) best = { r: top.r, energy: top.value };
    }
    prev = here;
    here = next;
  }
  return best;
}

export type OrbitVerdict =
  /** Turns round on both sides: it stays. */
  | 'bound'
  /** Bound, with turning points within a thousandth of each other. */
  | 'circular'
  /** On a circular orbit at the top of the potential barrier (Rev 2): the least nudge ends it, inwards or outwards. */
  | 'unstable'
  /** Nothing between it and the horizon turns it round: it will cross. */
  | 'plunging'
  /** Nothing outside turns it back: it leaves for good. */
  | 'escaping'
  /** Its path reaches the surface of a star or planet that it orbits. */
  | 'collides'
  /** Inside the horizon already. */
  | 'inside'
  /** These constants are impossible at this radius (a "what if" below the potential). */
  | 'forbidden';

export interface RadialAnalysis {
  readonly verdict: OrbitVerdict;
  /** Inner and outer turning points of the motion that holds r (null: none on that side). */
  readonly periapsis: number | null;
  readonly apoapsis: number | null;
  /**
   * The top of the potential barrier between the horizon and the body (the largest V inside r,
   * or inside the periapsis), with its radius: what an orbit must stay under not to fall in.
   * Null when there is no hole (a star's surface comes first) or no barrier.
   */
  readonly barrier: { readonly r: number; readonly energy: number } | null;
  readonly horizon: number;
}

/**
 * What the radial motion does. `outward` is whether r is growing now (it decides between
 * leaving and falling when nothing turns the body on either side); `surface` is the radius of
 * the primary when it is a star or planet (0 for a hole), inside which nothing here applies.
 */
export function analyseRadial(r: number, c: RadialConstants, hole: KerrHole, outward: boolean, surface = 0): RadialAnalysis {
  const horizon = horizonRadius(hole);
  if (surface <= 0 && r <= horizon) return { verdict: 'inside', periapsis: null, apoapsis: null, barrier: null, horizon };
  const tp = turningPoints(r, c, hole);
  if (tp.unstable) {
    // The barrier's top is the orbit itself: V(r) = E there (Rev 2). A star or planet's surface outside r takes it first.
    if (surface > 0 && r <= surface) return { verdict: 'collides', periapsis: r, apoapsis: r, barrier: null, horizon };
    return { verdict: 'unstable', periapsis: r, apoapsis: r, barrier: surface <= 0 ? { r, energy: effectivePotential(r, c.lz, c.carter, hole) } : null, horizon };
  }
  const barrier = surface <= 0 ? barrierOf(c, hole, horizon, tp.inner ?? r) : null;
  if (tp.forbidden) return { verdict: 'forbidden', periapsis: null, apoapsis: null, barrier, horizon };
  const { inner, outer } = tp;
  let verdict: OrbitVerdict;
  if (inner !== null && outer !== null) verdict = (outer - inner) <= 1e-3 * (outer + inner) ? 'circular' : 'bound';
  else if (inner === null && outer !== null) verdict = 'plunging';
  else if (inner !== null) verdict = 'escaping';
  else verdict = outward ? 'escaping' : 'plunging';
  if (surface > 0 && (verdict === 'plunging' || (inner !== null && inner <= surface) || (verdict === 'escaping' && inner === null && !outward))) verdict = 'collides';
  return { verdict, periapsis: inner, apoapsis: outer, barrier, horizon };
}

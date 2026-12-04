// The two-body problem in closed form: orbital elements to positions and velocities and back,
// Kepler's equation for every orbit shape, and the small helpers the editor and the scenarios
// use to put one body in orbit round another. Newtonian throughout; `mu` is G times the mass
// that the orbit is about (for two bodies of comparable mass, the sum of both), which in sim
// units is just that mass.
//
// The one thing to know before changing anything: an orbit's size is carried as the semi-latus
// rectum `p`, not the semi-major axis. `p = h^2 / mu` is finite and positive for an ellipse, a
// parabola and a hyperbola alike, while the semi-major axis is infinite for a parabola and
// negative for a hyperbola; using `p` is what lets one set of formulas serve all three and pass
// smoothly through eccentricity 1. These are textbook results (Bate, Mueller and White 1971,
// Fundamentals of Astrodynamics; Danby 1988, Fundamentals of Celestial Mechanics), written here
// from memory of them and not checked against the books page by page: the tests check them
// against each other, against the integrator and against the solar system. Nothing here is
// fitted or approximate.
import { add, cross, dot, norm, scale, sub, type Vec3 } from '../../contracts/math';

export interface OrbitElements {
  /** Semi-latus rectum: a(1 - e^2) for an ellipse, 2q for a parabola. */
  readonly p: number;
  /** Eccentricity: 0 a circle, below 1 an ellipse, 1 a parabola, above 1 a hyperbola. */
  readonly e: number;
  /** Inclination to the x-y plane, 0 to pi. */
  readonly inc: number;
  /** Longitude of the ascending node, from +x. Zero by convention for an orbit in the x-y plane. */
  readonly node: number;
  /** Argument of periapsis, from the node. Zero by convention for a circle. */
  readonly argp: number;
  /** True anomaly: the angle from periapsis to the body. */
  readonly nu: number;
}

export interface OrbitState {
  readonly pos: Vec3;
  readonly vel: Vec3;
}

const TWO_PI = 2 * Math.PI;

/** An angle brought into [0, 2 pi). */
export function wrapAngle(x: number): number {
  const y = x % TWO_PI;
  return y < 0 ? y + TWO_PI : y;
}

/** An angle brought into [-pi, pi). */
function wrapSigned(x: number): number {
  return wrapAngle(x + Math.PI) - Math.PI;
}

/**
 * Kepler's equation for an ellipse, M = E - e sin E, solved for the eccentric anomaly E.
 * Newton's method kept inside a bracket: the function is increasing, so the root is trapped and
 * the iteration cannot run away near e = 1. The result is in [-pi, pi) plus whole turns of M.
 */
export function eccentricAnomaly(meanAnomaly: number, e: number): number {
  const m = wrapSigned(meanAnomaly);
  const turns = meanAnomaly - m;
  let lo = m - e;
  let hi = m + e;
  // Danby's starting value.
  let x = m + 0.85 * e * (m < 0 ? -1 : 1);
  for (let it = 0; it < 60; it++) {
    const f = x - e * Math.sin(x) - m;
    if (f > 0) hi = x;
    else lo = x;
    const d = 1 - e * Math.cos(x);
    let next = d > 0 ? x - f / d : NaN;
    if (!(next > lo && next < hi)) next = 0.5 * (lo + hi);
    if (Math.abs(next - x) <= 2 * Number.EPSILON * Math.max(1, Math.abs(x))) { x = next; break; }
    x = next;
  }
  return x + turns;
}

/**
 * Kepler's equation for a hyperbola, M = e sinh F - F, solved for the hyperbolic anomaly F.
 * For M > 0 the root lies between asinh(M / e) (because e sinh F = M + F >= M) and the smaller of
 * M / (e - 1) and (6M)^(1/3) (because e sinh F - F is at least (e - 1) F and at least F^3 / 6).
 * The function is convex there, so Newton's method started from the upper bound comes down to
 * the root without overshooting; the bracket is kept anyway.
 */
export function hyperbolicAnomaly(meanAnomaly: number, e: number): number {
  const m = Math.abs(meanAnomaly);
  if (!(m > 0)) return 0;
  let lo = Math.asinh(m / e);
  let hi = Math.min(Math.cbrt(6 * m), e > 1 ? m / (e - 1) : Infinity);
  if (!(hi > lo)) hi = lo;
  let x = hi;
  for (let it = 0; it < 200; it++) {
    const f = e * Math.sinh(x) - x - m;
    if (f > 0) hi = x;
    else lo = x;
    let next = x - f / (e * Math.cosh(x) - 1);
    if (!(next >= lo && next <= hi)) next = 0.5 * (lo + hi);
    if (Math.abs(next - x) <= 2 * Number.EPSILON * Math.max(1, Math.abs(x))) { x = next; break; }
    x = next;
  }
  return meanAnomaly < 0 ? -x : x;
}

/**
 * Barker's equation for a parabola, D + D^3 / 3 = Mp with D = tan(nu / 2), solved in closed
 * form: D = 2 sinh(asinh(3 Mp / 2) / 3). `Mp` is sqrt(mu / p^3) * 2 * (t - T).
 */
export function parabolicAnomaly(mp: number): number {
  return 2 * Math.sinh(Math.asinh(1.5 * mp) / 3);
}

/**
 * True anomaly from mean anomaly. For an ellipse the mean anomaly is n (t - T) with
 * n = sqrt(mu / a^3); for a hyperbola the same with |a|; for a parabola (e exactly 1) it is the
 * `Mp` of `parabolicAnomaly`.
 */
export function trueFromMean(meanAnomaly: number, e: number): number {
  if (e < 1) {
    const E = eccentricAnomaly(meanAnomaly, e);
    return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  }
  if (e > 1) {
    const F = hyperbolicAnomaly(meanAnomaly, e);
    return 2 * Math.atan(Math.sqrt((e + 1) / (e - 1)) * Math.tanh(F / 2));
  }
  return 2 * Math.atan(parabolicAnomaly(meanAnomaly));
}

/** Mean anomaly from true anomaly: the inverse of `trueFromMean`, with the same conventions. */
export function meanFromTrue(nu: number, e: number): number {
  if (e < 1) {
    const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
    return E - e * Math.sin(E);
  }
  if (e > 1) {
    // Beyond the asymptote there is no orbit; clamp so that nothing here returns NaN.
    const t = Math.max(-1 + 1e-16, Math.min(1 - 1e-16, Math.sqrt((e - 1) / (e + 1)) * Math.tan(nu / 2)));
    const F = 2 * Math.atanh(t);
    return e * Math.sinh(F) - F;
  }
  const D = Math.tan(nu / 2);
  return D + (D * D * D) / 3;
}

/** Semi-major axis: positive for an ellipse, negative for a hyperbola, Infinity for a parabola. */
export function semiMajorAxis(el: OrbitElements): number {
  return el.e === 1 ? Infinity : el.p / (1 - el.e * el.e);
}

/** Distance at closest approach. */
export function periapsisDistance(el: OrbitElements): number {
  return el.p / (1 + el.e);
}

/** Greatest distance; Infinity for an open orbit. */
export function apoapsisDistance(el: OrbitElements): number {
  return el.e < 1 ? el.p / (1 - el.e) : Infinity;
}

/**
 * Elements from the six numbers astronomers tabulate. `a` is negative for a hyperbola
 * (e above 1). A parabola has no semi-major axis: build its elements directly with `p = 2q`.
 */
export function elementsFromClassical(a: number, e: number, inc: number, node: number, argp: number, meanAnomaly: number): OrbitElements {
  return { p: a * (1 - e * e), e, inc, node, argp, nu: trueFromMean(meanAnomaly, e) };
}

/** The unit vectors towards periapsis (P) and 90 degrees ahead of it in the orbit (Q). */
function orbitAxes(inc: number, node: number, argp: number): readonly [Vec3, Vec3] {
  const cO = Math.cos(node);
  const sO = Math.sin(node);
  const cw = Math.cos(argp);
  const sw = Math.sin(argp);
  const ci = Math.cos(inc);
  const si = Math.sin(inc);
  return [
    [cO * cw - sO * sw * ci, sO * cw + cO * sw * ci, sw * si],
    [-cO * sw - sO * cw * ci, -sO * sw + cO * cw * ci, cw * si],
  ];
}

/** Position and velocity relative to the body orbited. */
export function stateFromElements(el: OrbitElements, mu: number): OrbitState {
  const [P, Q] = orbitAxes(el.inc, el.node, el.argp);
  const c = Math.cos(el.nu);
  const s = Math.sin(el.nu);
  // Past the asymptote of a hyperbola the denominator is not positive; hold it just above zero.
  const r = el.p / Math.max(1 + el.e * c, 1e-300);
  const k = Math.sqrt(mu / el.p);
  return {
    pos: add(scale(P, r * c), scale(Q, r * s)),
    vel: add(scale(P, -k * s), scale(Q, k * (el.e + c))),
  };
}

/**
 * Elements from a position and velocity relative to the body orbited. Where an angle is not
 * defined it is set by convention: the node is 0 for an orbit in the x-y plane (the argument of
 * periapsis is then measured from +x), and the argument of periapsis is 0 for a circle (the
 * true anomaly is then measured from the node). A body moving straight towards or away from the
 * centre has no orbit plane; it comes back as a degenerate orbit with `p = 0`.
 */
export function elementsFromState(pos: Vec3, vel: Vec3, mu: number): OrbitElements {
  const r = norm(pos);
  const h = cross(pos, vel);
  const hn = norm(h);
  if (!(hn > 0) || !(r > 0)) return { p: 0, e: 1, inc: 0, node: 0, argp: 0, nu: 0 };
  const hz: Vec3 = scale(h, 1 / hn);
  // The eccentricity vector points to periapsis: (v x h) / mu - r / |r|.
  const ev = sub(scale(cross(vel, h), 1 / mu), scale(pos, 1 / r));
  const e = norm(ev);
  // The node direction z x h; for an orbit in the x-y plane, +x.
  const nodeLen = Math.hypot(hz[0], hz[1]);
  const flat = nodeLen < 1e-12;
  const N: Vec3 = flat ? [1, 0, 0] : [-hz[1] / nodeLen, hz[0] / nodeLen, 0];
  const M = cross(hz, N);
  const u = Math.atan2(dot(pos, M), dot(pos, N));
  const circular = e < 1e-12;
  const argp = circular ? 0 : Math.atan2(dot(ev, M), dot(ev, N));
  return {
    p: (hn * hn) / mu,
    e,
    inc: Math.acos(Math.max(-1, Math.min(1, hz[2]))),
    node: flat ? 0 : wrapAngle(Math.atan2(N[1], N[0])),
    argp: wrapAngle(argp),
    nu: wrapAngle(u - argp),
  };
}

/** Orbital period of an ellipse with semi-major axis `a`: Kepler's third law. */
export function orbitalPeriod(a: number, mu: number): number {
  return TWO_PI * Math.sqrt((a * a * a) / mu);
}

/** Mean motion: radians of mean anomaly per unit time, for |a|. */
export function meanMotion(a: number, mu: number): number {
  const s = Math.abs(a);
  return Math.sqrt(mu / (s * s * s));
}

/** Semi-major axis of the ellipse with this period. */
export function semiMajorAxisForPeriod(period: number, mu: number): number {
  return Math.cbrt((mu * period * period) / (TWO_PI * TWO_PI));
}

/** Speed at distance `r` on an orbit of semi-major axis `a` (the vis-viva equation). */
export function visVivaSpeed(r: number, a: number, mu: number): number {
  return Math.sqrt(Math.max(0, mu * (2 / r - 1 / a)));
}

/** Speed of a circular orbit of radius `r`. */
export function circularSpeed(r: number, mu: number): number {
  return Math.sqrt(mu / r);
}

/** The least speed at distance `r` that never comes back. */
export function escapeSpeed(r: number, mu: number): number {
  return Math.sqrt((2 * mu) / r);
}

/** Orbital energy per unit mass: negative bound, zero parabolic, positive unbound. */
export function specificEnergy(pos: Vec3, vel: Vec3, mu: number): number {
  return 0.5 * dot(vel, vel) - mu / norm(pos);
}

/**
 * Laplace's sphere of influence: inside this distance from a body of mass `m` orbiting a mass
 * `M` at distance `a`, the motion of a third body is better described as an orbit about `m`
 * disturbed by `M` than the other way round. a (m / M)^(2/5) (Laplace's formula as the
 * astrodynamics textbooks give it; quoted from memory, and the test checks the Earth's against
 * the textbook 925,000 km).
 */
export function sphereOfInfluence(a: number, m: number, M: number): number {
  return a * Math.pow(m / M, 0.4);
}

/** The Hill radius at periapsis, a (1 - e) (m / 3M)^(1/3): where the tide of `M` balances the pull of `m`. */
export function hillRadius(a: number, e: number, m: number, M: number): number {
  return a * (1 - e) * Math.cbrt(m / (3 * M));
}

/** The state a time `dt` later on the same Kepler orbit, by advancing the mean anomaly. */
export function propagateKepler(pos: Vec3, vel: Vec3, mu: number, dt: number): OrbitState {
  const el = elementsFromState(pos, vel, mu);
  if (!(el.p > 0)) return { pos: add(pos, scale(vel, dt)), vel };
  let rate: number;
  if (el.e === 1) rate = 2 * Math.sqrt(mu / (el.p * el.p * el.p));
  else rate = meanMotion(el.p / (1 - el.e * el.e), mu);
  const nu = trueFromMean(meanFromTrue(el.nu, el.e) + rate * dt, el.e);
  return stateFromElements({ ...el, nu }, mu);
}

export interface OrbitAbout {
  /** Mass, position and velocity of the body to orbit. */
  readonly mass: number;
  readonly pos: Vec3;
  readonly vel: Vec3;
}

/**
 * "Put this on an orbit round that": the position and velocity, in the scene, of a body of mass
 * `mass` on the orbit with these elements about `centre`. The elements describe the motion of
 * the body relative to the centre, so `mu` is the sum of the two masses.
 */
export function stateAbout(centre: OrbitAbout, mass: number, el: OrbitElements): OrbitState {
  const rel = stateFromElements(el, centre.mass + mass);
  return { pos: add(centre.pos, rel.pos), vel: add(centre.vel, rel.vel) };
}

/**
 * A circular orbit of radius `r` about `centre`, in the plane whose normal is `normal`
 * (default +z), starting at angle `phase` from the plane's reference direction.
 */
export function circularStateAbout(centre: OrbitAbout, mass: number, r: number, normal: Vec3 = [0, 0, 1], phase = 0): OrbitState {
  const n = norm(normal);
  const hz: Vec3 = n > 0 ? scale(normal, 1 / n) : [0, 0, 1];
  const inc = Math.acos(Math.max(-1, Math.min(1, hz[2])));
  const node = Math.hypot(hz[0], hz[1]) > 1e-12 ? Math.atan2(hz[0], -hz[1]) : 0;
  return stateAbout(centre, mass, { p: r, e: 0, inc, node, argp: 0, nu: phase });
}

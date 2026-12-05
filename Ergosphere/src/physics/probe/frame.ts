// The ship's clock, its engine and what it measures on the spot (plan T19, architecture.md
// section 5.8): dtau/dt, the coordinate acceleration a given proper acceleration produces, the
// proper acceleration a given coordinate acceleration costs, speed against the observer who
// sits on the time slice, the weight of a ship that hovers, and the orbital frame thrust
// directions are named in.
//
// The one thing to know before changing anything: everything here is in one hole's own frame
// (hole at the origin, at rest, spin along +z, as T02's `kerrField` wants it) and is written on
// plain numbers with module-level scratch, because the worker calls these inside every force
// evaluation and may not allocate there. The metric is T02's and only T02's: these functions
// read H and l from `kerrField` and contract g = eta + 2 H l l by hand, and the tests compare
// each of them with T02's allocating versions (`properTimeRate`, `metricDot`, `sliceObserver`).
// A mass that is not positive gives flat space, so the same code serves a scene with no hole.
//
// Sources: section and equation numbers of Misner, Thorne and Wheeler (1973) in this file are
// cited from memory; the book was not at hand. Each formula so cited is held by a test against
// T02's metric or a closed form, named beside it.
import { createKerrField, kerrField } from '../kerr/field';
import { geodesicAccelInto } from '../kerr/geodesic';

const F = createKerrField();
const ACC = new Float64Array(3);

/**
 * dtau/dt of a clock at (x, y, z) moving with coordinate velocity (vx, vy, vz):
 * sqrt(-g_ab v^a v^b) with v^a = (1, v), which for g = eta + 2 H l l is
 * sqrt(1 - v^2 - 2 H (1 + l.v)^2) (architecture.md section 5.8; the same expression as T02's
 * `properTimeRate`).
 *
 * `potential` is the Newtonian potential, in units of c^2 and so negative, of every *other*
 * body at the clock: it enters as the weak-field term + 2 Phi under the root (the first-order
 * metric g_tt = -(1 + 2 Phi); Misner, Thorne and Wheeler 1973, section 18.4, eq 18.15c with
 * h_00 = -2 Phi). That is an approximation, good where the other bodies are far or light.
 * Zero when the motion is not slower than light there, never NaN.
 */
export function clockRate(x: number, y: number, z: number, vx: number, vy: number, vz: number, mass: number, a: number, potential = 0): number {
  kerrField(F, x, y, z, mass, a);
  const big = 1 + F.l[0]! * vx + F.l[1]! * vy + F.l[2]! * vz;
  const s = 1 - (vx * vx + vy * vy + vz * vz) - 2 * F.H * big * big + 2 * potential;
  return s > 0 ? Math.sqrt(s) : 0;
}

/**
 * Speed, as a fraction of light speed, of a body with coordinate velocity v measured by the
 * observer who sits on the simulation's time slice at that point (T02's `sliceObserver`, the
 * free camera's observer). That observer's covector is n_mu = (-alpha, 0, 0, 0) with
 * alpha = 1 / sqrt(-g^tt) = 1 / sqrt(1 + 2 H), so the Lorentz factor between the two is
 * gamma = -n.u = alpha u^t, and the speed is sqrt(1 - 1 / gamma^2). 1 when the motion is not
 * slower than light.
 */
export function sliceSpeed(x: number, y: number, z: number, vx: number, vy: number, vz: number, mass: number, a: number): number {
  kerrField(F, x, y, z, mass, a);
  const big = 1 + F.l[0]! * vx + F.l[1]! * vy + F.l[2]! * vz;
  const s = 1 - (vx * vx + vy * vy + vz * vz) - 2 * F.H * big * big;
  if (!(s > 0)) return 1;
  // 1 / gamma^2 = s (1 + 2 H).
  const inv = s * (1 + 2 * F.H);
  return inv < 1 ? Math.sqrt(1 - inv) : 0;
}

/**
 * Add to `out[o .. o+2]` the coordinate acceleration that an engine gives a ship at (x, y, z)
 * with coordinate velocity v when it pushes with proper acceleration `accel` along the spatial
 * coordinate direction n (any length). Returns dtau/dt there, or 0 when nothing was added (the
 * motion is not slower than light, or n has no length).
 *
 * The four-acceleration A is orthogonal to the four-velocity u and has length `accel`. Writing
 * the equation of motion d^2 x^mu / dtau^2 + Gamma^mu_ab u^a u^b = A^mu with t as the parameter
 * gives d^2 x^i / dt^2 = (geodesic part) + (A^i - A^0 v^i) / (u^t)^2: the engine only adds a
 * term, so with the engine off the path is the integrator's geodesic, untouched. The direction
 * of A is w = (0, n) with its part along u removed, w_perp = w + (w.u) u, whose length squared
 * is w.w + (w.u)^2; then A^i - A^0 v^i = accel n^i / |w_perp| exactly (the u part cancels), so
 *   d = accel n / ((u^t)^2 sqrt(g(n, n) + (w.u)^2)).
 * In flat space that is accel / gamma^3 along the motion and accel / gamma^2 across it, the
 * textbook result (Misner, Thorne and Wheeler 1973, section 6.2, hyperbolic motion).
 */
export function thrustAccelInto(
  out: Float64Array, o: number, x: number, y: number, z: number, vx: number, vy: number, vz: number,
  nx: number, ny: number, nz: number, accel: number, mass: number, a: number,
): number {
  kerrField(F, x, y, z, mass, a);
  const lx = F.l[0]!;
  const ly = F.l[1]!;
  const lz = F.l[2]!;
  const h = F.H;
  const big = 1 + lx * vx + ly * vy + lz * vz;
  const s = 1 - (vx * vx + vy * vy + vz * vz) - 2 * h * big * big;
  const nn = nx * nx + ny * ny + nz * nz;
  if (!(s > 0) || !(nn > 0) || !Number.isFinite(accel)) return 0;
  const ln = lx * nx + ly * ny + lz * nz;
  // (w.u)^2 = (u^t)^2 (n.v + 2 H (l.n)(1 + l.v))^2, and (u^t)^2 = 1 / s.
  const wu = nx * vx + ny * vy + nz * vz + 2 * h * ln * big;
  const len2 = nn + 2 * h * ln * ln + (wu * wu) / s;
  if (!(len2 > 0)) return 0;
  const k = (accel * s) / Math.sqrt(len2);
  out[o] = out[o]! + k * nx;
  out[o + 1] = out[o + 1]! + k * ny;
  out[o + 2] = out[o + 2]! + k * nz;
  return Math.sqrt(s);
}

/**
 * The proper acceleration (what an accelerometer on board reads) of a ship at (x, y, z) with
 * coordinate velocity v whose coordinate acceleration differs from free fall by (dx, dy, dz):
 * the inverse of `thrustAccelInto`. With D = (0, (u^t)^2 d), the four-acceleration is D with its
 * part along u removed, so |A|^2 = g(D, D) + (D.u)^2. Infinity when the motion is not slower
 * than light.
 */
export function properAccel(x: number, y: number, z: number, vx: number, vy: number, vz: number, dx: number, dy: number, dz: number, mass: number, a: number): number {
  kerrField(F, x, y, z, mass, a);
  const lx = F.l[0]!;
  const ly = F.l[1]!;
  const lz = F.l[2]!;
  const h = F.H;
  const big = 1 + lx * vx + ly * vy + lz * vz;
  const s = 1 - (vx * vx + vy * vy + vz * vz) - 2 * h * big * big;
  if (!(s > 0)) return Infinity;
  const ld = lx * dx + ly * dy + lz * dz;
  const dd = dx * dx + dy * dy + dz * dz + 2 * h * ld * ld;
  const du = dx * vx + dy * vy + dz * vz + 2 * h * ld * big;
  // g(D, D) = (u^t)^4 g(d, d) and (D.u)^2 = (u^t)^6 (d.v + 2 H (l.d)(1 + l.v))^2.
  const a2 = dd / (s * s) + (du * du) / (s * s * s);
  return a2 > 0 ? Math.sqrt(a2) : 0;
}

/**
 * The proper acceleration a ship needs to stay at (x, y, z) without moving in the hole's frame:
 * the weight per unit mass it feels while hovering. Free fall from rest has the coordinate
 * acceleration of T02's `geodesicAccelInto` at zero velocity; hovering cancels it. Without spin
 * this is M / (r^2 sqrt(1 - 2M/r)): the static observer's a^r = Gamma^r_tt (u^t)^2 = M/r^2
 * measured with sqrt(g_rr), which the test checks. Infinity on and inside the
 * static limit (1 - 2 H <= 0), where nothing can hover.
 */
export function hoverGravity(x: number, y: number, z: number, mass: number, a: number): number {
  if (!(mass > 0)) return 0;
  geodesicAccelInto(ACC, 0, x, y, z, 0, 0, 0, mass, a);
  return properAccel(x, y, z, 0, 0, 0, -ACC[0]!, -ACC[1]!, -ACC[2]!, mass, a);
}

/** Speed (fraction of c) below which "the direction of motion" hands over smoothly to "straight down": see `orbitalFrameInto`. */
export const FRAME_SPEED_FLOOR = 1e-9;
/** The sine of the angle between position and motion below which they define no orbital plane: see `planeNormalInto`. */
export const FRAME_PLANE_FLOOR = 1e-3;

/** Normalise the vector at out[o..o+2] in place. False, leaving it alone, when it has no length. */
function unitAt(out: Float64Array, o: number): boolean {
  const n = Math.sqrt(out[o]! * out[o]! + out[o + 1]! * out[o + 1]! + out[o + 2]! * out[o + 2]!);
  if (!(n > 0) || !Number.isFinite(n)) return false;
  out[o] = out[o]! / n;
  out[o + 1] = out[o + 1]! / n;
  out[o + 2] = out[o + 2]! / n;
  return true;
}

/** Write to out[o..] the unit vector along (px, py, pz) with its part along the unit vector at out[q..] removed. False if too little is left. */
function perpInto(out: Float64Array, o: number, q: number, px: number, py: number, pz: number): boolean {
  const d = px * out[q]! + py * out[q + 1]! + pz * out[q + 2]!;
  out[o] = px - d * out[q]!;
  out[o + 1] = py - d * out[q + 1]!;
  out[o + 2] = pz - d * out[q + 2]!;
  const left = out[o]! * out[o]! + out[o + 1]! * out[o + 1]! + out[o + 2]! * out[o + 2]!;
  return left > 1e-12 * (px * px + py * py + pz * pz) && unitAt(out, o);
}

/**
 * The unit normal of the plane a body is orbiting in, the direction of r x v, written to
 * `out[o .. o+2]`. True when the motion defines one: position and velocity both have length
 * and the sine of the angle between them is above `FRAME_PLANE_FLOOR`. Otherwise nothing is
 * written and the caller keeps the normal it had: a ship at rest, or moving straight in or out,
 * has no orbital plane, and one made from rounding noise would spin.
 */
export function planeNormalInto(out: Float64Array, o: number, x: number, y: number, z: number, vx: number, vy: number, vz: number): boolean {
  const nx = y * vz - z * vy;
  const ny = z * vx - x * vz;
  const nz = x * vy - y * vx;
  const n2 = nx * nx + ny * ny + nz * nz;
  const scale = (x * x + y * y + z * z) * (vx * vx + vy * vy + vz * vz);
  if (!(n2 > FRAME_PLANE_FLOOR * FRAME_PLANE_FLOOR * scale) || !Number.isFinite(n2)) return false;
  const n = Math.sqrt(n2);
  out[o] = nx / n;
  out[o + 1] = ny / n;
  out[o + 2] = nz / n;
  return true;
}

/**
 * The frame thrust directions are named in, as three unit vectors in `out`: forward at 0..2,
 * left at 3..5, up at 6..8. The contract's `thrust` command gives a proper acceleration by its
 * components along these.
 *
 * - forward is the direction of motion (prograde);
 * - up is the orbit's normal, as near to the given `normal` as being perpendicular to forward allows;
 * - left is up x forward, which on an anticlockwise circular orbit points at the body orbited.
 *
 * (x, y, z) is the ship's position relative to the body it orbits and v its velocity relative
 * to it, in any right-handed axes; the result is in the same axes. Pass a zero position when
 * there is nothing to orbit.
 *
 * The engine's force is evaluated inside the integrator's steps, so this must be a smooth
 * function of the state, and two things in it are not, by nature. "The direction of motion"
 * has no meaning at rest: forward is therefore the direction of v + 1e-9 d, where d points
 * straight down, the way a ship released from rest starts to move, so nothing swings round
 * when it does (with nothing to fall to, d is the scene's +x). And "the orbit's normal" turns
 * arbitrarily fast under a push along itself when the angular momentum is small: so the normal
 * is not computed here at all. The caller keeps it, refreshes it between steps with
 * `planeNormalInto`, and hands it in. (The first version of this function computed r x v on the
 * spot, and a ship released from rest with the engine pushing "up" brought the integrator's
 * step down to a billionth of a time unit.) No allocation.
 */
export function orbitalFrameInto(out: Float64Array, x: number, y: number, z: number, vx: number, vy: number, vz: number, normalX: number, normalY: number, normalZ: number): void {
  const r = Math.sqrt(x * x + y * y + z * z);
  const placed = r > 0 && Number.isFinite(r);
  const dx = placed ? -x / r : 1;
  const dy = placed ? -y / r : 0;
  const dz = placed ? -z / r : 0;
  out[0] = vx + FRAME_SPEED_FLOOR * dx;
  out[1] = vy + FRAME_SPEED_FLOOR * dy;
  out[2] = vz + FRAME_SPEED_FLOOR * dz;
  if (!unitAt(out, 0)) {
    out[0] = dx;
    out[1] = dy;
    out[2] = dz;
  }
  // up: the normal made perpendicular to forward; a motion along the normal takes another axis.
  if (!perpInto(out, 6, 0, normalX, normalY, normalZ) && !perpInto(out, 6, 0, 0, 0, 1) && !perpInto(out, 6, 0, 1, 0, 0)) perpInto(out, 6, 0, 0, 1, 0);
  // left = up x forward.
  out[3] = out[7]! * out[2]! - out[8]! * out[1]!;
  out[4] = out[8]! * out[0]! - out[6]! * out[2]!;
  out[5] = out[6]! * out[1]! - out[7]! * out[0]!;
}

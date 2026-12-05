// How close a star's present orbit will take it to a heavy body, and what that pass will do to
// it: the question the tidal-disruption system asks once, when a star first comes within a few
// tidal radii (plan T22). Pure functions of a relative position and velocity.
//
// The one thing to know before changing anything: T21's `fate` wants the closest approach of
// the *real* orbit, and near a hole that is not the periapsis of a Newtonian orbit with the same
// angular momentum (it is closer; an orbit Newton would send round at eight gravitational radii
// in truth plunges). So for a body on a hole's geodesics the orbit is integrated forward with
// T02's geodesic acceleration until it turns round or crosses the horizon. That costs a few
// hundred evaluations and allocates nothing, but it is not for every step: call it when a body
// crosses the watch radius, not while it is inside.
import { type Vec3 } from '../../../contracts/math';
import { geodesicAccelInto } from '../../../physics/kerr/geodesic';
import { horizonRadius } from '../../../physics/kerr/radii';
import { holeRadius } from '../../../physics/nbody/kerr';

/** Steps of the forward integration are this fraction of sqrt(r^3 / M), the local orbital time over 2 pi. */
const STEP_FRACTION = 0.02;
/** The integration gives up after this many steps: the orbit is then taken to stay away. */
const MAX_STEPS = 20_000;

const y = new Float64Array(6);
const k1 = new Float64Array(6);
const k2 = new Float64Array(6);
const k3 = new Float64Array(6);
const k4 = new Float64Array(6);
const tmp = new Float64Array(6);
const acc = new Float64Array(3);

function rate(state: Float64Array, out: Float64Array, mass: number, a: number): void {
  geodesicAccelInto(acc, 0, state[0]!, state[1]!, state[2]!, state[3]!, state[4]!, state[5]!, mass, a);
  out[0] = state[3]!;
  out[1] = state[4]!;
  out[2] = state[5]!;
  out[3] = acc[0]!;
  out[4] = acc[1]!;
  out[5] = acc[2]!;
}

/**
 * The closest approach, as a Kerr-Schild radius, of the geodesic that starts at `x` with
 * coordinate velocity `v` in a hole's own frame (hole at the origin, spin along +z, `a` its spin
 * length): the classical fourth-order Runge-Kutta scheme with steps that shrink as the orbit
 * tightens. Zero for an orbit that reaches the horizon. A body already moving outward is at its
 * closest now.
 */
export function geodesicPeriapsis(x: Vec3, v: Vec3, mass: number, a: number): number {
  if (!(mass > 0)) return Math.hypot(x[0], x[1], x[2]);
  y[0] = x[0];
  y[1] = x[1];
  y[2] = x[2];
  y[3] = v[0];
  y[4] = v[1];
  y[5] = v[2];
  const horizon = horizonRadius({ mass, a });
  let closest = holeRadius(y[0]!, y[1]!, y[2]!, mass, a);
  if (y[0]! * y[3]! + y[1]! * y[4]! + y[2]! * y[5]! >= 0) return closest;
  for (let step = 0; step < MAX_STEPS; step++) {
    const r = Math.hypot(y[0]!, y[1]!, y[2]!);
    const h = STEP_FRACTION * Math.sqrt((r * r * r) / mass);
    rate(y, k1, mass, a);
    for (let i = 0; i < 6; i++) tmp[i] = y[i]! + 0.5 * h * k1[i]!;
    rate(tmp, k2, mass, a);
    for (let i = 0; i < 6; i++) tmp[i] = y[i]! + 0.5 * h * k2[i]!;
    rate(tmp, k3, mass, a);
    for (let i = 0; i < 6; i++) tmp[i] = y[i]! + h * k3[i]!;
    rate(tmp, k4, mass, a);
    for (let i = 0; i < 6; i++) y[i] = y[i]! + (h / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!);
    if (!Number.isFinite(y[0]! + y[1]! + y[2]! + y[3]! + y[4]! + y[5]!)) return 0;
    const now = holeRadius(y[0]!, y[1]!, y[2]!, mass, a);
    if (now <= 1.001 * horizon) return 0;
    if (now < closest) closest = now;
    // Past the turning point: the radius is growing again.
    if (y[0]! * y[3]! + y[1]! * y[4]! + y[2]! * y[5]! > 0) return closest;
  }
  return closest;
}

/**
 * The periapsis of the Kepler orbit of two bodies of total mass `total` (sim units, G = 1) with
 * relative position `x` and velocity `v`: from the energy and the angular momentum,
 * r_p = (h^2 / mu) / (1 + e) with e^2 = 1 + 2 E h^2 / mu^2. A body moving outward is at its
 * closest now. Used where the pair is not on a hole's geodesics.
 */
export function newtonPeriapsis(x: Vec3, v: Vec3, total: number): number {
  const r = Math.hypot(x[0], x[1], x[2]);
  if (!(total > 0) || !(r > 0)) return r;
  if (x[0] * v[0] + x[1] * v[1] + x[2] * v[2] >= 0) return r;
  const hx = x[1] * v[2] - x[2] * v[1];
  const hy = x[2] * v[0] - x[0] * v[2];
  const hz = x[0] * v[1] - x[1] * v[0];
  const h2 = hx * hx + hy * hy + hz * hz;
  const energy = 0.5 * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) - total / r;
  const e = Math.sqrt(Math.max(0, 1 + (2 * energy * h2) / (total * total)));
  return h2 / total / (1 + e);
}

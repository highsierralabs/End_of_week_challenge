// The autopilot's burns as pure functions (plan T19): the velocity to have, here and now, for a
// circular orbit, for a chosen closest approach, or to stand still, and what each change costs.
//
// The one thing to know before changing anything: a burn here is a change of velocity at one
// point, made at once. It is a sandbox's engine, not a rocket's, and the display says so. What
// keeps it honest is the cost: the speed of the ship after the burn as the ship before the burn
// measures it, from the two four-velocities and T02's metric, summed as rapidity so that burns
// add. Everything is in the hole's own frame.
import { cross, norm, type Vec3 } from '../../contracts/math';
import { ksRadius, type KerrHole } from '../kerr/field';
import { momentumFromVelocity } from '../kerr/geodesic';
import { circularOmega, photonOrbitRadius, type Sense } from '../kerr/radii';
import { clockRate } from './frame';
import { orbitFacts } from './orbit';

/**
 * The speed of a body with coordinate velocity `to`, as a fraction of light speed, measured by
 * a body at the same point with coordinate velocity `from`: gamma = -u_from . u_to and
 * speed = sqrt(1 - 1 / gamma^2). The dot product is taken as p_from(u_to) with T02's covariant
 * momentum. Null when either motion is not slower than light there.
 */
export function relativeSpeed(x: Vec3, from: Vec3, to: Vec3, hole: KerrHole): number | null {
  const rate = clockRate(x[0], x[1], x[2], to[0], to[1], to[2], hole.mass, hole.a);
  if (!(rate > 0) || !(clockRate(x[0], x[1], x[2], from[0], from[1], from[2], hole.mass, hole.a) > 0)) return null;
  const p = momentumFromVelocity(x, from, hole);
  const gamma = -(p[0] + p[1] * to[0] + p[2] * to[1] + p[3] * to[2]) / rate;
  return gamma > 1 ? Math.sqrt(1 - 1 / (gamma * gamma)) : 0;
}

/** Rapidity of a speed: what adds when burns follow one another along a line. atanh, held finite at light speed. */
export function rapidity(speed: number): number {
  const s = Math.min(Math.max(speed, 0), 1 - 1e-16);
  return 0.5 * Math.log((1 + s) / (1 - s));
}

export interface Burn {
  /** The coordinate velocity to have after the burn. */
  readonly vel: Vec3;
  /** The change as the ship measures it, a fraction of light speed. */
  readonly deltaV: number;
}

function burnTo(x: Vec3, v: Vec3, target: Vec3, hole: KerrHole): Burn | null {
  const deltaV = relativeSpeed(x, v, target, hole);
  return deltaV === null ? null : { vel: target, deltaV };
}

/** The unit normal of the plane the ship moves in; where the motion defines none, the spin axis made perpendicular to the position. */
function planeNormal(x: Vec3, v: Vec3): Vec3 {
  let n = cross(x, v);
  if (!(norm(n) > 1e-9 * norm(x) * norm(v))) {
    const r = norm(x);
    const d = r > 0 ? x[2] / r : 0;
    n = [-d * (x[0] / (r || 1)), -d * (x[1] / (r || 1)), 1 - d * d];
    if (!(norm(n) > 1e-6)) n = [1, 0, 0];
  }
  const len = norm(n);
  return [n[0] / len, n[1] / len, n[2] / len];
}

/**
 * The burn that puts the ship on a circular orbit of its present radius, in the plane it is
 * moving in. The orbit's angular velocity is T02's `circularOmega` (Bardeen, Press and
 * Teukolsky 1972, eq 2.16), about the plane's normal, and the velocity is Omega n x r.
 *
 * Exact in the equatorial plane of any hole and in any plane of a hole without spin. In a
 * tilted plane round a spinning hole there is no closed circle, only a "spherical" orbit that
 * keeps its radius while its plane turns; this function then uses the equatorial angular
 * velocity for the side of the hole the orbit goes round, which leaves the path slightly
 * eccentric. Null at or inside the photon orbit, where no circular orbit exists.
 */
export function circularizeBurn(x: Vec3, v: Vec3, hole: KerrHole): Burn | null {
  if (!(hole.mass > 0)) return null;
  const r = ksRadius(x, hole.a);
  const n = planeNormal(x, v);
  const sense: Sense = n[2] >= 0 ? 1 : -1;
  if (!(r > photonOrbitRadius(hole, sense) * (1 + 1e-9))) return null;
  const omega = Math.abs(circularOmega(r, hole, sense));
  const t = cross(n, x);
  return burnTo(x, v, [omega * t[0], omega * t[1], omega * t[2]], hole);
}

/** The burn that stops the ship where it is, relative to the hole. Null inside the static limit, where nothing can be at rest. */
export function stopBurn(x: Vec3, v: Vec3, hole: KerrHole): Burn | null {
  return burnTo(x, v, [0, 0, 0], hole);
}

/**
 * The burn along the present direction of motion (prograde or retrograde) after which the
 * path's closest approach to the hole is `periapsis`: the speed is scaled, the direction kept,
 * and the scale found by bisection on the inner turning point of the resulting geodesic
 * (`orbitFacts`). Null when the ship is at rest, when the radius asked for is not below the
 * present one, or when no speed along this direction gives it (a path aimed too steeply inwards
 * crosses the horizon whatever its speed).
 */
export function periapsisBurn(x: Vec3, v: Vec3, hole: KerrHole, periapsis: number): Burn | null {
  const r = ksRadius(x, hole.a);
  const speed = norm(v);
  if (!(hole.mass > 0) || !(speed > 0) || !(periapsis > 0) || !(periapsis < r)) return null;
  const scaled = (k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k];
  /** The inner turning point at speed scale k: 0 when the path plunges, the present radius when it has none below. */
  const innerAt = (k: number): number | null => {
    const w = scaled(k);
    if (!(clockRate(x[0], x[1], x[2], w[0], w[1], w[2], hole.mass, hole.a) > 0)) return null;
    const f = orbitFacts(x, w, hole);
    return f.kind === 'plunging' || f.kind === 'inside' ? 0 : (f.periapsis ?? r);
  };
  // The largest scale that is still slower than light, found by doubling and bisection.
  let top = 1;
  while (top < 1e6 && innerAt(2 * top) !== null) top *= 2;
  let fast = 2 * top;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (top + fast);
    if (innerAt(mid) !== null) top = mid;
    else fast = mid;
  }
  // More speed along the same direction carries more angular momentum past the hole: the inner
  // turning point rises with the scale.
  let lo = 0;
  let hi = top;
  const highest = innerAt(hi);
  if (highest === null || highest < periapsis) return null;
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    const inner = innerAt(mid);
    if (inner !== null && inner >= periapsis) hi = mid;
    else lo = mid;
  }
  const found = innerAt(hi);
  if (found === null || Math.abs(found - periapsis) > 1e-6 * r) return null;
  return burnTo(x, v, scaled(hi), hole);
}

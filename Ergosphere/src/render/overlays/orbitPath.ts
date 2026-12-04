// The orbit-path overlay's geometry (plan T16): which body another is taken to be orbiting, and
// the conic it would follow about that body if nothing else pulled on either, from T07's
// orbital elements. Pure and Float64.
//
// The one thing to know before changing anything: the path is the OSCULATING Kepler orbit, the
// conic that fits the body's position and velocity at this instant under Newtonian gravity of
// its primary alone. It is exact for two bodies far apart and wrong close to a hole, where real
// orbits precess and plunge; the notes say so. The points are relative to the primary, so the
// caller adds the primary's position (and subtracts the camera's) in Float64.
import { type Vec3 } from '../../contracts/math';
import { BODY_STRIDE, OFF_MASS, OFF_POS, type SimSnapshot } from '../../contracts/sim';
import { elementsFromState, stateFromElements, type OrbitElements } from '../../physics/orbits/kepler';

/**
 * Index of the body that body `i` is taken to orbit, or -1: among the bodies at least as heavy,
 * the one with the largest mass over distance cubed, which is the one whose tide is strongest
 * and so the one whose Hill sphere `i` is deepest in. For the Moon that is the Earth, though the
 * Sun pulls on it harder. Bodies turned into gas are not counted.
 */
export function primaryOf(snapshot: SimSnapshot, i: number): number {
  const s = snapshot.state;
  const n = Math.min(snapshot.n, snapshot.meta.length);
  const k = i * BODY_STRIDE;
  const mass = s[k + OFF_MASS] ?? 0;
  const x = s[k + OFF_POS] ?? 0;
  const y = s[k + OFF_POS + 1] ?? 0;
  const z = s[k + OFF_POS + 2] ?? 0;
  let best = -1;
  let bestScore = 0;
  for (let j = 0; j < n; j++) {
    if (j === i || snapshot.meta[j]!.ghost) continue;
    const h = j * BODY_STRIDE;
    const mj = s[h + OFF_MASS] ?? 0;
    if (!(mj > 0) || mj < mass) continue;
    const dist = Math.hypot((s[h + OFF_POS] ?? 0) - x, (s[h + OFF_POS + 1] ?? 0) - y, (s[h + OFF_POS + 2] ?? 0) - z);
    if (!(dist > 0)) continue;
    const score = mj / (dist * dist * dist);
    if (score > bestScore) {
      bestScore = score;
      best = j;
    }
  }
  return best;
}

/** What `conicPath` found. */
export interface ConicPath {
  /** Points written, x, y, z each, relative to the primary. Zero when there is no orbit to draw. */
  count: number;
  /** True for an ellipse: the last point repeats the first. */
  closed: boolean;
  /** Index of the point that is the body itself. */
  bodyAt: number;
  /** Eccentricity, and distance at closest approach. */
  e: number;
  periapsis: number;
}

/** Most points a path may have; `out` must hold three numbers for each. */
export const CONIC_MAX_POINTS = 513;
/** An open orbit is drawn out to this many times the larger of the body's distance and four times its closest approach. */
export const OPEN_REACH = 8;

const unit = (v: Vec3): Vec3 => {
  const n = Math.hypot(v[0], v[1], v[2]);
  return n > 0 ? [v[0] / n, v[1] / n, v[2] / n] : [0, 0, 0];
};

/**
 * The osculating conic of a body at `pos` moving at `vel` relative to its primary, with `mu`
 * the sum of the two masses, as a polyline into `out`, and what it is into `info`.
 *
 * An ellipse is drawn whole, in equal steps of eccentric anomaly starting at the body, with more
 * pieces the more eccentric it is so that the sharp ends stay round. An open orbit (a parabola
 * or a hyperbola) is drawn from where it came in to where it is going, as far as `OPEN_REACH`
 * allows, in equal steps of true anomaly with one point on the body. A body moving straight at
 * or away from the primary has no conic; a straight line to the primary is drawn.
 */
export function conicPath(pos: Vec3, vel: Vec3, mu: number, out: Float64Array, info: ConicPath): ConicPath {
  info.count = 0;
  info.closed = false;
  info.bodyAt = 0;
  info.e = 0;
  info.periapsis = 0;
  const r0 = Math.hypot(pos[0], pos[1], pos[2]);
  if (!(mu > 0) || !(r0 > 0) || !Number.isFinite(r0) || !Number.isFinite(vel[0] + vel[1] + vel[2])) return info;
  const el: OrbitElements = elementsFromState(pos, vel, mu);
  const e = el.e;
  const p = el.p;
  info.e = e;
  if (!(p > 1e-12 * r0) || !Number.isFinite(e) || !Number.isFinite(p)) {
    out[0] = pos[0];
    out[1] = pos[1];
    out[2] = pos[2];
    out[3] = 0;
    out[4] = 0;
    out[5] = 0;
    info.count = 2;
    return info;
  }
  info.periapsis = p / (1 + e);
  // The directions to periapsis and a quarter turn on from it, in the scene's axes.
  const toPeri = unit(stateFromElements({ ...el, nu: 0 }, mu).pos);
  const toSide = unit(stateFromElements({ ...el, nu: Math.PI / 2 }, mu).pos);
  const put = (i: number, x: number, y: number): void => {
    out[i * 3] = toPeri[0] * x + toSide[0] * y;
    out[i * 3 + 1] = toPeri[1] * x + toSide[1] * y;
    out[i * 3 + 2] = toPeri[2] * x + toSide[2] * y;
  };

  if (e < 1 - 1e-9) {
    const root = Math.sqrt(1 - e * e);
    const a = p / (1 - e * e);
    const b = a * root;
    const pieces = Math.min(CONIC_MAX_POINTS - 1, Math.max(96, Math.ceil(96 / root)));
    const start = Math.atan2(root * Math.sin(el.nu), e + Math.cos(el.nu));
    for (let i = 0; i <= pieces; i++) {
      const E = start + (2 * Math.PI * (i % pieces)) / pieces;
      put(i, a * (Math.cos(E) - e), b * Math.sin(E));
    }
    info.count = pieces + 1;
    info.closed = true;
    return info;
  }

  // Open: r = p / (1 + e cos(nu)) stays below the reach while cos(nu) > (p / reach - 1) / e.
  const reach = OPEN_REACH * Math.max(r0, 4 * info.periapsis);
  const limit = Math.acos(Math.min(1, Math.max(-1, (p / reach - 1) / e)));
  let nu0 = el.nu;
  if (nu0 > Math.PI) nu0 -= 2 * Math.PI;
  nu0 = Math.min(limit, Math.max(-limit, nu0));
  const pieces = 192;
  const step = (2 * limit) / pieces;
  const before = step > 0 ? Math.min(pieces, Math.max(0, Math.round((nu0 + limit) / step))) : 0;
  for (let i = 0; i <= pieces; i++) {
    // Shifted so that point `before` is exactly at the body's true anomaly; the two ends are held at the limit.
    const nu = i === 0 ? -limit : i === pieces ? limit : Math.min(limit, Math.max(-limit, nu0 + (i - before) * step));
    const r = p / Math.max(1 + e * Math.cos(nu), 1e-12);
    put(i, r * Math.cos(nu), r * Math.sin(nu));
  }
  info.count = pieces + 1;
  info.bodyAt = Math.min(pieces - 1, Math.max(1, before));
  if (info.bodyAt !== before) {
    // The body is at the very end of what is drawn: put a point on it anyway.
    const r = p / Math.max(1 + e * Math.cos(nu0), 1e-12);
    put(info.bodyAt, r * Math.cos(nu0), r * Math.sin(nu0));
  }
  return info;
}

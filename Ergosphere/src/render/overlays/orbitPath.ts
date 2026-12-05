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

/**
 * How far round a body its path is drawn, for a path whose points reach `extent` from the body
 * and a camera `viewDistance` from it (both sim lengths): the path is whole out to `inner` from
 * the body and fades to nothing at `outer` (Rev 4, visitor QA 2026-12-05). A path that fits in
 * a few views (extent up to PATH_FIT view distances) is drawn whole (a solar system seen from about its own size). One far larger than the
 * view is, on the screen, a straight line through the body and across the whole picture (the
 * orbit of Cygnus X-1 about its companion, seen from 120 M, is six thousand times the view; the
 * escaping planets of the intruder scene run off to eight times their distance): it is drawn
 * as a short stub round the body that says which way it goes. Between the two the reach shrinks
 * smoothly, geometrically in the ratio. Infinite `inner` means no fading.
 */
export const PATH_FIT = 1.5;
export const PATH_HUGE = 30;
export const PATH_INNER_WIDE = 1.5;
export const PATH_INNER_NARROW = 0.08;
export const PATH_FADE_SPAN = 3;

export function pathWindow(extent: number, viewDistance: number): { readonly inner: number; readonly outer: number } {
  if (!(viewDistance > 0) || !(extent > 0) || !Number.isFinite(extent) || extent <= PATH_FIT * viewDistance) return { inner: Infinity, outer: Infinity };
  const t = Math.min(1, Math.max(0, Math.log(extent / (PATH_FIT * viewDistance)) / Math.log(PATH_HUGE / PATH_FIT)));
  const inner = viewDistance * PATH_INNER_WIDE * Math.pow(PATH_INNER_NARROW / PATH_INNER_WIDE, t);
  return { inner, outer: PATH_FADE_SPAN * inner };
}

/** The opacity of a path point `distance` from its body in the window `pathWindow` gave: 1 inside, a smooth fall to 0 at the outer edge. */
export function pathFade(distance: number, window: { readonly inner: number; readonly outer: number }): number {
  if (!(distance > window.inner)) return 1;
  if (!(distance < window.outer)) return 0;
  const x = (distance - window.inner) / (window.outer - window.inner);
  return 1 - x * x * (3 - 2 * x);
}

/**
 * The part of the straight piece from `a` to `b` (points relative to the body, sim lengths) that
 * lies inside the window's outer edge, as parameters t from 0 at `a` to 1 at `b` with the fade at
 * each, written in pairs into `out`; returns how many pairs. The fade is not linear along a piece
 * (a path point next to the body and the next one a whole orbit away), so the piece is cut where
 * it enters and leaves the window and sampled where it fades. A piece that never comes within the
 * outer edge gives none.
 */
export const WINDOW_MAX_PAIRS = 20;

// Scratch for segmentInWindow: the frame loop calls it for every piece of every long path.
const keys = new Float64Array(5);
const spanOut = new Float64Array(2);

/** The interval of t in [0, 1] where |a + t d| <= r, into spanOut; false when there is none. */
function spanWithin(A: number, B: number, aa: number, r: number): boolean {
  if (!(A > 0)) {
    spanOut[0] = 0;
    spanOut[1] = 1;
    return aa <= r * r;
  }
  const disc = B * B - 4 * A * (aa - r * r);
  if (!(disc >= 0)) return false;
  const q = Math.sqrt(disc);
  spanOut[0] = Math.max(0, (-B - q) / (2 * A));
  spanOut[1] = Math.min(1, (-B + q) / (2 * A));
  return spanOut[0] <= spanOut[1];
}

export function segmentInWindow(a: Vec3, b: Vec3, window: { readonly inner: number; readonly outer: number }, out: Float64Array): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const A = dx * dx + dy * dy + dz * dz;
  const B = 2 * (a[0] * dx + a[1] * dy + a[2] * dz);
  const aa = a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
  if (!spanWithin(A, B, aa, window.outer)) return 0;
  const lo = spanOut[0]!;
  const hi = spanOut[1]!;
  let k = 0;
  keys[k++] = lo;
  keys[k++] = hi;
  if (spanWithin(A, B, aa, window.inner)) {
    keys[k++] = spanOut[0]!;
    keys[k++] = spanOut[1]!;
  }
  if (A > 0) keys[k++] = Math.min(hi, Math.max(lo, -B / (2 * A)));
  // Insertion sort of at most five numbers.
  for (let x = 1; x < k; x++) {
    const v = keys[x]!;
    let y = x - 1;
    while (y >= 0 && keys[y]! > v) {
      keys[y + 1] = keys[y]!;
      y--;
    }
    keys[y + 1] = v;
  }
  let n = 0;
  for (let x = 0; x < k; x++) {
    const t = keys[x]!;
    if (x > 0) {
      const t0 = keys[x - 1]!;
      // Where the fade changes between two keys, three samples in between keep it smooth.
      if (t - t0 > 1e-12 && (fadeOnSegment(a, dx, dy, dz, t0, window) < 1 || fadeOnSegment(a, dx, dy, dz, t, window) < 1)) {
        for (let j = 1; j <= 3; j++) n = putPair(out, n, t0 + ((t - t0) * j) / 4, a, dx, dy, dz, window);
      }
    }
    n = putPair(out, n, t, a, dx, dy, dz, window);
  }
  return n;
}

function fadeOnSegment(a: Vec3, dx: number, dy: number, dz: number, t: number, window: { readonly inner: number; readonly outer: number }): number {
  return pathFade(Math.hypot(a[0] + t * dx, a[1] + t * dy, a[2] + t * dz), window);
}

function putPair(out: Float64Array, n: number, t: number, a: Vec3, dx: number, dy: number, dz: number, window: { readonly inner: number; readonly outer: number }): number {
  if ((n > 0 && t - out[2 * (n - 1)]! <= 1e-12) || n >= WINDOW_MAX_PAIRS) return n;
  out[2 * n] = t;
  out[2 * n + 1] = fadeOnSegment(a, dx, dy, dz, t, window);
  return n + 1;
}

/**
 * How much an orbit seen edge-on is dimmed: `sinElevation` is the sine of the camera's height
 * above the orbit's plane as seen from the primary. Within a few degrees of the plane the
 * ellipse collapses to a line through the bodies; it is kept, fainter, so it reads as a path and
 * not as a cut across the picture.
 */
export const EDGE_ON_FLOOR = 0.35;
export function edgeOnFade(sinElevation: number): number {
  const x = Math.min(1, Math.max(0, (Math.abs(sinElevation) - 0.02) / (0.15 - 0.02)));
  return EDGE_ON_FLOOR + (1 - EDGE_ON_FLOOR) * x * x * (3 - 2 * x);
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

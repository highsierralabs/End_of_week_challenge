// The metric as a matrix, observers and their orthonormal frames, and the photon momentum that
// belongs to a direction on an observer's sky (architecture.md section 5.2).
//
// The one thing to know before changing anything: a frame is kept twice, as vectors
// (contravariant, what CameraState carries) and as covectors (`lower`, what the shader needs).
// The superposed metric of several holes has a closed form only for its inverse, so the lens
// pass cannot lower an index by itself: it builds p_mu = lower[0] - n^a lower[a] from the
// covectors made here in Float64. `photonMomentum` returns the momentum of the photon that
// *arrives* from the given direction; to find where it came from, integrate it backwards.
import { type Vec3, type Vec4 } from '../../contracts/math';
import { type HoleParams } from '../../contracts/physics';
import { createKerrField, kerrField, type HoleFrame } from './field';
import { holeFrames } from './geodesic';

const F = createKerrField();

/** A 4 by 4 matrix, row-major, indices in the order t, x, y, z. */
export type Matrix4 = Float64Array;

/** The inverse metric g^{mu nu} = eta^{mu nu} - sum 2 H l^mu l^nu at a scene point (architecture.md section 5.4). */
export function inverseMetricFrames(out: Matrix4, x: Vec3, frames: readonly HoleFrame[]): Matrix4 {
  out.fill(0);
  out[0] = -1;
  out[5] = 1;
  out[10] = 1;
  out[15] = 1;
  const lu = [0, 0, 0, 0];
  for (const f of frames) {
    const m = f.rot;
    const ox = x[0] - f.pos[0];
    const oy = x[1] - f.pos[1];
    const oz = x[2] - f.pos[2];
    kerrField(F, m[0] * ox + m[1] * oy + m[2] * oz, m[3] * ox + m[4] * oy + m[5] * oz, m[6] * ox + m[7] * oy + m[8] * oz, f.hole.mass, f.hole.a);
    const l = F.l;
    // l^mu = (-1, l), with the spatial part turned back to the scene's axes.
    lu[0] = -1;
    lu[1] = m[0] * l[0]! + m[3] * l[1]! + m[6] * l[2]!;
    lu[2] = m[1] * l[0]! + m[4] * l[1]! + m[7] * l[2]!;
    lu[3] = m[2] * l[0]! + m[5] * l[1]! + m[8] * l[2]!;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) out[4 * i + j] = out[4 * i + j]! - 2 * F.H * lu[i]! * lu[j]!;
  }
  return out;
}

/**
 * The metric g_{mu nu} at a scene point. For one hole it is the closed form eta + 2 H l l
 * (Visser 2007, arXiv:0706.0622, eq 43); for several it is the numerical inverse of the
 * superposed inverse metric, which is the object architecture.md section 5.4 defines.
 */
export function metricFrames(out: Matrix4, x: Vec3, frames: readonly HoleFrame[]): Matrix4 {
  if (frames.length === 0) {
    out.fill(0);
    out[0] = -1;
    out[5] = 1;
    out[10] = 1;
    out[15] = 1;
    return out;
  }
  if (frames.length === 1) {
    const f = frames[0]!;
    const m = f.rot;
    const ox = x[0] - f.pos[0];
    const oy = x[1] - f.pos[1];
    const oz = x[2] - f.pos[2];
    kerrField(F, m[0] * ox + m[1] * oy + m[2] * oz, m[3] * ox + m[4] * oy + m[5] * oz, m[6] * ox + m[7] * oy + m[8] * oz, f.hole.mass, f.hole.a);
    const l = F.l;
    const ld = [1, m[0] * l[0]! + m[3] * l[1]! + m[6] * l[2]!, m[1] * l[0]! + m[4] * l[1]! + m[7] * l[2]!, m[2] * l[0]! + m[5] * l[1]! + m[8] * l[2]!];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) out[4 * i + j] = (i === j ? (i === 0 ? -1 : 1) : 0) + 2 * F.H * ld[i]! * ld[j]!;
    return out;
  }
  const inv = inverseMetricFrames(new Float64Array(16), x, frames);
  return invert4(out, inv);
}

/** The metric of the scene's holes at a point, as a new matrix. */
export function metricAt(x: Vec3, holes: readonly HoleParams[]): Matrix4 {
  return metricFrames(new Float64Array(16), x, holeFrames(holes));
}

/** The inverse metric of the scene's holes at a point, as a new matrix. */
export function inverseMetricAt(x: Vec3, holes: readonly HoleParams[]): Matrix4 {
  return inverseMetricFrames(new Float64Array(16), x, holeFrames(holes));
}

/**
 * Whether the superposed metric is a spacetime metric at `x`: one time direction, three of
 * space. One hole's always is. The sum of several is not guaranteed to be: by the matrix
 * determinant lemma, for two holes det(g^{-1}) = -(1 - 4 H1 H2 (l1.l2)^2), which changes sign
 * between two holes once the product of their H there is large enough. For equal masses that
 * first happens at the midpoint when they are 8 M apart; farther apart than that the bad region
 * stays inside the horizons. The test is on the inverse metric split into time and space:
 * g^{tt} < 0 always holds here, so what must hold is that
 * gamma^{ij} = g^{ij} - g^{ti} g^{tj} / g^{tt} is positive definite (Sylvester's criterion).
 */
export function metricIsLorentzianFrames(x: Vec3, frames: readonly HoleFrame[]): boolean {
  if (frames.length <= 1) return true;
  const gi = inverseMetricFrames(new Float64Array(16), x, frames);
  const tt = gi[0]!;
  if (!(tt < 0)) return false;
  const q = (i: number, j: number): number => gi[4 * i + j]! - (gi[i]! * gi[j]!) / tt;
  const a = q(1, 1);
  const b = q(1, 2);
  const c = q(1, 3);
  const d = q(2, 2);
  const e = q(2, 3);
  const f = q(3, 3);
  const m2 = a * d - b * b;
  const m3 = a * (d * f - e * e) - b * (b * f - e * c) + c * (b * e - d * c);
  return a > 0 && m2 > 0 && m3 > 0;
}

/** The same for the scene's holes. */
export function metricIsLorentzian(x: Vec3, holes: readonly HoleParams[]): boolean {
  return metricIsLorentzianFrames(x, holeFrames(holes));
}

/**
 * The holes an observer's frame at `x` is built from: all of them where their summed metric is
 * a spacetime metric, and otherwise only the one whose H is largest there. That keeps a frame
 * orthonormal (in the dominant hole's own metric) in the small regions between very close
 * holes where the sum fails; it is an approximation and the notes say so.
 */
function observerFrames(x: Vec3, frames: readonly HoleFrame[]): readonly HoleFrame[] {
  if (metricIsLorentzianFrames(x, frames)) return frames;
  let best = frames[0]!;
  let bestH = -1;
  for (const f of frames) {
    const m = f.rot;
    const ox = x[0] - f.pos[0];
    const oy = x[1] - f.pos[1];
    const oz = x[2] - f.pos[2];
    kerrField(F, m[0] * ox + m[1] * oy + m[2] * oz, m[3] * ox + m[4] * oy + m[5] * oz, m[6] * ox + m[7] * oy + m[8] * oz, f.hole.mass, f.hole.a);
    if (F.H > bestH) {
      bestH = F.H;
      best = f;
    }
  }
  return [best];
}

/** Gauss-Jordan inverse of a 4 by 4 matrix with partial pivoting. A singular input gives the Minkowski metric, never NaN. */
function invert4(out: Matrix4, src: Matrix4): Matrix4 {
  const a = Float64Array.from(src);
  out.fill(0);
  for (let i = 0; i < 4; i++) out[5 * i] = 1;
  for (let col = 0; col < 4; col++) {
    let piv = col;
    for (let r = col + 1; r < 4; r++) if (Math.abs(a[4 * r + col]!) > Math.abs(a[4 * piv + col]!)) piv = r;
    const p = a[4 * piv + col]!;
    if (!(Math.abs(p) > 1e-300)) {
      out.fill(0);
      out[0] = -1;
      out[5] = 1;
      out[10] = 1;
      out[15] = 1;
      return out;
    }
    if (piv !== col) {
      for (let j = 0; j < 4; j++) {
        const t = a[4 * col + j]!;
        a[4 * col + j] = a[4 * piv + j]!;
        a[4 * piv + j] = t;
        const u = out[4 * col + j]!;
        out[4 * col + j] = out[4 * piv + j]!;
        out[4 * piv + j] = u;
      }
    }
    const ip = 1 / p;
    for (let j = 0; j < 4; j++) {
      a[4 * col + j] = a[4 * col + j]! * ip;
      out[4 * col + j] = out[4 * col + j]! * ip;
    }
    for (let r = 0; r < 4; r++) {
      if (r === col) continue;
      const fct = a[4 * r + col]!;
      if (fct === 0) continue;
      for (let j = 0; j < 4; j++) {
        a[4 * r + j] = a[4 * r + j]! - fct * a[4 * col + j]!;
        out[4 * r + j] = out[4 * r + j]! - fct * out[4 * col + j]!;
      }
    }
  }
  return out;
}

/** g_{mu nu} a^mu b^nu. */
export function metricDot(g: Matrix4, a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) s += g[4 * i + j]! * a[i]! * b[j]!;
  return s;
}

/** v_mu = g_{mu nu} v^nu. */
export function lowerIndex(g: Matrix4, v: ArrayLike<number>): Vec4 {
  const r = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) r[i] = r[i]! + g[4 * i + j]! * v[j]!;
  return [r[0]!, r[1]!, r[2]!, r[3]!];
}

/** The three directions a camera's frame is lined up with, as scene vectors. They need not be exactly orthonormal. */
export interface CameraAxes {
  readonly right: Vec3;
  readonly up: Vec3;
  readonly forward: Vec3;
}

/** An observer: a four-velocity and an orthonormal frame, as vectors and as covectors. */
export interface ObserverFrame {
  /** Four-velocity (t, x, y, z components); the same as `tetrad[0]`. */
  readonly u: Vec4;
  /** Contravariant legs: `u`, right, up, forward. This is `CameraState.tetrad`. */
  readonly tetrad: readonly [Vec4, Vec4, Vec4, Vec4];
  /** The same legs with the index lowered, for building photon momenta. */
  readonly lower: readonly [Vec4, Vec4, Vec4, Vec4];
}

const FALLBACK_AXES: readonly Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/**
 * Gram-Schmidt in the metric: `u` normalised to u.u = -1, then forward, up and right made
 * orthogonal to it and to each other, in that order, so the look direction is the one that is
 * kept exactly. Each leg is orthogonalised twice, which holds orthonormality to rounding even
 * inside the horizon, where the metric's components are large. An axis that is lost (parallel
 * to an earlier leg) is replaced by a coordinate axis, never by NaN.
 */
function frameFrom(g: Matrix4, uIn: ArrayLike<number>, axes: CameraAxes): ObserverFrame {
  const legs: number[][] = [];
  const uu = metricDot(g, uIn, uIn);
  const un = uu < 0 ? 1 / Math.sqrt(-uu) : 0;
  legs.push([uIn[0]! * un, uIn[1]! * un, uIn[2]! * un, uIn[3]! * un]);

  const project = (w: number[]): number => {
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < legs.length; k++) {
        const e = legs[k]!;
        // Remove the part along e: the sign is that of e.e, -1 for the time leg.
        const c = metricDot(g, w, e) * (k === 0 ? -1 : 1);
        for (let i = 0; i < 4; i++) w[i] = w[i]! - c * e[i]!;
      }
    }
    return metricDot(g, w, w);
  };
  const spatial = (axis: Vec3): number[] => {
    const candidates: Vec3[] = [axis, ...FALLBACK_AXES];
    for (const cand of candidates) {
      const w = [0, cand[0], cand[1], cand[2]];
      const scale = Math.hypot(cand[0], cand[1], cand[2]);
      const n2 = project(w);
      if (n2 > 1e-20 * scale * scale && Number.isFinite(n2)) {
        const inv = 1 / Math.sqrt(n2);
        return [w[0]! * inv, w[1]! * inv, w[2]! * inv, w[3]! * inv];
      }
    }
    return [0, 0, 0, 0];
  };
  const forward = spatial(axes.forward);
  legs.push(forward);
  const up = spatial(axes.up);
  legs.push(up);
  const right = spatial(axes.right);

  const v4 = (w: number[]): Vec4 => [w[0]!, w[1]!, w[2]!, w[3]!];
  const tetrad = [v4(legs[0]!), v4(right), v4(up), v4(forward)] as const;
  const lower = [lowerIndex(g, tetrad[0]), lowerIndex(g, tetrad[1]), lowerIndex(g, tetrad[2]), lowerIndex(g, tetrad[3])] as const;
  return { u: tetrad[0], tetrad, lower };
}

/**
 * The observer who sits on the simulation's time slices at `x`: the free camera of
 * architecture.md section 5.2. Its four-velocity is the unit normal of the surfaces of constant
 * Kerr-Schild time, n^mu = -alpha g^{mu t} with alpha = 1/sqrt(-g^{tt}). For one hole that is
 * (1 + 2H, -2H l) / sqrt(1 + 2H): at rest far away, falling inwards near the hole, and defined
 * everywhere outside the singularity, inside the horizon too. The frame's spatial legs are
 * lined up with `axes`.
 */
export function sliceObserver(x: Vec3, holes: readonly HoleParams[], axes: CameraAxes): ObserverFrame {
  const frames = observerFrames(x, holeFrames(holes));
  const inv = inverseMetricFrames(new Float64Array(16), x, frames);
  const g = metricFrames(new Float64Array(16), x, frames);
  const alpha = 1 / Math.sqrt(Math.max(-inv[0]!, 1e-300));
  return frameFrom(g, [-alpha * inv[0]!, -alpha * inv[1]!, -alpha * inv[2]!, -alpha * inv[3]!], axes);
}

/**
 * The orthonormal frame of an observer at `x` moving with four-velocity `u` (any normalisation;
 * the ship of architecture.md section 5.8), its legs lined up with `axes` as far as the motion
 * allows. A `u` that is not timelike there is replaced by the slice observer's.
 */
export function tetradFor(x: Vec3, u: Vec4, axes: CameraAxes, holes: readonly HoleParams[]): ObserverFrame {
  const frames = observerFrames(x, holeFrames(holes));
  const g = metricFrames(new Float64Array(16), x, frames);
  if (!(metricDot(g, u, u) < 0) || !(u[0] > 0)) return sliceObserver(x, holes, axes);
  return frameFrom(g, u, axes);
}

/** The covector legs of a frame given only as vectors (a `CameraState`), at the frame's position. */
export function lowerTetrad(x: Vec3, tetrad: readonly [Vec4, Vec4, Vec4, Vec4], holes: readonly HoleParams[]): readonly [Vec4, Vec4, Vec4, Vec4] {
  const g = metricFrames(new Float64Array(16), x, observerFrames(x, holeFrames(holes)));
  return [lowerIndex(g, tetrad[0]), lowerIndex(g, tetrad[1]), lowerIndex(g, tetrad[2]), lowerIndex(g, tetrad[3])];
}

/**
 * The covariant momentum (p_t, p_x, p_y, p_z) of the photon that an observer sees arriving from
 * `direction`, given as components along the frame's right, up and forward legs (any length).
 * The photon travels along minus that direction, so p^mu = e_0^mu - n^a e_a^mu, and it has unit
 * energy in the observer's frame: -p.u = 1. Its path back to its source is this momentum
 * integrated with a *negative* affine step (see geodesic.ts).
 */
export function photonMomentum(frame: Pick<ObserverFrame, 'lower'>, direction: Vec3): Vec4 {
  const n = Math.hypot(direction[0], direction[1], direction[2]);
  const s = n > 0 && Number.isFinite(n) ? 1 / n : 0;
  const a = direction[0] * s;
  const b = direction[1] * s;
  // A direction with no length looks straight ahead.
  const c = s > 0 ? direction[2] * s : 1;
  const [e0, e1, e2, e3] = frame.lower;
  return [e0[0] - a * e1[0] - b * e2[0] - c * e3[0], e0[1] - a * e1[1] - b * e2[1] - c * e3[1], e0[2] - a * e1[2] - b * e2[2] - c * e3[2], e0[3] - a * e1[3] - b * e2[3] - c * e3[3]];
}

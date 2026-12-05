// The Float64 mirror of the lens shader's ray logic (plan T04): the same steps in the same
// order as `main` in lens.glsl.ts, for one pixel at a time. The Node tests compare it with the
// Kerr module's reference tracer, and the dev page compares the shader with it, so between them
// the shader's arithmetic is pinned to the reference without a GPU in the test suite.
//
// The one thing to know before changing anything: every function here that shares a name with
// a GLSL function in lens.glsl.ts is that function's twin. Change both or neither. This file
// allocates freely and is slow; nothing at run time calls it.
import { type Vec3, type Vec4 } from '../../contracts/math';
import { createKerrField, kerrField, ksRadius, type HoleFrame } from '../../physics/kerr/field';
import { constantsOfMotion, geodesicRhsInto, radialPotential } from '../../physics/kerr/geodesic';
import { photonMomentum } from '../../physics/kerr/observers';
import { weakDeflection } from '../../physics/kerr/radii';
import { LENS, type LensOutcome } from './constants';
import { type LensHole, type LensSetup } from './setup';

const F = createKerrField();

const add3 = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul3 = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot3 = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const unit3 = (a: Vec3): Vec3 => {
  const n = len3(a);
  return n > 0 ? mul3(a, 1 / n) : [0, 0, 1];
};

/** A point of lens space in a hole's own frame. */
export function holeLocal(f: HoleFrame, x: Vec3): Vec3 {
  const m = f.rot;
  const ox = x[0] - f.pos[0];
  const oy = x[1] - f.pos[1];
  const oz = x[2] - f.pos[2];
  return [m[0] * ox + m[1] * oy + m[2] * oz, m[3] * ox + m[4] * oy + m[5] * oz, m[6] * ox + m[7] * oy + m[8] * oz];
}

/** A vector in a hole's frame turned back to lens axes. */
function holeToLens(f: HoleFrame, v: ArrayLike<number>): Vec3 {
  const m = f.rot;
  return [m[0] * v[0]! + m[3] * v[1]! + m[6] * v[2]!, m[1] * v[0]! + m[4] * v[1]! + m[7] * v[2]!, m[2] * v[0]! + m[5] * v[1]! + m[8] * v[2]!];
}

/** Sine and cosine of a small angle by their series: the GPU's own are good to 1e-4 only. Good to 3e-6 up to 1 radian. */
export function lensSinCos(h: number): [number, number] {
  const x = Math.min(Math.max(h, -1), 1);
  const x2 = x * x;
  return [x * (1 - (x2 / 6) * (1 - (x2 / 20) * (1 - x2 / 42))), 1 - (x2 / 2) * (1 - (x2 / 12) * (1 - (x2 / 30) * (1 - x2 / 56)))];
}

/** A pixel's ray before any gravity: what `lensRayBase` in the shader computes. */
export interface LensRayBase {
  /** Covariant momentum of the arriving photon at the camera, scaled to unit energy at infinity. */
  readonly q: Vec3;
  /** Photon energy at infinity over its energy in the camera's frame. Not positive: the ray is black. */
  readonly energy: number;
  /** Unit coordinate direction of the ray traced backwards. */
  readonly v: Vec3;
  /** The point of the ray's straight line nearest the lens origin. */
  readonly closest: Vec3;
  /** Distance along `v` from the camera to that point (negative when it is behind the camera). */
  readonly along: number;
}

/**
 * The ray of a pixel at normalised offsets (x, y) from the centre of the picture, each -1 to 1.
 * The direction and the nearest point are built from the parts of the camera's legs at right
 * angles to the line to the centre, so that for a camera a million M away the impact parameter
 * keeps all its digits in Float32.
 */
export function lensRayBase(setup: LensSetup, x: number, y: number): LensRayBase {
  const dd: Vec3 = [x * setup.tanFov[0], y * setup.tanFov[1], 1];
  const n = len3(dd);
  const p: Vec4 = photonMomentum({ lower: setup.lower }, dd);
  const energy = -p[0];
  const inv = energy > 0 ? 1 / energy : 0;
  const [pr, pu, pf, pv] = setup.perp;
  const wPerp: Vec3 = [x * pr[0] + y * pu[0] + pf[0] - n * pv[0], x * pr[1] + y * pu[1] + pf[1] - n * pv[1], x * pr[2] + y * pu[2] + pf[2] - n * pv[2]];
  const wPar = x * setup.par[0] + y * setup.par[1] + setup.par[2] - n * setup.par[3];
  const perp2 = dot3(wPerp, wPerp);
  const w2 = Math.max(perp2 + wPar * wPar, 1e-30);
  const wl = Math.sqrt(w2);
  const v = mul3(add3(wPerp, mul3(setup.toCentre, wPar)), 1 / wl);
  const k = setup.camDist / w2;
  const closest: Vec3 = [k * (wPar * wPerp[0] - perp2 * setup.toCentre[0]), k * (wPar * wPerp[1] - perp2 * setup.toCentre[1]), k * (wPar * wPerp[2] - perp2 * setup.toCentre[2])];
  return { q: [p[1] * inv, p[2] * inv, p[3] * inv], energy, v, closest, along: (setup.camDist * wPar) / wl };
}

/** How a straight line passes one hole. */
interface Pass {
  /** From the hole (its lens centre, shifted for spin) to the line's nearest point. */
  readonly impact: Vec3;
  readonly b: number;
  /** Coordinate of the ray's present position along the line, measured from that nearest point: negative while the hole is ahead. */
  readonly z: number;
  /** Distance of the present position from the hole. */
  readonly R: number;
}

/**
 * A ray's straight line against hole `k`: `point` is any point of the line, `back` the distance
 * from the ray's present position forward to `point` along `v`.
 *
 * A spinning lens bends light, to first order in the spin, like the same mass moved sideways
 * by a (v x s), with s the spin axis: a rotating lens acts as a displaced non-rotating one
 * (Asada and Kasai 2000, "Can we see a rotating gravitational lens?", arXiv:astro-ph/0006157;
 * the paper was found but not read through for this build, so the sign and the size are pinned
 * by the comparison with integrated rays in tests/render/lens/march.test.ts).
 */
function passOf(setup: LensSetup, k: number, point: Vec3, back: number, v: Vec3): Pass {
  const h = setup.holes[k]!;
  const shift = mul3(cross3(v, h.axis), h.a);
  const c = sub3(sub3(point, h.pos), shift);
  const zc = dot3(c, v);
  const impact = sub3(c, mul3(v, zc));
  const b = len3(impact);
  const z = zc - back;
  return { impact, b, z, R: Math.sqrt(b * b + z * z) };
}

/**
 * Rev 9: the distance along the camera's straight line (`point` and `back` as in `passOf`) to the
 * near side of a sphere of `LENS.shadowSphereM` masses about hole `k`, or -1 when the ray's start
 * is inside it. A ray lost to that hole reports this as its distance (when nearer than where the
 * march gave up), so that what is drawn flat in front of the picture and tested against the
 * distance is hidden over the whole round shadow: the sphere is the shadow's own size, sqrt(27) M
 * for a hole without spin. Where the straight line misses the sphere (a ray bent into the hole
 * from just outside it) the distance is that of the line's closest approach.
 */
export function lensShadowFront(setup: LensSetup, k: number, point: Vec3, back: number, v: Vec3): number {
  const h = setup.holes[k]!;
  const rs = LENS.shadowSphereM * h.mass;
  const c = sub3(point, h.pos);
  const zc = dot3(c, v);
  const impact = sub3(c, mul3(v, zc));
  const near = back - zc - Math.sqrt(Math.max(rs * rs - dot3(impact, impact), 0));
  return near > 0 ? near : -1;
}

/**
 * Where on the sky a ray comes from, without marching: the direction `v` bent by every hole in
 * closed form. `point` and `back` describe the ray's present position as in `passOf`.
 *
 * For a hole the ray is moving away from, the rest of the bend is the first-order result for a
 * path in Kerr-Schild coordinates, psi = alpha + (M/R)(1 - cos alpha)^2 (2 + cos alpha)/sin alpha,
 * with alpha the angle between the ray and the outward radial direction (derived in the plan's
 * decision log from the orbit equation of Schwarzschild; it is not Beloborodov's
 * (2M/R) tan(alpha/2), which holds for the angle a static observer measures).
 *
 * For a hole ahead, the camera's place on the orbit comes from the first-order solution of the
 * orbit equation u'' + u = 3 M u^2, u = sin(phi)/b + (M/b^2)(1 + cos^2 phi) with u = 1/r (the
 * textbook light-bending calculation; worked through in the plan's decision log), and the far
 * asymptote from the Kerr module's `weakDeflection` plus the series' third term. Both are
 * checked against integrated rays in tests/render/lens/march.test.ts.
 */
export function lensFarSky(setup: LensSetup, point: Vec3, back: number, v: Vec3): Vec3 {
  let sum: Vec3 = [0, 0, 0];
  for (let k = 0; k < setup.holes.length; k++) {
    const mass = setup.holes[k]!.mass;
    const p = passOf(setup, k, point, back, v);
    if (!(mass > 0) || !(p.R > 1e-9 * mass)) continue;
    const n = mul3(add3(p.impact, mul3(v, p.z)), 1 / p.R);
    if (p.z >= 0) {
      const c = p.z / p.R;
      const f = ((mass / p.R) * (1 - c) * (2 + c)) / (1 + c);
      sum = add3(sum, mul3(sub3(mul3(v, c), n), f));
    } else {
      const b = Math.max(p.b, 1e-9 * mass);
      const sinB = p.b / p.R;
      const cos2B = Math.min(Math.max(1 - sinB * sinB, 0), 1);
      // The conserved impact parameter L/E from the coordinate one: b / sqrt(1 - 2M b^2 / R^3), to first order.
      const grow = 1 + (mass / p.R) * sinB * sinB;
      const half = 0.5 * Math.min(weakDeflection(b * grow, mass), 1);
      // Half the bend stands for 2M/b, so that a far camera sees the whole of it, second order included.
      const ss = Math.min(Math.max(sinB * grow - 0.5 * half * (1 + cos2B), -1), 1);
      const cs = Math.sqrt(Math.max(1 - ss * ss, 0));
      const [sh, ch] = lensSinCos(half);
      const cosPsi = -(cs * ch + ss * sh);
      const sinPsi = ss * ch - cs * sh;
      // The unit vector at right angles to n in the ray's plane, on the side the ray is heading.
      const e = mul3(sub3(mul3(v, b), mul3(p.impact, p.z / b)), 1 / p.R);
      sum = add3(sum, sub3(add3(mul3(n, cosPsi), mul3(e, sinPsi)), v));
    }
  }
  return unit3(add3(v, sum));
}

/**
 * How near the far limit a ray passes: 0 when it must be marched in full, 1 when it is not
 * marched at all, in between over the blend band. Also whether any hole asks for a march.
 */
export function lensMarchWeight(setup: LensSetup, point: Vec3, back: number, v: Vec3): { march: boolean; weight: number } {
  let ratio = Infinity;
  for (let k = 0; k < setup.holes.length; k++) {
    const far = setup.holes[k]!.far;
    if (!(far > 0)) continue;
    const p = passOf(setup, k, point, back, v);
    if (p.R < far) ratio = 0;
    else if (p.z < 0) ratio = Math.min(ratio, p.b / far);
  }
  const lo = 1 - LENS.blendBand;
  const t = Math.min(Math.max((ratio - lo) / (1 - lo), 0), 1);
  return { march: ratio < 1, weight: t * t * (3 - 2 * t) };
}

/**
 * The covariant momentum, at unit energy at infinity, of the photon whose path traced backwards
 * has the unit coordinate direction `v` at `x`. With dx/dlambda = q - sum 2 H P l (the Kerr
 * module's `geodesicRhs`), P = 1 + l.q and |l| = 1, a ray of coordinate speed s has
 * q = -s v + sum 2 H P l, and the null condition gives, for one hole, exactly
 * s = 1/sqrt(1 - 2H (1 - (l.v)^2)) and P = (1 - s l.v)/(1 - 2H). For several holes the
 * terms are added, which neglects products of two holes' H: small where this is used, far
 * from all of them.
 */
export function lensMomentum(setup: LensSetup, x: Vec3, v: Vec3): Vec3 {
  const terms: { H: number; l: Vec3; c: number }[] = [];
  let bend = 0;
  for (const f of setup.frames) {
    const xl = holeLocal(f, x);
    kerrField(F, xl[0], xl[1], xl[2], f.hole.mass, f.hole.a);
    const l = holeToLens(f, F.l);
    const c = dot3(l, v);
    const H = Math.min(F.H, 0.45);
    terms.push({ H, l, c });
    bend += 2 * H * (1 - c * c);
  }
  const s = 1 / Math.sqrt(Math.max(1 - bend, 0.05));
  let q = mul3(v, -s);
  for (const t of terms) q = add3(q, mul3(t.l, (2 * t.H * (1 - s * t.c)) / (1 - 2 * t.H)));
  return q;
}

/**
 * Where a far camera's ray really is when its straight line reaches the zone, and which way it
 * points there. The camera's ray is the path of a photon on its way out, and in Kerr-Schild
 * coordinates such a path is not quite straight round a spinning hole. On the way out P = 2,
 * H = M/r and l = n + (a/r)(n x s) to first order in the spin (n the outward radial unit
 * vector, s the spin axis). Hamilton's equations (the Kerr module's `geodesicRhs`) then give
 * the momentum a sideways part (2 M a / r^2)(n x s) and the coordinate velocity
 * dx/dlambda = q - 2 H P l a sideways part -(2 M a / r^2)(n x s). Integrated from the camera
 * at distance D down to radius R along the camera's own tangent, the ray is moved sideways by
 * 2 M a (D - R)^2 / (R D^2) (n x s) and turned by 2 M a (1/R^2 - 1/D^2) (n x s). Without this a
 * ray of a hole at full spin arrives 0.013 M off, which the bending near the hole turns into a
 * milliradian. (This build's own derivation, checked against integrated rays in the tests.)
 */
export function lensEntry(setup: LensSetup, point: Vec3, v: Vec3, lead: number): { pos: Vec3; v: Vec3 } {
  let pos = point;
  let dir = v;
  for (const h of setup.holes) {
    const rel = sub3(point, h.pos);
    const R = len3(rel);
    if (!(R > 0) || !(h.mass > 0)) continue;
    const D = R + Math.max(lead, 0);
    const side = mul3(cross3(rel, h.axis), (2 * h.mass * h.a) / R);
    const far = 1 - R / D;
    pos = add3(pos, mul3(side, (far * far) / R));
    dir = add3(dir, mul3(side, 1 / (R * R) - 1 / (D * D)));
  }
  return { pos, v: unit3(dir) };
}

/**
 * Step length at Kerr-Schild radius `r` from a hole of mass `mass`. `inward` is true while the
 * ray traced backwards is approaching the hole: that is the photon's way out, the leg on which
 * its Kerr-Schild momentum changes fastest and steps must be shorter.
 */
export function lensStep(r: number, mass: number, inward: boolean): number {
  const m = Math.max(mass, 1e-30);
  const x = Math.max(r / m, 1e-6);
  const k = inward ? LENS.stepK * Math.pow(x, LENS.stepPower) : LENS.stepKOut * Math.pow(x, LENS.stepPowerOut);
  return m * Math.max(Math.min(k, LENS.stepFarMax * x), LENS.stepMinM);
}

/**
 * Whether a ray of one hole that is moving inwards at `x` (the hole's own frame) with covariant
 * momentum `q` at unit energy can never turn round: true means it ends on the hole.
 *
 * Round one Kerr hole a ray keeps its angular momentum about the axis, L, and Carter's
 * constant Q, and its radius obeys (dr/dlambda)^2 proportional to
 *   R(r) = (r^2 + a^2 - a L)^2 - (r^2 - 2 M r + a^2) K,   K = Q + (L - a)^2
 * (the radial potential of Bardeen, Press and Teukolsky 1972, ApJ 178, 347, section II, for a
 * photon of unit energy; Q as in the Kerr module's `constantsOfMotion`). The ray turns only
 * where R = 0. R is a quartic that grows outwards; R' = 0 is the cubic
 * r^3 + (a^2 - a L - K/2) r + M K / 2 = 0, whose largest root is where R is least outside the
 * hole. So the ray is lost when that minimum is positive, or lies inside the horizon, or the
 * ray is already inside it; otherwise it turns and leaves. This is the exact edge of the
 * shadow, and it spares following a lost ray down a fast-spinning hole's long throat.
 */
export function lensDoomed(hole: LensHole, x: Vec3, q: Vec3): boolean {
  const M = hole.mass;
  const a = hole.a;
  const c = constantsOfMotion(x, [-1, q[0], q[1], q[2]], { mass: M, a });
  const K = Math.max(c.carter + (c.lz - a) * (c.lz - a), 0);
  const p = a * a - a * c.lz - 0.5 * K;
  const d = 0.5 * M * K;
  // One real root of the cubic, and that one negative: R only grows outwards.
  if (!(4 * p * p * p + 27 * d * d < 0)) return true;
  const s = Math.sqrt(-p / 3);
  let t = 2 * s * Math.cos(Math.acos(Math.min(1, Math.max(-1, (1.5 * d) / (p * s)))) / 3);
  // One Newton step: the GPU's arc cosine is good to 1e-4 only, and R is flat at its minimum.
  const slope = 3 * t * t + p;
  if (slope > 0) t -= (t * t * t + p * t + d) / slope;
  if (!(t > hole.horizon)) return true;
  if (ksRadius(x, a) < t) return true;
  // R(t) for a photon of unit energy: [t^2 + a^2 - a L]^2 - Delta(t) K, the Kerr module's radialPotential.
  return radialPotential(t, 1, c.lz, c.carter, 0, { mass: M, a }) > 0;
}

/**
 * Where within a step a ray passes through a plane: the fraction t of the step at which the
 * height above the plane is zero, given the height at both ends (`z0`, `z1`, of opposite sign)
 * and the height the step would have gained had the ray kept its starting velocity (`vz`). The
 * path within the step is taken as the parabola through the start, the start's velocity and
 * the end, z(t) = z0 + vz t + (z1 - z0 - vz) t^2, which is far closer to the curved ray than
 * the chord is where steps are long.
 */
export function lensCrossing(z0: number, z1: number, vz: number): number {
  const linear = z0 / (z0 - z1);
  const a = z1 - z0 - vz;
  const disc = vz * vz - 4 * a * z0;
  if (!(Math.abs(a) > 1e-12 * (Math.abs(z0) + Math.abs(z1))) || !(disc >= 0)) return linear;
  const q = -0.5 * (vz + (vz >= 0 ? 1 : -1) * Math.sqrt(disc));
  const t1 = q / a;
  const t2 = Math.abs(q) > 0 ? z0 / q : linear;
  const ok1 = t1 >= 0 && t1 <= 1;
  const ok2 = t2 >= 0 && t2 <= 1;
  if (ok1 && ok2) return Math.abs(t1 - linear) < Math.abs(t2 - linear) ? t1 : t2;
  return ok1 ? t1 : ok2 ? t2 : linear;
}

/** A place where a marched ray passed through a hole's equatorial plane. */
export interface LensCrossing {
  readonly hole: number;
  /** Kerr-Schild radius of the point on the equator, lens units. */
  readonly r: number;
  /** The point and the photon's covariant momentum there, in the hole's own frame. */
  readonly pos: Vec3;
  readonly q: Vec3;
  /**
   * The photon's angular momentum about the hole's axis per unit energy, interpolated between
   * the step's two ends. Round one hole it is conserved, so this is exact however long the
   * step, which the interpolated momentum is not.
   */
  readonly lz: number;
  /** Path length from the camera. */
  readonly distance: number;
}

export interface LensRayResult {
  readonly outcome: LensOutcome;
  /** True when the ray was marched, false when the closed form was enough. */
  readonly marched: boolean;
  /** Where on the sky the light came from, a unit vector in lens axes (meaningful for 'sky'). */
  readonly direction: Vec3;
  readonly steps: number;
  /** Photon energy at infinity over its energy at the camera: the sky's brightness is divided by its fourth power. */
  readonly energy: number;
  /** Path length to where the ray ended, lens units (finite for 'captured' and 'disk'). */
  readonly distance: number;
  readonly crossings: readonly LensCrossing[];
}

export interface LensRayOptions {
  /** The step cap (the budget's `maxSteps`). */
  readonly maxSteps: number;
  /** When given, the march stops at the first crossing of hole 0's plane between these radii (in M of that hole). */
  readonly disk?: { readonly inner: number; readonly outer: number };
}

const Y = new Float64Array(7);
const K1 = new Float64Array(7);
const K2 = new Float64Array(7);
const K3 = new Float64Array(7);
const K4 = new Float64Array(7);
const T = new Float64Array(7);

/** One pixel's ray, start to finish: the mirror of the shader's `main` without disks' colour and without spheres. */
export function lensRay(setup: LensSetup, x: number, y: number, options: LensRayOptions): LensRayResult {
  const base = lensRayBase(setup, x, y);
  const crossings: LensCrossing[] = [];
  // Rev 9: the hole a lost ray was lost to, and the distance it then reports (lensShadowFront).
  let lostTo = -1;
  const lostAt = (distance: number): number => {
    if (lostTo < 0) return distance;
    const front = lensShadowFront(setup, lostTo, base.closest, base.along, base.v);
    return front > 0 ? Math.min(distance, front) : distance;
  };
  const result = (outcome: LensOutcome, marched: boolean, direction: Vec3, steps: number, distance: number): LensRayResult => ({ outcome, marched, direction, steps, energy: base.energy, distance: outcome === 'captured' ? lostAt(distance) : distance, crossings });
  if (!(base.energy > 1e-6)) return result('captured', false, base.v, 0, 0);

  const shortcut = lensFarSky(setup, base.closest, base.along, base.v);
  const { march, weight } = lensMarchWeight(setup, base.closest, base.along, base.v);
  if (!march) return result('sky', false, shortcut, 0, Infinity);

  // Where the march starts: at the camera, or where the ray's line enters the zone.
  let pos: Vec3;
  let q: Vec3;
  let path = 0;
  if (setup.inside) {
    pos = setup.camPos;
    q = base.q;
  } else {
    const b2 = dot3(base.closest, base.closest);
    if (!(b2 < setup.zone * setup.zone) || !(base.along > 0)) return result('sky', false, shortcut, 0, Infinity);
    const chord = Math.sqrt(setup.zone * setup.zone - b2);
    path = base.along - chord;
    const entry = lensEntry(setup, sub3(base.closest, mul3(base.v, chord)), base.v, path);
    pos = entry.pos;
    q = lensMomentum(setup, pos, entry.v);
  }

  const frames = setup.frames;
  const holes = setup.holes;
  // The radius below which the ray is lost: the capture radius, or nothing yet for a ray that
  // starts below it (a camera close in, or inside the horizon).
  const guard = holes.map((h, k) => (ksRadius(holeLocal(frames[k]!, pos), h.a) > h.capture ? h.capture : 0));
  const radius = holes.map((h, k) => ksRadius(holeLocal(frames[k]!, pos), h.a));
  const zPrev = frames.map((f) => holeLocal(f, pos)[2]);

  Y[0] = 0;
  Y[1] = pos[0];
  Y[2] = pos[1];
  Y[3] = pos[2];
  Y[4] = q[0];
  Y[5] = q[1];
  Y[6] = q[2];
  // With one hole the fate of a ray that starts inwards is known before a step is taken. A
  // ray that will end on the hole is followed only as far as something could still be in its
  // way: to the inner edge of the disk, or not at all.
  if (setup.single && radius[0]! > holes[0]!.horizon * 1.001) {
    geodesicRhsInto(K1, Y, -1, frames);
    if (pos[0] * K1[1]! + pos[1] * K1[2]! + pos[2] * K1[3]! > 0 && lensDoomed(holes[0]!, pos, q)) {
      if (!options.disk) {
        lostTo = 0;
        return result('captured', true, base.v, 0, path + radius[0]!);
      }
      guard[0] = Math.max(guard[0]!, options.disk.inner * holes[0]!.mass);
    }
  }
  const zone2 = setup.zone * setup.zone;
  let outcome: LensOutcome = 'exhausted';
  let steps = 0;
  let escaped = false;
  for (; steps < options.maxSteps; steps++) {
    geodesicRhsInto(K1, Y, -1, frames);
    if (Y[1]! * Y[1]! + Y[2]! * Y[2]! + Y[3]! * Y[3]! > zone2 && Y[1]! * K1[1]! + Y[2]! * K1[2]! + Y[3]! * K1[3]! < 0) {
      escaped = true;
      break;
    }
    let ds = Infinity;
    for (let k = 0; k < holes.length; k++) {
      const hp = holes[k]!.pos;
      const inward = (Y[1]! - hp[0]) * K1[1]! + (Y[2]! - hp[1]) * K1[2]! + (Y[3]! - hp[2]) * K1[3]! > 0;
      // Inside a horizon the rays that decide the edge of the visible sky hover just under it: shorter steps there.
      ds = Math.min(ds, lensStep(radius[k]!, holes[k]!.mass, inward) * (guard[k]! <= 0 ? LENS.stepInside : 1));
    }
    const speed = Math.hypot(K1[1]!, K1[2]!, K1[3]!);
    const h = -ds / Math.max(speed, 1e-20);
    for (let i = 0; i < 7; i++) T[i] = Y[i]! + 0.5 * h * K1[i]!;
    geodesicRhsInto(K2, T, -1, frames);
    for (let i = 0; i < 7; i++) T[i] = Y[i]! + 0.5 * h * K2[i]!;
    geodesicRhsInto(K3, T, -1, frames);
    for (let i = 0; i < 7; i++) T[i] = Y[i]! + h * K3[i]!;
    geodesicRhsInto(K4, T, -1, frames);
    const prev: Vec3 = [Y[1]!, Y[2]!, Y[3]!];
    const prevQ: Vec3 = [Y[4]!, Y[5]!, Y[6]!];
    for (let i = 0; i < 7; i++) Y[i] = Y[i]! + (h / 6) * (K1[i]! + 2 * K2[i]! + 2 * K3[i]! + K4[i]!);
    const now: Vec3 = [Y[1]!, Y[2]!, Y[3]!];
    const nowQ: Vec3 = [Y[4]!, Y[5]!, Y[6]!];
    const chord = len3(sub3(now, prev));

    let stop = false;
    for (let k = 0; k < holes.length && !stop; k++) {
      const hk = holes[k]!;
      const f = frames[k]!;
      const xl = holeLocal(f, now);
      const r = ksRadius(xl, hk.a);
      const z0 = zPrev[k]!;
      const z1 = xl[2];
      if ((z0 < 0 && z1 >= 0) || (z0 > 0 && z1 <= 0)) {
        const a = holeLocal(f, prev);
        const m0 = f.rot;
        // The step the ray would have taken at its starting velocity, in the hole's frame.
        const vl: Vec3 = [h * (m0[0] * K1[1]! + m0[1] * K1[2]! + m0[2] * K1[3]!), h * (m0[3] * K1[1]! + m0[4] * K1[2]! + m0[5] * K1[3]!), h * (m0[6] * K1[1]! + m0[7] * K1[2]! + m0[8] * K1[3]!)];
        const t = lensCrossing(z0, z1, vl[2]);
        const pc: Vec3 = [a[0] + t * vl[0] + t * t * (xl[0] - a[0] - vl[0]), a[1] + t * vl[1] + t * t * (xl[1] - a[1] - vl[1]), 0];
        const qm: Vec3 = [prevQ[0] + t * (nowQ[0] - prevQ[0]), prevQ[1] + t * (nowQ[1] - prevQ[1]), prevQ[2] + t * (nowQ[2] - prevQ[2])];
        const m = f.rot;
        const qc: Vec3 = [m[0] * qm[0] + m[1] * qm[1] + m[2] * qm[2], m[3] * qm[0] + m[4] * qm[1] + m[5] * qm[2], m[6] * qm[0] + m[7] * qm[1] + m[8] * qm[2]];
        const rc = Math.sqrt(Math.max(pc[0] * pc[0] + pc[1] * pc[1] - hk.a * hk.a, 0));
        const turnQ = (v: Vec3): Vec3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
        const q0 = turnQ(prevQ);
        const q1 = turnQ(nowQ);
        const lz0 = a[0] * q0[1] - a[1] * q0[0];
        const lz1 = xl[0] * q1[1] - xl[1] * q1[0];
        crossings.push({ hole: k, r: rc, pos: pc, q: qc, lz: lz0 + t * (lz1 - lz0), distance: path + t * chord });
        if (k === 0 && options.disk && rc >= options.disk.inner * hk.mass && rc <= options.disk.outer * hk.mass) {
          outcome = 'disk';
          path += t * chord;
          stop = true;
          break;
        }
      }
      // Below the smallest photon orbit a ray traced backwards that is moving inwards never
      // turns round: it is light that would have had to come up from the hole. (Inside the
      // horizon every path forward in time leads inwards, so there too the radius of a ray
      // from the outside world can only grow when it is traced backwards.) Such a ray is not
      // followed down to the horizon, where steps of this size could not hold it.
      if (r < guard[k]! || (r < hk.capture && r < radius[k]! - 1e-4 * hk.mass)) {
        outcome = 'captured';
        lostTo = k;
        path += chord;
        stop = true;
        break;
      }
      if (r > hk.capture * 1.02) guard[k] = Math.max(guard[k]!, hk.capture);
      radius[k] = r;
      zPrev[k] = z1;
    }
    if (stop) {
      steps++;
      break;
    }
    path += chord;
    if (!(Math.hypot(Y[4]!, Y[5]!, Y[6]!) < LENS.momentumCap)) {
      outcome = 'captured';
      // Lost to the hole it is nearest to, in that hole's masses.
      let nearest = Infinity;
      for (let k = 0; k < holes.length; k++) {
        const rel = radius[k]! / Math.max(holes[k]!.mass, 1e-30);
        if (rel < nearest) {
          nearest = rel;
          lostTo = k;
        }
      }
      steps++;
      break;
    }
  }
  if (outcome === 'exhausted' && !escaped) {
    // The cap may have fallen on the very step that left the zone.
    geodesicRhsInto(K1, Y, -1, frames);
    escaped = Y[1]! * Y[1]! + Y[2]! * Y[2]! + Y[3]! * Y[3]! > zone2 && Y[1]! * K1[1]! + Y[2]! * K1[2]! + Y[3]! * K1[3]! < 0;
  }
  if (!escaped) return result(outcome, true, base.v, steps, path);

  const at: Vec3 = [Y[1]!, Y[2]!, Y[3]!];
  const d = unit3([-K1[1]!, -K1[2]!, -K1[3]!]);
  const marched = lensFarSky(setup, at, 0, d);
  const direction = unit3(add3(mul3(marched, 1 - weight), mul3(shortcut, weight)));
  return result('sky', true, direction, steps, Infinity);
}

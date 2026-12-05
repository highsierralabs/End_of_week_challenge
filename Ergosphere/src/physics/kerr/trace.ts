// The reference ray tracer: one photon followed backwards from a camera through the (superposed)
// Kerr-Schild metric in Float64 with an adaptive integrator, until it is lost to a hole or leaves
// for the sky. It is the oracle the lens shader (plan T04) and the GPU self-test are checked
// against. It is slow and it allocates; nothing at run time calls it.
//
// The one thing to know before changing anything: Kerr-Schild coordinates are regular on the
// future horizon only. A ray traced *backwards* that "hits the hole" is a photon that would have
// had to come out of the hole, and in these coordinates it never arrives: it creeps up on
// r = r+ while its momentum grows without bound. So capture is decided by a margin outside the
// horizon (for a camera outside) or by the momentum blowing up (for a camera inside), not by
// waiting for r < r+.
import { type Vec3, type Vec4 } from '../../contracts/math';
import { type HoleParams } from '../../contracts/physics';
import { ksRadius, type HoleFrame } from './field';
import { geodesicRhsInto, hamiltonianFrames, holeFrames } from './geodesic';
import { createStepper, type OdeOptions, type OdeStepper } from './integrate';
import { lowerTetrad, photonMomentum } from './observers';
import { horizonRadius } from './radii';
import { escapeSweep } from './sweep';

/** A geodesic being integrated: state (t, x, y, z, p_x, p_y, p_z) with p_t fixed. */
export interface GeodesicStepper {
  readonly ode: OdeStepper;
  /** The conserved p_t. */
  readonly pt: number;
  position(): Vec3;
  /** Covariant momentum (p_t, p_x, p_y, p_z). */
  momentum(): Vec4;
}

/**
 * An adaptive integrator for the geodesic through `x` with covariant momentum `p` in the frozen
 * metric of `frames`. `h0` is the first affine step; a negative one integrates backwards.
 * Tolerances are relative to `scale`, a length of the problem (a hole's mass).
 */
export function createGeodesicStepper(frames: readonly HoleFrame[], x: Vec3, p: Vec4, h0: number, scale: number, opts: OdeOptions = {}): GeodesicStepper {
  const rtol = opts.rtol ?? 1e-10;
  const pt = p[0];
  const pScale = Math.max(Math.abs(pt), Math.hypot(p[1], p[2], p[3]), 1e-300);
  const atol = new Float64Array([Infinity, rtol * scale, rtol * scale, rtol * scale, rtol * pScale, rtol * pScale, rtol * pScale]);
  // The time coordinate is carried along but does not steer the step: its error harms nothing.
  const ode = createStepper(7, (y, out) => geodesicRhsInto(out, y, pt, frames), { rtol, atol, hMax: opts.hMax });
  ode.reset([0, x[0], x[1], x[2], p[1], p[2], p[3]], h0);
  return {
    ode,
    pt,
    position: () => [ode.y[1]!, ode.y[2]!, ode.y[3]!],
    momentum: () => [pt, ode.y[4]!, ode.y[5]!, ode.y[6]!],
  };
}

/** Where a camera is and how it is oriented: the two fields of `CameraState` the tracer needs. */
export interface RayCamera {
  readonly pos: Vec3;
  readonly tetrad: readonly [Vec4, Vec4, Vec4, Vec4];
}

export interface TraceOptions {
  /** Relative tolerance per step. Default 1e-10. */
  readonly rtol?: number;
  /** Step cap. Default 200,000. */
  readonly maxSteps?: number;
  /** A ray beyond this distance from the holes' centre of mass and moving outward has escaped. Default: the larger of 1,000 total masses and the camera's own distance. */
  readonly farRadius?: number;
  /** A ray from outside that comes within r+ (1 + margin) of a hole is captured. Default 1e-3. */
  readonly horizonMargin?: number;
  /** Most equatorial-plane crossings recorded. Default 8. */
  readonly maxCrossings?: number;
}

/** A place where the ray passed through a hole's equatorial plane, where a thin disk would be. */
export interface DiskCrossing {
  /** Index of the hole in the list given to `traceRay`. */
  readonly hole: number;
  /** Boyer-Lindquist (and Kerr-Schild) radius of the crossing point: sqrt(x^2 + y^2 - a^2) in the hole's frame. */
  readonly r: number;
  /** The point, in the hole's own frame (z is 0 to rounding). */
  readonly pos: Vec3;
  /** The arriving photon's covariant momentum there, in the hole's own frame. */
  readonly momentum: Vec4;
  /** Affine distance back along the ray from the camera (positive). */
  readonly affine: number;
}

export interface RayResult {
  /** 'captured': the light would have had to come from a hole. 'escaped': it came from the sky. 'unresolved': the step cap ran out first. */
  readonly outcome: 'captured' | 'escaped' | 'unresolved';
  /** The hole that took it, or -1. */
  readonly hole: number;
  /** For an escaped ray, the unit direction on the sky the light came from, in scene axes; otherwise the direction of the ray where it stopped. */
  readonly direction: Vec3;
  /** Where the ray stopped, scene coordinates. */
  readonly position: Vec3;
  /** The photon's covariant momentum there, scene axes. */
  readonly momentum: Vec4;
  /** Equatorial-plane crossings in the order met going back from the camera. */
  readonly crossings: readonly DiskCrossing[];
  readonly steps: number;
  /** Affine length of the path (positive). */
  readonly affine: number;
  /** |Hm| where the ray stopped, over the photon's energy squared: 0 for a perfect null ray. */
  readonly nullError: number;
}

/**
 * Trace the light that a camera sees arriving from `direction` (components along the camera
 * frame's right, up and forward legs) back to where it came from.
 *
 * The far end: beyond `farRadius` the rest of the bend is added in closed form, the exact sweep
 * to infinity of a ray past a mass without spin (`escapeSweep`, sweep.ts) with the ray's own
 * impact parameter, the holes' total mass at their centre of mass. What it leaves out is the
 * spin's share (of order a M / b^2) and, for several holes, their quadrupole. Before Rev 2 this
 * was Beloborodov's first-order relation, which holds for a static observer's angle and not
 * for the coordinate angle it was given: 4.8e-4 rad wrong at 45 degrees (found by plan T04).
 */
export function traceRay(camera: RayCamera, direction: Vec3, holes: readonly HoleParams[], opts: TraceOptions = {}): RayResult {
  const frames = holeFrames(holes);
  const lower = lowerTetrad(camera.pos, camera.tetrad, holes);
  const p0 = photonMomentum({ lower }, direction);

  let mTot = 0;
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const f of frames) {
    mTot += f.hole.mass;
    cx += f.hole.mass * f.pos[0];
    cy += f.hole.mass * f.pos[1];
    cz += f.hole.mass * f.pos[2];
  }
  if (mTot > 0) {
    cx /= mTot;
    cy /= mTot;
    cz /= mTot;
  }
  const camDist = Math.hypot(camera.pos[0] - cx, camera.pos[1] - cy, camera.pos[2] - cz);
  const farRadius = opts.farRadius ?? Math.max(1000 * mTot, camDist);
  const margin = opts.horizonMargin ?? 1e-3;
  const maxSteps = opts.maxSteps ?? 200_000;
  const maxCrossings = opts.maxCrossings ?? 8;
  const scale = mTot > 0 ? mTot / Math.max(1, frames.length) : 1;

  const local = (f: HoleFrame, y: ArrayLike<number>): Vec3 => {
    const m = f.rot;
    const ox = y[1]! - f.pos[0];
    const oy = y[2]! - f.pos[1];
    const oz = y[3]! - f.pos[2];
    return [m[0] * ox + m[1] * oy + m[2] * oz, m[3] * ox + m[4] * oy + m[5] * oz, m[6] * ox + m[7] * oy + m[8] * oz];
  };

  // First step: a hundredth of the distance to the nearest hole, backwards.
  let nearest = Infinity;
  for (const f of frames) nearest = Math.min(nearest, Math.hypot(camera.pos[0] - f.pos[0], camera.pos[1] - f.pos[1], camera.pos[2] - f.pos[2]));
  const h0 = -0.01 * Math.max(Number.isFinite(nearest) ? nearest : 1, 0.1 * scale);
  const geo = createGeodesicStepper(frames, camera.pos, p0, h0, scale, { rtol: opts.rtol });
  const ode = geo.ode;
  const y = ode.y;

  const rPlus = frames.map((f) => horizonRadius(f.hole));
  const inside = frames.map((f, k) => ksRadius(local(f, y), f.hole.a) < rPlus[k]!);
  const zPrev = frames.map((f) => local(f, y)[2]);
  const crossings: DiskCrossing[] = [];
  const mid = new Float64Array(7);
  const pCap = 1e8 * Math.max(Math.abs(p0[0]), Math.hypot(p0[1], p0[2], p0[3]));

  let outcome: RayResult['outcome'] = 'unresolved';
  let hole = -1;
  let steps = 0;
  // In flat space the ray is a straight line and is already on its way to the sky.
  if (!(mTot > 0)) outcome = 'escaped';

  while (outcome === 'unresolved' && steps < maxSteps) {
    const ok = ode.step();
    steps++;
    const insideAny = inside.some(Boolean);
    if (!ok || !(Math.hypot(y[4]!, y[5]!, y[6]!) < pCap)) {
      // The step size collapsed or the momentum ran away: the ray is hugging a horizon.
      outcome = 'captured';
      let best = Infinity;
      frames.forEach((f, k) => {
        const d = Math.abs(ksRadius(local(f, y), f.hole.a) - rPlus[k]!) / Math.max(f.hole.mass, 1e-300);
        if (d < best) {
          best = d;
          hole = k;
        }
      });
      break;
    }
    for (let k = 0; k < frames.length && outcome === 'unresolved'; k++) {
      const f = frames[k]!;
      const xl = local(f, y);
      const r = ksRadius(xl, f.hole.a);
      if (inside[k]) {
        if (r > rPlus[k]! * (1 + margin)) inside[k] = false;
      } else if (r < rPlus[k]! * (1 + margin) && f.hole.mass > 0) {
        outcome = 'captured';
        hole = k;
      }
      // An equatorial-plane crossing: find it on the cubic through the step's two ends.
      const z0 = zPrev[k]!;
      const z1 = xl[2];
      if (crossings.length < maxCrossings && ((z0 < 0 && z1 >= 0) || (z0 > 0 && z1 <= 0))) {
        let lo = 0;
        let hi = 1;
        for (let i = 0; i < 60; i++) {
          const t = 0.5 * (lo + hi);
          ode.interpolate(t, mid);
          const zm = local(f, mid)[2];
          if ((zm < 0) === (z0 < 0)) lo = t;
          else hi = t;
        }
        ode.interpolate(0.5 * (lo + hi), mid);
        const xc = local(f, mid);
        const m = f.rot;
        const rr = Math.sqrt(Math.max(0, xc[0] * xc[0] + xc[1] * xc[1] - f.hole.a * f.hole.a));
        crossings.push({
          hole: k,
          r: rr,
          pos: [xc[0], xc[1], 0],
          momentum: [geo.pt, m[0] * mid[4]! + m[1] * mid[5]! + m[2] * mid[6]!, m[3] * mid[4]! + m[4] * mid[5]! + m[5] * mid[6]!, m[6] * mid[4]! + m[7] * mid[5]! + m[8] * mid[6]!],
          affine: Math.abs(ode.s - ode.hLast * (1 - 0.5 * (lo + hi))),
        });
      }
      zPrev[k] = z1;
    }
    if (outcome !== 'unresolved') break;
    // Going backwards the ray moves along -dx/dlambda.
    const ox = y[1]! - cx;
    const oy = y[2]! - cy;
    const oz = y[3]! - cz;
    const outward = -(ox * ode.dy[1]! + oy * ode.dy[2]! + oz * ode.dy[3]!);
    if (!insideAny && outward > 0 && ox * ox + oy * oy + oz * oz > farRadius * farRadius) outcome = 'escaped';
  }
  // A camera inside a horizon whose ray never got out by the cap sees black there.
  if (outcome === 'unresolved' && inside.some(Boolean)) {
    outcome = 'captured';
    hole = inside.findIndex(Boolean);
  }

  // The direction of the backward ray, as a unit vector in the scene's axes.
  let dx = -ode.dy[1]!;
  let dyv = -ode.dy[2]!;
  let dz = -ode.dy[3]!;
  const dn = Math.hypot(dx, dyv, dz);
  if (dn > 0) {
    dx /= dn;
    dyv /= dn;
    dz /= dn;
  }
  if (outcome === 'escaped' && mTot > 0) {
    const ox = y[1]! - cx;
    const oy = y[2]! - cy;
    const oz = y[3]! - cz;
    const R = Math.hypot(ox, oy, oz);
    if (R > 0) {
      const nx = ox / R;
      const ny = oy / R;
      const nz = oz / R;
      const ca = Math.min(1, Math.max(-1, dx * nx + dyv * ny + dz * nz));
      const sa = Math.sqrt(1 - ca * ca);
      if (sa > 1e-12 && ca > -1 + 1e-12) {
        // The impact parameter b = |x cross p| / E from the conserved momentum about the
        // holes' centre of mass, and the exact sweep from here to infinity of a ray with that b
        // past their total mass (sweep.ts). The final direction is the radial one turned by
        // that sweep towards where the ray is heading.
        const ex = oy * y[6]! - oz * y[5]!;
        const ey = oz * y[4]! - ox * y[6]!;
        const ez = ox * y[5]! - oy * y[4]!;
        const b = Math.hypot(ex, ey, ez) / Math.max(Math.abs(geo.pt), 1e-300);
        const total = escapeSweep(R, b, mTot);
        const tx = (dx - ca * nx) / sa;
        const ty = (dyv - ca * ny) / sa;
        const tz = (dz - ca * nz) / sa;
        dx = Math.cos(total) * nx + Math.sin(total) * tx;
        dyv = Math.cos(total) * ny + Math.sin(total) * ty;
        dz = Math.cos(total) * nz + Math.sin(total) * tz;
      }
    }
  }

  const position = geo.position();
  const momentum = geo.momentum();
  const e2 = Math.max(p0[0] * p0[0], 1e-300);
  return {
    outcome,
    hole,
    direction: [dx, dyv, dz],
    position,
    momentum,
    crossings,
    steps,
    affine: Math.abs(ode.s),
    nullError: Math.abs(hamiltonianFrames(position, momentum, frames)) / e2,
  };
}

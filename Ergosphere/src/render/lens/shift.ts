// The shift of a body's light as the lens pass computes it, for one body at a time in Float64
// (plan T04): energy of a photon at the camera over its energy where the body emitted it. The
// bodies layer (plan T16) can colour a rasterized star with the same factor, so that a star
// keeps its brightness when it is handed from that layer to the lens pass.
//
// The one thing to know before changing anything: this is the arithmetic of `lensSphere` in
// lens.glsl.ts along a straight line of sight. It is exact for the lens pass's own spheres only
// where the bending of the ray between body and camera is small, which is where the bodies
// layer draws: beyond the far limit of every hole.
import { type Vec3 } from '../../contracts/math';
import { type HoleParams } from '../../contracts/physics';
import { properTimeRate } from '../../physics/kerr/geodesic';
import { photonMomentum } from '../../physics/kerr/observers';
import { holeLocal, lensMomentum } from './march';
import { lensSetup, type LensCamera, type LensSetup } from './setup';

/**
 * dtau/dt of a body at lens position `x` moving at `u` (lens axes, units of c): its clock
 * against far-away time, from the hole it is nearest to. Flat space gives sqrt(1 - u^2).
 */
export function bodyClockRate(setup: LensSetup, x: Vec3, u: Vec3): number {
  let rate = Math.sqrt(Math.max(1 - (u[0] * u[0] + u[1] * u[1] + u[2] * u[2]), 1e-6));
  let nearest = Infinity;
  for (const f of setup.frames) {
    const xl = holeLocal(f, x);
    const d = Math.hypot(xl[0], xl[1], xl[2]);
    if (d < nearest) {
      nearest = d;
      const r = f.rot;
      rate = properTimeRate(xl, [r[0] * u[0] + r[1] * u[1] + r[2] * u[2], r[3] * u[0] + r[4] * u[1] + r[5] * u[2], r[6] * u[0] + r[7] * u[1] + r[8] * u[2]], f.hole);
    }
  }
  return rate;
}

/**
 * g = E(camera) / E(body) for light from a body at scene position `pos` (sim units) moving at
 * `vel` (units of c): the Doppler shift of its motion, the pull of the holes on the light and
 * on the body's clock, and the camera's own motion and depth, in one number. A star of
 * temperature T then looks like a blackbody at g T (architecture.md section 5.2). 1 for a body
 * at rest far from everything seen by a camera at rest; never NaN, kept between 0.02 and 50.
 */
export function bodyRedshift(camera: LensCamera, holes: readonly HoleParams[], pos: Vec3, vel: Vec3): number {
  const setup = lensSetup(camera, holes, { aspect: 1, lensHeight: 1, farLimitM: 0 });
  const m = setup.rot;
  const turn = (v: Vec3): Vec3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  const rel = turn([pos[0] - setup.origin[0], pos[1] - setup.origin[1], pos[2] - setup.origin[2]]);
  const x: Vec3 = [rel[0] / setup.unit, rel[1] / setup.unit, rel[2] / setup.unit];
  const line: Vec3 = [x[0] - setup.camPos[0], x[1] - setup.camPos[1], x[2] - setup.camPos[2]];
  const dist = Math.hypot(line[0], line[1], line[2]);
  if (!(dist > 0) || !Number.isFinite(dist)) return 1;
  const v: Vec3 = [line[0] / dist, line[1] / dist, line[2] / dist];
  const u = turn(vel);

  // The direction in the camera's own frame: the components of the line of sight along its
  // legs. `perp` and `par` hold the legs scaled by the tangents of the half field of view.
  const leg = (i: number): Vec3 => {
    const p = setup.perp[i]!;
    const c = setup.toCentre;
    return [p[0] + setup.par[i]! * c[0], p[1] + setup.par[i]! * c[1], p[2] + setup.par[i]! * c[2]];
  };
  const along = (e: Vec3): number => e[0] * v[0] + e[1] * v[1] + e[2] * v[2];
  const direction: Vec3 = [along(leg(0)) / setup.tanFov[0], along(leg(1)) / setup.tanFov[1], along(leg(2))];
  const energy = -photonMomentum({ lower: setup.lower }, direction)[0];
  if (!(energy > 1e-6)) return 0.02;

  const rate = bodyClockRate(setup, x, u);
  const q = lensMomentum(setup, x, v);
  const seen = Math.max(1 / Math.max(rate, 0.02), 1) * Math.max(1 - (q[0] * u[0] + q[1] * u[1] + q[2] * u[2]), 0.05);
  const g = 1 / (energy * seen);
  return Number.isFinite(g) ? Math.min(Math.max(g, 0.02), 50) : 1;
}

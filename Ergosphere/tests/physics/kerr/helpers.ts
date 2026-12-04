// Shared set-up for the Kerr tests: photons and bodies with chosen starting conditions, and a
// loop that follows a geodesic while watching its constants of motion.
//
// The one thing to know before changing anything: everything here is built from the module's
// public functions plus elementary algebra, so that a test which uses a helper is still a test
// of the module and not of a second implementation hidden in the test folder.
import { type Vec3, type Vec4 } from '../../../src/contracts/math';
import { type HoleParams } from '../../../src/contracts/physics';
import {
  constantsOfMotion,
  createGeodesicStepper,
  horizonRadius,
  ksRadius,
  lowerIndex,
  metricAt,
  ownFrame,
  type CameraAxes,
  type KerrHole,
  type Sense,
} from '../../../src/physics/kerr/index';

/** A scene hole at the origin with its spin along +z: the same hole as `kerrHole(mass, chi)`. */
export function sceneHole(mass: number, chi: number, pos: Vec3 = [0, 0, 0]): HoleParams {
  return { mass, chi: [0, 0, chi], pos, vel: [0, 0, 0] };
}

/** Camera axes for an observer at `pos` looking at the origin, with `up` as close to +z as it can be. */
export function axesLookingAtOrigin(pos: Vec3): CameraAxes {
  const d = Math.hypot(pos[0], pos[1], pos[2]);
  const f: Vec3 = [-pos[0] / d, -pos[1] / d, -pos[2] / d];
  const ref: Vec3 = Math.abs(f[2]) > 0.99 ? [1, 0, 0] : [0, 0, 1];
  const dotp = ref[0] * f[0] + ref[1] * f[1] + ref[2] * f[2];
  const u0: Vec3 = [ref[0] - dotp * f[0], ref[1] - dotp * f[1], ref[2] - dotp * f[2]];
  const un = Math.hypot(u0[0], u0[1], u0[2]);
  const up: Vec3 = [u0[0] / un, u0[1] / un, u0[2] / un];
  // right = forward x up, so that (right, up, -forward) is right-handed like a usual camera.
  const right: Vec3 = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
  return { right, up, forward: f };
}

/**
 * A photon on the equator at Boyer-Lindquist radius `r` moving purely in azimuth (dr = 0,
 * dz = 0), with energy 1. Its direction is k = d_t + w d_phi, where d_phi is rotation about z,
 * and w is the root of the null condition g(k, k) = 0 for the chosen sense. Returns the
 * Kerr-Schild position and the covariant momentum.
 */
export function tangentialPhoton(r: number, hole: KerrHole, sense: Sense): { x: Vec3; p: Vec4 } {
  const x: Vec3 = [r, hole.a, 0];
  const g = metricAt(x, [sceneHole(hole.mass, hole.a / hole.mass)]);
  const psi = [0, -x[1], x[0], 0];
  const tt = g[0]!;
  let tp = 0;
  let pp = 0;
  for (let i = 0; i < 4; i++) {
    tp += g[i]! * psi[i]!;
    for (let j = 0; j < 4; j++) pp += g[4 * i + j]! * psi[i]! * psi[j]!;
  }
  const disc = Math.sqrt(Math.max(0, tp * tp - pp * tt));
  const w = (-tp + sense * disc) / pp;
  const k = [1, w * psi[1]!, w * psi[2]!, 0];
  const low = lowerIndex(g, k);
  const s = -1 / low[0];
  return { x, p: [low[0] * s, low[1] * s, low[2] * s, low[3] * s] };
}

export interface Follow {
  readonly outcome: 'captured' | 'escaped' | 'running';
  readonly x: Vec3;
  readonly p: Vec4;
  readonly steps: number;
  /** Largest change seen in Hm (absolute), in L_z and in Q (each relative to its natural scale). */
  readonly drift: { readonly hm: number; readonly lz: number; readonly carter: number };
  /** Azimuth swept about +z, radians, signed. */
  readonly azimuth: number;
  readonly rMin: number;
  readonly rMax: number;
}

/**
 * Follow the geodesic through `x` with momentum `p` round one hole, forwards in the affine
 * parameter, until it is inside `rIn`, outside `rOut`, or has used `affineMax` or `maxSteps`.
 */
export function follow(
  hole: KerrHole,
  x: Vec3,
  p: Vec4,
  o: { rIn?: number; rOut?: number; affineMax?: number; maxSteps?: number; rtol?: number; h0?: number } = {},
): Follow {
  const frames = [ownFrame(hole)];
  const M = hole.mass;
  const rIn = o.rIn ?? 0.8 * horizonRadius(hole);
  const rOut = o.rOut ?? 200 * M;
  const affineMax = o.affineMax ?? 2000 * M;
  const maxSteps = o.maxSteps ?? 200_000;
  const geo = createGeodesicStepper(frames, x, p, o.h0 ?? 0.01 * M, M, { rtol: o.rtol ?? 1e-12 });
  const c0 = constantsOfMotion(x, p, hole);
  const hm0 = -0.5 * c0.mu2;
  const e2 = Math.max(c0.energy * c0.energy, 1e-300);
  const lScale = Math.abs(c0.lz) + M * Math.abs(c0.energy);
  const qScale = Math.abs(c0.carter) + M * M * e2;
  let dHm = 0;
  let dLz = 0;
  let dQ = 0;
  let azimuth = 0;
  let phi = Math.atan2(x[1], x[0]);
  let rMin = ksRadius(x, hole.a);
  let rMax = rMin;
  let outcome: Follow['outcome'] = 'running';
  let steps = 0;
  while (steps < maxSteps && geo.ode.s < affineMax) {
    if (!geo.ode.step()) break;
    steps++;
    const xs = geo.position();
    const ps = geo.momentum();
    const c = constantsOfMotion(xs, ps, hole);
    dHm = Math.max(dHm, Math.abs(-0.5 * c.mu2 - hm0) / e2);
    dLz = Math.max(dLz, Math.abs(c.lz - c0.lz) / lScale);
    dQ = Math.max(dQ, Math.abs(c.carter - c0.carter) / qScale);
    const ph = Math.atan2(xs[1], xs[0]);
    let d = ph - phi;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    azimuth += d;
    phi = ph;
    const r = ksRadius(xs, hole.a);
    rMin = Math.min(rMin, r);
    rMax = Math.max(rMax, r);
    if (r < rIn) {
      outcome = 'captured';
      break;
    }
    if (r > rOut) {
      outcome = 'escaped';
      break;
    }
  }
  return { outcome, x: geo.position(), p: geo.momentum(), steps, drift: { hm: dHm, lz: dLz, carter: dQ }, azimuth, rMin, rMax };
}

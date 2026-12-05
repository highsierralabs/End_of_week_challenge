// The motion of a swarm's test particles over one frame, in Float64 (plan T33): the reference
// the GPU step in src/render/swarm/swarm.glsl.ts is compared with, and what the tests measure
// energy and the Jacobi constant on. The functions here and the GLSL ones of the same names are
// the same arithmetic; change both or neither.
//
// The one thing to know before changing anything: everything here is in the swarm's own units.
// Lengths are in L (the spec's unit, sim lengths), times in L / c, speeds in c, and a mass is
// its gravitational radius in L, so G = c = 1 as in the rest of the build. Positions are
// relative to the anchor where it is at the END of the frame, and times run from -span (the
// previous snapshot) to 0 (this one). Bodies move between the two snapshots on a cubic Hermite
// curve through both positions and velocities. A particle carries its own clock as a lag behind
// the frame's end (0 when it has caught up).
import { type Mat3, type Vec3 } from '../contracts/math';
import { ksRadius } from '../physics/kerr/field';
import { geodesicAccelInto } from '../physics/kerr/geodesic';
import { horizonRadius } from '../physics/kerr/radii';

/** Most holes a swarm feels: the contract's MAX_HOLES. */
export const SWARM_MAX_HOLES = 4;
/** Most other massive bodies a swarm feels: the strongest at the swarm are kept. */
export const SWARM_MAX_BODIES = 12;
/** Step factor: a step resolves an orbit about the nearest body in about 2 pi / ETA steps. */
export const SWARM_ETA = 0.03;
/** Substeps a particle may take in one frame, by tier, before it falls behind. */
export const SWARM_MAX_SUBSTEPS = { phone: 16, laptop: 32, desktop: 64, ultra: 128 } as const;
/** The loop bound of the shader: the largest cap above. */
export const SWARM_SUBSTEP_BOUND = 128;

/** A hole between two snapshots. Positions relative to the anchor at the frame's end, L; velocities in c. */
export interface SwarmHole {
  readonly p0: Vec3;
  readonly v0: Vec3;
  readonly p1: Vec3;
  readonly v1: Vec3;
  /** Mass and spin length as lengths, L. */
  readonly mass: number;
  readonly a: number;
  /** Rows are the spin frame's axes (T02's `holeFrame`). */
  readonly rot: Mat3;
}

/** Any other massive body: Newton's law, and it swallows what enters its radius. */
export interface SwarmBody {
  readonly p0: Vec3;
  readonly v0: Vec3;
  readonly p1: Vec3;
  readonly v1: Vec3;
  readonly mass: number;
  readonly radius: number;
}

/** The massive bodies of one frame and the frame's length (L / c), at least 0. */
export interface SwarmField {
  readonly span: number;
  readonly holes: readonly SwarmHole[];
  readonly bodies: readonly SwarmBody[];
}

/**
 * Where a body is at time `tau` (from -span to 0) and how fast it moves, into `pos` and `vel`.
 * Cubic Hermite between the snapshots, written as p0 + h01 (p1 - p0) + span (h10 v0 + h11 v1)
 * so the difference of the two positions is formed once, in Float64 on the CPU. Before the
 * previous snapshot (a particle that fell behind) the body is moved back in a straight line.
 */
export function swarmBodyAt(b: Pick<SwarmBody, 'p0' | 'v0' | 'p1' | 'v1'>, span: number, tau: number, pos: number[], vel: number[]): void {
  if (!(span > 0)) {
    for (let c = 0; c < 3; c++) {
      pos[c] = b.p1[c]! + b.v1[c]! * tau;
      vel[c] = b.v1[c]!;
    }
    return;
  }
  const s = (tau + span) / span;
  if (s <= 0) {
    for (let c = 0; c < 3; c++) {
      pos[c] = b.p0[c]! + b.v0[c]! * (tau + span);
      vel[c] = b.v0[c]!;
    }
    return;
  }
  const t = Math.min(s, 1);
  const t2 = t * t;
  const t3 = t2 * t;
  const h01 = -2 * t3 + 3 * t2;
  const h10 = t3 - 2 * t2 + t;
  const h11 = t3 - t2;
  const d01 = 6 * t * (1 - t);
  const d10 = 3 * t2 - 4 * t + 1;
  const d11 = 3 * t2 - 2 * t;
  for (let c = 0; c < 3; c++) {
    const d = b.p1[c]! - b.p0[c]!;
    pos[c] = b.p0[c]! + h01 * d + span * (h10 * b.v0[c]! + h11 * b.v1[c]!);
    vel[c] = (d01 * d) / span + d10 * b.v0[c]! + d11 * b.v1[c]!;
  }
}

const bp = [0, 0, 0];
const bv = [0, 0, 0];
const rel = [0, 0, 0];
const rv = [0, 0, 0];
const ga = [0, 0, 0];

/**
 * The acceleration of a particle at `x` moving at `v` at time `tau`, into `out`; returns false
 * when the particle is inside a horizon or a body (swallowed). Each hole pulls by T02's geodesic
 * acceleration in its own spin frame with the particle's velocity relative to the hole (a
 * massless body is on a hole's geodesics at every distance: the contract's `lawWeights`); every
 * other body by Newton's law.
 */
export function swarmAccel(field: SwarmField, x: ArrayLike<number>, v: ArrayLike<number>, tau: number, out: number[]): boolean {
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  for (let k = 0; k < field.holes.length && k < SWARM_MAX_HOLES; k++) {
    const h = field.holes[k]!;
    if (!(h.mass > 0)) continue;
    swarmBodyAt(h, field.span, tau, bp, bv);
    const dx = x[0]! - bp[0]!;
    const dy = x[1]! - bp[1]!;
    const dz = x[2]! - bp[2]!;
    const ux = v[0]! - bv[0]!;
    const uy = v[1]! - bv[1]!;
    const uz = v[2]! - bv[2]!;
    const r = h.rot;
    rel[0] = r[0] * dx + r[1] * dy + r[2] * dz;
    rel[1] = r[3] * dx + r[4] * dy + r[5] * dz;
    rel[2] = r[6] * dx + r[7] * dy + r[8] * dz;
    if (!(ksRadius(rel as unknown as Vec3, h.a) > horizonRadius(h))) return false;
    rv[0] = r[0] * ux + r[1] * uy + r[2] * uz;
    rv[1] = r[3] * ux + r[4] * uy + r[5] * uz;
    rv[2] = r[6] * ux + r[7] * uy + r[8] * uz;
    geodesicAccelInto(ga, 0, rel[0]!, rel[1]!, rel[2]!, rv[0]!, rv[1]!, rv[2]!, h.mass, h.a);
    // Back to the scene's axes: the transpose of the rotation.
    out[0] += r[0] * ga[0]! + r[3] * ga[1]! + r[6] * ga[2]!;
    out[1] += r[1] * ga[0]! + r[4] * ga[1]! + r[7] * ga[2]!;
    out[2] += r[2] * ga[0]! + r[5] * ga[1]! + r[8] * ga[2]!;
  }
  for (let k = 0; k < field.bodies.length && k < SWARM_MAX_BODIES; k++) {
    const b = field.bodies[k]!;
    if (!(b.mass > 0)) continue;
    swarmBodyAt(b, field.span, tau, bp, bv);
    const dx = x[0]! - bp[0]!;
    const dy = x[1]! - bp[1]!;
    const dz = x[2]! - bp[2]!;
    const d = Math.hypot(dx, dy, dz);
    if (!(d > b.radius)) return false;
    const s = b.mass / (d * d * d);
    out[0] -= s * dx;
    out[1] -= s * dy;
    out[2] -= s * dz;
  }
  return Number.isFinite(out[0] + out[1] + out[2]);
}

/**
 * The step a particle at `x` moving at `v` takes at time `tau`: ETA times the shortest, over all
 * bodies, of the orbital time sqrt(r^3 / M) and the time r / |v - v_body| to cover the distance.
 * The first resolves an orbit; the second keeps a fast particle from jumping past a body in one
 * step. Near a hole r is floored at twice its horizon. Infinity when nothing pulls.
 */
export function swarmStepSize(field: SwarmField, x: ArrayLike<number>, v: ArrayLike<number>, tau: number, eta = SWARM_ETA): number {
  let h = Infinity;
  const consider = (b: Pick<SwarmBody, 'p0' | 'v0' | 'p1' | 'v1'>, mass: number, floor: number): void => {
    swarmBodyAt(b, field.span, tau, bp, bv);
    const r = Math.max(Math.hypot(x[0]! - bp[0]!, x[1]! - bp[1]!, x[2]! - bp[2]!), floor);
    const w = Math.hypot(v[0]! - bv[0]!, v[1]! - bv[1]!, v[2]! - bv[2]!);
    let t = Math.sqrt((r * r * r) / mass);
    if (w > 0) t = Math.min(t, r / w);
    h = Math.min(h, t);
  };
  for (let k = 0; k < field.holes.length && k < SWARM_MAX_HOLES; k++) {
    const hole = field.holes[k]!;
    if (hole.mass > 0) consider(hole, hole.mass, 2 * horizonRadius(hole));
  }
  for (let k = 0; k < field.bodies.length && k < SWARM_MAX_BODIES; k++) {
    const b = field.bodies[k]!;
    if (b.mass > 0) consider(b, b.mass, b.radius);
  }
  return eta * h;
}

/** One particle: position and velocity, its lag behind the frame's end (<= 0) and whether it still exists. */
export interface SwarmParticle {
  readonly x: number[];
  readonly v: number[];
  lag: number;
  alive: boolean;
}

const acc = [0, 0, 0];
const vp = [0, 0, 0];

/**
 * Carry a particle through one frame: from its own time (its lag minus the span) towards 0, by
 * kick-drift-kick with the closing kick's force taken at the predicted velocity (second order
 * for a velocity-dependent pull; the leapfrog for Newton's law) with the step of `swarmStepSize`, cut so the last step lands on 0, at
 * most `maxSubsteps` steps. A particle that needs more keeps the rest as its lag. Returns the
 * steps taken. The field's anchor shift must already have been applied to `p.x`.
 */
export function swarmAdvance(field: SwarmField, p: SwarmParticle, maxSubsteps: number, eta = SWARM_ETA): number {
  if (!p.alive) return 0;
  let tau = p.lag - field.span;
  if (!(tau < 0)) {
    p.lag = 0;
    return 0;
  }
  if (!swarmAccel(field, p.x, p.v, tau, acc)) {
    p.alive = false;
    return 0;
  }
  let steps = 0;
  for (let it = 0; it < maxSubsteps; it++) {
    if (!(tau < 0)) break;
    let h = swarmStepSize(field, p.x, p.v, tau, eta);
    if (!(h > 0)) h = -tau;
    // A step that would leave less than a tenth of itself before the end takes the rest too.
    if (h >= -tau * 0.999 || -tau - h < 0.1 * h) h = -tau;
    const half = 0.5 * h;
    for (let c = 0; c < 3; c++) p.v[c] = p.v[c]! + half * acc[c]!;
    for (let c = 0; c < 3; c++) p.x[c] = p.x[c]! + h * p.v[c]!;
    tau = h === -tau ? 0 : tau + h;
    steps++;
    // The end-of-step force is taken at the predicted velocity v0 + h a0 (= the half-kicked one
    // plus the same half kick again), not at the half-kicked one: a hole's pull depends on the
    // velocity, and the half-kicked velocity is h/2 a off, which made the step first order
    // (plan T33 Rev 3). With the prediction, v0 + h a0 is O(h^2) off, the closing kick is
    // the trapezoidal rule and the step is second order (Heun's method), still one force
    // evaluation a step. Where the pull does not depend on the velocity (Newton's law) the
    // prediction changes nothing and this is the kick-drift-kick leapfrog as before.
    for (let c = 0; c < 3; c++) vp[c] = p.v[c]! + half * acc[c]!;
    if (!swarmAccel(field, p.x, vp, tau, acc)) {
      p.alive = false;
      break;
    }
    for (let c = 0; c < 3; c++) p.v[c] = p.v[c]! + half * acc[c]!;
  }
  p.lag = tau;
  return steps;
}

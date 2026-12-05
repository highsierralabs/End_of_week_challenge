// The scene's heavy bodies as the fluid sees them, and their pull on one gas particle in
// Float64: the reference of the GLSL function `sphExternalAccel` in passes.glsl.ts (plan T22).
//
// The one thing to know before changing anything: which law a hole's pull follows is not decided
// here. It is the contract's `lawWeights` (src/contracts/physics.ts): a pool light beside a hole
// moves on that hole's Kerr geodesics at every distance, with no blend (contract change CCR-6),
// and the fluid's set-up asks `lawWeights` once per pool and hole and passes the answer down as
// one bit. This function and the shader must stay the same arithmetic; src/sph/selftest.ts
// compares them on the GPU. Lengths are texture lengths relative to the anchor, speeds are in
// c, and a mass is its gravitational radius in texture lengths, so G = c = 1 here.
import { mat3MulVec, mat3Transpose, type Mat3, type Vec3 } from '../contracts/math';
import { MAX_HOLES } from '../contracts/physics';
import { geodesicAccel, horizonRadius, type KerrHole } from '../physics/kerr/index';
import { SPH_C_ORBIT } from './passes.glsl';

/** A black hole in the fluid's frame. */
export interface FluidHole {
  readonly id: string;
  /** Position relative to the anchor, texture lengths. */
  readonly pos: Vec3;
  /** Velocity in the scene, units of c. */
  readonly vel: Vec3;
  /** Mass and spin length as lengths (texture units). */
  readonly mass: number;
  readonly spin: number;
  /** Rows are the spin frame's axes (T02's `holeFrame`). */
  readonly rot: Mat3;
  /** The mass in sim units, for reports. */
  readonly massSim: number;
}

/** Any other massive body: it pulls by Newton's law and swallows what touches it. */
export interface FluidBody {
  readonly id: string;
  readonly pos: Vec3;
  readonly vel: Vec3;
  readonly radius: number;
  readonly mass: number;
}

/** The heavy bodies of one substep. `holes[k]` is slot k of the shader's arrays; null is an empty slot. */
export interface FluidField {
  readonly holes: readonly (FluidHole | null)[];
  readonly bodies: readonly (FluidBody | null)[];
}

export const EMPTY_FIELD: FluidField = { holes: new Array<FluidHole | null>(MAX_HOLES).fill(null), bodies: [] };

/**
 * The acceleration of a particle at `x` moving at `v` from the heavy bodies, and the largest
 * time step that still resolves an orbit about the nearest of them, `SPH_C_ORBIT` times
 * sqrt(r^3 / M). The geodesic acceleration is T02's `geodesicAccel` in the hole's own frame
 * (position and velocity relative to the hole, rotated so the spin is along +z), the approach
 * of Tejeda, Gafton, Rosswog and Miller (2017, as cited in architecture.md section 12; the
 * paper was not opened for this build, and nothing but the idea is taken from it): exact motion
 * in the hole's field, Newtonian forces between the gas particles added on top.
 */
export function sphExternalAccel(x: Vec3, v: Vec3, field: FluidField, geodesicMask: number): { acc: Vec3; dtOrbit: number } {
  let ax = 0;
  let ay = 0;
  let az = 0;
  let dtOrbit = Infinity;
  for (let k = 0; k < field.holes.length && k < MAX_HOLES; k++) {
    const hole = field.holes[k];
    if (!hole || !(hole.mass > 0)) continue;
    const dx: Vec3 = [x[0] - hole.pos[0], x[1] - hole.pos[1], x[2] - hole.pos[2]];
    const dist = Math.max(Math.hypot(dx[0], dx[1], dx[2]), 1e-6 * hole.mass);
    const kerr: KerrHole = { mass: hole.mass, a: hole.spin };
    if (((geodesicMask >> k) & 1) === 1) {
      const a = geodesicAccel(mat3MulVec(hole.rot, dx), mat3MulVec(hole.rot, [v[0] - hole.vel[0], v[1] - hole.vel[1], v[2] - hole.vel[2]]), kerr);
      const back = mat3MulVec(mat3Transpose(hole.rot), a);
      ax += back[0];
      ay += back[1];
      az += back[2];
    } else {
      const s = hole.mass / (dist * dist * dist);
      ax -= s * dx[0];
      ay -= s * dx[1];
      az -= s * dx[2];
    }
    const rr = Math.max(dist, 2 * horizonRadius(kerr));
    dtOrbit = Math.min(dtOrbit, SPH_C_ORBIT * Math.sqrt((rr * rr * rr) / hole.mass));
  }
  for (const body of field.bodies) {
    if (!body || !(body.mass > 0)) continue;
    const dx = x[0] - body.pos[0];
    const dy = x[1] - body.pos[1];
    const dz = x[2] - body.pos[2];
    const dist = Math.max(Math.hypot(dx, dy, dz), Math.max(body.radius, 1e-6 * body.mass));
    const s = body.mass / (dist * dist * dist);
    ax -= s * dx;
    ay -= s * dy;
    az -= s * dz;
    dtOrbit = Math.min(dtOrbit, SPH_C_ORBIT * Math.sqrt((dist * dist * dist) / body.mass));
  }
  return { acc: [ax, ay, az], dtOrbit };
}

/**
 * The ids of bodies whose mass the gas holds as particles: the field leaves them out, so that the
 * gas does not feel itself twice (a ghost follows its gas and is not drawn). Rev 5 (review
 * finding 6): a pool whose core has been made a star again (`condensed`) holds only the debris;
 * the star is a point once more, so it must pull on that debris and take what falls on it, and
 * its id is left out only while some other pool or a waiting body still stands for it.
 */
export function gasBodyIds(pools: readonly { readonly bodyId: string; readonly condensed: boolean }[], pending: readonly string[]): Set<string> {
  const ids = new Set<string>();
  for (const p of pools) if (!p.condensed) ids.add(p.bodyId);
  for (const id of pending) ids.add(id);
  return ids;
}

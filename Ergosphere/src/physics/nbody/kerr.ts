// Law 2 of architecture.md section 5.5: a light body near a black hole moves on a geodesic of
// that hole's Kerr metric. The acceleration itself is plan T02's `geodesicAccelInto`
// (src/physics/kerr/geodesic.ts); this file carries the pair into the hole's own frame and back,
// applies the share `lawWeights` gives the law, and shares the result between the two bodies.
//
// The one thing to know before changing anything (Rev 2 of plan T07): the law is applied to the
// *relative* motion of the pair, with the sum of the two masses as the mass of the hole, and
// each body then gets the part of that acceleration that the other's mass earns it, with
// opposite signs. So the separation of an isolated pair follows a Kerr geodesic exactly, with
// constants of motion that hold to rounding, and the pair's momentum is conserved. The first
// version moved the light body on the geodesic and the hole by Newton's law; because the
// geodesic law is written in coordinates whose time is not symmetric between falling in and
// coming out, that mixture drained the orbit's energy at a rate proportional to the light
// body's mass (measured: the far point of a 10 M to 40 M orbit fell by 90 M times the mass ratio
// every loop). The "own frame" is still reached by a plain subtraction of the hole's position
// and velocity and a rotation that puts its spin along +z (`basisFromAxis`): exact for a hole
// at rest in the scene, an approximation of the order of the square of its speed otherwise.
import { basisFromAxis } from '../../contracts/math';
import { type World } from '../../contracts/sim';
import { createKerrField, kerrField } from '../kerr/field';
import { geodesicAccelInto } from '../kerr/geodesic';
import { type Force } from './ias15';
import { activeMass, geodesicShare, type ShareRule } from './weights';

export interface KerrForceOptions {
  /**
   * Replaces the contract's `lawWeights` rule for the geodesic share. Only tests use it, and they
   * give `newton` the same rule, so that the two shares still add up to one.
   */
  readonly geodesic?: ShareRule;
}

/**
 * The rotations into each hole's spin frame, kept between force evaluations and rebuilt only
 * when a hole's spin vector changes: `basisFromAxis` allocates, and a force loop may not.
 */
export interface SpinFrames {
  /** Make the frame of body `j` current. Returns the spin length a = chi M (never negative). */
  use(world: World, j: number): number;
  /** Scene components to the current hole's frame, in place on a 3-vector at `v[o..o+2]`. */
  toHole(v: Float64Array, o: number): void;
  /** And back. */
  toScene(v: Float64Array, o: number): void;
}

export function createSpinFrames(capacity: number): SpinFrames {
  const seen = new Float64Array(3 * capacity).fill(NaN);
  const rot = new Float64Array(9 * capacity);
  let base = 0;
  let spinning = false;
  return {
    use(world: World, j: number): number {
      const cx = world.chi[3 * j]!;
      const cy = world.chi[3 * j + 1]!;
      const cz = world.chi[3 * j + 2]!;
      base = 9 * j;
      if (cx !== seen[3 * j] || cy !== seen[3 * j + 1] || cz !== seen[3 * j + 2]) {
        seen[3 * j] = cx;
        seen[3 * j + 1] = cy;
        seen[3 * j + 2] = cz;
        const [ex, ey, ez] = basisFromAxis([cx, cy, cz]);
        rot.set(ex, base);
        rot.set(ey, base + 3);
        rot.set(ez, base + 6);
      }
      const chi = Math.sqrt(cx * cx + cy * cy + cz * cz);
      // A hole without spin is the same in every orientation: skip the rotation and its rounding.
      spinning = chi > 0;
      return (chi < 1 ? chi : 1) * world.mass[j]!;
    },
    toHole(v: Float64Array, o: number): void {
      if (!spinning) return;
      const x = v[o]!;
      const y = v[o + 1]!;
      const z = v[o + 2]!;
      v[o] = rot[base]! * x + rot[base + 1]! * y + rot[base + 2]! * z;
      v[o + 1] = rot[base + 3]! * x + rot[base + 4]! * y + rot[base + 5]! * z;
      v[o + 2] = rot[base + 6]! * x + rot[base + 7]! * y + rot[base + 8]! * z;
    },
    toScene(v: Float64Array, o: number): void {
      if (!spinning) return;
      const x = v[o]!;
      const y = v[o + 1]!;
      const z = v[o + 2]!;
      v[o] = rot[base]! * x + rot[base + 3]! * y + rot[base + 6]! * z;
      v[o + 1] = rot[base + 1]! * x + rot[base + 4]! * y + rot[base + 7]! * z;
      v[o + 2] = rot[base + 2]! * x + rot[base + 5]! * y + rot[base + 8]! * z;
    },
  };
}

/** The Kerr geodesic law for every pair of a hole and a light body, weighted by the pair's geodesic share. */
export function kerrGeodesic(opts: KerrForceOptions = {}): Force {
  const share = opts.geodesic ?? geodesicShare;
  let frames: SpinFrames | null = null;
  let framesFor = 0;
  // Position, velocity and acceleration of one body relative to one hole.
  const s = new Float64Array(9);
  return {
    accel(world: World, out: Float64Array): void {
      const n = world.count;
      const pos = world.pos;
      const vel = world.vel;
      const mass = world.mass;
      const meta = world.meta;
      if (!frames || framesFor !== world.capacity) {
        // The first evaluation for this world (set-up, not a step).
        frames = createSpinFrames(world.capacity);
        framesFor = world.capacity;
      }
      for (let j = 0; j < n; j++) {
        const kj = meta[j]!.kind;
        const mj = mass[j]!;
        if (kj !== 'blackhole' || !(mj > 0)) continue;
        let a = -1;
        for (let i = 0; i < n; i++) {
          if (i === j) continue;
          s[0] = pos[3 * i]! - pos[3 * j]!;
          s[1] = pos[3 * i + 1]! - pos[3 * j + 1]!;
          s[2] = pos[3 * i + 2]! - pos[3 * j + 2]!;
          const d = Math.sqrt(s[0]! * s[0]! + s[1]! * s[1]! + s[2]! * s[2]!);
          if (!(d > 0)) continue;
          // A probe's active mass is zero (Rev 5): it is always a test body on the hole's own
          // geodesics, and the hole feels no reaction from it.
          const mi = activeMass(world, i);
          const w = share(mi, meta[i]!.kind, mj, kj, d);
          if (!(w > 0)) continue;
          if (a < 0) a = frames.use(world, j);
          s[3] = vel[3 * i]! - vel[3 * j]!;
          s[4] = vel[3 * i + 1]! - vel[3 * j + 1]!;
          s[5] = vel[3 * i + 2]! - vel[3 * j + 2]!;
          frames.toHole(s, 0);
          frames.toHole(s, 3);
          // The relative motion is a geodesic of a hole with the mass of both (the spin length
          // stays the hole's own); each body takes its share, as in the Newtonian two-body problem.
          const total = mj + mi;
          geodesicAccelInto(s, 6, s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!, total, a);
          frames.toScene(s, 6);
          const wi = (w * mj) / total;
          out[3 * i]! += wi * s[6]!;
          out[3 * i + 1]! += wi * s[7]!;
          out[3 * i + 2]! += wi * s[8]!;
          if (mi > 0) {
            const wj = (w * mi) / total;
            out[3 * j]! -= wj * s[6]!;
            out[3 * j + 1]! -= wj * s[7]!;
            out[3 * j + 2]! -= wj * s[8]!;
          }
        }
      }
    },
  };
}

const FIELD = createKerrField();

/**
 * The Kerr-Schild radius of a point given in a hole's own frame, floored as T02's field is. A
 * body is inside the horizon when this is below `M + sqrt(M^2 - a^2)`.
 */
export function holeRadius(x: number, y: number, z: number, mass: number, a: number): number {
  return kerrField(FIELD, x, y, z, mass, a).r;
}

/**
 * The energy of a geodesic per unit rest mass, less the rest mass itself: E - 1, negative for a
 * bound orbit, for a body at (x, y, z) with coordinate velocity (vx, vy, vz) in the own frame of
 * a hole of mass `mass` and spin length `a`. It is the conserved -p_t of T02's
 * `momentumFromVelocity` (with L = 1 + l.v and s = dtau/dt = sqrt(1 - v^2 - 2 H L^2),
 * E = (1 - 2 H L) / s), rearranged so that the 1 is taken off without losing digits:
 * E - 1 = (v^2 - 4 H L + 2 H L^2 + 4 H^2 L^2) / (s (1 - 2 H L + s)). Far from the hole it tends to
 * v^2 / 2 - M / r. Where the velocity is not slower than light (s is not real) it returns 0, not
 * NaN. No allocation.
 */
export function geodesicBindingEnergy(x: number, y: number, z: number, vx: number, vy: number, vz: number, mass: number, a: number): number {
  const f = kerrField(FIELD, x, y, z, mass, a);
  const big = 1 + f.l[0]! * vx + f.l[1]! * vy + f.l[2]! * vz;
  const v2 = vx * vx + vy * vy + vz * vz;
  const h = f.H;
  const s2 = 1 - v2 - 2 * h * big * big;
  if (!(s2 > 0)) return 0;
  const s = Math.sqrt(s2);
  return (v2 - 4 * h * big + 2 * h * big * big + 4 * h * h * big * big) / (s * (1 - 2 * h * big + s));
}

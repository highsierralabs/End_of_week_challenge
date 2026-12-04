// Law 2 of architecture.md section 5.5: a light body close to a black hole moves on a geodesic
// of that hole's Kerr metric. The acceleration itself is plan T02's `geodesicAccelInto`
// (src/physics/kerr/geodesic.ts); this file only carries a body into the hole's own frame and
// back, and applies the share `lawWeights` gives the law.
//
// The one thing to know before changing anything: the hole's "own frame" is reached by a plain
// subtraction of the hole's position and velocity and a rotation that puts its spin along +z
// (`basisFromAxis`, the one basis rule of the build). The subtraction of velocities is Galilean,
// so the law is exact for a hole at rest in the scene and an approximation for a moving one, of
// the order of the square of the hole's speed (notes.ts says so). The body's pull on the hole is
// not here: the hole gets the full Newtonian pull from newton.ts.
import { basisFromAxis } from '../../contracts/math';
import { type World } from '../../contracts/sim';
import { createKerrField, kerrField } from '../kerr/field';
import { geodesicAccelInto } from '../kerr/geodesic';
import { type Force } from './ias15';
import { geodesicShare, type ShareRule } from './weights';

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

/** The exact Kerr geodesic acceleration of every light body near every hole, weighted by the geodesic share. */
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
          const w = share(mass[i]!, meta[i]!.kind, mj, kj, d);
          if (!(w > 0)) continue;
          if (a < 0) a = frames.use(world, j);
          s[3] = vel[3 * i]! - vel[3 * j]!;
          s[4] = vel[3 * i + 1]! - vel[3 * j + 1]!;
          s[5] = vel[3 * i + 2]! - vel[3 * j + 2]!;
          frames.toHole(s, 0);
          frames.toHole(s, 3);
          geodesicAccelInto(s, 6, s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!, mj, a);
          frames.toScene(s, 6);
          out[3 * i]! += w * s[6]!;
          out[3 * i + 1]! += w * s[7]!;
          out[3 * i + 2]! += w * s[8]!;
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

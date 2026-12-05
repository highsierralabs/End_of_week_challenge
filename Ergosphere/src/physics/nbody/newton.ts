// Law 1 of architecture.md section 5.5: Newtonian gravity between every pair of bodies.
//
// The one thing to know before changing anything: this force carries the Newtonian share of
// every pair, including pairs that another law has partly or wholly taken over. For a light body
// and a black hole, both bodies get `1 - geodesicShare` of their Newtonian pull from here and
// the rest from kerr.ts, which moves the pair's separation on a geodesic and gives each body its
// part (Rev 2 of plan T07; the first version left the hole its whole Newtonian pull, and the
// mixture drained the orbit). Change the share in one file and the two no longer add up to one.
import { type World } from '../../contracts/sim';
import { type Force } from './ias15';
import { activeMass, geodesicShare, type ShareRule } from './weights';

/**
 * 1 / d^3 for a pair whose point-mass attraction is m d / d^3, softened when two ordinary bodies
 * (anything but a black hole) overlap: inside the sum of their radii the pull falls linearly to
 * zero, as it does inside a uniform sphere, instead of rising without limit. The two forms meet
 * at `d = radii`. Overlapping bodies are about to be merged by the worker; this only keeps the
 * last steps before that finite.
 */
export function inverseCube(d2: number, radii: number): number {
  if (d2 < radii * radii) return 1 / (radii * radii * radii);
  return 1 / (d2 * Math.sqrt(d2));
}

/** The potential energy per unit of both masses that goes with `inverseCube`: -1/d outside. */
export function pairPotential(d2: number, radii: number): number {
  if (d2 < radii * radii) return -(3 * radii * radii - d2) / (2 * radii * radii * radii);
  return -1 / Math.sqrt(d2);
}

/** The radius used to decide whether a pair overlaps: zero if either is a black hole. */
export function softeningRadii(world: World, i: number, j: number): number {
  if (world.meta[i]!.kind === 'blackhole' || world.meta[j]!.kind === 'blackhole') return 0;
  return world.radius[i]! + world.radius[j]!;
}

export interface NewtonOptions {
  /**
   * Replaces the contract's `lawWeights` rule for the geodesic share that is taken away from the
   * Newtonian pull. Only tests use it, and they give `kerrGeodesic` the same rule.
   */
  readonly geodesic?: ShareRule;
}

/** Newtonian gravity of all pairs, each weighted by the Newtonian share of `lawWeights`. */
export function newton(opts: NewtonOptions = {}): Force {
  const share = opts.geodesic ?? geodesicShare;
  return {
    accel(world: World, out: Float64Array): void {
      const n = world.count;
      const pos = world.pos;
      const meta = world.meta;
      for (let i = 0; i < n; i++) {
        // Active masses: a probe pulls on nothing (Rev 5), but is still pulled.
        const mi = activeMass(world, i);
        const ki = meta[i]!.kind;
        const xi = pos[3 * i]!;
        const yi = pos[3 * i + 1]!;
        const zi = pos[3 * i + 2]!;
        for (let j = i + 1; j < n; j++) {
          const mj = activeMass(world, j);
          if (mi === 0 && mj === 0) continue;
          const dx = pos[3 * j]! - xi;
          const dy = pos[3 * j + 1]! - yi;
          const dz = pos[3 * j + 2]! - zi;
          const d2 = dx * dx + dy * dy + dz * dz;
          // Two bodies at the same point pull in no direction.
          if (!(d2 > 0)) continue;
          const kj = meta[j]!.kind;
          const inv3 = inverseCube(d2, softeningRadii(world, i, j));
          // Closer than about 1e-100 the cube overflows; such a pair is treated as coincident.
          if (!(inv3 < Infinity)) continue;
          const d = Math.sqrt(d2);
          // The share of the pair that the geodesic law has taken, whichever body is the light
          // one. Both lose it here: kerr.ts gives both their part of the geodesic acceleration.
          let taken = share(mi, ki, mj, kj, d);
          if (!(taken > 0)) taken = share(mj, kj, mi, ki, d);
          const si = mj * inv3 * (1 - taken);
          const sj = mi * inv3 * (1 - taken);
          out[3 * i]! += si * dx;
          out[3 * i + 1]! += si * dy;
          out[3 * i + 2]! += si * dz;
          out[3 * j]! -= sj * dx;
          out[3 * j + 1]! -= sj * dy;
          out[3 * j + 2]! -= sj * dz;
        }
      }
    },
  };
}

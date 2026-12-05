// Which planet is being torn apart, and by what (plan T34, backlog B11): for each planet or moon,
// the heavy body whose Roche limit it is deepest inside, and whether this is the moment to tear
// it. Pure functions of the world, so the tests can drive them without a worker.
//
// The one thing to know before changing anything: crossing the Roche limit is not the moment a
// planet is torn. It is torn where the debris' orbital energies are fixed: as it crosses the
// tidal radius R (M / m)^(1/3) on a deep pass (Stone, Sari and Loeb 2013, arXiv:1210.3374,
// section 2; T21's `energySpread` uses the same point), or at its closest approach on a pass that
// goes inside the Roche limit but not as deep as the tidal radius (the fluid limit is 2.455 tidal
// radii out). The tests hold the cases (graze outside, shallow pass, deep pass, plunge into a
// hole) together. Nothing here allocates.
import { type World } from '../../../contracts/sim';
import { horizonRadius } from '../../../physics/kerr/radii';
import { planetRocheLimit } from '../../../physics/tidal/roche';
import { tidalRadius } from '../../../physics/tidal/tidal';

/**
 * Only a body at least this many times heavier tears a planet: the Roche limit assumes the small
 * body barely moves the big one. Ten is the tde system's choice for stars (HEAVY_RATIO), kept here
 * so a moon of a tenth of its planet's mass is the lightest that can be torn.
 */
export const ROCHE_HEAVY_RATIO = 10;
/**
 * A planet falling straight into a hole is torn before it reaches this many gravitational radii,
 * even before its closest approach: inside about six the orbit plunges (the innermost stable
 * circular orbit of a hole without spin), and the core's capture would take the planet whole.
 */
export const ROCHE_PLUNGE_M = 6;
/**
 * Torn this far outside a star's or planet's surface (sum of the two radii) at the latest: the core's
 * collision would take it first. Used only for when to tear, never for whether the primary can tear
 * at all: that compares the limit with the contact distance itself (review fix, 2026-12-05).
 */
export const ROCHE_SURFACE_MARGIN = 1.2;

/** Where the search puts its answer. `primary` is -1 when no heavy body's limit holds the planet. */
export interface RocheProbe {
  primary: number;
  limit: number;
  distance: number;
  /** True when the planet should be torn now. */
  tear: boolean;
}

export function createProbe(): RocheProbe {
  return { primary: -1, limit: 0, distance: 0, tear: false };
}

/** True for a body that can be torn: a planet (moons are planets in a scene) with a mass and a size, not resolved into gas. */
export function tearable(world: World, i: number): boolean {
  const m = world.meta[i]!;
  return m.kind === 'planet' && !m.ghost && world.mass[i]! > 0 && world.radius[i]! > 0;
}

/**
 * Fill `out` for planet `i`: the heavy body whose Roche limit holds it deepest (smallest distance
 * over limit), and whether to tear it now. A hole tears only where the limit is outside its
 * horizon (else the planet is swallowed whole, as a star past the Hills mass), a star or planet
 * only where the limit is outside the contact distance, the sum of the two radii (else the planet
 * hits it first and the core's collision takes it). The surface margin is not applied here: a pass
 * between the contact and 1.2 contacts is a genuine disruption, torn at once by the decision below.
 */
export function probePlanet(world: World, i: number, out: RocheProbe): RocheProbe {
  out.primary = -1;
  out.limit = 0;
  out.distance = 0;
  out.tear = false;
  const mi = world.mass[i]!;
  const ri = world.radius[i]!;
  const x = world.pos;
  let best = Infinity;
  for (let j = 0; j < world.count; j++) {
    if (j === i) continue;
    const mj = world.mass[j]!;
    const meta = world.meta[j]!;
    if (meta.ghost || !(mj >= ROCHE_HEAVY_RATIO * mi)) continue;
    if (meta.kind !== 'blackhole' && meta.kind !== 'star' && meta.kind !== 'planet') continue;
    const limit = planetRocheLimit(mj, mi, ri);
    let floor: number;
    if (meta.kind === 'blackhole') {
      const chi = Math.min(1, Math.hypot(world.chi[3 * j]!, world.chi[3 * j + 1]!, world.chi[3 * j + 2]!));
      floor = horizonRadius({ mass: mj, a: chi * mj });
    } else {
      floor = world.radius[j]! + ri;
    }
    if (!(limit > floor)) continue;
    const dx = x[3 * i]! - x[3 * j]!;
    const dy = x[3 * i + 1]! - x[3 * j + 1]!;
    const dz = x[3 * i + 2]! - x[3 * j + 2]!;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const depth = d / limit;
    if (depth < 1 && depth < best) {
      best = depth;
      out.primary = j;
      out.limit = limit;
      out.distance = d;
    }
  }
  if (out.primary < 0) return out;
  const j = out.primary;
  const dx = x[3 * i]! - x[3 * j]!;
  const dy = x[3 * i + 1]! - x[3 * j + 1]!;
  const dz = x[3 * i + 2]! - x[3 * j + 2]!;
  const v = world.vel;
  const rdot = dx * (v[3 * i]! - v[3 * j]!) + dy * (v[3 * i + 1]! - v[3 * j + 1]!) + dz * (v[3 * i + 2]! - v[3 * j + 2]!);
  const meta = world.meta[j]!;
  const last = meta.kind === 'blackhole' ? ROCHE_PLUNGE_M * world.mass[j]! : ROCHE_SURFACE_MARGIN * (world.radius[j]! + world.radius[i]!);
  // At or past the closest approach, at the tidal radius, or about to be taken whole.
  out.tear = rdot >= 0 || out.distance <= Math.max(tidalRadius(world.mass[j]!, mi, ri), last);
  return out;
}

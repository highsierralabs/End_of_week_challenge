// Detectors for the things that end or change a body's motion: crossing a horizon, two bodies
// overlapping, a closest approach, an escape (architecture.md section 5.5). They only look; the
// simulation worker (plan T08) decides what happens and changes the world.
//
// The one thing to know before changing anything: a detector answers for the world as it is at
// the end of a step, except `overlapDuring`, which also looks inside the step. To learn *when*
// inside the step something happened, `locate` runs a root search over the integrator's own
// polynomial for that step (`denseState`), which costs no force evaluation. Nothing here
// allocates after `createDetectors`.
import { type World } from '../../contracts/sim';
import { type Integrator } from './ias15';
import { createSpinFrames, holeRadius } from './kerr';
import { activeMass } from './weights';

/**
 * A number that changes sign when the event happens, computed for bodies `i` and `j` from
 * positions and velocities that need not be the world's current ones (3 numbers per body).
 */
export type PairMeasure = (world: World, pos: Float64Array, vel: Float64Array, i: number, j: number) => number;

export interface Detectors {
  /**
   * Look for a body inside the horizon of a hole. True puts the body's index in `hit[0]` and the
   * hole's in `hit[1]`. Of two holes, only the lighter can be "inside" the heavier.
   */
  horizonCrossing(hit: Int32Array): boolean;
  /**
   * Look for two bodies, neither a black hole, closer than the sum of their radii. True puts
   * the heavier one's index in `hit[0]` and the other's in `hit[1]`.
   */
  overlap(hit: Int32Array): boolean;
  /**
   * As `overlap`, and also true for a pair that met and parted again inside the integrator's
   * last step: a step is as long as the slowest motion allows, and two small bodies can pass
   * through each other within one. Such a pair's closest approach is inside the step; its time
   * is `locate(integrator, approachRate, i, j)`, and the moment they first touched is
   * `locate(integrator, gap, i, j, integrator.lastT, thatTime)`.
   */
  overlapDuring(integrator: Integrator, hit: Int32Array): boolean;
  /**
   * True when body `i` is farther than `radius` from the centre of mass of everything else and
   * has positive Newtonian energy relative to it: it is leaving and will not come back.
   */
  escaping(i: number, radius: number): boolean;
  /**
   * The time inside the integrator's last step at which `measure` for the pair (i, j) crossed
   * zero, or NaN if it has the same sign at both ends. `from` and `to` narrow the search to a
   * part of the step.
   */
  locate(integrator: Integrator, measure: PairMeasure, i: number, j: number, from?: number, to?: number): number;
  /** Kerr-Schild radius of body `i` in hole `j`'s frame minus the horizon radius: negative inside. */
  readonly horizonDepth: PairMeasure;
  /** Separation minus the sum of the radii: negative when the pair overlaps. */
  readonly gap: PairMeasure;
  /** The rate of change of the separation: crosses zero from below at a closest approach. */
  readonly approachRate: PairMeasure;
}

export function createDetectors(world: World): Detectors {
  const frames = createSpinFrames(world.capacity);
  const rel = new Float64Array(3);
  const densePos = new Float64Array(3 * world.capacity);
  const denseVel = new Float64Array(3 * world.capacity);
  const startPos = new Float64Array(3 * world.capacity);
  const startVel = new Float64Array(3 * world.capacity);

  const horizonDepth: PairMeasure = (w, pos, _vel, i, j) => {
    const mass = w.mass[j]!;
    const a = frames.use(w, j);
    rel[0] = pos[3 * i]! - pos[3 * j]!;
    rel[1] = pos[3 * i + 1]! - pos[3 * j + 1]!;
    rel[2] = pos[3 * i + 2]! - pos[3 * j + 2]!;
    frames.toHole(rel, 0);
    // r+ = M + sqrt(M^2 - a^2), the outer horizon (architecture.md section 5.1).
    const horizon = mass + Math.sqrt(Math.max(0, mass * mass - a * a));
    return holeRadius(rel[0]!, rel[1]!, rel[2]!, mass, a) - horizon;
  };

  const gap: PairMeasure = (w, pos, _vel, i, j) => {
    const dx = pos[3 * i]! - pos[3 * j]!;
    const dy = pos[3 * i + 1]! - pos[3 * j + 1]!;
    const dz = pos[3 * i + 2]! - pos[3 * j + 2]!;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (w.radius[i]! + w.radius[j]!);
  };

  const approachRate: PairMeasure = (_w, pos, vel, i, j) => {
    const dx = pos[3 * i]! - pos[3 * j]!;
    const dy = pos[3 * i + 1]! - pos[3 * j + 1]!;
    const dz = pos[3 * i + 2]! - pos[3 * j + 2]!;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!(d > 0)) return 0;
    return (dx * (vel[3 * i]! - vel[3 * j]!) + dy * (vel[3 * i + 1]! - vel[3 * j + 1]!) + dz * (vel[3 * i + 2]! - vel[3 * j + 2]!)) / d;
  };

  const detectors: Detectors = {
    horizonDepth,
    gap,
    approachRate,

    horizonCrossing(hit: Int32Array): boolean {
      const n = world.count;
      for (let j = 0; j < n; j++) {
        const mj = world.mass[j]!;
        if (world.meta[j]!.kind !== 'blackhole' || !(mj > 0)) continue;
        for (let i = 0; i < n; i++) {
          if (i === j) continue;
          if (world.meta[i]!.kind === 'blackhole' && (world.mass[i]! > mj || (world.mass[i] === mj && i < j))) continue;
          if (horizonDepth(world, world.pos, world.vel, i, j) < 0) {
            hit[0] = i;
            hit[1] = j;
            return true;
          }
        }
      }
      return false;
    },

    overlap(hit: Int32Array): boolean {
      const n = world.count;
      for (let i = 0; i < n; i++) {
        if (world.meta[i]!.kind === 'blackhole') continue;
        for (let j = i + 1; j < n; j++) {
          if (world.meta[j]!.kind === 'blackhole') continue;
          if (!(world.radius[i]! + world.radius[j]! > 0)) continue;
          if (gap(world, world.pos, world.vel, i, j) < 0) {
            const first = world.mass[i]! >= world.mass[j]! ? i : j;
            hit[0] = first;
            hit[1] = first === i ? j : i;
            return true;
          }
        }
      }
      return false;
    },

    overlapDuring(integrator: Integrator, hit: Int32Array): boolean {
      if (detectors.overlap(hit)) return true;
      const n = world.count;
      integrator.denseState(integrator.lastT, startPos, startVel);
      for (let i = 0; i < n; i++) {
        if (world.meta[i]!.kind === 'blackhole') continue;
        for (let j = i + 1; j < n; j++) {
          if (world.meta[j]!.kind === 'blackhole') continue;
          if (!(world.radius[i]! + world.radius[j]! > 0)) continue;
          // Closing at the start of the step and parting at its end: the closest approach is inside.
          if (!(approachRate(world, startPos, startVel, i, j) < 0 && approachRate(world, world.pos, world.vel, i, j) >= 0)) continue;
          const t = detectors.locate(integrator, approachRate, i, j);
          integrator.denseState(t, densePos, denseVel);
          if (gap(world, densePos, denseVel, i, j) < 0) {
            const first = world.mass[i]! >= world.mass[j]! ? i : j;
            hit[0] = first;
            hit[1] = first === i ? j : i;
            return true;
          }
        }
      }
      return false;
    },

    escaping(i: number, radius: number): boolean {
      const n = world.count;
      const pos = world.pos;
      const vel = world.vel;
      let m = 0;
      let cx = 0;
      let cy = 0;
      let cz = 0;
      let ux = 0;
      let uy = 0;
      let uz = 0;
      let potential = 0;
      for (let j = 0; j < n; j++) {
        // Only bodies that pull can hold one back: a probe's active mass is zero (plan T07 Rev 5).
        const mj = activeMass(world, j);
        if (j === i || !(mj > 0)) continue;
        m += mj;
        cx += mj * pos[3 * j]!;
        cy += mj * pos[3 * j + 1]!;
        cz += mj * pos[3 * j + 2]!;
        ux += mj * vel[3 * j]!;
        uy += mj * vel[3 * j + 1]!;
        uz += mj * vel[3 * j + 2]!;
        const d = Math.hypot(pos[3 * i]! - pos[3 * j]!, pos[3 * i + 1]! - pos[3 * j + 1]!, pos[3 * i + 2]! - pos[3 * j + 2]!);
        potential -= d > 0 ? mj / d : Infinity;
      }
      // Alone in the world there is nothing to escape from.
      if (!(m > 0)) return false;
      const dx = pos[3 * i]! - cx / m;
      const dy = pos[3 * i + 1]! - cy / m;
      const dz = pos[3 * i + 2]! - cz / m;
      if (!(dx * dx + dy * dy + dz * dz > radius * radius)) return false;
      const vx = vel[3 * i]! - ux / m;
      const vy = vel[3 * i + 1]! - uy / m;
      const vz = vel[3 * i + 2]! - uz / m;
      // Moving outward with more than escape energy.
      return 0.5 * (vx * vx + vy * vy + vz * vz) + potential > 0 && dx * vx + dy * vy + dz * vz > 0;
    },

    locate(integrator: Integrator, measure: PairMeasure, i: number, j: number, from?: number, to?: number): number {
      const stepStart = integrator.lastT;
      const stepEnd = stepStart + integrator.lastDt;
      let ta = from !== undefined && from > stepStart ? Math.min(from, stepEnd) : stepStart;
      let tb = to !== undefined && to < stepEnd ? Math.max(to, ta) : stepEnd;
      integrator.denseState(ta, densePos, denseVel);
      let fa = measure(world, densePos, denseVel, i, j);
      integrator.denseState(tb, densePos, denseVel);
      let fb = measure(world, densePos, denseVel, i, j);
      if (fa === 0) return ta;
      if (fb === 0) return tb;
      if (!(fa * fb < 0)) return NaN;
      // Bisection with the Illinois variant of the secant step: always bracketed, usually fast.
      const tiny = 4 * Number.EPSILON * Math.max(Math.abs(ta), Math.abs(tb));
      let side = 0;
      for (let it = 0; it < 100 && tb - ta > tiny; it++) {
        let t = (ta * fb - tb * fa) / (fb - fa);
        if (!(t > ta && t < tb)) t = 0.5 * (ta + tb);
        integrator.denseState(t, densePos, denseVel);
        const f = measure(world, densePos, denseVel, i, j);
        if (f === 0) return t;
        if (f * fb > 0) {
          tb = t;
          fb = f;
          if (side === -1) fa *= 0.5;
          side = -1;
        } else {
          ta = t;
          fa = f;
          if (side === 1) fb *= 0.5;
          side = 1;
        }
      }
      return Math.abs(fa) < Math.abs(fb) ? ta : tb;
    },
  };
  return detectors;
}

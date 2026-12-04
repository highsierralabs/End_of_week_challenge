// Finds the closest approaches of one body to another while a world is integrated, the way an
// astronomer times a pulsar or a planet: when, and at what angle in the orbit's plane.
//
// The one thing to know before changing anything: the passage is located inside a step with the
// integrator's own polynomial (`Detectors.locate` on `approachRate`), not by taking small steps,
// so the timing is as good as the orbit itself. Angles are in the x-y plane; use orbits in it.
import { type World } from '../../../src/contracts/sim';
import { createDetectors, createIntegrator, type Force, type Integrator } from '../../../src/physics/nbody';

export interface Passages {
  /** Time of each closest approach. */
  readonly times: number[];
  /**
   * Angle of body `i` as seen from body `j` at that moment, with whole turns removed so that it
   * follows on from the passage before: the step from one to the next is the turning of the
   * orbit itself.
   */
  readonly angles: number[];
  /** Separation at that moment. */
  readonly distances: number[];
  readonly integrator: Integrator;
}

/** Integrate until `until`, or until `max` closest approaches of body `i` to body `j` have been seen. */
export function trackPassages(world: World, forces: readonly Force[], i: number, j: number, until: number, max = Infinity): Passages {
  const det = createDetectors(world);
  const pos = new Float64Array(3 * world.capacity);
  const vel = new Float64Array(3 * world.capacity);
  const times: number[] = [];
  const angles: number[] = [];
  const distances: number[] = [];
  let before = det.approachRate(world, world.pos, world.vel, i, j);
  const integrator = createIntegrator(world, forces, {
    onStep: () => {
      const now = det.approachRate(world, world.pos, world.vel, i, j);
      if (before < 0 && now >= 0) {
        const t = det.locate(integrator, det.approachRate, i, j);
        integrator.denseState(t, pos, vel);
        const dx = pos[3 * i]! - pos[3 * j]!;
        const dy = pos[3 * i + 1]! - pos[3 * j + 1]!;
        const dz = pos[3 * i + 2]! - pos[3 * j + 2]!;
        let angle = Math.atan2(dy, dx);
        const last = angles[angles.length - 1];
        // Drop the whole turns between one passage and the next.
        if (last !== undefined) angle += 2 * Math.PI * Math.round((last - angle) / (2 * Math.PI));
        times.push(t);
        angles.push(angle);
        distances.push(Math.hypot(dx, dy, dz));
      }
      before = now;
      return times.length >= max;
    },
  });
  integrator.step(until);
  return { times, angles, distances, integrator };
}

/** The mean step of a sequence: (last - first) / (count - 1). */
export function meanStep(values: readonly number[]): number {
  return (values[values.length - 1]! - values[0]!) / (values.length - 1);
}

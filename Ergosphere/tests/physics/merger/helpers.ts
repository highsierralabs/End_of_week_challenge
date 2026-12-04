// Shared set-up for the merger tests: run a pair of holes with the simulation's own forces until
// the merger model would take it over, and say what the orbit was doing at that moment.
//
// The one thing to know before changing anything: this is not named *.test.ts on purpose, so
// that importing it does not register tests twice. The world is plan T07's test stand-in.
import { type Vec3 } from '../../../src/contracts/math';
import { createIntegrator, standardForces } from '../../../src/physics/nbody';
import { orbitalFrequency, shouldHandOver } from '../../../src/physics/merger';
import { pairWorld, relPos, relVel } from '../nbody/world';

export interface InspiralResult {
  /** Hole 1 relative to hole 2 at hand-over. */
  readonly pos: Vec3;
  readonly vel: Vec3;
  /** Simulation time and orbits from the start to hand-over. */
  readonly time: number;
  readonly orbits: number;
  /** Rate of change of the orbital frequency over the last looks before hand-over, by finite difference. */
  readonly omegaDot: number;
  readonly reached: boolean;
}

/**
 * Integrate two holes from the relative state `rel` (hole 1 relative to hole 2) until
 * `shouldHandOver`, looking `looks` times per orbit.
 */
export function inspiralToHandOver(m1: number, m2: number, rel: { pos: Vec3; vel: Vec3 }, looks = 48, maxOrbits = 5000): InspiralResult {
  // The stand-in puts its second body at `rel` relative to its first, so hole 1 is body 1.
  const world = pairWorld({ kind: 'blackhole', mass: m2 }, { kind: 'blackhole', mass: m1 }, rel);
  const integrator = createIntegrator(world, standardForces());
  let angle = 0;
  let last = Math.atan2(rel.pos[1], rel.pos[0]);
  const history: number[] = [];
  let reached = false;
  for (let look = 0; look < looks * maxOrbits; look++) {
    const pos = relPos(world, 1, 0);
    const vel = relVel(world, 1, 0);
    const here = Math.atan2(pos[1], pos[0]);
    let turned = here - last;
    if (turned < -Math.PI) turned += 2 * Math.PI;
    if (turned > Math.PI) turned -= 2 * Math.PI;
    angle += turned;
    last = here;
    const omega = orbitalFrequency(pos, vel);
    history.push(world.t, omega);
    if (shouldHandOver({ m1, m2, pos, vel })) {
      reached = true;
      break;
    }
    if (!(omega > 0)) break;
    integrator.step(world.t + (2 * Math.PI) / (omega * looks));
  }
  // A straight line through the frequency at the last five looks.
  const n = Math.min(5, history.length / 2);
  let st = 0;
  let so = 0;
  let stt = 0;
  let sto = 0;
  for (let i = history.length / 2 - n; i < history.length / 2; i++) {
    const t = history[2 * i]! - world.t;
    const o = history[2 * i + 1]!;
    st += t;
    so += o;
    stt += t * t;
    sto += t * o;
  }
  const omegaDot = n > 1 ? (n * sto - st * so) / (n * stt - st * st) : 0;
  return { pos: relPos(world, 1, 0), vel: relVel(world, 1, 0), time: world.t, orbits: angle / (2 * Math.PI), omegaDot, reached };
}

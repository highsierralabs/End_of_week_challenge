// Shared set-up for the merger tests: run a pair of holes with the simulation's own forces until
// the merger model would take it over, and say what the orbit was doing at that moment.
//
// The one thing to know before changing anything: this is not named *.test.ts on purpose, so
// that importing it does not register tests twice. The world is plan T07's test stand-in. The
// rate of the orbital frequency is taken from a fit over the last eight orbits, not from the
// last few looks: a simulated pair always has a little eccentricity, and the instantaneous
// rate swings by a factor of two within one orbit (see `omegaDotLast`).
import { type Vec3 } from '../../../src/contracts/math';
import { createIntegrator, standardForces } from '../../../src/physics/nbody';
import { orbitalFrequency, shouldHandOver } from '../../../src/physics/merger';
import { pairWorld, relPos, relVel } from '../nbody/world';

export interface InspiralResult {
  /** Hole 1 relative to hole 2 at the end. */
  readonly pos: Vec3;
  readonly vel: Vec3;
  /** Simulation time and orbits from the start to the end. */
  readonly time: number;
  readonly orbits: number;
  /** Rate of change of the orbital frequency at the end, averaged over up to the last eight orbits (`chirpRate`). */
  readonly omegaDot: number;
  /** The same from the last sixth of an orbit only: what an instantaneous reading gives. */
  readonly omegaDotLast: number;
  /** True when the run ended because the stop condition was met. */
  readonly reached: boolean;
}

/** Slope at the last point of the parabola that best fits the last `points` pairs of (time, value) in `history`. */
function endSlope(history: readonly number[], points: number): number {
  const total = history.length / 2;
  const n = Math.min(points, total);
  if (n < 3) return 0;
  const tEnd = history[2 * total - 2]!;
  const span = tEnd - history[2 * (total - n)]!;
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  let s4 = 0;
  let y0 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = total - n; i < total; i++) {
    const t = (history[2 * i]! - tEnd) / span;
    const y = history[2 * i + 1]!;
    s0 += 1;
    s1 += t;
    s2 += t * t;
    s3 += t * t * t;
    s4 += t * t * t * t;
    y0 += y;
    y1 += y * t;
    y2 += y * t * t;
  }
  // The normal equations of y = c0 + c1 t + c2 t^2, solved for c1 by Cramer's rule.
  const det = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s3 * s2) + s2 * (s1 * s3 - s2 * s2);
  const c1 = (s0 * (y1 * s4 - s3 * y2) - y0 * (s1 * s4 - s3 * s2) + s2 * (s1 * y2 - y1 * s2)) / det;
  return c1 / span;
}

/**
 * The rate of the frequency at the last point, from a straight line through Omega^(-8/3)
 * against time over the last `points` looks: for a chirp that follows dOmega/dt ~ Omega^(11/3)
 * that quantity falls linearly, and the wobble of a slightly eccentric orbit averages out over
 * several orbits.
 */
function chirpRate(history: readonly number[], points: number): number {
  const total = history.length / 2;
  const n = Math.min(points, total);
  if (n < 3) return 0;
  const tEnd = history[2 * total - 2]!;
  let st = 0;
  let sy = 0;
  let stt = 0;
  let sty = 0;
  for (let i = total - n; i < total; i++) {
    const t = history[2 * i]! - tEnd;
    const y = Math.pow(history[2 * i + 1]!, -8 / 3);
    st += t;
    sy += y;
    stt += t * t;
    sty += t * y;
  }
  const slope = (n * sty - st * sy) / (n * stt - st * st);
  const yEnd = (sy - slope * st) / n;
  // y = Omega^(-8/3), so dOmega/dt = -(3/8) Omega^(11/3) dy/dt, with Omega read off the line.
  return -0.375 * Math.pow(yEnd, -11 / 8) * slope;
}

/**
 * Integrate two holes from the relative state `rel` (hole 1 relative to hole 2), looking `looks`
 * times per orbit, until `stop` says so: by default until `shouldHandOver`.
 */
export function inspiralToHandOver(m1: number, m2: number, rel: { pos: Vec3; vel: Vec3 }, looks = 48, maxOrbits = 5000, stop: (pos: Vec3, vel: Vec3) => boolean = (pos, vel) => shouldHandOver({ m1, m2, pos, vel })): InspiralResult {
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
    if (stop(pos, vel)) {
      reached = true;
      break;
    }
    if (!(omega > 0)) break;
    integrator.step(world.t + (2 * Math.PI) / (omega * looks));
  }
  return {
    pos: relPos(world, 1, 0),
    vel: relVel(world, 1, 0),
    time: world.t,
    orbits: angle / (2 * Math.PI),
    omegaDot: chirpRate(history, 8 * looks + 1),
    omegaDotLast: endSlope(history, Math.max(5, Math.round(looks / 6) + 1)),
    reached,
  };
}

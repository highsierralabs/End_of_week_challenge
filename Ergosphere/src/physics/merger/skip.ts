// "Skip to the last N orbits": where to put two black holes so that the simulation takes N more
// orbits to bring them to the merger (architecture.md section 5.6). A real inspiral takes far
// longer than a visit.
//
// The one thing to know before changing anything: Peters' formula alone would be wrong by
// orbits, because close pairs spiral in faster in this simulation than Peters' lowest order
// says (plan T07 measured 7 percent at 50 M and more closer in). So Peters only chooses where
// to start; the answer comes from running the simulation's own forces on the pair, alone, from
// there to hand-over, and reading off the state N orbits before the end. A pair the simulation
// does not move by the post-Newtonian law (one hole a thousand times lighter than the other)
// gets Peters' estimate, marked inexact.
import { basisFromAxis, createRng, type Vec3, ZERO3 } from '../../contracts/math';
import { lawWeights } from '../../contracts/physics';
import { type BodyMeta, type World } from '../../contracts/sim';
import { createIntegrator, standardForces } from '../nbody';
import { petersBeta, petersDaDt } from '../orbits/peters';
import { HANDOVER_SPEED, shouldHandOver } from './handover';

export interface SkipBinary {
  readonly m1: number;
  readonly m2: number;
  readonly chi1?: Vec3;
  readonly chi2?: Vec3;
  /** Direction of the orbital angular momentum. Default +z. */
  readonly axis?: Vec3;
  /** Angle of hole 1 from hole 2 in the orbital plane, measured from the first vector of `basisFromAxis(axis)`. Default 0. */
  readonly phase?: number;
}

export interface SkipState {
  /** Position and velocity of hole 1 relative to hole 2, in the scene's axes. */
  readonly pos: Vec3;
  readonly vel: Vec3;
  readonly separation: number;
  /** Orbits from this state to hand-over. */
  readonly orbits: number;
  /** Simulation time from this state to hand-over. */
  readonly timeToHandOver: number;
  /** True when the state was read off an integration with the simulation's forces; false for Peters' estimate. */
  readonly exact: boolean;
}

/** Above this many orbits the integration is not attempted. */
export const SKIP_ORBITS_MAX = 2000;
/** The integration is looked at this many times per orbit. */
const LOOKS_PER_ORBIT = 12;

const HOLE: Omit<BodyMeta, 'id' | 'name'> = { kind: 'blackhole', color: null, disk: null, temperature: null, polytrope: null, type: null, piloted: false, ghost: false };

/** The two holes alone, centre of mass at rest at the origin, in the arrays the forces read. */
function pairWorld(b: SkipBinary, pos: Vec3, vel: Vec3): World {
  const total = b.m1 + b.m2;
  const f1 = b.m2 / total;
  const f2 = -b.m1 / total;
  const world: World = {
    t: 0,
    count: 2,
    capacity: 2,
    pos: Float64Array.of(f1 * pos[0], f1 * pos[1], f1 * pos[2], f2 * pos[0], f2 * pos[1], f2 * pos[2]),
    vel: Float64Array.of(f1 * vel[0], f1 * vel[1], f1 * vel[2], f2 * vel[0], f2 * vel[1], f2 * vel[2]),
    mass: Float64Array.of(b.m1, b.m2),
    chi: Float64Array.of(...(b.chi1 ?? ZERO3), ...(b.chi2 ?? ZERO3)),
    radius: new Float64Array(2),
    tau: new Float64Array(2),
    meta: [
      { ...HOLE, id: 'skip-1', name: 'skip-1' },
      { ...HOLE, id: 'skip-2', name: 'skip-2' },
    ],
    rng: createRng(1),
    indexOf: (id: string): number => world.meta.findIndex((m) => m.id === id),
    addBody: (): number => -1,
    removeBody: (): void => {},
    emit: (): void => {},
  };
  return world;
}

/** Separation from which a circular pair has `orbits` orbits left before reaching `rEnd`, by Peters' decay da/dt = -beta / a^3 and Kepler's frequency: the orbit count is the integral of Omega / (2 pi) dt. */
function petersSeparation(orbits: number, rEnd: number, m1: number, m2: number): number {
  return Math.pow(Math.pow(rEnd, 2.5) + (5 * Math.PI * petersBeta(m1, m2) * orbits) / Math.sqrt(m1 + m2), 0.4);
}

/** Scene vectors from components in the orbital plane, the plane turned by `turn` about its axis. */
function place(x: number, y: number, turn: number, ex: Vec3, ey: Vec3): Vec3 {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const px = c * x - s * y;
  const py = s * x + c * y;
  return [px * ex[0] + py * ey[0], px * ex[1] + py * ey[1], px * ex[2] + py * ey[2]];
}

/**
 * The state of a circular pair `orbits` orbits before the merger model would take it over.
 * Integrating forward from the returned state with the simulation's standard forces reaches
 * hand-over after that many orbits, to within the twelfth of an orbit at which the run is
 * looked at.
 */
export function skipTo(binary: SkipBinary, orbits: number): SkipState {
  const { m1, m2 } = binary;
  const [ex, ey] = basisFromAxis(binary.axis ?? [0, 0, 1]);
  const phase = binary.phase ?? 0;
  if (!(m1 > 0) || !(m2 > 0) || !Number.isFinite(m1 + m2)) return { pos: [0, 0, 0], vel: [0, 0, 0], separation: 0, orbits: 0, timeToHandOver: 0, exact: false };
  const total = m1 + m2;
  const nu = (m1 * m2) / (total * total);
  const wanted = Number.isFinite(orbits) ? Math.max(orbits, 0) : 0;
  /** Where the test of handover.ts fires on a circular orbit: sqrt(M / r) = HANDOVER_SPEED. */
  const rEnd = total / (HANDOVER_SPEED * HANDOVER_SPEED);

  const estimate = (): SkipState => {
    const r = petersSeparation(wanted, rEnd, m1, m2);
    const beta = petersBeta(m1, m2);
    return {
      pos: place(r, 0, phase, ex, ey),
      vel: place(petersDaDt(r, 0, m1, m2), Math.sqrt(total / r), phase, ex, ey),
      separation: r,
      orbits: wanted,
      timeToHandOver: (r ** 4 - rEnd ** 4) / (4 * beta),
      exact: false,
    };
  };
  if (wanted > SKIP_ORBITS_MAX || lawWeights(m1, 'blackhole', m2, 'blackhole', rEnd).pn < 1) return estimate();

  // Start with orbits to spare: the simulated pair comes in faster than Peters' count.
  let spare = 1.3 * wanted + 3;
  for (let attempt = 0; attempt < 4; attempt++, spare *= 2) {
    const rStart = petersSeparation(spare, rEnd, m1, m2);
    // The circular orbit of the 1PN force as the dynamics apply it (Blanchet's equation 358a in
    // src/physics/nbody/pn.ts with no radial velocity): Omega^2 r^3 / m = 1 + (1 + 3 nu) Omega^2 r^2
    // - (4 + 2 nu) m / r, solved for Omega^2. Peters' rate gives the slow drift inwards.
    const omega2 = (1 - ((4 + 2 * nu) * total) / rStart) / (rStart ** 3 / total - (1 + 3 * nu) * rStart * rStart);
    const omegaStart = Math.sqrt(omega2 > 0 ? omega2 : total / rStart ** 3);
    const world = pairWorld(binary, [rStart, 0, 0], [petersDaDt(rStart, 0, m1, m2), rStart * omegaStart, 0]);
    const integrator = createIntegrator(world, standardForces());
    const record: number[] = [];
    let angle = 0;
    let last = 0;
    let reached = false;
    const looksMax = Math.ceil(LOOKS_PER_ORBIT * (3 * spare + 50));
    for (let look = 0; look <= looksMax; look++) {
      const x = world.pos[0]! - world.pos[3]!;
      const y = world.pos[1]! - world.pos[4]!;
      const vx = world.vel[0]! - world.vel[3]!;
      const vy = world.vel[1]! - world.vel[4]!;
      const here = Math.atan2(y, x);
      let turned = here - last;
      if (turned < -Math.PI) turned += 2 * Math.PI;
      if (turned > Math.PI) turned -= 2 * Math.PI;
      angle += turned;
      last = here;
      record.push(world.t, angle, x, y, vx, vy);
      if (shouldHandOver({ m1, m2, chi1: binary.chi1, chi2: binary.chi2, pos: [x, y, 0], vel: [vx, vy, 0] })) {
        reached = true;
        break;
      }
      const r2 = x * x + y * y;
      const rate = Math.abs(x * vy - y * vx) / r2;
      // A pair that has stopped turning will not arrive: give up rather than wait.
      if (!(rate > 1e-3 * omegaStart) || integrator.stalled) break;
      integrator.step(world.t + (2 * Math.PI) / (rate * LOOKS_PER_ORBIT));
    }
    if (!reached) return estimate();
    const end = record.length - 6;
    const goal = record[end + 1]! - 2 * Math.PI * wanted;
    if (record[1]! > goal) continue;
    // The look nearest to N orbits before the end.
    let best = 0;
    for (let i = 0; i <= end; i += 6) if (Math.abs(record[i + 1]! - goal) < Math.abs(record[best + 1]! - goal)) best = i;
    const x = record[best + 2]!;
    const y = record[best + 3]!;
    const turn = phase - Math.atan2(y, x);
    return {
      pos: place(x, y, turn, ex, ey),
      vel: place(record[best + 4]!, record[best + 5]!, turn, ex, ey),
      separation: Math.hypot(x, y),
      orbits: (record[end + 1]! - record[best + 1]!) / (2 * Math.PI),
      timeToHandOver: record[end]! - record[best]!,
      exact: true,
    };
  }
  return estimate();
}

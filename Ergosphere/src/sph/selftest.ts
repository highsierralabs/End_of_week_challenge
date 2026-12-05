// The GPU self-test of the fluid's passes (architecture.md section 10; plan T22's first Check):
// a star of a few thousand particles, with a velocity field that makes every term do something,
// is evaluated once by the shaders and once by the Float64 reference (src/physics/tidal/sph.ts,
// plan T21), and the two are compared particle by particle. A second case adds a spinning hole
// and a planet and compares the pull of the heavy bodies with `sphExternalAccel`.
//
// The one thing to know before changing anything: the reference is given the very numbers the
// shaders used, read back from the textures (positions, smoothing lengths, velocities,
// energies, all already Float32), and is told not to iterate the smoothing lengths, so any
// difference is the shader's arithmetic and summation order and nothing else. The reference
// works with G = 1; the textures do not, so the reference is given every mass multiplied by the
// textures. G, which gives the same accelerations and a density and a potential that are G
// times the textures'. The tolerances are for sums of a few thousand Float32 terms; they were
// set from what was measured (plans/T22-gpu-fluid.md) and are not Float64 tolerances.
import { type Body } from '../contracts/scene';
import { R_SUN_M, SIM_LENGTH_M } from '../contracts/units';
import { type Gfx } from '../gfx/index';
import { createSphState, sampleStar, smoothingLengthStep, sphAccelerations, sphTimeStep, type ParticleSet } from '../physics/tidal/index';
import { sphExternalAccel } from './external';
import { createFluid, type FluidDump } from './fluid';
import { snapshotOf } from './snapshot';

export interface FluidSelfTestRow {
  /** What was compared. */
  readonly name: string;
  /** The largest error, in units of the scale named in `runFluidSelfTest`. */
  readonly worst: number;
  readonly tolerance: number;
  readonly pass: boolean;
}

export interface FluidSelfTestReport {
  readonly pass: boolean;
  readonly particles: number;
  readonly rows: readonly FluidSelfTestRow[];
}

/** The largest error each comparison may show: see the file comment. */
export const FLUID_SELF_TEST_TOLERANCE = {
  density: 2e-5,
  omega: 5e-5,
  zeta: 2e-4,
  divergence: 2e-4,
  balsara: 2e-3,
  acceleration: 2e-4,
  heating: 5e-4,
  smoothing: 5e-5,
  step: 1e-3,
  potential: 1e-5,
  external: 2e-5,
} as const;

const SUN_RADIUS = R_SUN_M / SIM_LENGTH_M;

/** A star's particles with a contracting, turning and sheared velocity field (the body's own units). */
function stirred(count: number): ParticleSet {
  const set = sampleStar(1.5, count, 11);
  const vel = new Float64Array(3 * set.count);
  for (let i = 0; i < set.count; i++) {
    const x = set.pos[3 * i]!;
    const y = set.pos[3 * i + 1]!;
    const z = set.pos[3 * i + 2]!;
    vel[3 * i] = -0.25 * x - 0.4 * y + 0.2 * z * z;
    vel[3 * i + 1] = -0.25 * y + 0.4 * x + 0.15 * Math.sin(4 * x);
    vel[3 * i + 2] = -0.1 * z + 0.2 * x * y;
  }
  return { ...set, vel };
}

interface Compared {
  readonly rows: FluidSelfTestRow[];
  readonly state: ReturnType<typeof createSphState>;
}

/** Run the reference on what the shaders used and compare everything the passes wrote. */
function compare(dump: FluidDump, count: number, particleMass: number, g: number, radius: number, label: string, shockHeating = 1): Compared {
  const pos = new Float64Array(3 * count);
  const vel = new Float64Array(3 * count);
  const mass = new Float64Array(count).fill(particleMass * g);
  const u = new Float64Array(count);
  const h = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      pos[3 * i + c] = dump.used[4 * i + c]!;
      vel[3 * i + c] = dump.vel[4 * i + c]!;
    }
    h[i] = dump.used[4 * i + 3]!;
    u[i] = dump.vel[4 * i + 3]!;
  }
  const state = createSphState({ count, pos, vel, mass, u, h });
  sphAccelerations(state, { hIterations: 0, shockHeating });
  const surfaceGravity = (g * count * particleMass) / (radius * radius);
  const speed = Math.sqrt((g * count * particleMass) / radius);
  let maxZeta = 0;
  let maxDiv = 0;
  for (let i = 0; i < count; i++) {
    maxZeta = Math.max(maxZeta, Math.abs(state.zeta[i]!));
    maxDiv = Math.max(maxDiv, Math.abs(state.divv[i]!));
  }
  const worst = { density: 0, omega: 0, zeta: 0, divergence: 0, balsara: 0, acceleration: 0, heating: 0, smoothing: 0 };
  const err = (got: number, want: number, scale: number): number => (Number.isFinite(got) ? Math.abs(got - want) / scale : Infinity);
  let potential = 0;
  let stepMin = Infinity;
  for (let i = 0; i < count; i++) {
    const rho = state.rho[i]!;
    worst.density = Math.max(worst.density, err(dump.state[4 * i]! * g, rho, rho));
    worst.omega = Math.max(worst.omega, err(dump.dens[4 * i]!, state.omega[i]!, 1));
    // zeta is a ratio of a mass sum to a density, so it is the same in both sets of units.
    worst.zeta = Math.max(worst.zeta, err(dump.dens[4 * i + 1]!, state.zeta[i]!, maxZeta));
    worst.divergence = Math.max(worst.divergence, err(dump.dens[4 * i + 3]!, state.divv[i]!, maxDiv));
    // The Balsara factor is a ratio of two small numbers where the flow is smooth: compare it only where it is defined by more than rounding.
    if (Math.abs(state.divv[i]!) + state.curlv[i]! > 1e-3 * maxDiv) worst.balsara = Math.max(worst.balsara, err(dump.coef[4 * i + 3]!, state.balsara[i]!, 1));
    for (let c = 0; c < 3; c++) worst.acceleration = Math.max(worst.acceleration, err(dump.acc[4 * i + c]!, state.acc[3 * i + c]!, surfaceGravity));
    worst.heating = Math.max(worst.heating, err(dump.acc[4 * i + 3]!, state.dudt[i]!, surfaceGravity * speed));
    // Omega = 1 - (dh/drho) sum m dW/dh with dh/drho = -h / (3 rho): the sum the Newton step needs.
    const dWdh = (-(1 - state.omega[i]!) * 3 * rho) / h[i]!;
    const next = smoothingLengthStep(h[i]!, mass[i]!, rho, dWdh);
    worst.smoothing = Math.max(worst.smoothing, err(dump.dens[4 * i + 2]!, next, next));
    potential += 0.5 * particleMass * dump.aux[4 * i + 1]!;
    stepMin = Math.min(stepMin, dump.aux[4 * i]!);
  }
  const t = FLUID_SELF_TEST_TOLERANCE;
  const row = (name: string, value: number, tolerance: number): FluidSelfTestRow => ({ name: `${label}: ${name}`, worst: value, tolerance, pass: value <= tolerance });
  const rows = [
    row('density, over the density', worst.density, t.density),
    row('grad-h factor Omega', worst.omega, t.omega),
    row('softening factor zeta, over its largest value', worst.zeta, t.zeta),
    row('div v, over its largest value', worst.divergence, t.divergence),
    row('Balsara factor', worst.balsara, t.balsara),
    row('du/dt, over surface gravity times the star\'s speed', worst.heating, t.heating),
    row('corrected smoothing length, over itself', worst.smoothing, t.smoothing),
    row('potential energy, over itself', err(potential * g, state.potentialEnergy, Math.abs(state.potentialEnergy)), t.potential),
  ];
  return { rows: [...rows, row('acceleration, over surface gravity', worst.acceleration, t.acceleration), row('stable step, over itself', err(stepMin, sphTimeStep(state).dt, sphTimeStep(state).dt), t.step)], state };
}

/**
 * Compare the fluid's shaders with the Float64 reference on this GPU. Makes its own fluid of
 * `count` particles and disposes of it. Rejects where 32-bit float targets are missing.
 */
export async function runFluidSelfTest(gfx: Gfx, count = 2048): Promise<FluidSelfTestReport> {
  const rows: FluidSelfTestRow[] = [];
  const set = stirred(count);

  // Case 1: the star alone. Every fluid term, nothing else.
  {
    const fluid = createFluid(gfx, { fluidParticles: count }, { condenseCores: false });
    if (!fluid.available) throw new Error(fluid.unavailableReason ?? 'The fluid is not available.');
    const empty = snapshotOf(0, []);
    fluid.resolve({ id: 'star', anchorId: 'none', polytrope: 1.5, mass: 1, radius: SUN_RADIUS, pos: [0, 0, 0], vel: [0, 0, 0], temperature: null, count }, set);
    fluid.substepExact(empty, 0);
    const dump = await fluid.debugRead();
    const pool = fluid.pools()[0];
    const scale = fluid.scale;
    if (!dump || !pool || !scale) throw new Error('The fluid self-test could not read its particles back.');
    rows.push(...compare(dump, pool.count, pool.particleMass / scale.massUnit, scale.G, 1, 'star alone').rows);
    fluid.dispose();
  }

  // Case 2: the same star two and a half tidal radii from a spinning hole, with a planet close by.
  {
    const fluid = createFluid(gfx, { fluidParticles: count }, { condenseCores: false });
    const holeMass = 1e6;
    const tidal = SUN_RADIUS * Math.cbrt(holeMass);
    const starPos: [number, number, number] = [2.5 * tidal, 0.3 * tidal, -0.2 * tidal];
    const speed = Math.sqrt((2 * holeMass) / Math.hypot(...starPos));
    const starVel: [number, number, number] = [-0.6 * speed, 0.75 * speed, 0.2 * speed];
    const bodies: Body[] = [
      { kind: 'blackhole', id: 'hole', name: 'Hole', mass: holeMass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0.3, -0.4, 0.75], disk: null },
      { kind: 'planet', id: 'planet', name: 'Planet', mass: 1e-3, radius: 0.1 * SUN_RADIUS, pos: [starPos[0] + 3 * SUN_RADIUS, starPos[1] - 2 * SUN_RADIUS, starPos[2] + SUN_RADIUS], vel: starVel },
    ];
    const snapshot = snapshotOf(0, bodies);
    fluid.resolve({ id: 'star', anchorId: 'hole', polytrope: 1.5, mass: 1, radius: SUN_RADIUS, pos: starPos, vel: starVel, temperature: null, count }, set);
    fluid.substepExact(snapshot, 0);
    const dump = await fluid.debugRead();
    const pool = fluid.pools()[0];
    const scale = fluid.scale;
    if (!dump || !pool || !scale) throw new Error('The fluid self-test could not read its particles back.');
    const { state } = compare(dump, pool.count, pool.particleMass / scale.massUnit, scale.G, 1, 'near a hole');
    const { field, geodesic } = fluid.debugField;
    let worst = 0;
    let stepMin = Infinity;
    let wantStep = sphTimeStep(state).dt;
    for (let i = 0; i < pool.count; i++) {
      const x: [number, number, number] = [dump.used[4 * i]!, dump.used[4 * i + 1]!, dump.used[4 * i + 2]!];
      const v: [number, number, number] = [dump.vel[4 * i]!, dump.vel[4 * i + 1]!, dump.vel[4 * i + 2]!];
      const ext = sphExternalAccel(x, v, field, geodesic[pool.slot] ?? 0);
      wantStep = Math.min(wantStep, ext.dtOrbit);
      let size = 0;
      let diff = 0;
      for (let c = 0; c < 3; c++) {
        const want = state.acc[3 * i + c]! + ext.acc[c]!;
        size += want * want;
        const d = dump.acc[4 * i + c]! - want;
        diff += Number.isFinite(d) ? d * d : Infinity;
      }
      worst = Math.max(worst, Math.sqrt(diff / size));
      stepMin = Math.min(stepMin, dump.aux[4 * i]!);
    }
    const t = FLUID_SELF_TEST_TOLERANCE;
    rows.push({ name: 'near a hole: acceleration with the hole (on its geodesics) and a planet, over itself', worst, tolerance: t.external, pass: worst <= t.external });
    const stepError = Math.abs(stepMin - wantStep) / wantStep;
    rows.push({ name: 'near a hole: stable step, over itself', worst: stepError, tolerance: t.step, pass: stepError <= t.step });
    rows.push({ name: 'near a hole: the pool moves on the hole\'s geodesics (1 means yes)', worst: (geodesic[pool.slot] ?? 0) & 1 ? 0 : 1, tolerance: 0, pass: ((geodesic[pool.slot] ?? 0) & 1) === 1 });
    fluid.dispose();
  }

  // Case 3 (Rev 2): the star alone with the shock heating radiated (efficient cooling): the
  // viscosity still acts on the motion, its heat is dropped, in the shader as in the reference.
  {
    const fluid = createFluid(gfx, { fluidParticles: count }, { condenseCores: false, shockHeating: 0 });
    const empty = snapshotOf(0, []);
    fluid.resolve({ id: 'star', anchorId: 'none', polytrope: 1.5, mass: 1, radius: SUN_RADIUS, pos: [0, 0, 0], vel: [0, 0, 0], temperature: null, count }, set);
    fluid.substepExact(empty, 0);
    const dump = await fluid.debugRead();
    const pool = fluid.pools()[0];
    const scale = fluid.scale;
    if (!dump || !pool || !scale) throw new Error('The fluid self-test could not read its particles back.');
    const keep = new Set(['du/dt, over surface gravity times the star\'s speed', 'acceleration, over surface gravity']);
    rows.push(...compare(dump, pool.count, pool.particleMass / scale.massUnit, scale.G, 1, 'shock heat radiated', 0).rows.filter((r) => [...keep].some((k) => r.name.endsWith(k))));
    fluid.dispose();
  }

  return { pass: rows.every((r) => r.pass), particles: count, rows };
}

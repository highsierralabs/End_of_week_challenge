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
import { BLOCK_LIMIT, blockSplitLog2, blockStep, blockWakeEnd } from './blocks';
import { BLOCK_SELF_TEST } from './blocks.glsl';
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
  /** Rev 4: a block tick with everyone kicked against a global substep (sums in another order). */
  block: 2e-5,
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

  // Case 4 (Rev 4): one tick of the per-particle steps with every particle kicked (the first tick
  // of a block) against one global substep of the same length: the active list, the split sums,
  // the gathers and the kick must give the global passes' answer, to the rounding of summing in
  // another order.
  {
    const empty = snapshotOf(0, []);
    const spec = { id: 'star', anchorId: 'none', polytrope: 1.5 as const, mass: 1, radius: SUN_RADIUS, pos: [0, 0, 0] as [number, number, number], vel: [0, 0, 0] as [number, number, number], temperature: null, count };
    const global = createFluid(gfx, { fluidParticles: count }, { condenseCores: false, blockSteps: false });
    const blocks = createFluid(gfx, { fluidParticles: count }, { condenseCores: false, blockSteps: true });
    global.resolve(spec, set);
    blocks.resolve(spec, set);
    global.substepExact(empty, 0);
    blocks.substepExact(empty, 0);
    const before = await global.debugRead();
    const scale = global.scale;
    if (!before || !scale) throw new Error('The fluid self-test could not read its particles back.');
    let stable = Infinity;
    for (let i = 0; i < count; i++) if (before.pos[4 * i + 3]! > 0) stable = Math.min(stable, before.aux[4 * i]!);
    // A power of two in texture time, as every block step is.
    const tick = 2 ** Math.floor(Math.log2(0.5 * stable)) * scale.unit;
    global.substepExact(empty, tick);
    const done = blocks.blockTickExact(empty, tick);
    const a = await global.debugRead();
    const b = await blocks.debugRead();
    if (!a || !b || !done) throw new Error('The fluid self-test could not run a block tick.');
    // The star's speed sqrt(G M / R) in c, with R the unit of texture length.
    const speed = Math.sqrt(count * (global.pools()[0]?.particleMass ?? 0) / scale.unit);
    let worstPos = 0;
    let worstVel = 0;
    let worstEnergy = 0;
    let uMax = 0;
    for (let i = 0; i < count; i++) uMax = Math.max(uMax, Math.abs(a.vel[4 * i + 3]!));
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < 3; c++) {
        worstPos = Math.max(worstPos, Math.abs(b.pos[4 * i + c]! - a.pos[4 * i + c]!));
        worstVel = Math.max(worstVel, Math.abs(b.vel[4 * i + c]! - a.vel[4 * i + c]!) / speed);
      }
      worstEnergy = Math.max(worstEnergy, Math.abs(b.vel[4 * i + 3]! - a.vel[4 * i + 3]!) / uMax);
    }
    const t = FLUID_SELF_TEST_TOLERANCE;
    rows.push({ name: 'block tick against a global substep: position, over the star\'s radius', worst: worstPos, tolerance: t.block, pass: worstPos <= t.block });
    rows.push({ name: 'block tick against a global substep: velocity, over the star\'s speed', worst: worstVel, tolerance: t.block, pass: worstVel <= t.block });
    rows.push({ name: 'block tick against a global substep: internal energy, over its largest', worst: worstEnergy, tolerance: t.block, pass: worstEnergy <= t.block });
    global.dispose();
    blocks.dispose();
  }

  // Case 5 (Rev 4): the GLSL twins of blockStep, blockWakeEnd and blockSplitLog2 against blocks.ts, exactly.
  {
    const cases: number[][] = [];
    for (const dtCrit of [1e-6, 0.3, 0.9, 1.7, 40]) {
      for (const previous of [0.125, 1, 8]) {
        for (const at of [0, 0.25, 3, 6.5]) {
          for (const limit of [0.5, 1e30]) cases.push([dtCrit, previous, at, 1 / 64, 16, limit, 0, 8, 0.25, [16384, 9000, 2000, 1, 0][cases.length % 5]!]);
        }
      }
    }
    const inputs = new Float32Array(12 * cases.length);
    cases.forEach((c, k) => inputs.set([c[0]!, c[1]!, c[2]!, c[3]!, c[4]!, c[5]!, c[6]!, c[7]!, c[8]!, c[9]!, 0, 0], 12 * k));
    const out = await gfx.runSelfTest('sph block steps', BLOCK_SELF_TEST, inputs, { texelsIn: 3 });
    let wrong = 0;
    cases.forEach((c, k) => {
      const f = Math.fround;
      const step = blockStep(f(c[0]!), f(c[1]!), f(c[2]!), f(c[3]!), f(c[4]!), f(c[5]!));
      const wake = blockWakeEnd(f(c[6]!), f(c[7]!), f(c[2]!), f(c[8]!));
      const split = blockSplitLog2(c[9]!, 16384);
      if (out[4 * k] !== step || out[4 * k + 1] !== wake || out[4 * k + 2] !== split) wrong++;
    });
    rows.push({ name: 'block steps: blockStep, blockWakeEnd and blockSplitLog2 against blocks.ts (cases that differ)', worst: wrong, tolerance: 0, pass: wrong === 0 });
  }

  // Case 6 (Rev 5, review finding 5): the steps chosen when neighbours are kicked together. Every
  // particle is brought to a step of 4 ticks ending at tick 8; there even texels take a stable step
  // of 1 tick and odd ones 8 (the step pass's check-only override). Before Rev 5 neighbours kept 1
  // and 8; now no two neighbours (inside either's kernel, 2 max(h_a, h_b)) kicked at tick 8 may
  // differ by more than BLOCK_LIMIT, as blocks.ts's blockSelect does on the CPU.
  {
    const empty = snapshotOf(0, []);
    const fluid = createFluid(gfx, { fluidParticles: count }, { condenseCores: false, blockSteps: true });
    fluid.resolve({ id: 'star', anchorId: 'none', polytrope: 1.5, mass: 1, radius: SUN_RADIUS, pos: [0, 0, 0], vel: [0, 0, 0], temperature: null, count }, set);
    fluid.substepExact(empty, 0);
    const scale = fluid.scale;
    const first = await fluid.debugRead();
    if (!scale || !first) throw new Error('The fluid self-test could not read its particles back.');
    let stable = Infinity;
    for (let i = 0; i < count; i++) if (first.pos[4 * i + 3]! > 0) stable = Math.min(stable, first.aux[4 * i]!);
    const tick = 2 ** Math.floor(Math.log2(0.25 * stable)) * scale.unit;
    const got = await fluid.blockScriptExact(empty, tick, (k) => (k < 7 ? [4 * tick, 4 * tick, false] : k === 7 ? [tick, 8 * tick, false] : null));
    const dump = await fluid.debugRead();
    if (!got || !dump) throw new Error('The fluid self-test could not run its block ticks.');
    let worst = 0;
    let pairs = 0;
    const at = 8 * tick;
    const kicked: number[] = [];
    for (let i = 0; i < count; i++) if (dump.pos[4 * i + 3]! > 0 && Math.abs(got.start[i]! - at) <= 1e-6 * at) kicked.push(i);
    for (const i of kicked) {
      for (const j of kicked) {
        if (j <= i) continue;
        const dx = dump.pos[4 * i]! - dump.pos[4 * j]!;
        const dy = dump.pos[4 * i + 1]! - dump.pos[4 * j + 1]!;
        const dz = dump.pos[4 * i + 2]! - dump.pos[4 * j + 2]!;
        const reach = 2 * Math.max(dump.pos[4 * i + 3]!, dump.pos[4 * j + 3]!);
        if (dx * dx + dy * dy + dz * dz >= reach * reach) continue;
        pairs++;
        worst = Math.max(worst, Math.max(got.step[i]!, got.step[j]!) / Math.min(got.step[i]!, got.step[j]!));
      }
    }
    const ok = kicked.length === count && pairs > 0 && worst <= BLOCK_LIMIT * (1 + 1e-6);
    rows.push({ name: `block steps: neighbours kicked together, largest ratio of their next steps (${pairs} pairs, limit ${BLOCK_LIMIT})`, worst, tolerance: BLOCK_LIMIT, pass: ok });
    fluid.dispose();
  }

  return { pass: rows.every((r) => r.pass), particles: count, rows };
}

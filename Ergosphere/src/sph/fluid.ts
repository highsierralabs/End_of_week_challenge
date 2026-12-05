// The GPU fluid (plan T22, architecture.md section 5.7): stars and clouds as self-gravitating
// gas particles in float textures, stepped by fragment shaders under the gravity of the scene's
// heavy bodies. `createFluid` owns the textures, the passes and the bookkeeping; the worker
// never sees a particle.
//
// The one thing to know before changing anything: everything the CPU knows about the gas comes
// from an asynchronous readback that is a few substeps old when it lands, and a readback that
// was started before the pools last changed (a star resolved, a pool retired, the context
// restored) describes texels that have since been given to something else. Every readback
// therefore carries the `epoch` it was started in and is dropped when the epoch has moved on.
// The time step in use is always the last one read back, times a safety factor: never one from
// the future. The particle textures hold lengths relative to `anchor` in units of `scale.unit`
// (layout.ts); the anchor is subtracted in Float64 before anything becomes Float32.
import { type Vec3 } from '../contracts/math';
import { MAX_HOLES, lawWeights } from '../contracts/physics';
import { type TierBudget } from '../contracts/render';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type SimSnapshot } from '../contracts/sim';
import { type FluidTextures, type SphPoolSpec } from '../contracts/sph';
import { FULLSCREEN_VERT, type DataTexture, type DoubleTarget, type Geometry, type Gfx, type Program, type Target, type UniformValue } from '../gfx/index';
import { holeFrame } from '../physics/kerr/index';
import { KERR_CHUNK, KERR_UNIFORMS } from '../physics/kerr/kerr.glsl';
import { SPH_ALPHA, SPH_BETA, fallbackFromParticles, tidalRadius, type FallbackCurve, type FallbackOptions, type ParticleSet } from '../physics/tidal/index';
import { SPH_KERNEL_CHUNK } from '../physics/tidal/sph.glsl';
import { type TdePoolReport } from '../sim/systems/tde/protocol';
import { createBandPass, drawBands, tilesOf as bandsFor, type BandPass } from './bands';
import { type FluidBody, type FluidField, type FluidHole } from './external';
import { allocateRange, fluidLayout, fluidScale, packPool, type FluidLayout, type FluidScale, type PoolRange } from './layout';
import { createRemovalMask, type MaskUse } from './mask';
import { createSlotTable } from './slots';
import {
  SPH_DEAD_BODY_BASE, SPH_DEBUG_FRAG, SPH_DEBUG_VERT, SPH_DENSITY_FRAG, SPH_DRIFT_FRAG, SPH_FORCE_FRAG, SPH_MAX_BODIES, SPH_MAX_POOLS, SPH_SEED_FRAG,
} from './passes.glsl';
import { createPoolSums, createReduceScratch, massRadius, reducePools, type PoolSums, type ReduceInput, type ReducePool } from './reduce';

/** The step actually taken is this fraction of the largest stable one last read back. */
export const DT_SAFETY = 0.8;
/** A step may be at most this many times the one before it. */
const DT_GROWTH = 1.25;
/** Newton corrections of the smoothing lengths when a pool is seeded, before the first forces. */
export const SETTLE_ITERATIONS = 8;
/** Frames between readbacks while the gas is being stepped. */
const READBACK_FRAMES = 3;
/** No more substeps than this in one frame, whatever the budget. */
const MAX_SUBSTEPS_PER_FRAME = 16;
/** No more substeps than this on one reading of the stable time step: the gas waits for a readback rather than run on a stale one. */
const MAX_STALE_SUBSTEPS = 24;
/** Points of a pool's accretion history kept; older ones are thinned by half when it is full. */
export const ACCRETION_HISTORY_MAX = 512;
/** A pool whose live mass has fallen below this fraction of its first mass is retired. */
export const RETIRE_FRACTION = 0.005;
/** A core must hold at least this fraction of the star's first mass to be turned back into a star. */
export const CORE_FRACTION = 0.02;
/** ...and be at least this many tidal radii from the hole, moving away... */
export const CONDENSE_RADII = 3;
/**
 * ...and have kept its mass to within this fraction for this many of the star's dynamical times.
 * The dense middle of a star that has been wholly pulled apart also passes the core test for a
 * while, but it melts away, and such a remnant must not be made a star again. Measured with
 * n = 1.5 by a hole of 1e6 solar masses (plans/T22-gpu-fluid.md): at beta = 1 the remnant falls
 * from 0.31 of the star at one dynamical time to 0.08 at thirty; at beta = 1.2 the stream first
 * collapses back into a clump that grows to 0.16 of the star by three dynamical times, holds
 * there for about one and a half, then melts at 4 to 5 percent a dynamical time, the same with
 * 4,096 and 16,384 particles. A window of 1.5 dynamical times took that turning point for a
 * survivor; three do not. Real survivors (beta 0.6 and 0.7) hold their mass far longer.
 */
export const CORE_SETTLED = 0.02;
export const CORE_SETTLED_TIMES = 3;
/**
 * A core that has grown by more than this fraction above the least it has been is a clump the
 * stream collapsed into after the star was pulled apart, not a star that came through, and it is
 * never made a star again. Measured (plans/T22-gpu-fluid.md): survivors at beta 0.6 and 0.7 only
 * ever lose mass (0.97 to 0.95, 0.83 to 0.72 of the star); at beta 1.2 the remnant falls to 0.11
 * at one dynamical time and regrows to 0.16, and a compact star at beta 1.5 did the same and was
 * made a star again before this rule.
 */
export const CORE_REGROWTH = 0.05;
/**
 * The steadiness test must also hold over at least this many readbacks, so that it does not
 * depend on how far apart in simulation time two readbacks happen to fall (in the app, with the
 * gas taking steps of a dynamical time or more, two readbacks could span the whole window).
 */
export const CORE_SETTLED_READS = 4;
/**
 * A core is made a star again only within this many of the star's dynamical times after the
 * gas's closest approach. A survivor settles within about ten (measured: beta 0.6 by 4, beta 0.7
 * by about 12); the remnant of a star that was destroyed melts ever more slowly (at beta = 1 from
 * 0.03 of the star at 100 dynamical times to 0.01 at 350) and would pass a steadiness test late.
 */
export const CORE_DECIDE_TIMES = 30;
/**
 * The largest pool the all-pairs passes are given, whatever the tier asks for. Measured on the
 * development GPU (plans/T22-gpu-fluid.md): one substep of 16,384 particles costs about 5.7 ms,
 * so two fit in a 60 fps frame beside the lens pass; the cost grows as the square of the count,
 * so 32,768 would take about 23 ms for one. More needs the neighbour grid (plan T22, Rev 2).
 */
export const FLUID_ALL_PAIRS_MAX = 16384;
/** The measured cost of the two heavy passes at 16,384 particles on the development GPU (ms), the first guess before anything is timed. */
const GUESS_DENSITY_MS = 2.3;
const GUESS_FORCE_MS = 3.1;

export interface FluidOptions {
  /** Artificial viscosity strengths. Defaults: the reference's (1 and 2). */
  readonly alpha?: number;
  readonly beta?: number;
  /** A clock in milliseconds, for calibrating the cost of a substep where the GPU has no timer queries. Default `performance.now`. */
  readonly now?: () => number;
  /** False keeps cores as gas for ever (the dev page's lone star). Default true. */
  readonly condenseCores?: boolean;
  /**
   * The share of the artificial viscosity's (shock) heating the gas keeps, 0 to 1: 1 adiabatic,
   * 0 the efficient-cooling limit (T21's `shockHeating`). Default 1; `setShockHeating` changes it.
   */
  readonly shockHeating?: number;
}

/** What `resolve` answers. */
export interface ResolveResult {
  readonly accepted: boolean;
  /** Particles the body will get; fewer than asked for when the pool is nearly full. */
  readonly count: number;
  /** In a visitor's words, when the body was refused or given fewer particles. */
  readonly notice: string | null;
}

export interface StepResult {
  /** Simulation time the gas moved forward by in this call. */
  readonly advanced: number;
  /** True while any gas exists: the app then advances the worker to `time` and no further. */
  readonly active: boolean;
  /** Whole substeps finished in this call. */
  readonly substeps: number;
}

/** One pool as the interface and the gas renderer may know it. Masses in sim units. */
export interface PoolView {
  /** The pool's id: the body's id, or that id followed by "~gas" for what was left when its core became a star again. */
  readonly id: string;
  readonly bodyId: string;
  /** The pool index the particles carry in the state texture. */
  readonly slot: number;
  readonly first: number;
  readonly count: number;
  readonly particleMass: number;
  readonly initialMass: number;
  /** Live gas, and its split by orbital energy about `holeId`. */
  readonly mass: number;
  readonly bound: number;
  readonly unbound: number;
  /** Gas that passes the test for being bound to itself, still in the pool, and whether that mass has held steady long enough to be called a surviving star. */
  readonly coreMass: number;
  readonly coreSettled: boolean;
  /** Totals since the pool was made: rest mass swallowed by holes, by other bodies, gone beyond the far radius, lost to non-finite numbers, and taken out as a star. */
  readonly accreted: number;
  readonly absorbed: number;
  readonly escaped: number;
  readonly lost: number;
  readonly condensed: number;
  readonly holeId: string | null;
  readonly holeMass: number;
  /** Tidal radius about that hole, sim lengths; 0 with no hole. */
  readonly tidalRadius: number;
  /** Centre of mass in the scene and its velocity. */
  readonly com: Vec3;
  readonly comVel: Vec3;
  /** Energies of the gas in sim mass units times c^2: motion about the centre of mass, heat, self-gravity. */
  readonly kinetic: number;
  readonly thermal: number;
  readonly potential: number;
  /** Linear momentum (sim mass times c) and angular momentum about the hole (sim units), of all the gas and of the bound gas outside the core. */
  readonly momentum: Vec3;
  readonly angMom: Vec3;
  readonly angMomBound: Vec3;
  /** Simulation time these numbers were read at. */
  readonly t: number;
  /**
   * The closest the gas's centre of mass has come to `holeId` (sim lengths) and the simulation
   * time it did, as measured at the readbacks; Infinity and NaN before the first. Reset when the
   * pool's hole changes (Rev 2: the panel took this from the heaviest hole, not the pool's).
   */
  readonly closest: number;
  readonly closestAt: number;
}

/** A pool's accretion so far: simulation times and the rest mass swallowed by holes up to each (sim units), one point per readback, thinned when long. */
export interface AccretionHistory {
  readonly holeId: string | null;
  readonly holeMass: number;
  readonly t: readonly number[];
  readonly mass: readonly number[];
}

/** The bound gas about a pool's hole, for checks: is it a ring? Sim units. */
export interface RingShape {
  /** Bound gas outside the core, and the share of it on near-circular orbits (eccentricity under 0.3). */
  readonly mass: number;
  readonly circular: number;
  /** Mass-weighted mean eccentricity of the Newtonian osculating orbits, and the median circularisation radius h^2 / M. */
  readonly eccentricity: number;
  readonly circularisationRadius: number;
  /** Median distance from the hole, and the rms height above the bound gas's mean plane over it. */
  readonly radius: number;
  readonly thickness: number;
}

export interface FluidStats {
  readonly available: boolean;
  readonly capacity: number;
  readonly pools: number;
  /** Particles alive at the last readback. */
  readonly particles: number;
  /** The time step in use, sim time; 0 before the first readback. */
  readonly dt: number;
  readonly substeps: number;
  readonly substepsLastFrame: number;
  /** Estimated GPU milliseconds of one density pass and one force pass. */
  readonly densityMs: number;
  readonly forceMs: number;
  /** Bands each heavy pass is drawn in. */
  readonly tiles: number;
  readonly readbacks: number;
  readonly droppedReadbacks: number;
  /** Rest mass lost to numbers that stopped being finite, sim units, all pools, since creation. */
  readonly lostMass: number;
  /** Context restores survived. */
  readonly restores: number;
  /** The share of shock heating kept: 1 adiabatic, 0 efficient cooling. */
  readonly shockHeating: number;
  /** Rest mass swallowed by holes, all pools, since the last scene (sim units). */
  readonly accreted: number;
  /** For checks: the shape of the largest pool's bound gas (`ring`), worked out when the statistics are read. */
  readonly ring: RingShape | null;
  /** For checks: the particle that set the last stable step: distance from its pool's hole (sim), smoothing length (sim), speed (c), specific internal energy (c^2), signal speed (c). */
  readonly stepSetBy: { readonly r: number; readonly h: number; readonly speed: number; readonly u: number; readonly vsig: number } | null;
}

/** Every texture of the fluid, read back for a check. `used` is the position and smoothing length the density and force sums were taken at. */
export interface FluidDump {
  readonly pos: Float32Array;
  readonly vel: Float32Array;
  readonly acc: Float32Array;
  readonly aux: Float32Array;
  readonly used: Float32Array;
  readonly state: Float32Array;
  readonly coef: Float32Array;
  readonly dens: Float32Array;
}

export interface Fluid {
  /** False where the GPU cannot draw into 32-bit float textures: the star then stays a point. */
  readonly available: boolean;
  /** Why not, in a visitor's words. */
  readonly unavailableReason: string | null;
  /** The particle textures while any pool is alive. Read it every frame: the textures swap. */
  readonly textures: FluidTextures | null;
  /** The units of the textures while any pool is alive. */
  readonly scale: FluidScale | null;
  /** Simulation time of the particles. */
  readonly time: number;
  /**
   * Turn a body into gas at the next `step`. `particles` is in the body's own fluid units (T21's
   * `sampleStar` or `sampleCloud`). Give a function of the particle count where you can: when
   * room is short the fluid asks for a smaller set, which a ready-made set cannot become.
   * `at` is the simulation time `spec.pos` and `spec.vel` hold at (default: the time of the
   * snapshot the next `step` is given). The worker may have run on past the moment it asked; the
   * gas then starts at that moment and the app holds the worker until the gas has caught up.
   */
  resolve(spec: SphPoolSpec, particles: ParticleSet | ((count: number) => ParticleSet), at?: number): ResolveResult;
  /**
   * Step the gas under the snapshot's heavy bodies for at most `wallBudgetMs` of GPU time, and
   * not past the simulation time `until`.
   */
  step(snapshot: SimSnapshot, wallBudgetMs: number, until?: number): StepResult;
  /** The reports made since the last call, oldest first. */
  reports(): TdePoolReport[];
  /** Bodies that could not be made into gas since the last call. */
  refusals(): { bodyId: string; reason: string }[];
  readonly stats: FluidStats;
  pools(): PoolView[];
  /** The orbital energies (c^2) and masses (sim) of a pool's live gas outside its core, as of the last readback: a copy. */
  energies(poolId: string): { energy: Float64Array; mass: Float64Array; holeMass: number } | null;
  /** The rate at which a pool's bound gas returns, by T21's `fallbackFromParticles`. */
  fallback(poolId: string, options?: FallbackOptions): FallbackCurve | null;
  /** The radius about a pool's centre of mass holding a fraction of its live particles, sim lengths (last readback). */
  radiusOf(poolId: string, fraction: number): number;
  /** What the holes have swallowed of a pool over time (a copy), or null. */
  accretion(poolId: string): AccretionHistory | null;
  /** For checks: the shape of a pool's bound gas about its hole at the last readback, or null. */
  ring(poolId: string): RingShape | null;
  /** The share of shock heating the gas keeps from the next substep on: 1 adiabatic, 0 efficient cooling. */
  setShockHeating(kept: number): void;
  /** Take a pool out now. */
  retire(poolId: string): void;
  /** Take every pool out and forget the scale: a new scene. */
  reset(): void;
  /** Start a readback now and resolve when it has been reduced (or dropped). For checks and the dev page. */
  refresh(): Promise<void>;
  /** For checks: one substep of exactly `dt` sim time (0: forces only), whatever the stable step is. */
  substepExact(snapshot: SimSnapshot, dt: number): void;
  /** For checks: drag on every particle, in units of 1 / texture time; 0 is off. Not physics. */
  setDamping(perTime: number): void;
  /** The last readback, for checks that compare the GPU with the reference. Do not keep it. */
  readonly lastReadback: ReduceInput | null;
  /** For checks: every particle texture as it is now, four floats per texel. */
  debugRead(): Promise<FluidDump | null>;
  /** For checks: the heavy bodies of the last substep as the shaders were given them, and each pool slot's geodesic bits. */
  readonly debugField: { readonly field: FluidField; readonly geodesic: readonly number[] };
  /** The dev page's look at the particles: points on the bound target. `viewX` and `viewY` are rows (direction, offset) in texture lengths. */
  drawDebug(viewX: readonly number[], viewY: readonly number[], scaleX: number, scaleY: number, pointSize: number, energyScale: number): void;
  dispose(): void;
}

interface Pool {
  id: string;
  readonly bodyId: string;
  readonly slot: number;
  readonly first: number;
  readonly count: number;
  readonly particleMass: number;
  readonly particleMassSim: number;
  readonly initialMass: number;
  readonly anchorId: string;
  readonly bodyMass: number;
  readonly bodyRadius: number;
  readonly cloud: boolean;
  readonly seq: number;
  readonly sums: PoolSums;
  /** True once a readback has described it. */
  seen: boolean;
  seenAt: number;
  com: [number, number, number];
  /** Centre of mass in the scene at the last readback. */
  comScene: Vec3;
  holeSlot: number;
  geodesicMask: number;
  holeId: string | null;
  holeMass: number;
  accreted: number;
  absorbed: number;
  escaped: number;
  lost: number;
  condensed: number;
  /** The core mass that the present one is being held against, and when it was taken. */
  coreRefMass: number;
  /** The least core mass seen since the pool was made, and whether the core has since grown well above it. */
  coreLeast: number;
  coreRegrew: boolean;
  coreRefTime: number;
  /** Readbacks since `coreRefMass` was taken; the closest the gas's centre has come to the hole (texture lengths) and when. */
  coreReads: number;
  closest: number;
  closestTime: number;
  /** The hole `closest` is about. */
  closestHole: string | null;
  /** Times and cumulative rest mass swallowed by holes, one point per readback (thinned). */
  readonly accretionT: number[];
  readonly accretionM: number[];
  coreSettled: boolean;
  isCondensed: boolean;
  /** Deltas for the next report, by body id. */
  readonly pendingHole: Map<string, { mass: number; angMom: [number, number, number] }>;
  readonly pendingBody: Map<string, { mass: number; momentum: [number, number, number] }>;
}

interface Work {
  /** Texture time of this substep; 0 is an evaluation in place. */
  dt: number;
  forces: boolean;
  /** 0: drift next; 1: density bands; 2: force bands. */
  phase: number;
  /** The bands of each heavy pass, their count fixed when the pass starts (bands.ts). */
  readonly density: BandPass;
  readonly force: BandPass;
  /** The removal marks the drift applied, for the end of the substep (mask.ts). */
  mask: MaskUse | null;
}

const newWork = (dt: number, forces: boolean): Work => ({ dt, forces, phase: 0, density: createBandPass(), force: createBandPass(), mask: null });

const UNAVAILABLE = 'This device cannot draw into 32-bit float textures, so gas cannot be simulated here: a star that would be pulled apart stays a point.';

/**
 * Make the fluid for a graphics kit. `budget.fluidParticles` is the size of the particle pool
 * (the tier's). Nothing is allocated on the GPU until the first body is resolved.
 */
export function createFluid(gfx: Gfx, budget: Pick<TierBudget, 'fluidParticles'>, options: FluidOptions = {}): Fluid {
  const layout: FluidLayout = fluidLayout(Math.min(budget.fluidParticles, FLUID_ALL_PAIRS_MAX));
  const available = gfx.caps.colorFloat32 && gfx.caps.maxDrawBuffers >= 4;
  const now = options.now ?? ((): number => performance.now());
  const alpha = options.alpha ?? SPH_ALPHA;
  const beta = options.beta ?? SPH_BETA;
  const condenseCores = options.condenseCores ?? true;
  const keptOf = (x: number | undefined): number => (x !== undefined && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 1);
  let shockHeating = keptOf(options.shockHeating);
  const texels = layout.capacity;
  const tilesOf = (ms: number): number => bandsFor(ms, layout.height);

  // GPU resources, made on first use.
  let programs: { drift: Program; density: Program; force: Program; seed: Program; debug: Program } | null = null;
  let particles: DoubleTarget | null = null;
  let predicted: Target | null = null;
  let density: DoubleTarget | null = null;
  let seedPos: DataTexture | null = null;
  let seedVel: DataTexture | null = null;
  let infoTex: DataTexture | null = null;
  let maskTex: DataTexture | null = null;
  let debugPoints: Geometry | null = null;
  const seedPosData = new Float32Array(4 * texels);
  const seedVelData = new Float32Array(4 * texels);
  const infoData = new Float32Array(4 * texels);
  const removal = createRemovalMask(texels);

  const pools: (Pool | null)[] = new Array<Pool | null>(SPH_MAX_POOLS).fill(null);
  const pending: { spec: SphPoolSpec; particles: ParticleSet; range: PoolRange; slot: number; at: number | null }[] = [];
  const outReports: TdePoolReport[] = [];
  const outRefusals: { bodyId: string; reason: string }[] = [];
  const scratch = createReduceScratch(texels);
  let scale: FluidScale | null = null;
  const anchor: [number, number, number] = [0, 0, 0];
  const anchorBefore: [number, number, number] = [0, 0, 0];
  /** True between `gather` and the end of the substep it was made for. */
  let gathered = false;
  let anchorId: string | null = null;
  let anchorSet = false;
  let time = 0;
  let epoch = 0;
  let seq = 0;
  let disposed = false;

  // Stepping.
  let work: Work | null = null;
  let settleLeft = 0;
  let needForces = false;
  /** True when the accelerations, potentials and stable steps in the textures belong to the positions there. */
  let forcesCurrent = false;
  let dtStable = 0;
  let dtLast = 0;
  let damping = 0;
  let accretedAll = 0;
  let framesSinceReadback = READBACK_FRAMES;
  let substepsSinceReadback = 0;
  /** Substeps taken since the stable step in use was read. */
  let substepsOnThisStep = 0;
  let readbackInFlight = false;
  let readbackWaiters: (() => void)[] = [];
  let lastInput: ReduceInput | null = null;
  let lastInputTime = 0;
  /** Who held each slot when lastInput was read. */
  let lastField: FluidField | null = null;
  let calibrated = false;
  let densityMs = GUESS_DENSITY_MS * (texels / 16384) ** 2;
  let forceMs = GUESS_FORCE_MS * (texels / 16384) ** 2;
  /** How many bands the pass was cut into when one band of it was last timed. */
  const timedBands = { density: 0, force: 0 };
  const counters = { substeps: 0, lastFrame: 0, readbacks: 0, dropped: 0, lostMass: 0, restores: 0, particles: 0 };

  // The heavy bodies of the substep being drawn, and the uniform arrays they are packed into.
  // A slot keeps the body that left it until a later readback is counted (slots.ts).
  const holeTable = createSlotTable<FluidHole>(MAX_HOLES);
  const bodyTable = createSlotTable<FluidBody>(SPH_MAX_BODIES);
  let field: FluidField = { holes: new Array<FluidHole | null>(MAX_HOLES).fill(null), bodies: new Array<FluidBody | null>(SPH_MAX_BODIES).fill(null) };
  const uHolePos = new Float32Array(3 * MAX_HOLES);
  const uHoleMassSpin = new Float32Array(2 * MAX_HOLES);
  const uHoleRot = new Float32Array(9 * MAX_HOLES);
  const uHoleVel = new Float32Array(3 * MAX_HOLES);
  const uBodyPos = new Float32Array(4 * SPH_MAX_BODIES);
  const uBodyMass = new Float32Array(SPH_MAX_BODIES);
  const uPoolRange = new Int32Array(2 * SPH_MAX_POOLS);
  const uPoolMass = new Float32Array(SPH_MAX_POOLS);
  const uPoolGeodesic = new Int32Array(SPH_MAX_POOLS);
  const uShift = new Float32Array(3);
  const uniforms: Record<string, UniformValue> = {};

  const livePools = (): Pool[] => pools.filter((p): p is Pool => p !== null);
  const anyPool = (): boolean => pools.some((p) => p !== null);

  function build(): void {
    if (programs) return;
    gfx.registerChunk('kerr', KERR_CHUNK);
    gfx.registerChunk('sphkernel', SPH_KERNEL_CHUNK);
    const defines = { SPH_W: layout.width, SPH_LOG2W: layout.log2Width, SPH_N: texels, SPH_MAX_POOLS, SPH_MAX_BODIES, SPH_DEAD_BODY_BASE };
    programs = {
      drift: gfx.program(FULLSCREEN_VERT, SPH_DRIFT_FRAG, { name: 'sph drift', defines }),
      density: gfx.program(FULLSCREEN_VERT, SPH_DENSITY_FRAG, { name: 'sph density', defines }),
      force: gfx.program(FULLSCREEN_VERT, SPH_FORCE_FRAG, { name: 'sph force', defines }),
      seed: gfx.program(FULLSCREEN_VERT, SPH_SEED_FRAG, { name: 'sph seed', defines }),
      debug: gfx.program(SPH_DEBUG_VERT, SPH_DEBUG_FRAG, { name: 'sph debug', defines }),
    };
    const size = { width: layout.width, height: layout.height, format: 'rgba32f' as const };
    particles = gfx.doubleTarget({ ...size, count: 4 });
    predicted = gfx.target({ ...size, count: 3 });
    density = gfx.doubleTarget({ ...size, count: 3 });
    seedPos = gfx.dataTexture({ ...size, data: seedPosData });
    seedVel = gfx.dataTexture({ ...size, data: seedVelData });
    infoTex = gfx.dataTexture({ ...size, data: infoData });
    maskTex = gfx.dataTexture({ ...size, data: removal.data });
    removal.uploaded();
    debugPoints = gfx.points({ a_index: { data: new Float32Array(texels), size: 1 } });
  }

  function packPools(): void {
    uPoolRange.fill(0);
    uPoolMass.fill(0);
    for (const p of pools) {
      if (!p) continue;
      uPoolRange[2 * p.slot] = p.first;
      uPoolRange[2 * p.slot + 1] = p.first + p.count;
      uPoolMass[p.slot] = p.particleMass;
    }
  }

  const bodyAt = (snapshot: SimSnapshot, i: number, offset: number, tau: number, out: [number, number, number]): void => {
    const k = i * BODY_STRIDE;
    const s = snapshot.state;
    for (let c = 0; c < 3; c++) out[c] = (s[k + offset + c] ?? 0) + (offset === OFF_POS ? (s[k + OFF_VEL + c] ?? 0) * tau : 0);
  };

  /**
   * The scene's heavy bodies as they will be at simulation time `tEnd`, relative to where the
   * anchor will be then (bodies move in straight lines between snapshots), packed into the
   * uniform arrays. Returns how far the anchor moved from where the textures have it.
   */
  function gather(snapshot: SimSnapshot, tEnd: number): void {
    const s = scale!;
    const tau = tEnd - snapshot.t;
    const live = livePools();
    if (!gathered) {
      anchorBefore[0] = anchor[0];
      anchorBefore[1] = anchor[1];
      anchorBefore[2] = anchor[2];
    } else {
      anchor[0] = anchorBefore[0];
      anchor[1] = anchorBefore[1];
      anchor[2] = anchorBefore[2];
    }
    gathered = true;
    const gasIds = new Set<string>();
    for (const p of live) gasIds.add(p.bodyId);
    for (const q of pending) gasIds.add(q.spec.id);
    // The anchor: the hole disrupting the largest pool, while it exists.
    let wanted: string | null = null;
    let largest = -1;
    for (const p of live) {
      if (p.count > largest) {
        largest = p.count;
        wanted = p.anchorId;
      }
    }
    let anchorIndex = wanted === null ? -1 : snapshot.meta.findIndex((m) => m.id === wanted);
    if (anchorIndex < 0 && anchorId !== null) anchorIndex = snapshot.meta.findIndex((m) => m.id === anchorId);
    const target: [number, number, number] = [anchor[0], anchor[1], anchor[2]];
    if (anchorIndex >= 0) {
      bodyAt(snapshot, anchorIndex, OFF_POS, tau, target);
      anchorId = snapshot.meta[anchorIndex]!.id;
    } else anchorId = null;
    for (let c = 0; c < 3; c++) uShift[c] = (target[c]! - anchor[c]!) / s.unit;
    anchor[0] = target[0];
    anchor[1] = target[1];
    anchor[2] = target[2];

    // Which bodies matter: holes and other masses, strongest tide at the gas first.
    const centre = live[0] ? live[0].com : ([0, 0, 0] as [number, number, number]);
    const holes: { id: string; index: number; weight: number }[] = [];
    const others: { id: string; index: number; weight: number }[] = [];
    const p3: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < snapshot.n; i++) {
      const meta = snapshot.meta[i]!;
      const mass = snapshot.state[i * BODY_STRIDE + OFF_MASS] ?? 0;
      if (meta.kind === 'probe' || meta.ghost || gasIds.has(meta.id) || !(mass > 0)) continue;
      bodyAt(snapshot, i, OFF_POS, tau, p3);
      const d = Math.hypot((p3[0] - anchor[0]) / s.unit - centre[0], (p3[1] - anchor[1]) / s.unit - centre[1], (p3[2] - anchor[2]) / s.unit - centre[2]);
      const weight = meta.id === anchorId ? Infinity : mass / Math.max(d * d * d, 1e-30);
      (meta.kind === 'blackhole' ? holes : others).push({ id: meta.id, index: i, weight });
    }
    holes.sort((a, b) => b.weight - a.weight);
    others.sort((a, b) => b.weight - a.weight);

    const v3: [number, number, number] = [0, 0, 0];
    const chi: [number, number, number] = [0, 0, 0];
    const makeHole = (id: string): FluidHole => {
      const i = holes.find((h) => h.id === id)!.index;
      bodyAt(snapshot, i, OFF_POS, tau, p3);
      bodyAt(snapshot, i, OFF_VEL, 0, v3);
      bodyAt(snapshot, i, OFF_CHI, 0, chi);
      const massSim = snapshot.state[i * BODY_STRIDE + OFF_MASS]!;
      const frame = holeFrame({ mass: massSim, chi: [chi[0], chi[1], chi[2]], pos: [0, 0, 0], vel: [0, 0, 0] });
      return {
        id,
        pos: [(p3[0] - anchor[0]) / s.unit, (p3[1] - anchor[1]) / s.unit, (p3[2] - anchor[2]) / s.unit],
        vel: [v3[0], v3[1], v3[2]],
        mass: frame.hole.mass / s.unit,
        spin: frame.hole.a / s.unit,
        rot: frame.rot,
        massSim,
      };
    };
    const makeBody = (id: string): FluidBody => {
      const i = others.find((h) => h.id === id)!.index;
      bodyAt(snapshot, i, OFF_POS, tau, p3);
      bodyAt(snapshot, i, OFF_VEL, 0, v3);
      return {
        id,
        pos: [(p3[0] - anchor[0]) / s.unit, (p3[1] - anchor[1]) / s.unit, (p3[2] - anchor[2]) / s.unit],
        vel: [v3[0], v3[1], v3[2]],
        radius: (snapshot.state[i * BODY_STRIDE + OFF_RADIUS] ?? 0) / s.unit,
        mass: snapshot.state[i * BODY_STRIDE + OFF_MASS]! / s.unit,
      };
    };
    holeTable.assign(holes.slice(0, MAX_HOLES).map((h) => h.id), makeHole);
    bodyTable.assign(others.slice(0, SPH_MAX_BODIES).map((h) => h.id), makeBody);

    // Only the bodies in their slots now pull on the gas; a slot held for a body that left is empty here.
    const fHoles: (FluidHole | null)[] = holeTable.ids.map((id, k) => (id === null ? null : holeTable.attribution()[k] ?? null));
    const fBodies: (FluidBody | null)[] = bodyTable.ids.map((id, k) => (id === null ? null : bodyTable.attribution()[k] ?? null));
    uHolePos.fill(0);
    uHoleMassSpin.fill(0);
    uHoleVel.fill(0);
    uHoleRot.fill(0);
    uBodyPos.fill(0);
    uBodyMass.fill(0);
    for (let k = 0; k < MAX_HOLES; k++) {
      uHoleRot[9 * k] = 1;
      uHoleRot[9 * k + 4] = 1;
      uHoleRot[9 * k + 8] = 1;
      const hole = fHoles[k];
      if (!hole) continue;
      uHolePos.set(hole.pos, 3 * k);
      uHoleVel.set(hole.vel, 3 * k);
      uHoleMassSpin[2 * k] = hole.mass;
      uHoleMassSpin[2 * k + 1] = hole.spin;
      uHoleRot.set(hole.rot, 9 * k);
    }
    for (let k = 0; k < SPH_MAX_BODIES; k++) {
      const body = fBodies[k];
      if (!body) continue;
      uBodyPos.set([body.pos[0], body.pos[1], body.pos[2], body.radius], 4 * k);
      uBodyMass[k] = body.mass;
    }
    field = { holes: fHoles, bodies: fBodies };

    // Which law each pool follows about each hole, and which hole its orbital energies are about.
    uPoolGeodesic.fill(0);
    for (const p of live) {
      let mask = 0;
      let slot = -1;
      let heaviest = -1;
      for (let k = 0; k < MAX_HOLES; k++) {
        const hole = fHoles[k];
        if (!hole) continue;
        if (lawWeights(p.bodyMass, p.cloud ? 'cloud' : 'star', hole.massSim, 'blackhole', hole.massSim).geodesic > 0.5) mask |= 1 << k;
        if (hole.id === p.anchorId) slot = k;
        if (heaviest < 0 || hole.massSim > fHoles[heaviest]!.massSim) heaviest = k;
      }
      p.geodesicMask = mask;
      p.holeSlot = slot >= 0 ? slot : heaviest;
      const hole = p.holeSlot >= 0 ? fHoles[p.holeSlot]! : null;
      p.holeId = hole ? hole.id : null;
      p.holeMass = hole ? hole.massSim : 0;
      uPoolGeodesic[p.slot] = mask;
    }
  }

  function farRadius(): number {
    // Far enough to keep the most loosely bound gas that still comes back within a few return
    // times: four times the apocentre of the most tightly bound debris, r_t (M / m)^(1/3).
    let far = 0;
    for (const p of pools) {
      if (!p) continue;
      const own = p.bodyRadius / scale!.unit;
      let r = 1000 * own;
      if (p.holeMass > 0) r = Math.max(r, 8 * own * Math.cbrt(p.holeMass / p.bodyMass) ** 2);
      far = Math.max(far, r);
    }
    return far > 0 ? far : 1e6;
  }

  function setCommon(): void {
    uniforms.u_poolCount = SPH_MAX_POOLS;
    uniforms.u_poolRange = uPoolRange;
    uniforms.u_poolMass = uPoolMass;
    uniforms[KERR_UNIFORMS.count] = MAX_HOLES;
    uniforms[KERR_UNIFORMS.pos] = uHolePos;
    uniforms[KERR_UNIFORMS.massSpin] = uHoleMassSpin;
    uniforms[KERR_UNIFORMS.rot] = uHoleRot;
    uniforms.u_holeVel = uHoleVel;
    uniforms.u_bodyCount = SPH_MAX_BODIES;
    uniforms.u_bodyPos = uBodyPos;
    uniforms.u_bodyMass = uBodyMass;
    const far = farRadius();
    uniforms.u_farRadius = far;
    uniforms.u_hLimits = [1e-7, 0.1 * far];
  }

  /** Drop a substep that has not finished: the particles are still where they were, so the origin must be too. */
  function abandon(): void {
    if (gathered) {
      anchor[0] = anchorBefore[0];
      anchor[1] = anchorBefore[1];
      anchor[2] = anchorBefore[2];
      gathered = false;
    }
    work = null;
  }

  function runDrift(w: Work): void {
    const p = programs!;
    const src = particles!.read;
    setCommon();
    if (removal.dirty) {
      maskTex!.update(removal.data);
      removal.uploaded();
    }
    w.mask = removal.beginDrift();
    uniforms.u_pos = src.textures[0]!;
    uniforms.u_vel = src.textures[1]!;
    uniforms.u_acc = src.textures[2]!;
    uniforms.u_aux = src.textures[3]!;
    uniforms.u_mask = maskTex!.texture;
    uniforms.u_dt = w.dt;
    uniforms.u_shift = uShift;
    uniforms.u_useMask = w.mask.apply ? 1 : 0;
    gfx.state();
    gfx.pass(p.drift, predicted!, uniforms);
  }

  function runDensity(band: number, bands: number): void {
    const p = programs!;
    uniforms.u_pos = predicted!.textures[0]!;
    uniforms.u_vstar = predicted!.textures[1]!;
    uniforms.u_info = infoTex!.texture;
    gfx.state();
    gfx.bind(density!.write);
    gfx.uniforms(p.density, uniforms);
    const timed = band === 0 && gfx.timers.gpu;
    if (timed) {
      timedBands.density = bands;
      gfx.timers.begin('sph density');
    }
    gfx.drawTiled(bands, () => gfx.drawFullscreen(), band, 1);
    if (timed) gfx.timers.end();
  }

  function runForce(w: Work, band: number, bands: number): void {
    const p = programs!;
    const d = density!.write;
    uniforms.u_pos = predicted!.textures[0]!;
    uniforms.u_vstar = predicted!.textures[1]!;
    uniforms.u_vhalf = predicted!.textures[2]!;
    uniforms.u_coef = d.textures[1]!;
    uniforms.u_dens = d.textures[2]!;
    uniforms.u_dt = w.dt;
    uniforms.u_G = scale!.G;
    uniforms.u_viscosity = [alpha, beta, damping];
    uniforms.u_fluidForces = w.forces ? 1 : 0;
    uniforms.u_shockHeat = shockHeating;
    uniforms.u_poolGeodesic = uPoolGeodesic;
    uniforms.u_accMax = 1e12;
    gfx.state();
    gfx.bind(particles!.write);
    gfx.uniforms(p.force, uniforms);
    const timed = band === 0 && w.forces && gfx.timers.gpu;
    if (timed) {
      timedBands.force = bands;
      gfx.timers.begin('sph force');
    }
    gfx.drawTiled(bands, () => gfx.drawFullscreen(), band, 1);
    if (timed) gfx.timers.end();
  }

  function finishSubstep(w: Work): void {
    density!.swap();
    particles!.swap();
    gathered = false;
    if (w.mask) removal.finish(w.mask);
    uShift.fill(0);
    forcesCurrent = w.forces;
    time += w.dt * scale!.unit;
    if (w.dt > 0) {
      counters.substeps++;
      counters.lastFrame++;
      substepsOnThisStep++;
      dtLast = w.dt;
    }
    substepsSinceReadback++;
    updateTextures();
  }

  /** Run the whole of a substep now, whatever it costs. */
  function runWhole(w: Work): void {
    const bandsD = tilesOf(densityMs);
    const bandsF = tilesOf(forceMs);
    runDrift(w);
    for (let b = 0; b < bandsD; b++) runDensity(b, bandsD);
    for (let b = 0; b < bandsF; b++) runForce(w, b, bandsF);
    finishSubstep(w);
  }

  /** Wait for the GPU: one texel read. Only for the one-off calibration. */
  function sync(): void {
    const gl = gfx.gl;
    gfx.bind(particles!.read);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, new Float32Array(4));
  }

  function seed(snapshot: SimSnapshot): void {
    if (pending.length === 0) return;
    build();
    const first = !anyPool();
    for (const q of pending.splice(0)) {
      const spec = q.spec;
      if (!scale) scale = fluidScale(spec.mass, spec.radius);
      const at = q.at !== null && Number.isFinite(q.at) ? q.at : snapshot.t;
      if (!anchorSet) {
        // The first pool fixes the origin and the gas's clock: its hole where the snapshot has
        // one (carried back or on to the body's time in a straight line), else the body's own place.
        const i = snapshot.meta.findIndex((m) => m.id === spec.anchorId);
        if (i >= 0) bodyAt(snapshot, i, OFF_POS, at - snapshot.t, anchor);
        else {
          anchor[0] = spec.pos[0];
          anchor[1] = spec.pos[1];
          anchor[2] = spec.pos[2];
        }
        anchorId = i >= 0 ? spec.anchorId : null;
        anchorSet = true;
        time = at;
      }
      // A body resolved while other gas is live is placed where it will be at the gas's time.
      const lag = time - at;
      const placed: SphPoolSpec = lag === 0 ? spec : { ...spec, pos: [spec.pos[0] + spec.vel[0] * lag, spec.pos[1] + spec.vel[1] * lag, spec.pos[2] + spec.vel[2] * lag] };
      const packed = packPool(placed, q.particles, q.range, q.slot, scale, anchor, seedPosData, seedVelData, infoData);
      const pool: Pool = {
        id: spec.id, bodyId: spec.id, slot: q.slot, first: q.range.first, count: q.range.count, particleMass: packed.particleMass, particleMassSim: packed.particleMassSim,
        initialMass: spec.mass, anchorId: spec.anchorId, bodyMass: spec.mass, bodyRadius: spec.radius, cloud: spec.polytrope === null, seq: seq++,
        sums: createPoolSums(MAX_HOLES, SPH_MAX_BODIES), seen: false, seenAt: time,
        com: [(spec.pos[0] - anchor[0]) / scale.unit, (spec.pos[1] - anchor[1]) / scale.unit, (spec.pos[2] - anchor[2]) / scale.unit],
        comScene: [placed.pos[0], placed.pos[1], placed.pos[2]], holeSlot: -1, geodesicMask: 0, holeId: null, holeMass: 0, accreted: 0, absorbed: 0, escaped: 0, lost: 0, condensed: 0, coreRefMass: -1, coreLeast: Infinity, coreRegrew: false, coreRefTime: time, coreReads: 0, closest: Infinity, closestTime: time, closestHole: null, accretionT: [], accretionM: [], coreSettled: false, isCondensed: false,
        pendingHole: new Map(), pendingBody: new Map(),
      };
      pools[q.slot] = pool;
      for (let i = pool.first; i < pool.first + pool.count; i++) scratch.seenAlive[i] = seedPosData[4 * i + 3]! > 0 ? 1 : 0;
      seedPos!.update(seedPosData);
      seedVel!.update(seedVelData);
      infoTex!.update(infoData);
      const src = particles!.read;
      gfx.state();
      gfx.pass(programs!.seed, particles!.write, {
        u_pos: src.textures[0]!, u_vel: src.textures[1]!, u_acc: src.textures[2]!, u_aux: src.textures[3]!,
        u_seedPos: seedPos!.texture, u_seedVel: seedVel!.texture, u_seedRange: [pool.first, pool.first + pool.count], u_clear: first && pools.filter((p) => p !== null).length === 1 ? 1 : 0,
      });
      particles!.swap();
    }
    packPools();
    epoch++;
    abandon();
    settleLeft = SETTLE_ITERATIONS;
    needForces = true;
    forcesCurrent = false;
    // The stable step read so far knows nothing of the new gas: wait for one that does.
    dtStable = 0;
    dtLast = 0;
    updateTextures();
  }

  const fluidTextures: { position: WebGLTexture; velocity: WebGLTexture; state: WebGLTexture; width: number; height: number; count: number; anchor: Vec3; unit: number } = {
    position: null as unknown as WebGLTexture, velocity: null as unknown as WebGLTexture, state: null as unknown as WebGLTexture, width: layout.width, height: layout.height, count: 0, anchor: [0, 0, 0], unit: 1,
  };
  let texturesLive = false;

  function updateTextures(): void {
    texturesLive = anyPool() && particles !== null && density !== null && scale !== null && !gfx.lost;
    if (!texturesLive) return;
    fluidTextures.position = particles!.read.textures[0]!;
    fluidTextures.velocity = particles!.read.textures[1]!;
    fluidTextures.state = density!.read.textures[0]!;
    let count = 0;
    for (const p of pools) if (p) count = Math.max(count, p.first + p.count);
    fluidTextures.count = count;
    fluidTextures.anchor = [anchor[0], anchor[1], anchor[2]];
    fluidTextures.unit = scale!.unit;
  }

  function reducePoolList(): ReducePool[] {
    return livePools().map((p) => ({ first: p.first, count: p.count, particleMass: p.particleMass, particleMassSim: p.particleMassSim, holeSlot: p.holeSlot, geodesicMask: p.geodesicMask }));
  }

  function requestReadback(): void {
    if (readbackInFlight || !particles || gfx.lost || !anyPool()) {
      if (!readbackInFlight) flushWaiters();
      return;
    }
    readbackInFlight = true;
    framesSinceReadback = 0;
    substepsSinceReadback = 0;
    // While a seeding is still being settled the forces, potentials and stable steps in the
    // textures are not those of the present state: such a readback says nothing and is dropped.
    // Deaths are read against who held each slot (slots.ts): the bodies there now, and a body that
    // left a slot still held for it. The two tables count readbacks in step.
    const number = holeTable.requested();
    bodyTable.requested();
    const deaths: FluidField = { holes: holeTable.attribution().slice(), bodies: bodyTable.attribution().slice() };
    const at = { current: forcesCurrent, epoch, time, anchor: [anchor[0], anchor[1], anchor[2]] as [number, number, number], field: deaths, list: livePools(), reduce: reducePoolList() };
    const src = particles.read;
    Promise.all([gfx.readFloatsAsync(src, undefined, 0), gfx.readFloatsAsync(src, undefined, 1), gfx.readFloatsAsync(src, undefined, 3)]).then(
      ([pos, vel, aux]) => {
        readbackInFlight = false;
        if (disposed) return;
        if (at.epoch !== epoch || !at.current) counters.dropped++;
        else {
          digest({ pos: pos!, vel: vel!, aux: aux! }, at.time, at.anchor, at.field, at.list, at.reduce);
          holeTable.counted(number);
          bodyTable.counted(number);
        }
        flushWaiters();
      },
      () => {
        // A lost context: the restore handler deals with what the particles become.
        readbackInFlight = false;
        counters.dropped++;
        flushWaiters();
      },
    );
  }

  function flushWaiters(): void {
    const waiters = readbackWaiters;
    readbackWaiters = [];
    for (const w of waiters) w();
  }

  const sceneOf = (rel: readonly number[], origin: readonly number[]): Vec3 => [origin[0]! + rel[0]! * scale!.unit, origin[1]! + rel[1]! * scale!.unit, origin[2]! + rel[2]! * scale!.unit];

  /** One point of a pool's accretion history: time and rest mass swallowed by holes so far. Thinned by half when full. */
  function noteAccretion(p: Pool, t: number): void {
    const n = p.accretionT.length;
    if (n > 0 && !(t > p.accretionT[n - 1]!)) return;
    p.accretionT.push(t);
    p.accretionM.push(p.accreted);
    if (p.accretionT.length > ACCRETION_HISTORY_MAX) {
      // Keep the first point and every other one after it: the shape survives, the length halves.
      let w = 1;
      for (let r = 2; r < p.accretionT.length; r += 2) {
        p.accretionT[w] = p.accretionT[r]!;
        p.accretionM[w] = p.accretionM[r]!;
        w++;
      }
      p.accretionT.length = w;
      p.accretionM.length = w;
    }
  }

  /** Reduce a readback, count what was swallowed, decide what becomes of each pool, and queue the reports. */
  function digest(input: ReduceInput, t: number, origin: [number, number, number], at: FluidField, list: Pool[], reduce: ReducePool[]): void {
    const s = scale;
    if (!s) return;
    counters.readbacks++;
    lastInput = input;
    lastInputTime = t;
    lastField = at;
    const sums = list.map((p) => p.sums);
    reducePools(input, reduce, at, s, scratch, sums);
    let dt = Infinity;
    let alive = 0;
    for (let k = 0; k < list.length; k++) {
      const p = list[k]!;
      const sum = p.sums;
      p.seen = true;
      p.seenAt = t;
      p.com = [sum.com[0], sum.com[1], sum.com[2]];
      p.comScene = sceneOf(sum.com, origin);
      alive += sum.alive;
      if (sum.dtMin < dt) dt = sum.dtMin;
      p.escaped += sum.escapedSim;
      p.lost += sum.lostSim;
      counters.lostMass += sum.lostSim;
      for (let h = 0; h < sum.byHole.length; h++) {
        const got = sum.byHole[h]!;
        const hole = at.holes[h];
        if (!(got.rest > 0) || !hole) continue;
        p.accreted += got.rest;
        accretedAll += got.rest;
        const acc = p.pendingHole.get(hole.id) ?? { mass: 0, angMom: [0, 0, 0] as [number, number, number] };
        acc.mass += got.mass;
        for (let c = 0; c < 3; c++) acc.angMom[c] = acc.angMom[c]! + got.vector[c]!;
        p.pendingHole.set(hole.id, acc);
      }
      for (let b = 0; b < sum.byBody.length; b++) {
        const got = sum.byBody[b]!;
        const body = at.bodies[b];
        if (!(got.rest > 0) || !body) continue;
        p.absorbed += got.rest;
        const acc = p.pendingBody.get(body.id) ?? { mass: 0, momentum: [0, 0, 0] as [number, number, number] };
        acc.mass += got.mass;
        for (let c = 0; c < 3; c++) acc.momentum[c] = acc.momentum[c]! + got.vector[c]!;
        p.pendingBody.set(body.id, acc);
      }
      if (p.isCondensed) p.condensed += sum.removedSim;
      noteAccretion(p, t);
    }
    counters.particles = alive;
    if (Number.isFinite(dt) && dt > 0) {
      dtStable = dt;
      substepsOnThisStep = 0;
    }

    for (let k = 0; k < list.length; k++) {
      const p = list[k]!;
      if (pools[p.slot] !== p) continue;
      const sum = p.sums;
      const hole = p.holeSlot >= 0 ? at.holes[p.holeSlot] ?? null : null;
      let condensed: TdePoolReport['condensed'] = null;
      const reportId = p.id;
      // Is the core's mass holding steady? (See CORE_SETTLED.)
      const ownTime = Math.sqrt((p.bodyRadius * p.bodyRadius * p.bodyRadius) / p.bodyMass);
      if (!(sum.coreMassSim > 0) || !(p.coreRefMass > 0) || Math.abs(sum.coreMassSim - p.coreRefMass) > CORE_SETTLED * p.coreRefMass) {
        p.coreRefMass = sum.coreMassSim;
        p.coreRefTime = t;
        p.coreReads = 0;
        p.coreSettled = false;
      } else {
        p.coreReads++;
        p.coreSettled = t - p.coreRefTime >= CORE_SETTLED_TIMES * ownTime && p.coreReads >= CORE_SETTLED_READS;
      }
      if (hole) {
        const d = Math.hypot(sum.com[0] - hole.pos[0], sum.com[1] - hole.pos[1], sum.com[2] - hole.pos[2]);
        if (hole.id !== p.closestHole) {
          // Another hole: the closest pass so far was about the old one (Rev 2, review finding 7).
          p.closestHole = hole.id;
          p.closest = Infinity;
        }
        if (d < p.closest) {
          p.closest = d;
          p.closestTime = t;
        }
      }
      const inTime = t - p.closestTime <= CORE_DECIDE_TIMES * ownTime;
      // Has the core grown back after shrinking? (See CORE_REGROWTH.)
      const coreNow = Math.max(0, sum.coreMassSim);
      if (coreNow < p.coreLeast) p.coreLeast = coreNow;
      else if (coreNow > p.coreLeast * (1 + CORE_REGROWTH) + CORE_FRACTION * 0.1 * p.initialMass) p.coreRegrew = true;
      // A core that has come through and is on its way out becomes a star again.
      if (condenseCores && !p.isCondensed && !p.coreRegrew && inTime && hole && sum.coreMassSim >= CORE_FRACTION * p.initialMass) {
        const rx = sum.corePos[0] - hole.pos[0];
        const ry = sum.corePos[1] - hole.pos[1];
        const rz = sum.corePos[2] - hole.pos[2];
        const outward = rx * (sum.coreVel[0] - hole.vel[0]) + ry * (sum.coreVel[1] - hole.vel[1]) + rz * (sum.coreVel[2] - hole.vel[2]);
        const far = Math.hypot(rx, ry, rz) * s.unit > CONDENSE_RADII * tidalRadius(hole.massSim, p.bodyMass, p.bodyRadius);
        if (outward > 0 && far && p.coreSettled) {
          condensed = { mass: sum.coreMassSim, pos: sceneOf(sum.corePos, origin), vel: [sum.coreVel[0], sum.coreVel[1], sum.coreVel[2]] };
          // Added to whatever is still marked: two cores may condense in one readback (mask.ts, Rev 2).
          removal.mark(p.first, p.count, scratch.core.subarray(p.first, p.first + p.count));
          p.isCondensed = true;
          p.id = `${p.bodyId}~gas`;
        }
      }
      const left = condensed ? sum.massSim - condensed.mass : sum.massSim;
      const retired = left < RETIRE_FRACTION * p.initialMass;
      // The ghost follows the core while there is one worth the name, the whole cloud otherwise.
      const useCore = sum.coreMassSim >= 0.2 * sum.massSim && sum.coreMassSim > 0;
      const com = useCore ? sum.corePos : sum.com;
      const comVel = useCore ? sum.coreVel : sum.comVel;
      outReports.push({
        poolId: reportId,
        t,
        accreted: [...p.pendingHole].map(([holeId, a]) => ({ holeId, mass: a.mass, angMom: [a.angMom[0], a.angMom[1], a.angMom[2]] as Vec3 })),
        bound: sum.boundSim,
        unbound: sum.unboundSim,
        com: sceneOf(com, origin),
        comVel: [comVel[0], comVel[1], comVel[2]],
        retired: retired && !condensed,
        absorbed: [...p.pendingBody].map(([bodyId, a]) => ({ bodyId, mass: a.mass, momentum: [a.momentum[0], a.momentum[1], a.momentum[2]] as Vec3 })),
        condensed,
        coreMass: condensed ? 0 : sum.coreMassSim,
      });
      p.pendingHole.clear();
      p.pendingBody.clear();
      if (retired) {
        if (condensed) outReports.push({ poolId: p.id, t, accreted: [], bound: 0, unbound: 0, com: sceneOf(com, origin), comVel: [comVel[0], comVel[1], comVel[2]], retired: true, absorbed: [], condensed: null, coreMass: 0 });
        free(p);
      }
    }
  }

  /** Give a pool's texels back. The drift pass empties texels that belong to no pool. */
  function free(p: Pool): void {
    if (pools[p.slot] !== p) return;
    pools[p.slot] = null;
    for (let i = p.first; i < p.first + p.count; i++) scratch.seenAlive[i] = 0;
    // A core taken out of this pool may still be marked for removal (the drift that clears the
    // mask has not run): the marks must not fall on whatever is seeded in these texels next.
    removal.clearRange(p.first, p.count);
    packPools();
    epoch++;
    abandon();
    if (!anyPool()) {
      holeTable.reset();
      bodyTable.reset();
      scale = null;
      anchorSet = false;
      anchorId = null;
      dtStable = 0;
      dtLast = 0;
      lastInput = null;
      settleLeft = 0;
      needForces = false;
    } else {
      needForces = true;
      forcesCurrent = false;
    }
    updateTextures();
  }

  const view = (p: Pool): PoolView => {
    const s = scale!;
    const sum = p.sums;
    const toSim = s.massUnit;
    return {
      id: p.id, bodyId: p.bodyId, slot: p.slot, first: p.first, count: p.count, particleMass: p.particleMassSim, initialMass: p.initialMass,
      mass: p.seen ? sum.massSim : p.count * p.particleMassSim, bound: sum.boundSim, unbound: sum.unboundSim, coreMass: sum.coreMassSim, coreSettled: p.coreSettled,
      accreted: p.accreted, absorbed: p.absorbed, escaped: p.escaped, lost: p.lost, condensed: p.condensed,
      holeId: p.holeId, holeMass: p.holeMass, tidalRadius: p.holeMass > 0 ? tidalRadius(p.holeMass, p.bodyMass, p.bodyRadius) : 0,
      com: p.comScene, comVel: [sum.comVel[0], sum.comVel[1], sum.comVel[2]],
      kinetic: sum.kinetic * toSim, thermal: sum.thermal * toSim, potential: sum.potential * toSim,
      momentum: [sum.momentum[0] * toSim, sum.momentum[1] * toSim, sum.momentum[2] * toSim],
      angMom: [sum.angMom[0] * toSim * s.unit, sum.angMom[1] * toSim * s.unit, sum.angMom[2] * toSim * s.unit],
      angMomBound: [sum.angMomBound[0] * toSim * s.unit, sum.angMomBound[1] * toSim * s.unit, sum.angMomBound[2] * toSim * s.unit],
      t: p.seenAt,
      closest: Number.isFinite(p.closest) && p.closestHole === p.holeId ? p.closest * s.unit : Infinity,
      closestAt: Number.isFinite(p.closest) && p.closestHole === p.holeId ? p.closestTime : NaN,
    };
  };

  /** The shape of a pool's bound gas about its hole (RingShape), from the last readback. Allocates: for checks. */
  function ringOf(p: Pool): RingShape | null {
    const input = lastInput;
    const s = scale;
    const hole = p.holeSlot >= 0 && lastField ? lastField.holes[p.holeSlot] ?? null : null;
    if (!input || !s || !hole || !p.seen) return null;
    const m = hole.mass;
    const rows: { r: number; e: number; rc: number; x: Vec3; l: Vec3 }[] = [];
    const lSum: [number, number, number] = [0, 0, 0];
    for (let i = p.first; i < p.first + p.count; i++) {
      const at = 4 * i;
      if (!(input.pos[at + 3]! > 0) || scratch.core[i] === 1 || !(scratch.energy[i]! < 0)) continue;
      const x: Vec3 = [input.pos[at]! - hole.pos[0], input.pos[at + 1]! - hole.pos[1], input.pos[at + 2]! - hole.pos[2]];
      const v: Vec3 = [input.vel[at]! - hole.vel[0], input.vel[at + 1]! - hole.vel[1], input.vel[at + 2]! - hole.vel[2]];
      const r = Math.hypot(x[0], x[1], x[2]);
      if (!(r > 0)) continue;
      const l: Vec3 = [x[1] * v[2] - x[2] * v[1], x[2] * v[0] - x[0] * v[2], x[0] * v[1] - x[1] * v[0]];
      const l2 = l[0] * l[0] + l[1] * l[1] + l[2] * l[2];
      const energy = 0.5 * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) - m / r;
      // Newtonian osculating orbit: e^2 = 1 + 2 E h^2 / M^2; circularisation radius h^2 / M.
      const e = Math.sqrt(Math.max(0, 1 + (2 * energy * l2) / (m * m)));
      rows.push({ r, e, rc: l2 / m, x, l });
      for (let c = 0; c < 3; c++) lSum[c] = lSum[c]! + l[c]!;
    }
    if (rows.length === 0) return { mass: 0, circular: 0, eccentricity: 0, circularisationRadius: 0, radius: 0, thickness: 0 };
    const ln = Math.hypot(lSum[0], lSum[1], lSum[2]) || 1;
    const n: Vec3 = [lSum[0] / ln, lSum[1] / ln, lSum[2] / ln];
    let eSum = 0;
    let round = 0;
    let z2 = 0;
    for (const q of rows) {
      eSum += q.e;
      if (q.e < 0.3) round++;
      const z = q.x[0] * n[0] + q.x[1] * n[1] + q.x[2] * n[2];
      z2 += z * z;
    }
    const median = (xs: number[]): number => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
    const radius = median(rows.map((q) => q.r));
    return {
      mass: rows.length * p.particleMassSim,
      circular: round / rows.length,
      eccentricity: eSum / rows.length,
      circularisationRadius: median(rows.map((q) => q.rc)) * s.unit,
      radius: radius * s.unit,
      thickness: Math.sqrt(z2 / rows.length) / radius,
    };
  }

  const findPool = (id: string): Pool | null => pools.find((p) => p !== null && p.id === id) ?? null;

  /** After a restored context the targets are empty: put the last readback back, or let the gas go. */
  const offRestore = gfx.onRestore(() => {
    if (disposed || !particles) return;
    counters.restores++;
    epoch++;
    abandon();
    calibrated = false;
    if (lastInput && anyPool()) {
      particles.read.write(0, lastInput.pos);
      particles.read.write(1, lastInput.vel);
      particles.read.write(2, new Float32Array(4 * texels));
      particles.read.write(3, lastInput.aux);
      time = lastInputTime;
      settleLeft = 1;
      needForces = true;
      forcesCurrent = false;
      updateTextures();
    } else {
      for (const p of livePools()) {
        outReports.push({ poolId: p.id, t: time, accreted: [], bound: 0, unbound: 0, com: p.comScene, comVel: [0, 0, 0], retired: true, absorbed: [], condensed: null, coreMass: 0 });
        free(p);
      }
    }
  });
  const offLost = gfx.onLost(() => {
    texturesLive = false;
    readbackInFlight = false;
  });

  function calibrate(): void {
    // One timed evaluation in place, where the GPU has no timer queries: a single stall of one
    // substep's length, once per seeding.
    const w: Work = newWork(0, true);
    sync();
    const start = now();
    runWhole(w);
    sync();
    const total = Math.max(0.05, now() - start);
    const share = GUESS_DENSITY_MS / (GUESS_DENSITY_MS + GUESS_FORCE_MS);
    densityMs = total * share;
    forceMs = total * (1 - share);
    calibrated = true;
  }

  /** Follow the GPU's own timing of one band of each heavy pass, where it has timer queries. */
  function refreshCosts(): void {
    if (!gfx.timers.gpu) return;
    const d = gfx.timers.last('sph density');
    const f = gfx.timers.last('sph force');
    if (d !== null && d > 0 && timedBands.density > 0) densityMs += 0.2 * (d * timedBands.density - densityMs);
    if (f !== null && f > 0 && timedBands.force > 0) forceMs += 0.2 * (f * timedBands.force - forceMs);
    calibrated = true;
  }

  /** Do as much of the current substep as the budget allows. True when it finished. */
  function advanceWork(w: Work, budget: { left: number; did: number }): boolean {
    if (w.phase === 0) {
      runDrift(w);
      w.phase = 1;
    }
    // Each pass keeps the band count it started with until it is finished (bands.ts, Rev 2).
    if (w.phase === 1) {
      if (!drawBands(w.density, layout.height, densityMs, budget, runDensity)) return false;
      w.phase = 2;
    }
    if (!drawBands(w.force, layout.height, forceMs, budget, (band, bands) => runForce(w, band, bands), w.forces ? undefined : 0.02)) return false;
    finishSubstep(w);
    return true;
  }

  const fluid: Fluid = {
    available,
    unavailableReason: available ? null : UNAVAILABLE,
    get textures() {
      return texturesLive ? fluidTextures : null;
    },
    get scale() {
      return scale;
    },
    get time() {
      return time;
    },
    get lastReadback() {
      return lastInput;
    },
    get debugField() {
      return { field, geodesic: Array.from(uPoolGeodesic) };
    },

    resolve(spec, set, at) {
      if (!available || disposed) {
        outRefusals.push({ bodyId: spec.id, reason: UNAVAILABLE });
        return { accepted: false, count: 0, notice: UNAVAILABLE };
      }
      if (findPool(spec.id) || pending.some((q) => q.spec.id === spec.id)) return { accepted: false, count: 0, notice: null };
      const taken = (): PoolRange[] => [...livePools().map((p) => ({ first: p.first, count: p.count })), ...pending.map((q) => q.range)];
      const fixed = typeof set === 'function' ? null : set;
      const want = Math.max(1, Math.min(spec.count, fixed ? fixed.count : texels));
      let range = allocateRange(taken(), texels, want);
      if (!range || range.count < want) {
        // Room is short: the oldest pool that no longer holds a star goes first.
        const old = livePools().filter((p) => p.seen && p.sums.coreCount === 0).sort((a, b) => a.seq - b.seq)[0];
        if (old) {
          outReports.push({ poolId: old.id, t: time, accreted: [], bound: 0, unbound: 0, com: old.comScene, comVel: [0, 0, 0], retired: true, absorbed: [], condensed: null, coreMass: 0 });
          free(old);
          range = allocateRange(taken(), texels, want);
        }
      }
      const usedSlots = new Set<number>([...livePools().map((p) => p.slot), ...pending.map((q) => q.slot)]);
      let slot = -1;
      for (let k = 0; k < SPH_MAX_POOLS && slot < 0; k++) if (!usedSlots.has(k)) slot = k;
      if (!range || slot < 0) {
        const reason = 'Too much gas is already being simulated to turn another body into gas, so this one stays a point.';
        outRefusals.push({ bodyId: spec.id, reason });
        return { accepted: false, count: 0, notice: reason };
      }
      if (fixed && fixed.count > range.count) {
        const reason = 'There is not enough room left for this body\'s gas, so it stays a point.';
        outRefusals.push({ bodyId: spec.id, reason });
        return { accepted: false, count: 0, notice: reason };
      }
      const made = fixed ?? (set as (count: number) => ParticleSet)(range.count);
      const count = Math.min(range.count, made.count);
      pending.push({ spec, particles: made, range: { first: range.first, count }, slot, at: at ?? null });
      return { accepted: true, count, notice: count < spec.count ? `This body is simulated with ${count.toLocaleString('en-US')} gas particles, fewer than usual, because other gas is using the rest.` : null };
    },

    step(snapshot, wallBudgetMs, until = Infinity) {
      counters.lastFrame = 0;
      if (!available || disposed || gfx.lost) return { advanced: 0, active: false, substeps: 0 };
      seed(snapshot);
      if (!anyPool() || !scale) return { advanced: 0, active: false, substeps: 0 };
      const started = time;
      const budget = { left: Math.max(0, wallBudgetMs), did: 0 };
      framesSinceReadback++;
      refreshCosts();
      // Finish what the last frame left unfinished before anything else.
      for (let guard = 0; guard < 4 * MAX_SUBSTEPS_PER_FRAME; guard++) {
        if (!work) {
          if (settleLeft > 0 || needForces) {
            // In place: correct the smoothing lengths, then the forces of the present state.
            gather(snapshot, time);
            if (settleLeft > 0) {
              settleLeft--;
              work = newWork(0, false);
            } else if (!calibrated && !gfx.timers.gpu) {
              calibrate();
              needForces = false;
              requestReadback();
              continue;
            } else {
              needForces = false;
              work = newWork(0, true);
            }
          } else {
            if (!(dtStable > 0)) {
              // Nothing may move before the first stable step has been read back.
              if (!readbackInFlight) requestReadback();
              break;
            }
            if (counters.lastFrame >= MAX_SUBSTEPS_PER_FRAME) break;
            if (substepsOnThisStep >= MAX_STALE_SUBSTEPS) {
              if (!readbackInFlight) requestReadback();
              break;
            }
            const room = (until - time) / scale.unit;
            if (!(room > 1e-9 * Math.max(1, Math.abs(time) / scale.unit))) break;
            let dt = DT_SAFETY * dtStable;
            if (dtLast > 0) dt = Math.min(dt, DT_GROWTH * dtLast);
            dt = Math.min(dt, room);
            if (budget.did > 0 && budget.left < densityMs / tilesOf(densityMs)) break;
            gather(snapshot, time + dt * scale.unit);
            work = newWork(dt, true);
          }
        }
        const w: Work = work;
        if (!advanceWork(w, budget)) break;
        work = null;
        if (w.dt === 0 && w.forces) requestReadback();
        if (!scale) break;
      }
      // The textures read are those of the last finished substep, so a substep in progress does not matter.
      if (scale && framesSinceReadback >= READBACK_FRAMES && substepsSinceReadback > 0 && forcesCurrent) requestReadback();
      return { advanced: time - started, active: anyPool(), substeps: counters.lastFrame };
    },

    substepExact(snapshot, dt) {
      if (!available || disposed || gfx.lost) return;
      seed(snapshot);
      if (!scale || !anyPool()) return;
      while (settleLeft > 0) {
        settleLeft--;
        gather(snapshot, time);
        runWhole(newWork(0, false));
      }
      if (needForces) {
        needForces = false;
        gather(snapshot, time);
        runWhole(newWork(0, true));
      }
      abandon();
      gather(snapshot, time + dt);
      runWhole(newWork(dt / scale.unit, true));
    },

    setDamping(perTime) {
      damping = perTime > 0 && Number.isFinite(perTime) ? perTime : 0;
    },

    reports() {
      return outReports.splice(0);
    },
    refusals() {
      return outRefusals.splice(0);
    },

    get stats() {
      return {
        available, capacity: texels, pools: livePools().length, particles: counters.particles, dt: scale ? DT_SAFETY * dtStable * scale.unit : 0,
        substeps: counters.substeps, substepsLastFrame: counters.lastFrame, densityMs, forceMs, tiles: Math.max(tilesOf(densityMs), tilesOf(forceMs)),
        readbacks: counters.readbacks, droppedReadbacks: counters.dropped, lostMass: counters.lostMass, restores: counters.restores,
        shockHeating, accreted: accretedAll,
        stepSetBy: (() => {
          const input = lastInput;
          if (!input || !scale || !lastField) return null;
          let best: Pool | null = null;
          for (const p of livePools()) if (p.sums.dtMinAt >= 0 && (!best || p.sums.dtMin < best.sums.dtMin)) best = p;
          if (!best) return null;
          const i = best.sums.dtMinAt;
          const hole = best.holeSlot >= 0 ? lastField.holes[best.holeSlot] ?? null : null;
          const x = input.pos[4 * i]! - (hole ? hole.pos[0] : 0);
          const y = input.pos[4 * i + 1]! - (hole ? hole.pos[1] : 0);
          const z = input.pos[4 * i + 2]! - (hole ? hole.pos[2] : 0);
          return { r: Math.hypot(x, y, z) * scale.unit, h: input.pos[4 * i + 3]! * scale.unit, speed: Math.hypot(input.vel[4 * i]!, input.vel[4 * i + 1]!, input.vel[4 * i + 2]!), u: input.vel[4 * i + 3]!, vsig: input.aux[4 * i + 3]! };
        })(),
        ring: (() => {
          const largest = livePools().sort((a, b) => b.count - a.count)[0];
          return largest ? ringOf(largest) : null;
        })(),
      };
    },

    accretion(poolId) {
      const p = findPool(poolId);
      if (!p) return null;
      return { holeId: p.holeId, holeMass: p.holeMass, t: p.accretionT.slice(), mass: p.accretionM.slice() };
    },

    ring(poolId) {
      const p = findPool(poolId);
      return p ? ringOf(p) : null;
    },

    setShockHeating(kept) {
      shockHeating = keptOf(kept);
    },

    pools() {
      return scale ? livePools().map(view) : [];
    },

    energies(poolId) {
      const p = findPool(poolId);
      if (!p || !p.seen || !lastInput) return null;
      const energy: number[] = [];
      for (let i = p.first; i < p.first + p.count; i++) {
        const e = scratch.energy[i]!;
        if (Number.isFinite(e) && scratch.core[i] === 0 && lastInput.pos[4 * i + 3]! > 0) energy.push(e);
      }
      return { energy: Float64Array.from(energy), mass: new Float64Array(energy.length).fill(p.particleMassSim), holeMass: p.holeMass };
    },

    fallback(poolId, opts) {
      const e = fluid.energies(poolId);
      if (!e || !(e.holeMass > 0)) return null;
      return fallbackFromParticles(e.energy, e.mass, e.holeMass, opts);
    },

    radiusOf(poolId, fraction) {
      const p = findPool(poolId);
      if (!p || !p.seen || !lastInput || !scale) return 0;
      const reduce: ReducePool = { first: p.first, count: p.count, particleMass: p.particleMass, particleMassSim: p.particleMassSim, holeSlot: -1, geodesicMask: 0 };
      return massRadius(lastInput, reduce, [p.sums.com[0], p.sums.com[1], p.sums.com[2]], fraction) * scale.unit;
    },

    retire(poolId) {
      const p = findPool(poolId);
      if (!p) return;
      outReports.push({ poolId: p.id, t: time, accreted: [], bound: 0, unbound: 0, com: p.comScene, comVel: [0, 0, 0], retired: true, absorbed: [], condensed: null, coreMass: 0 });
      free(p);
    },

    reset() {
      pending.length = 0;
      for (const p of livePools()) free(p);
      outReports.length = 0;
      outRefusals.length = 0;
      accretedAll = 0;
      removal.reset();
      holeTable.reset();
      bodyTable.reset();
      epoch++;
    },

    refresh() {
      return new Promise<void>((resolve) => {
        if (disposed || !particles || !anyPool() || gfx.lost) return resolve();
        if (readbackInFlight) {
          // The one in flight may predate the state asked about: wait for it, then for a new one.
          readbackWaiters.push(() => {
            readbackWaiters.push(resolve);
            requestReadback();
          });
          return;
        }
        readbackWaiters.push(resolve);
        requestReadback();
      });
    },

    async debugRead() {
      if (disposed || !particles || !predicted || !density || !anyPool() || gfx.lost) return null;
      const src = particles.read;
      const d = density.read;
      const [pos, vel, acc, aux, used, state, coef, dens] = await Promise.all([
        gfx.readFloatsAsync(src, undefined, 0), gfx.readFloatsAsync(src, undefined, 1), gfx.readFloatsAsync(src, undefined, 2), gfx.readFloatsAsync(src, undefined, 3),
        gfx.readFloatsAsync(predicted, undefined, 0), gfx.readFloatsAsync(d, undefined, 0), gfx.readFloatsAsync(d, undefined, 1), gfx.readFloatsAsync(d, undefined, 2),
      ]);
      return { pos: pos!, vel: vel!, acc: acc!, aux: aux!, used: used!, state: state!, coef: coef!, dens: dens! };
    },

    drawDebug(viewX, viewY, scaleX, scaleY, pointSize, energyScale) {
      if (!texturesLive || !programs || !debugPoints) return;
      gfx.state({ blend: 'add' });
      gfx.uniforms(programs.debug, {
        u_pos: fluidTextures.position, u_vel: fluidTextures.velocity, u_state: fluidTextures.state,
        u_viewX: viewX, u_viewY: viewY, u_scale: [scaleX, scaleY], u_pointSize: pointSize, u_energyScale: energyScale,
      });
      debugPoints.draw(programs.debug, fluidTextures.count);
      gfx.state();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      offRestore();
      offLost();
      flushWaiters();
      if (programs) for (const p of Object.values(programs)) p.dispose();
      particles?.dispose();
      predicted?.dispose();
      density?.dispose();
      seedPos?.dispose();
      seedVel?.dispose();
      infoTex?.dispose();
      maskTex?.dispose();
      debugPoints?.dispose();
      texturesLive = false;
    },
  };
  return fluid;
}

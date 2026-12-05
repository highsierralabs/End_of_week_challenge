// The GPU fluid's front door (plan T22, architecture.md section 5.7): stars and clouds as
// self-gravitating gas on the GPU. Import from this file, not from the files beside it.
//
// The one thing to know before changing anything: this list is what the app shell (T14), the
// gas renderer and the disruption panel (T23) build on. In short, for the app shell:
//
//   const fluid = createFluid(gfx, budget);                  // budget.fluidParticles sizes the pool (at most FLUID_ALL_PAIRS_MAX)
//   const tde = createTdeDriver(fluid, (cmd) => sim.send(cmd));
//   // each frame, with the newest snapshot:
//   const step = tde.frame(snapshot, fluidFrameBudgetMs(budget.targetFps), targetTime);
//   pipeline.setFluid(fluid.textures);                       // null when there is no gas
//   if (step.active) advance the worker until fluid.time, and show the limiter 'fluid'
//
// and for the panel: `fluid.pools()` (masses in the core, bound, unbound, swallowed) and
// `fluid.fallback(poolId)` (the measured return rate). The worker half is
// src/sim/systems/tde/system.ts, found by the registry; its read-out for the interface is
// `snapshot.extras[TDE_SYSTEM_ID]` (`TdeExtra`: tidal radius, penetration factor and fate of
// every star near a hole).
export {
  ACCRETION_HISTORY_MAX, CONDENSE_RADII, CORE_DECIDE_TIMES, CORE_FRACTION, CORE_REGROWTH, CORE_SETTLED, CORE_SETTLED_READS, CORE_SETTLED_TIMES, DT_SAFETY, FLUID_ALL_PAIRS_MAX, RETIRE_FRACTION, SETTLE_ITERATIONS, createFluid,
  type AccretionHistory, type Fluid, type FluidDump, type FluidOptions, type FluidStats, type PoolView, type ResolveResult, type RingShape, type StepResult,
} from './fluid';
export { COOLING_MODES, DEFAULT_COOLING, coolingMode, onCoolingMode, setCoolingMode, shockHeatingOf, type CoolingMode } from './cooling';
export { FLUID_FRAME_SHARE, createTdeDriver, fluidFrameBudgetMs, type TdeDriver, type TdeDriverOptions } from './driver';
export { POOL_MIN_PARTICLES, allocateRange, fluidLayout, fluidScale, packPool, particlesFor, type FluidLayout, type FluidScale, type PackedPool, type PoolRange } from './layout';
export { EMPTY_FIELD, sphExternalAccel, type FluidBody, type FluidField, type FluidHole } from './external';
export { CORE_MIN_PARTICLES, createPoolSums, createReduceScratch, massRadius, reducePools, type PoolSums, type ReduceInput, type ReducePool, type ReduceScratch, type Tally } from './reduce';
export { FLUID_SELF_TEST_TOLERANCE, runFluidSelfTest, type FluidSelfTestReport, type FluidSelfTestRow } from './selftest';
export { snapshotOf } from './snapshot';
export { DEAD_BY_HOLE, DEAD_EMPTY, DEAD_ESCAPED, DEAD_NOT_FINITE, DEAD_REMOVED, SPH_C_ORBIT, SPH_DEAD_BODY_BASE, SPH_MAX_BODIES, SPH_MAX_POOLS } from './passes.glsl';
export { TDE_SYSTEM_ID, type TdeCore, type TdeEncounter, type TdeExtra, type TdePayload, type TdePoolReport, type TdeState } from '../sim/systems/tde/protocol';

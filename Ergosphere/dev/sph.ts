// The fluid's dev page (plan T22): a star alone, two stars colliding, a star (or two) thrown
// past a hole, with read-outs, and the checks of the plan run on the real GPU. It is how the
// fluid's behaviour is observed: open it in a browser, or drive it from a script through
// `window.sphDev.run(name, params)` or the address `?check=name`, which leaves the result in
// `window.sphCheck`.
//
// The one thing to know before changing anything: the scenes with a hole run the real worker
// core on the main thread (`SimCore`, with the tde system and nothing else) and the real
// driver, so a check here exercises the whole chain: the watch, the resolve event, the ghost,
// the accretion commands, the core that becomes a star again. Only the snapshots of the scenes
// without a hole are made by hand. The checks step the gas as fast as the GPU allows and wait
// for a readback every few substeps; the interactive view steps inside the frame's budget.
import { type Vec3 } from '../src/contracts/math';
import { emptyScene, type Body, type Scene } from '../src/contracts/scene';
import { BODY_STRIDE, OFF_MASS, OFF_POS, type SimCommand, type SimEvent, type SimSnapshot } from '../src/contracts/sim';
import { R_SUN_M, SIM_LENGTH_M } from '../src/contracts/units';
import { createGfx, type Gfx } from '../src/gfx/index';
import { fallbackSlope, mostBoundReturnTime, sampleStar, tidalRadius } from '../src/physics/tidal/index';
import { runSphSelfTest } from '../src/physics/tidal/selftest';
import { SimCore } from '../src/sim/core/index';
import { systems as tdeSystems } from '../src/sim/systems/tde/system';
import { TDE_SYSTEM_ID, createFluid, createTdeDriver, runFluidSelfTest, snapshotOf, type Fluid, type PoolView, type TdeDriver, type TdeExtra } from '../src/sph/index';
import { parabolicApproach } from '../src/sph/orbits';

type Params = Record<string, number | string | undefined>;
type Result = Record<string, unknown> & { pass: boolean };

declare global {
  interface Window {
    sphDev?: { run(name: string, params?: Params): Promise<Result>; readonly results: Record<string, Result> };
    sphCheck?: Result | { error: string };
    /** The interactive scene's clocks, for a script watching the page: simulation time of the worker and of the gas. */
    sphLive?: { workerTime: number; fluidTime: number; pools: number; active: boolean; substeps: number };
  }
}

const SUN_RADIUS = R_SUN_M / SIM_LENGTH_M;
const canvas = document.getElementById('view-canvas') as HTMLCanvasElement;
const statusEl = document.getElementById('status') as HTMLElement;
const readoutsEl = document.getElementById('readouts') as HTMLTableElement;
const checksEl = document.getElementById('checks') as HTMLTableElement;
const logEl = document.getElementById('log') as HTMLElement;
const num = (id: string): number => Number((document.getElementById(id) as HTMLInputElement | HTMLSelectElement).value);
const text = (id: string): string => (document.getElementById(id) as HTMLInputElement | HTMLSelectElement).value;

canvas.width = 720;
canvas.height = 720;
const gfx: Gfx = createGfx(canvas);
let contextLosses = 0;
gfx.onLost(() => { contextLosses++; });

const dynamicalTime = (mass: number, radius: number): number => Math.sqrt((radius * radius * radius) / mass);
const fix = (x: number, digits = 4): number => (Number.isFinite(x) ? Number(x.toPrecision(digits)) : x);
const norm = (v: Vec3): number => Math.hypot(v[0], v[1], v[2]);

function star(id: string, pos: Vec3, vel: Vec3, polytrope: 1.5 | 3, mass = 1, radius = SUN_RADIUS): Body {
  return { kind: 'star', id, name: id, mass, pos, vel, radius, teff: 5772, polytrope };
}

function hole(mass: number, chi: Vec3 = [0, 0, 0]): Body {
  return { kind: 'blackhole', id: 'hole', name: 'Hole', mass, pos: [0, 0, 0], vel: [0, 0, 0], chi, disk: null };
}

/** The whole chain on the main thread: the worker's core with the tde system, the fluid and the driver between them. */
interface Rig {
  readonly core: SimCore;
  readonly fluid: Fluid;
  readonly driver: TdeDriver;
  snapshot: SimSnapshot;
  readonly events: SimEvent[];
  /** Mass sent to holes by `accrete` commands. */
  accreteSent: number;
  dispose(): void;
}

/** Rev 4: `blocks=0` in a check's parameters runs the gas with one global step, `blocks=1` (the default) with per-particle steps. */
const blocksOf = (params: Params): boolean => Number(params.blocks ?? 1) !== 0;

function makeRig(count: number, bodies: Body[], condenseCores = true, blockSteps = true, particles?: (snapshot: SimSnapshot, bodyId: string) => number): Rig {
  const core = new SimCore({ systems: tdeSystems });
  const fluid = createFluid(gfx, { fluidParticles: count }, { condenseCores, blockSteps });
  const scene: Scene = { ...emptyScene('fluid check'), bodies };
  const rig: Rig = {
    core, fluid,
    driver: createTdeDriver(fluid, (cmd: SimCommand) => {
      if (cmd.type === 'accrete') rig.accreteSent += cmd.mass;
      core.handle(cmd);
    }, particles ? { particles } : {}),
    snapshot: core.handle({ type: 'load', scene }) as SimSnapshot,
    events: [],
    accreteSent: 0,
    dispose: () => fluid.dispose(),
  };
  return rig;
}

/**
 * Rev 4: per-particle steps cannot land on an end time closer than one finest tick, and a block
 * that started on long steps may not refine that far: a loop with a fixed end stops when the gas
 * has not moved for 30 frames (it is then within one tick of the end).
 */
function stallWatch(rig: Rig): () => boolean {
  let last = Number.NaN;
  let still = 0;
  return () => {
    const t = rig.fluid.time;
    still = rig.fluid.pools().length > 0 && t === last ? still + 1 : 0;
    last = t;
    return still >= 30;
  };
}

/** One frame of the chain: the gas first, for at most `budgetMs`, then the worker to where the gas got to (or to `target` when there is no gas). */
function frame(rig: Rig, budgetMs: number, target: number): { substeps: number; active: boolean } {
  const result = rig.driver.frame(rig.snapshot, budgetMs, target);
  const until = result.active ? rig.fluid.time : target;
  rig.snapshot = rig.core.handle({ type: 'advance', until: Math.max(until, rig.snapshot.t), budgetMs: 1e9 }) as SimSnapshot;
  for (const e of rig.snapshot.events) rig.events.push(e);
  return { substeps: result.substeps, active: result.active };
}

const bodyIn = (snapshot: SimSnapshot, id: string): { mass: number; ghost: boolean; pos: Vec3 } | null => {
  const i = snapshot.meta.findIndex((m) => m.id === id);
  if (i < 0) return null;
  const k = i * BODY_STRIDE;
  return { mass: snapshot.state[k + OFF_MASS]!, ghost: snapshot.meta[i]!.ghost, pos: [snapshot.state[k + OFF_POS]!, snapshot.state[k + OFF_POS + 1]!, snapshot.state[k + OFF_POS + 2]!] };
};

/** A budget that lets about `substeps` substeps through per call. */
const budgetFor = (fluid: Fluid, substeps: number): number => substeps * (fluid.stats.densityMs + fluid.stats.forceMs) * 1.02 + 0.01;

// ---------------------------------------------------------------- checks

async function checkSelfTest(params: Params): Promise<Result> {
  const kernel = await runSphSelfTest(gfx);
  const passes = await runFluidSelfTest(gfx, Number(params.count ?? 2048));
  return {
    pass: kernel.pass && passes.pass,
    particles: passes.particles,
    kernel: { pass: kernel.pass, worst: fix(kernel.worst.error, 3) },
    rows: passes.rows.map((r) => ({ name: r.name, worst: fix(r.worst, 3), tolerance: r.tolerance, pass: r.pass })),
  };
}

/** A star alone: does it hold its size, its energy and its place? */
async function checkLone(params: Params): Promise<Result> {
  const count = Number(params.count ?? 16384);
  const n = Number(params.n ?? 1.5) === 3 ? 3 : 1.5;
  const duration = Number(params.t ?? 20);
  const td = dynamicalTime(1, SUN_RADIUS);
  const fluid = createFluid(gfx, { fluidParticles: count }, { condenseCores: false, blockSteps: blocksOf(params) });
  fluid.resolve({ id: 'star', anchorId: 'none', polytrope: n, mass: 1, radius: SUN_RADIUS, pos: [0, 0, 0], vel: [0, 0, 0], temperature: null, count }, (k) => sampleStar(n, k, 5));
  const started = performance.now();
  let first: PoolView | null = null;
  let radius0 = 0;
  let radius90 = 0;
  let worstRadius = 0;
  let worstRadius90 = 0;
  let worstEnergy = 0;
  let worstMomentum = 0;
  let last: PoolView | null = null;
  const energyOf = (p: PoolView): number => p.kinetic + p.thermal + p.potential;
  for (let guard = 0; guard < 200000; guard++) {
    fluid.step(snapshotOf(fluid.time, []), budgetFor(fluid, 6), duration * td);
    await fluid.refresh();
    const pool = fluid.pools()[0];
    if (!pool || !fluid.lastReadback || !(fluid.stats.dt > 0)) continue;
    if (!first) {
      first = pool;
      radius0 = fluid.radiusOf('star', 0.5);
      radius90 = fluid.radiusOf('star', 0.9);
    }
    last = pool;
    worstRadius = Math.max(worstRadius, Math.abs(fluid.radiusOf('star', 0.5) / radius0 - 1));
    worstRadius90 = Math.max(worstRadius90, Math.abs(fluid.radiusOf('star', 0.9) / radius90 - 1));
    worstEnergy = Math.max(worstEnergy, Math.abs(energyOf(pool) / energyOf(first) - 1));
    // In units of the star's mass times its dynamical speed sqrt(G M / R).
    worstMomentum = Math.max(worstMomentum, norm(pool.momentum) / Math.sqrt(1 / SUN_RADIUS));
    if (guard % 50 === 0) statusEl.textContent = `Star alone: ${(fluid.time / td).toFixed(2)} of ${duration} dynamical times.`;
    // Per-particle steps stop at the last tick before the end (Rev 4): within one finest tick of it.
    const end = duration * td * (1 - 1e-9) - (fluid.stats.blocks?.on ? 2 * fluid.stats.dt : 0);
    if (fluid.time >= end && pool.t >= end) break;
  }
  const wall = performance.now() - started;
  const stats = fluid.stats;
  const result: Result = {
    pass: first !== null && worstRadius < 0.05 && worstEnergy < 0.02 && worstMomentum < 1e-4 && stats.lostMass === 0,
    particles: count, polytrope: n, dynamicalTimes: fix(fluid.time / td),
    halfMassRadiusChange: fix(worstRadius, 3), radius90Change: fix(worstRadius90, 3), energyDrift: fix(worstEnergy, 3), momentum: fix(worstMomentum, 3),
    virial: first && last ? { kineticOverPotentialStart: fix(first.kinetic / Math.abs(first.potential), 3), thermalOverPotentialStart: fix(first.thermal / Math.abs(first.potential), 3), thermalOverPotentialEnd: fix(last.thermal / Math.abs(last.potential), 3) } : null,
    substeps: stats.substeps, wallSeconds: fix(wall / 1000, 3), msPerSubstepWall: fix(wall / Math.max(1, stats.substeps), 3), densityMs: fix(stats.densityMs, 3), forceMs: fix(stats.forceMs, 3), lostMass: stats.lostMass,
  };
  fluid.dispose();
  return result;
}

interface Encounter {
  readonly rig: Rig;
  readonly td: number;
  readonly tidal: number;
  readonly periapsisWanted: number;
  readonly holeMass0: number;
  readonly starMass: number;
  readonly starRadius: number;
}

/** A star set to pass a hole at a chosen penetration factor, falling from rest far away. */
function makeEncounter(params: Params): Encounter {
  const count = Number(params.count ?? 16384);
  const holeMass = Number(params.hole ?? 1e6);
  const n = Number(params.n ?? 1.5) === 3 ? 3 : 1.5;
  const beta = Number(params.beta ?? 1);
  const spin = Number(params.spin ?? 0);
  const tilt = (Number(params.tilt ?? 0) * Math.PI) / 180;
  const mass = Number(params.mass ?? 1);
  const radius = Number(params.radius ?? SUN_RADIUS);
  const tidal = tidalRadius(holeMass, mass, radius);
  const periapsis = beta > 0 && Number.isFinite(beta) ? tidal / beta : 0;
  const chi: Vec3 = [0, spin * Math.sin(tilt), spin * Math.cos(tilt)];
  // Start outside the watch radius: 3 tidal radii, or 8 gravitational radii for a hole so heavy that those are inside it.
  const start = parabolicApproach({ mass: holeMass, chi, pos: [0, 0, 0], vel: [0, 0, 0] }, Math.max(Number(params.start ?? 3.3) * tidal, 12 * holeMass), periapsis);
  if (!start) throw new Error('No orbit could be set up for these numbers.');
  const bodies: Body[] = [hole(holeMass, chi), star('star', start.pos, start.vel, n, mass, radius)];
  return { rig: makeRig(count, bodies, Number(params.condense ?? 1) !== 0, blocksOf(params)), td: dynamicalTime(mass, radius), tidal, periapsisWanted: start.periapsis, holeMass0: holeMass, starMass: mass, starRadius: radius };
}

interface EncounterRun {
  /** Dynamical times after the gas's closest approach to stop at. */
  readonly after: number;
  /** Stop early once this holds. */
  readonly until?: (rig: Rig) => boolean;
  readonly label: string;
}

/** Run an encounter and measure what the plan's Checks ask about. */
async function runEncounter(enc: Encounter, run: EncounterRun): Promise<Record<string, unknown>> {
  const { rig, td, tidal } = enc;
  const started = performance.now();
  let closest = Infinity;
  let closestAt = 0;
  let hadPool = false;
  let poolId = 'star';
  let angMomStart: Vec3 | null = null;
  let firstMass = 0;
  let finalPool: PoolView | null = null;
  let condensedMass = 0;
  let frames = 0;
  /** The core's share of the star against dynamical times since closest approach, about once per dynamical time. */
  const coreTrace: [number, number][] = [];
  for (let guard = 0; guard < 400000; guard++) {
    const gas = rig.fluid.pools().length > 0;
    frame(rig, gas ? budgetFor(rig.fluid, 6) : 1, gas ? Infinity : rig.snapshot.t + 0.02 * Math.max(td, enc.holeMass0));
    frames++;
    if (gas) await rig.fluid.refresh();
    const pools = rig.fluid.pools();
    const pool = pools.find((p) => p.bodyId === 'star') ?? null;
    if (pool) {
      hadPool = true;
      poolId = pool.id;
      finalPool = pool;
      if (pool.t > 0 && rig.fluid.lastReadback) {
        if (!angMomStart && norm(pool.angMom) > 0) {
          angMomStart = pool.angMom;
          firstMass = pool.mass;
        }
        const d = norm(pool.com);
        if (d < closest) {
          closest = d;
          closestAt = pool.t;
        }
        const since = (pool.t - closestAt) / td;
        if (coreTrace.length === 0 || since >= coreTrace[coreTrace.length - 1]![0] + 1) coreTrace.push([fix(since, 3), fix(pool.coreMass / pool.initialMass, 3)]);
      }
    }
    const here = bodyIn(rig.snapshot, 'star');
    if (hadPool && here && !here.ghost && condensedMass === 0) condensedMass = here.mass;
    if (guard % 25 === 0) statusEl.textContent = `${run.label}: ${(rig.snapshot.t / td).toFixed(2)} dynamical times, ${rig.fluid.stats.substeps} substeps.`;
    if (run.until?.(rig)) break;
    if (hadPool && pools.length === 0 && rig.fluid.stats.pools === 0) {
      // The gas is gone: a last frame delivers its last reports.
      frame(rig, 0.001, rig.snapshot.t);
      break;
    }
    if (!hadPool && !here) break;
    if (hadPool && Number.isFinite(closest) && rig.fluid.time > closestAt + run.after * td) break;
    // No gas yet: give the star time to fall in, counted in its own time or the hole's, whichever is longer.
    if (!hadPool && rig.snapshot.t > 40 * Math.max(td, 10 * enc.holeMass0)) break;
  }
  await rig.fluid.refresh();
  // One more frame, so that the reports of that readback reach the worker.
  frame(rig, 0.001, rig.snapshot.t);
  const pool = rig.fluid.pools().find((p) => p.bodyId === 'star') ?? finalPool;
  if (pool) poolId = pool.id;
  const stats = rig.fluid.stats;
  const out: Record<string, unknown> = {
    hadGas: hadPool, frames, substeps: stats.substeps, wallSeconds: fix((performance.now() - started) / 1000, 3),
    dynamicalTimes: fix(rig.snapshot.t / td), tidalRadiusM: fix(tidal / enc.holeMass0), periapsisWantedM: fix(enc.periapsisWanted / enc.holeMass0),
    closestApproachOfGasM: fix(closest / enc.holeMass0), betaOfGas: fix(tidal / closest, 3), lostMass: stats.lostMass, contextLosses,
    encounter: (rig.snapshot.extras[TDE_SYSTEM_ID] as TdeExtra | undefined)?.encounters.map((e) => ({ beta: fix(e.beta, 3), fate: e.fate, state: e.state })) ?? [],
    events: rig.events.filter((e) => e.type === 'resolve-star' || e.type === 'swallowed-whole' || e.type === 'capture').map((e) => e.type),
  };
  if (pool) {
    const tMin = mostBoundReturnTime(enc.holeMass0, enc.starMass, enc.starRadius);
    const curve = rig.fluid.fallback(poolId, { bins: 36, tMin: 0.5 * tMin, tMax: 40 * tMin });
    const direction = (v: Vec3): Vec3 => [v[0] / norm(v), v[1] / norm(v), v[2] / norm(v)];
    let turned = 0;
    if (angMomStart && norm(pool.angMomBound) > 0) {
      const a = direction(angMomStart);
      const b = direction(pool.angMomBound);
      turned = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
    }
    const sum = pool.mass + pool.accreted + pool.absorbed + pool.escaped + pool.lost + pool.condensed;
    Object.assign(out, {
      poolId, particles: pool.count, initialMass: pool.initialMass, firstMass: fix(firstMass, 6),
      boundFraction: fix(pool.bound / pool.initialMass), unboundFraction: fix(pool.unbound / pool.initialMass), coreFraction: fix(pool.coreMass / pool.initialMass),
      accretedFraction: fix(pool.accreted / pool.initialMass), escapedFraction: fix(pool.escaped / pool.initialMass), condensedFraction: fix(pool.condensed / pool.initialMass),
      massBudgetError: fix(sum / pool.initialMass - 1, 3),
      fallbackSlope: curve ? fix(fallbackSlope(curve, 2 * tMin, 10 * tMin)) : null,
      mostBoundReturnDynamicalTimes: fix(tMin / td),
      debrisPlaneTurnedRadians: fix(turned, 4),
      coreSettled: pool.coreSettled,
      coreTrace,
    });
  }
  const holeNow = bodyIn(rig.snapshot, 'hole');
  const starNow = bodyIn(rig.snapshot, 'star');
  Object.assign(out, {
    holeMassGain: holeNow ? holeNow.mass - enc.holeMass0 : null,
    accreteCommandsSum: rig.accreteSent,
    starBody: starNow ? { mass: fix(starNow.mass, 6), ghost: starNow.ghost, distanceInTidalRadii: fix(norm(starNow.pos) / tidal, 3) } : null,
    condensedMass: fix(condensedMass, 6),
  });
  return out;
}

/** The plan's disruption: a star with n = 1.5 at beta = 1 by a hole of a million solar masses. */
async function checkDisrupt(params: Params): Promise<Result> {
  const enc = makeEncounter({ beta: 1, n: 1.5, ...params });
  const m = await runEncounter(enc, { after: Number(params.after ?? 30), label: 'Disruption' });
  enc.rig.dispose();
  const bound = Number(m.boundFraction);
  const slope = Number(m.fallbackSlope);
  // Destroyed: nothing became a star again, no core held steady, and what still passes the core test is melting away.
  const trace = (m.coreTrace as [number, number][] | undefined) ?? [];
  const early = trace.find((c) => c[0] >= 1)?.[1] ?? 1;
  const body = m.starBody as { ghost: boolean } | null;
  const destroyed = m.coreSettled === false && Number(m.condensedFraction) === 0 && body !== null && body.ghost && Number(m.coreFraction) < 0.5 * early;
  return { pass: m.hadGas === true && destroyed && bound >= 0.4 && bound <= 0.6 && Math.abs(slope + 5 / 3) <= 0.3 && Number(m.lostMass) === 0, ...m };
}

/** A weaker pass: the core must come through and be a star again. */
async function checkPartial(params: Params): Promise<Result> {
  const enc = makeEncounter({ beta: 0.6, n: 1.5, ...params });
  const m = await runEncounter(enc, {
    after: Number(params.after ?? 14), label: 'Partial disruption',
    until: (rig) => { const s = bodyIn(rig.snapshot, 'star'); return rig.fluid.pools().some((p) => p.id !== p.bodyId) && s !== null && !s.ghost; },
  });
  enc.rig.dispose();
  const body = m.starBody as { mass: number; ghost: boolean } | null;
  return { pass: m.hadGas === true && body !== null && !body.ghost && body.mass > 0.5 && body.mass < 1 && Number(m.lostMass) === 0, ...m };
}

/** A hole heavy enough that the star must cross the limit of orbits, but not so heavy that it goes in whole: all of the gas is swallowed. */
async function checkPlunge(params: Params): Promise<Result> {
  const enc = makeEncounter({ beta: 0, hole: 5e7, count: 4096, ...params });
  const m = await runEncounter(enc, { after: 40, label: 'Plunge' });
  const gone = bodyIn(enc.rig.snapshot, 'star') === null;
  enc.rig.dispose();
  const gain = Number(m.holeMassGain);
  const sent = Number(m.accreteCommandsSum);
  return { pass: m.hadGas === true && sent > 0.9 && Math.abs(gain - sent) <= 1e-9 * enc.holeMass0 && gone && Number(m.lostMass) === 0, starGone: gone, holeGainOverSent: sent > 0 ? gain / sent : null, ...m };
}

/** Above the Hills mass: no gas at all. */
async function checkSwallow(params: Params): Promise<Result> {
  const enc = makeEncounter({ beta: 0, hole: 1e9, count: 2048, ...params });
  const m = await runEncounter(enc, { after: 1, label: 'Swallowed whole', until: (rig) => bodyIn(rig.snapshot, 'star') === null });
  const gone = bodyIn(enc.rig.snapshot, 'star') === null;
  enc.rig.dispose();
  const events = m.events as string[];
  return { pass: m.hadGas === false && events.includes('swallowed-whole') && !events.includes('resolve-star') && events.includes('capture') && gone, starGone: gone, ...m };
}

/** With spin and a tilted orbit the plane of the bound gas turns; without spin it does not. */
async function checkSpin(params: Params): Promise<Result> {
  const common = { beta: 1.5, n: 1.5, count: 4096, tilt: 60, after: 6, ...params };
  const spun = makeEncounter({ ...common, spin: Number(params.spin ?? 0.9) });
  const a = await runEncounter(spun, { after: Number(common.after), label: 'Spinning hole' });
  spun.rig.dispose();
  const still = makeEncounter({ ...common, spin: 0 });
  const b = await runEncounter(still, { after: Number(common.after), label: 'Hole without spin' });
  still.rig.dispose();
  const turnedSpin = Number(a.debrisPlaneTurnedRadians);
  const turnedNone = Number(b.debrisPlaneTurnedRadians);
  return { pass: turnedSpin > 3e-3 && turnedNone < 1e-3 && turnedSpin > 5 * turnedNone, turnedWithSpin: turnedSpin, turnedWithoutSpin: turnedNone, withSpin: a, withoutSpin: b };
}

/**
 * Several stars at once: three Sun-like n = 1.5 stars thrown at one hole from three directions,
 * arriving one after another, each with its own pool (a quarter of the particles each, as the
 * driver gives when a scene holds three stars). Each must be pulled apart with about half its
 * mass bound, at least two pools must be live at the same time, and no mass may be lost.
 */
async function checkMulti(params: Params): Promise<Result> {
  const count = Number(params.count ?? 16384);
  const holeMass = Number(params.hole ?? 1e6);
  const after = Number(params.after ?? 6);
  const tidal = tidalRadius(holeMass, 1, SUN_RADIUS);
  const td = dynamicalTime(1, SUN_RADIUS);
  const h = { mass: holeMass, chi: [0, 0, 0] as Vec3, pos: [0, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3 };
  const plan: { id: string; start: number; beta: number; radial: Vec3; tangent: Vec3 }[] = [
    { id: 'a', start: 3.3, beta: 1, radial: [1, 0, 0], tangent: [0, 1, 0] },
    { id: 'b', start: 4.2, beta: 1.5, radial: [0, 1, 0.2], tangent: [-1, 0, 0] },
    { id: 'c', start: 5.2, beta: 1.2, radial: [-0.8, -0.5, -0.3], tangent: [0.3, -0.6, 1] },
  ];
  const bodies: Body[] = [hole(holeMass)];
  for (const p of plan) {
    const s = parabolicApproach(h, p.start * tidal, tidal / p.beta, p.radial, p.tangent);
    if (!s) throw new Error(`No orbit for star ${p.id}.`);
    bodies.push(star(p.id, s.pos, s.vel, 1.5));
  }
  const rig = makeRig(count, bodies);
  const started = performance.now();
  // Parabolic fall to periapsis from r: about (sqrt 2 / 3) (r / r_t)^(3/2) dynamical times.
  const tEnd = ((Math.SQRT2 / 3) * Math.max(...plan.map((p) => p.start)) ** 1.5 + after) * td;
  let most = 0;
  const seen = new Map<string, PoolView>();
  const stalled = stallWatch(rig);
  for (let guard = 0; guard < 400000 && rig.snapshot.t < tEnd && !stalled(); guard++) {
    const gas = rig.fluid.pools().length > 0;
    frame(rig, gas ? budgetFor(rig.fluid, 6) : 1, gas ? Math.min(tEnd, Infinity) : Math.min(tEnd, rig.snapshot.t + 0.02 * td));
    if (gas) await rig.fluid.refresh();
    const pools = rig.fluid.pools();
    most = Math.max(most, pools.length);
    for (const p of pools) if (p.t > 0) seen.set(p.bodyId, p);
    if (guard % 25 === 0) statusEl.textContent = `Three stars: ${(rig.snapshot.t / td).toFixed(2)} of ${(tEnd / td).toFixed(1)} dynamical times, ${pools.length} pools.`;
  }
  await rig.fluid.refresh();
  frame(rig, 0.001, rig.snapshot.t);
  for (const p of rig.fluid.pools()) seen.set(p.bodyId, p);
  const stars = plan.map((p) => {
    const pool = seen.get(p.id);
    const body = bodyIn(rig.snapshot, p.id);
    const budget = pool ? (pool.mass + pool.accreted + pool.absorbed + pool.escaped + pool.lost + pool.condensed) / pool.initialMass - 1 : NaN;
    return {
      id: p.id, beta: p.beta, particles: pool?.count ?? 0, boundFraction: pool ? fix(pool.bound / pool.initialMass) : null, coreFraction: pool ? fix(pool.coreMass / pool.initialMass) : null,
      massBudgetError: fix(budget, 3), ghost: body?.ghost ?? null, ghostMass: body ? fix(body.mass, 6) : null,
    };
  });
  const stats = rig.fluid.stats;
  const result: Result = {
    pass: most >= 2 && stars.every((s) => s.particles > 0 && s.boundFraction !== null && s.boundFraction >= 0.35 && s.boundFraction <= 0.65 && Math.abs(s.massBudgetError) < 1e-9 && s.ghost === true) && stats.lostMass === 0,
    poolsAtOnce: most, stars, substeps: stats.substeps, dynamicalTimes: fix(rig.snapshot.t / td), lostMass: stats.lostMass, wallSeconds: fix((performance.now() - started) / 1000, 3), contextLosses,
  };
  rig.dispose();
  return result;
}

/** Frame rate and substeps per frame with the gas stepped inside a frame budget. */
async function checkPerf(params: Params): Promise<Result> {
  const count = Number(params.count ?? 16384);
  const seconds = Number(params.seconds ?? 6);
  const budget = Number(params.budget ?? 11);
  const fluid = createFluid(gfx, { fluidParticles: count }, { condenseCores: false });
  fluid.resolve({ id: 'star', anchorId: 'none', polytrope: 1.5, mass: 1, radius: SUN_RADIUS, pos: [0, 0, 0], vel: [0, 0, 0], temperature: null, count }, (k) => sampleStar(1.5, k, 5));
  const frameTimes: number[] = [];
  let substeps = 0;
  let steppingFrames = 0;
  let lastTime = performance.now();
  const begin = lastTime;
  await new Promise<void>((resolve) => {
    const tick = (): void => {
      const t = performance.now();
      gfx.timers.frame(t);
      frameTimes.push(t - lastTime);
      lastTime = t;
      const r = fluid.step(snapshotOf(fluid.time, []), budget);
      if (fluid.stats.dt > 0) {
        substeps += r.substeps;
        steppingFrames++;
      }
      draw(fluid, [0, 0, 0], 3 * SUN_RADIUS);
      if (t - begin < seconds * 1000) requestAnimationFrame(tick);
      else resolve();
    };
    requestAnimationFrame(tick);
  });
  const sorted = frameTimes.slice(5).sort((a, b) => a - b);
  const mean = sorted.reduce((a, b) => a + b, 0) / Math.max(1, sorted.length);
  const stats = fluid.stats;
  const perFrame = substeps / Math.max(1, steppingFrames);
  const worstDraw = Math.max(stats.densityMs, stats.forceMs) / stats.tiles;
  const result: Result = {
    pass: worstDraw < 50 && perFrame > 0,
    particles: count, budgetMs: budget, gpuTimers: gfx.timers.gpu, framesPerSecond: fix(1000 / mean, 3), meanFrameMs: fix(mean, 3), p95FrameMs: fix(sorted[Math.floor(0.95 * sorted.length)] ?? 0, 3), worstFrameMs: fix(sorted[sorted.length - 1] ?? 0, 3),
    substepsPerFrame: fix(perFrame, 3), densityMs: fix(stats.densityMs, 3), forceMs: fix(stats.forceMs, 3), tiles: stats.tiles, longestDrawMs: fix(worstDraw, 3),
  };
  fluid.dispose();
  return result;
}

/** A long run: disruptions one after another, counting lost contexts. */
async function checkSoak(params: Params): Promise<Result> {
  const seconds = Number(params.seconds ?? 600);
  const begin = performance.now();
  const lossesBefore = contextLosses;
  let runs = 0;
  let substeps = 0;
  let lost = 0;
  while (performance.now() - begin < seconds * 1000) {
    const enc = makeEncounter({ beta: 1 + (runs % 3) * 0.5, n: 1.5, count: Number(params.count ?? 16384) });
    const stop = (): boolean => performance.now() - begin > seconds * 1000;
    const m = await runEncounter(enc, { after: 6, label: `Soak run ${runs + 1}`, until: stop });
    substeps += Number(m.substeps);
    lost += Number(m.lostMass);
    enc.rig.dispose();
    runs++;
  }
  return { pass: contextLosses === lossesBefore && lost === 0, seconds: fix((performance.now() - begin) / 1000, 4), runs, substeps, contextLosses: contextLosses - lossesBefore, lostMass: lost };
}

/**
 * Rev 4: the same star alone and the same disruption with one global step and with per-particle
 * steps, and the differences against stated tolerances. The global runs are the reference. The
 * tolerances: the lone star's half-mass and 90 percent radii agree to 2 percent of themselves and
 * both drift under the plan's 2 percent in energy and 1e-4 in momentum (individual steps break the
 * exact conservation of the leapfrog: Phantom, Price et al. 2018, section 2.2.11, expects energy
 * to about 1e-3 and momentum to about 1e-6 with them, in double precision); the disruption's bound
 * fraction agrees to 0.02 of the star, its fallback slope to 0.15, the remnant's share of the star
 * at 1 and 10 dynamical times to 0.03, and neither loses mass to bad numbers.
 */
async function checkCompare(params: Params): Promise<Result> {
  const lone = { count: params.count ?? 16384, t: params.t ?? 20 };
  const g1 = await checkLone({ ...lone, blocks: 0 });
  const b1 = await checkLone({ ...lone, blocks: 1 });
  const dis = { count: params.count ?? 16384, after: params.after ?? 30 };
  const g2 = await checkDisrupt({ ...dis, blocks: 0 });
  const b2 = await checkDisrupt({ ...dis, blocks: 1 });
  const at = (trace: unknown, td: number): number => ((trace as [number, number][] | undefined) ?? []).find((c) => c[0] >= td)?.[1] ?? Number.NaN;
  const diff = {
    loneHalfMassRadius: fix(Math.abs(Number(b1.halfMassRadiusChange) - Number(g1.halfMassRadiusChange)), 3),
    loneRadius90: fix(Math.abs(Number(b1.radius90Change) - Number(g1.radius90Change)), 3),
    loneEnergyDrift: { global: g1.energyDrift, blocks: b1.energyDrift },
    loneMomentum: { global: g1.momentum, blocks: b1.momentum },
    loneSubsteps: { global: g1.substeps, blocks: b1.substeps, wallSeconds: [g1.wallSeconds, b1.wallSeconds] },
    disruptBound: fix(Math.abs(Number(b2.boundFraction) - Number(g2.boundFraction)), 3),
    disruptSlope: fix(Math.abs(Number(b2.fallbackSlope) - Number(g2.fallbackSlope)), 3),
    disruptCoreAt1: fix(Math.abs(at(b2.coreTrace, 1) - at(g2.coreTrace, 1)), 3),
    disruptCoreAt10: fix(Math.abs(at(b2.coreTrace, 10) - at(g2.coreTrace, 10)), 3),
    disruptSubsteps: { global: g2.substeps, blocks: b2.substeps, wallSeconds: [g2.wallSeconds, b2.wallSeconds] },
  };
  const pass = g1.pass && b1.pass && g2.pass && b2.pass
    && diff.loneHalfMassRadius <= 0.02 && diff.loneRadius90 <= 0.02
    && diff.disruptBound <= 0.02 && diff.disruptSlope <= 0.15 && !(diff.disruptCoreAt1 > 0.03) && !(diff.disruptCoreAt10 > 0.03);
  return { pass, diff, global: { lone: g1, disrupt: g2 }, blocks: { lone: b1, disrupt: b2 } };
}

/**
 * Rev 4: stars thrown one after another at a hole like Sagittarius A* (4e6 solar masses), each
 * asking for the whole pool, as when a visitor throws them one by one: the pool must be shared
 * (the gas already there halved), every star must become gas, and no mass may be lost.
 */
async function checkShare(params: Params): Promise<Result> {
  const count = Number(params.count ?? 16384);
  const holeMass = Number(params.hole ?? 4e6);
  const stars = Number(params.stars ?? 3);
  const after = Number(params.after ?? 3);
  const tidal = tidalRadius(holeMass, 1, SUN_RADIUS);
  const td = dynamicalTime(1, SUN_RADIUS);
  const h = { mass: holeMass, chi: [0, 0, 0] as Vec3, pos: [0, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3 };
  const bodies: Body[] = [hole(holeMass)];
  const starts: number[] = [];
  // Rev 5: `together=1` throws the first star early and the rest together, each asking for
  // `ask` particles (default 4,096), so that all their requests are queued before one readback (review finding 1).
  const together = Number(params.together ?? 0) === 1;
  const ask = Number(params.ask ?? 4096);
  for (let k = 0; k < stars; k++) {
    const angle = (2 * Math.PI * k) / stars;
    const start = together ? (k === 0 ? 3.3 : 4.9) : 3.3 + 1.6 * k;
    starts.push(start);
    const s = parabolicApproach(h, start * tidal, tidal, [Math.cos(angle), Math.sin(angle), 0.1 * k], [-Math.sin(angle), Math.cos(angle), 0]);
    if (!s) throw new Error(`No orbit for star ${k}.`);
    bodies.push(star(`s${k}`, s.pos, s.vel, 1.5));
  }
  // Every star asks for the whole pool, as one thrown into a scene with no other star would.
  const rig = makeRig(count, bodies, true, blocksOf(params), (_s, id) => (together && id !== 's0' ? ask : count));
  const tEnd = ((Math.SQRT2 / 3) * Math.max(...starts) ** 1.5 + after) * td;
  let most = 0;
  const seen = new Map<string, PoolView>();
  const notices: string[] = [];
  const stalled = stallWatch(rig);
  for (let guard = 0; guard < 400000 && rig.snapshot.t < tEnd && !stalled(); guard++) {
    const gas = rig.fluid.pools().length > 0;
    frame(rig, gas ? budgetFor(rig.fluid, 6) : 1, gas ? tEnd : Math.min(tEnd, rig.snapshot.t + 0.02 * td));
    for (const n of rig.driver.notices()) notices.push(n);
    if (gas) await rig.fluid.refresh();
    const pools = rig.fluid.pools();
    most = Math.max(most, pools.length);
    for (const p of pools) if (p.t > 0) seen.set(p.bodyId, p);
    if (guard % 25 === 0) statusEl.textContent = `Shared pool: ${(rig.snapshot.t / td).toFixed(2)} of ${(tEnd / td).toFixed(1)} dynamical times, ${pools.length} pools.`;
  }
  await rig.fluid.refresh();
  frame(rig, 0.001, rig.snapshot.t);
  for (const p of rig.fluid.pools()) seen.set(p.bodyId, p);
  const out = [...Array(stars).keys()].map((k) => {
    const pool = seen.get(`s${k}`);
    const budget = pool ? (pool.mass + pool.accreted + pool.absorbed + pool.escaped + pool.lost + pool.condensed) / pool.initialMass - 1 : NaN;
    return { id: `s${k}`, particles: pool?.count ?? 0, particleMass: pool ? fix(pool.particleMass, 4) : null, boundFraction: pool ? fix(pool.bound / pool.initialMass) : null, massBudgetError: fix(budget, 3), lost: pool ? pool.lost : null };
  });
  const refused = notices.filter((n) => n.includes('flies on as a point'));
  const stats = rig.fluid.stats;
  const result: Result = {
    pass: most === stars && out.every((s) => s.particles > 0 && Math.abs(s.massBudgetError) < 1e-3) && refused.length === 0,
    poolsAtOnce: most, stars: out, notices, lostMass: stats.lostMass, substeps: stats.substeps, dynamicalTimes: fix(rig.snapshot.t / td),
  };
  rig.dispose();
  return result;
}

/**
 * Rev 5: the wake pass at its worst. A star of `count` particles (default 16,384) on per-particle
 * steps; one tick that kicks every particle with every one flagged a waker, so that each
 * fragment of the wake pass scans the whole pool. The last wake draw is timed by the CPU between
 * two waits for the GPU (an upper bound); `repeat` times, the largest kept. The plan's limit for one
 * draw is about 50 ms (AGENTS.md, the GPU watchdog).
 */
async function checkWake(params: Params): Promise<Result> {
  const count = Number(params.count ?? 16384);
  const repeat = Number(params.repeat ?? 5);
  const times: number[] = [];
  for (let k = 0; k < repeat; k++) {
    const fluid = createFluid(gfx, { fluidParticles: count }, { condenseCores: false, blockSteps: true });
    const empty = snapshotOf(0, []);
    fluid.resolve({ id: 'star', anchorId: 'none', polytrope: 1.5, mass: 1, radius: SUN_RADIUS, pos: [0, 0, 0], vel: [0, 0, 0], temperature: null, count }, sampleStar(1.5, count, 3 + k));
    fluid.substepExact(empty, 0);
    const td = dynamicalTime(1, SUN_RADIUS);
    const got = await fluid.blockScriptExact(empty, 1e-3 * td, (tick) => (tick < 1 ? [1e-3 * td, 1e-3 * td, true] : null));
    if (got) times.push(got.wakeMs);
    fluid.dispose();
  }
  const worst = Math.max(...times);
  return { pass: times.length === repeat && worst < 50, particles: count, wakeMs: times.map((t) => fix(t, 3)), worstMs: fix(worst, 3), limitMs: 50 };
}

const CHECKS: Record<string, (params: Params) => Promise<Result>> = {
  compare: checkCompare, share: checkShare, wake: checkWake,
  selftest: checkSelfTest, lone: checkLone, disrupt: checkDisrupt, partial: checkPartial, plunge: checkPlunge, swallow: checkSwallow, spin: checkSpin, multi: checkMulti, perf: checkPerf, soak: checkSoak,
};

// ---------------------------------------------------------------- the view

/** Draw the particles on the canvas, looking down the z axis at `centre` (scene), `extent` sim lengths from the middle to the edge. */
function draw(fluid: Fluid, centre: Vec3, extent: number): void {
  gfx.bind(null);
  gfx.clear(0, 0, 0, 1);
  const tex = fluid.textures;
  const scale = fluid.scale;
  if (!tex || !scale) return;
  const cx = (centre[0] - tex.anchor[0]) / tex.unit;
  const cy = (centre[1] - tex.anchor[1]) / tex.unit;
  const s = tex.unit / extent;
  // Typical specific energy of the first star's gas, G M / R in c^2, sets the colour scale.
  fluid.drawDebug([1, 0, 0, -cx], [0, 1, 0, -cy], s, s, 2, 0.6 / scale.G);
}

interface Live {
  readonly kind: string;
  readonly rig: Rig | null;
  readonly fluid: Fluid;
  readonly td: number;
  energy0: number | null;
}

let live: Live | null = null;
let paused = false;
let follow = true;
let busy = false;

function startScene(): void {
  if (busy) return;
  live?.rig?.dispose();
  if (live && !live.rig) live.fluid.dispose();
  const kind = text('scene');
  const count = num('count');
  const n = num('model') === 3 ? 3 : 1.5;
  const beta = num('beta');
  const spin = num('spin');
  const td = dynamicalTime(1, SUN_RADIUS);
  if (kind === 'lone' || kind === 'collide') {
    const fluid = createFluid(gfx, { fluidParticles: count }, { condenseCores: false });
    if (kind === 'lone') fluid.resolve({ id: 'star', anchorId: 'none', polytrope: n, mass: 1, radius: SUN_RADIUS, pos: [0, 0, 0], vel: [0, 0, 0], temperature: null, count }, (k) => sampleStar(n, k, 5));
    else {
      // Two equal stars falling together from rest far apart, a little off centre.
      const v = Math.sqrt(1 / (4 * SUN_RADIUS));
      fluid.resolve({ id: 'a', anchorId: 'none', polytrope: n, mass: 1, radius: SUN_RADIUS, pos: [-2 * SUN_RADIUS, -0.3 * SUN_RADIUS, 0], vel: [v, 0, 0], temperature: null, count: count / 2 }, (k) => sampleStar(n, k, 5));
      fluid.resolve({ id: 'b', anchorId: 'none', polytrope: n, mass: 1, radius: SUN_RADIUS, pos: [2 * SUN_RADIUS, 0.3 * SUN_RADIUS, 0], vel: [-v, 0, 0], temperature: null, count: count / 2 }, (k) => sampleStar(n, k, 6));
    }
    live = { kind, rig: null, fluid, td, energy0: null };
    return;
  }
  let enc: Encounter;
  if (kind === 'compact') {
    // A star as compact as a white dwarf round a hole two thousand times its mass: the tidal radius is twenty gravitational radii and the gas is back within a hundred dynamical times.
    enc = makeEncounter({ beta, n, count, spin, tilt: spin > 0 ? 45 : 0, hole: 2000, mass: 1, radius: 40000 / Math.cbrt(2000) });
  } else enc = makeEncounter({ beta, n, count: kind === 'two' ? count : count, spin, tilt: spin > 0 ? 45 : 0 });
  if (kind === 'two') {
    // A second star on the same path, a little behind and to one side.
    const first = bodyIn(enc.rig.snapshot, 'star')!;
    const i = enc.rig.snapshot.meta.findIndex((m) => m.id === 'star');
    const vel: Vec3 = [enc.rig.snapshot.state[i * 12 + 3]!, enc.rig.snapshot.state[i * 12 + 4]!, enc.rig.snapshot.state[i * 12 + 5]!];
    enc.rig.core.handle({ type: 'addBody', body: star('star2', [first.pos[0] * 1.08, first.pos[1] + 12 * SUN_RADIUS, 0], vel, n) });
  }
  live = { kind, rig: enc.rig, fluid: enc.rig.fluid, td: enc.td, energy0: null };
}

function row(table: HTMLTableElement, cells: string[], cls?: string): void {
  const tr = table.insertRow();
  cells.forEach((c, i) => {
    const td = tr.insertCell();
    td.textContent = c;
    if (cls && i === cells.length - 1) td.className = cls;
  });
}

function readouts(l: Live, substeps: number): void {
  const stats = l.fluid.stats;
  const pools = l.fluid.pools();
  readoutsEl.replaceChildren();
  const t = l.rig ? l.rig.snapshot.t : l.fluid.time;
  row(readoutsEl, ['Time', `${(t / l.td).toFixed(3)} dynamical times`]);
  row(readoutsEl, ['Time step', `${(stats.dt / l.td).toExponential(2)} dynamical times`]);
  row(readoutsEl, ['Substeps', `${stats.substeps} (${substeps} this frame)`]);
  row(readoutsEl, ['Step time', `density ${stats.densityMs.toFixed(2)} ms, forces ${stats.forceMs.toFixed(2)} ms, ${stats.tiles} band(s)`]);
  row(readoutsEl, ['Particles alive', `${stats.particles} of ${stats.capacity}`]);
  for (const p of pools) {
    const e = p.kinetic + p.thermal + p.potential;
    if (l.energy0 === null && p.t > 0) l.energy0 = e;
    const f = (x: number): string => `${((100 * x) / p.initialMass).toFixed(1)}%`;
    row(readoutsEl, [`Gas of ${p.id}`, `core ${f(p.coreMass)}, bound ${f(p.bound)}, leaving ${f(p.unbound)}, swallowed ${f(p.accreted)}, gone ${f(p.escaped)}`]);
    row(readoutsEl, ['Energy', `motion ${p.kinetic.toExponential(3)}, heat ${p.thermal.toExponential(3)}, gravity ${p.potential.toExponential(3)}${l.energy0 && pools.length === 1 ? `, change ${((e / l.energy0 - 1) * 100).toFixed(3)}%` : ''}`]);
    row(readoutsEl, ['Momentum', `${(norm(p.momentum) / Math.sqrt(1 / SUN_RADIUS)).toExponential(2)} of the star's mass times its own speed`]);
  }
  if (l.rig) {
    const extra = l.rig.snapshot.extras[TDE_SYSTEM_ID] as TdeExtra | undefined;
    for (const e of extra?.encounters ?? []) row(readoutsEl, [`Pass of ${e.bodyId}`, `penetration ${e.beta.toFixed(2)}, ${e.fate}, ${e.state}`]);
    const h = bodyIn(l.rig.snapshot, 'hole');
    if (h) row(readoutsEl, ['Hole', `${h.mass.toPrecision(10)} solar masses`]);
  }
  if (stats.lostMass > 0) row(readoutsEl, ['Lost to bad numbers', `${stats.lostMass.toExponential(2)} solar masses`], 'fail');
}

function tick(): void {
  requestAnimationFrame(tick);
  const now = performance.now();
  gfx.timers.frame(now);
  if (!live || busy || gfx.lost) return;
  let substeps = 0;
  let active = false;
  if (!paused) {
    if (live.rig) {
      const r = frame(live.rig, 8, live.rig.fluid.pools().length > 0 ? Infinity : live.rig.snapshot.t + 0.01 * live.td);
      substeps = r.substeps;
      active = r.active;
    } else {
      const r = live.fluid.step(snapshotOf(live.fluid.time, []), 8);
      substeps = r.substeps;
      active = r.active;
    }
  }
  window.sphLive = { workerTime: live.rig ? live.rig.snapshot.t / live.td : live.fluid.time / live.td, fluidTime: live.fluid.time / live.td, pools: live.fluid.pools().length, active, substeps: live.fluid.stats.substeps };
  const pools = live.fluid.pools();
  let centre: Vec3 = [0, 0, 0];
  let extent = 3 * SUN_RADIUS;
  if (pools.length > 0) {
    const biggest = pools.reduce((a, b) => (b.count > a.count ? b : a));
    const spread = Math.max(2 * SUN_RADIUS, 2.2 * live.fluid.radiusOf(biggest.id, 0.95));
    if (follow || !live.rig) {
      // The read-out is a few substeps old and the star is fast: carry its centre forward to now.
      const lag = live.fluid.time - biggest.t;
      centre = [biggest.com[0] + biggest.comVel[0] * lag, biggest.com[1] + biggest.comVel[1] * lag, biggest.com[2] + biggest.comVel[2] * lag];
      extent = spread;
    } else extent = 1.15 * (norm(biggest.com) + spread);
  } else if (live.rig) {
    const s = bodyIn(live.rig.snapshot, 'star');
    if (s) extent = 1.2 * norm(s.pos);
  }
  draw(live.fluid, centre, extent);
  readouts(live, substeps);
  statusEl.textContent = paused ? 'Paused.' : pools.length > 0 ? 'Gas is being stepped.' : live.rig ? 'The star is still a point: it becomes gas within three tidal radii.' : 'Waiting for the first readback.';
}

async function run(name: string, params: Params = {}): Promise<Result> {
  const check = CHECKS[name];
  if (!check) throw new Error(`There is no check named "${name}".`);
  busy = true;
  try {
    const result = await check(params);
    window.sphDev!.results[name] = result;
    row(checksEl, [name, result.pass ? 'pass' : 'FAIL'], result.pass ? 'pass' : 'fail');
    logEl.textContent = JSON.stringify(result, null, 1);
    return result;
  } finally {
    busy = false;
  }
}

window.sphDev = { run, results: {} };
document.getElementById('start')!.addEventListener('click', startScene);
document.getElementById('pause')!.addEventListener('click', () => { paused = !paused; });
document.getElementById('view')!.addEventListener('click', (e) => {
  follow = !follow;
  (e.currentTarget as HTMLButtonElement).textContent = follow ? 'Show the hole too' : 'Follow the gas';
});
document.getElementById('selftest')!.addEventListener('click', () => { void run('selftest').catch((e: unknown) => { logEl.textContent = String(e); }); });

const query = new URLSearchParams(location.search);
const asked = query.get('check');
if (asked) {
  const params: Params = {};
  query.forEach((value, key) => { if (key !== 'check') params[key] = Number.isNaN(Number(value)) ? value : Number(value); });
  run(asked, params).then((r) => { window.sphCheck = r; }, (e: unknown) => { window.sphCheck = { error: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) }; });
} else {
  for (const [key, id] of [['scene', 'scene'], ['beta', 'beta'], ['count', 'count'], ['model', 'model'], ['spin', 'spin']] as const) {
    const v = query.get(key);
    if (v !== null) (document.getElementById(id) as HTMLInputElement).value = v;
  }
  paused = query.get('paused') === '1';
  follow = query.get('follow') !== '0';
  document.getElementById('view')!.textContent = follow ? 'Show the hole too' : 'Follow the gas';
  startScene();
}
requestAnimationFrame(tick);

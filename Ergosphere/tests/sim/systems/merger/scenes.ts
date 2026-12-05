// Scenes and helpers for the tests of the merger system and the wave system (plan T25): a pair
// of holes a given number of orbits before the merger model takes it over, a core that hosts
// the two systems, and a run that gathers events and counts steps.
//
// The one thing to know before changing anything: this file is not named *.test.ts on purpose,
// so importing it registers no tests twice. The pairs are placed with plan T24's `skipTo`, which
// integrates the pair with the simulation's own forces, so "N orbits before hand-over" stays
// true when plan T07 changes those forces.
import { type Vec3 } from '../../../../src/contracts/math';
import { type Body, type Scene } from '../../../../src/contracts/scene';
import { type SimEvent, type SimSnapshot, type SimSystemDef } from '../../../../src/contracts/sim';
import { skipTo } from '../../../../src/physics/merger/index';
import { MERGER_SYSTEM_ID, SimCore } from '../../../../src/sim/core/core';
import { waveSystemDef } from '../../../../src/sim/systems/gw/engine';
import { GW_SYSTEM_ID, isGwExtra, type GwExtra } from '../../../../src/sim/systems/gw/wire';
import { createMergerSystem, mergerSystemDef, type MergerSystem } from '../../../../src/sim/systems/merger/engine';
import { isMergerExtra, type MergerExtra } from '../../../../src/sim/systems/merger/wire';
import { systems as spinSystems } from '../../../../src/sim/systems/spin/system';

const spinSystemDef = spinSystems[0]!;
import { hole, sceneOf } from '../../core/scenes';

export interface PairOptions {
  readonly chi1?: Vec3;
  readonly chi2?: Vec3;
  /** Angle of hole 1 from hole 2 in the x-y plane at the start. */
  readonly phase?: number;
  readonly others?: readonly Body[];
}

/** Two holes `orbits` orbits before hand-over, their centre of mass at rest at the origin, orbiting in the x-y plane. Ids 'a' (mass `m1`) and 'b'. */
export function pairScene(m1: number, m2: number, orbits: number, opts: PairOptions = {}): Scene {
  const s = skipTo({ m1, m2, ...(opts.chi1 ? { chi1: opts.chi1 } : {}), ...(opts.chi2 ? { chi2: opts.chi2 } : {}), ...(opts.phase !== undefined ? { phase: opts.phase } : {}) }, orbits);
  const m = m1 + m2;
  const f1 = m2 / m;
  const f2 = -m1 / m;
  return sceneOf([
    hole('a', m1, [f1 * s.pos[0], f1 * s.pos[1], f1 * s.pos[2]], [f1 * s.vel[0], f1 * s.vel[1], f1 * s.vel[2]], opts.chi1 ?? [0, 0, 0]),
    hole('b', m2, [f2 * s.pos[0], f2 * s.pos[1], f2 * s.pos[2]], [f2 * s.vel[0], f2 * s.vel[1], f2 * s.vel[2]], opts.chi2 ?? [0, 0, 0]),
    ...(opts.others ?? []),
  ]);
}

/** A core hosting the merger system and the wave system, with a scene loaded. */
export function mergerCore(scene: Scene): SimCore {
  return hosted(scene).core;
}

/**
 * The same, with a way to reach the merger system of the scene loaded last (systems are made
 * afresh at every load). The spin system (plan T07 Rev 6) runs too, as in the app, so spins turn
 * on the way in; `spins: false` leaves it out.
 */
export function hosted(scene: Scene, opts: { readonly spins?: boolean } = {}): { readonly core: SimCore; readonly merger: () => MergerSystem } {
  let system: MergerSystem | null = null;
  const def: SimSystemDef = { ...mergerSystemDef, create: (world) => (system = createMergerSystem(world)) };
  const core = new SimCore({ systems: opts.spins === false ? [def, waveSystemDef] : [spinSystemDef, def, waveSystemDef] });
  core.handle({ type: 'load', scene });
  return { core, merger: () => system! };
}

export function gwOf(snap: SimSnapshot): GwExtra {
  const g = snap.extras[GW_SYSTEM_ID];
  if (!isGwExtra(g)) throw new Error('no wave history in the snapshot');
  return g;
}

export function mergerOf(snap: SimSnapshot): MergerExtra {
  const m = snap.extras[MERGER_SYSTEM_ID];
  if (!isMergerExtra(m)) throw new Error('no merger payload in the snapshot');
  return m;
}

export interface RunLog {
  readonly events: SimEvent[];
  readonly snapshots: SimSnapshot[];
  steps: number;
  last: SimSnapshot;
}

/** Advance in slices of `slice` until `until`, or until `stop` says so, keeping every snapshot's events. */
export function runLogged(core: SimCore, until: number, slice: number, stop?: (snap: SimSnapshot, log: RunLog) => boolean, keep = false): RunLog {
  const first = core.handle({ type: 'advance', until: core.world.t, budgetMs: Infinity }) as SimSnapshot;
  const log: RunLog = { events: [...first.events], snapshots: keep ? [first] : [], steps: 0, last: first };
  while (core.world.t < until) {
    const snap = core.handle({ type: 'advance', until: Math.min(core.world.t + slice, until), budgetMs: Infinity }) as SimSnapshot;
    log.events.push(...snap.events);
    log.steps += snap.diag.steps;
    log.last = snap;
    if (keep) log.snapshots.push(snap);
    if (stop && stop(snap, log)) break;
  }
  return log;
}

export const eventTypes = (events: readonly SimEvent[]): string[] => events.map((e) => e.type);

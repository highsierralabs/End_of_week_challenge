// The main-thread half of tidal disruption (plan T22): it listens to the worker's events in each
// snapshot, turns a star into gas when the worker asks, steps the fluid, and sends the fluid's
// reports back as commands. The app shell calls `frame` once per animation frame and needs to
// know nothing else about how the two halves talk.
//
// The one thing to know before changing anything: the events of a snapshot must be acted on
// once. The app may hand the same snapshot to `frame` on several frames (the worker did not
// answer in time), so events are taken only from a snapshot not seen before; acting twice on a
// `resolve-star` would give a star that has since been retired a second life.
import { type SimCommand, type SimSnapshot, BODY_STRIDE, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL } from '../contracts/sim';
import { type SphPoolSpec } from '../contracts/sph';
import { sampleCloud, sampleStar, type ParticleSet } from '../physics/tidal/index';
import { TDE_SYSTEM_ID, comparableNotice, type TdeExtra, type TdePayload, type TdeResolving } from '../sim/systems/tde/protocol';
import { coolingMode, shockHeatingOf, type CoolingMode } from './cooling';
import { type Fluid, type StepResult } from './fluid';
import { particlesFor } from './layout';

/** The share of a frame the gas may take, the rest being the picture's. */
export const FLUID_FRAME_SHARE = 0.7;

/**
 * GPU milliseconds to give the gas each frame at a tier's frame rate: at 60 fps about 11.7 ms,
 * two substeps of 16,384 particles on the development GPU, leaving about 5 ms for the lens pass
 * and the rest of the picture.
 */
export function fluidFrameBudgetMs(targetFps: number): number {
  return Number.isFinite(targetFps) && targetFps > 0 ? (FLUID_FRAME_SHARE * 1000) / targetFps : FLUID_FRAME_SHARE * 1000 / 60;
}

export interface TdeDriverOptions {
  /** Mixed with the body's id into the seed of its particle set. Default 1. */
  readonly seed?: number;
  /** Particles to ask for when a body is resolved. Default: `particlesFor` the fluid's capacity and the scene's stars and clouds. */
  readonly particles?: (snapshot: SimSnapshot, bodyId: string) => number;
  /** Where the cooling choice comes from (Rev 2). Default: the shared choice of cooling.ts, which the disruption panel sets. */
  readonly cooling?: () => CoolingMode;
}

export interface TdeDriver {
  /**
   * Once per frame, with the newest snapshot: act on its events, step the gas for at most
   * `wallBudgetMs` of GPU time and not past simulation time `until`, and send what the gas
   * reported. While the result is `active`, advance the worker to `fluid.time` and no further.
   */
  frame(snapshot: SimSnapshot, wallBudgetMs: number, until?: number): StepResult;
  /** Sentences for the visitor made since the last call: a body given fewer particles, or refused. */
  notices(): string[];
  /** A new scene was loaded: forget every pool. */
  reset(): void;
}

/** A stable 32-bit number from a string (FNV-1a), so that the same body gives the same particles on every machine. */
function hash(text: string, seed: number): number {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function createTdeDriver(fluid: Fluid, send: (command: SimCommand) => void, options: TdeDriverOptions = {}): TdeDriver {
  const seed = options.seed ?? 1;
  const said: string[] = [];
  let lastSnapshot: SimSnapshot | null = null;
  let lastTime = -Infinity;
  let lastRev = -1;
  /** The worker's scene number the gas belongs to (`TdeExtra.scene`); null before any. */
  let scene: number | null = null;
  /** Stars already handed to the fluid, by scene, id and the time they were turned into gas. */
  const asked = new Set<string>();

  function resolve(snapshot: SimSnapshot, bodyId: string, anchorId: string, start: TdeResolving | null): void {
    const i = snapshot.meta.findIndex((m) => m.id === bodyId);
    if (i < 0) return;
    const meta = snapshot.meta[i]!;
    const k = i * BODY_STRIDE;
    const s = snapshot.state;
    const mass = s[k + OFF_MASS] ?? 0;
    const radius = s[k + OFF_RADIUS] ?? 0;
    const cloud = meta.kind === 'cloud';
    const polytrope = cloud ? null : meta.polytrope ?? 3;
    const temperature = cloud ? meta.temperature ?? 1e4 : null;
    const candidates = snapshot.meta.filter((m) => m.kind === 'star' || m.kind === 'cloud').length;
    const count = options.particles ? options.particles(snapshot, bodyId) : particlesFor(fluid.stats.capacity, candidates);
    const spec: SphPoolSpec = {
      id: bodyId, anchorId, polytrope, mass, radius,
      pos: start ? start.pos : [s[k + OFF_POS] ?? 0, s[k + OFF_POS + 1] ?? 0, s[k + OFF_POS + 2] ?? 0],
      vel: start ? start.vel : [s[k + OFF_VEL] ?? 0, s[k + OFF_VEL + 1] ?? 0, s[k + OFF_VEL + 2] ?? 0],
      temperature, count,
    };
    const particleSeed = hash(bodyId, seed);
    const make = (n: number): ParticleSet => (cloud ? sampleCloud(radius, mass, temperature ?? 1e4, n, particleSeed) : sampleStar(polytrope ?? 3, n, particleSeed));
    const result = fluid.resolve(spec, make, start ? start.t : undefined);
    if (result.notice) said.push(result.notice);
  }

  return {
    frame(snapshot, wallBudgetMs, until = Infinity) {
      if (snapshot !== lastSnapshot) {
        // Another scene: none of the gas belongs to it. The worker numbers its scenes; snapshots
        // arrive in order, so once one of a new scene is seen no older one follows. Without the
        // number (the worker's system is switched off), time running backwards is the sign.
        const extra = snapshot.extras[TDE_SYSTEM_ID] as TdeExtra | undefined;
        if (extra && typeof extra.scene === 'number') {
          if (scene !== null && extra.scene !== scene) {
            fluid.reset();
            asked.clear();
          }
          scene = extra.scene;
        } else if (snapshot.t < lastTime) fluid.reset();
        lastTime = snapshot.t;
        lastSnapshot = snapshot;
        // The worker turns no star into gas until it has heard that this fluid exists, and it
        // forgets that with every scene loaded: say it again whenever its read-out says otherwise.
        if (extra && (extra.heard !== true || extra.fluid !== fluid.available)) {
          const ready: TdePayload = { kind: 'ready', available: fluid.available };
          send({ type: 'report', system: TDE_SYSTEM_ID, payload: ready });
        }
        // The worker lists every star waiting for its gas, with its state at the moment it asked,
        // in every snapshot until the gas reports: so a snapshot the app never showed loses nothing.
        // Without the list (an older worker), the events.
        if (extra && Array.isArray(extra.resolving)) {
          for (const r of extra.resolving) {
            const key = `${extra.scene}|${r.bodyId}|${r.t}`;
            if (asked.has(key)) continue;
            asked.add(key);
            resolve(snapshot, r.bodyId, r.anchorId, r);
          }
        } else for (const event of snapshot.events) if (event.type === 'resolve-star') resolve(snapshot, event.bodyId, event.anchorId, null);
        // Rev 7: a star too heavy for the hole to tear apart is said once per approach.
        if (extra && Array.isArray(extra.encounters)) {
          for (const e of extra.encounters) {
            if (!e.comparable) continue;
            const key = `comparable|${extra.scene}|${e.bodyId}|${e.t}`;
            if (asked.has(key)) continue;
            asked.add(key);
            const name = (id: string): string => snapshot.meta.find((m) => m.id === id)?.name ?? id;
            said.push(comparableNotice(name(e.bodyId), name(e.heavyId)));
          }
        }
        if (snapshot.rev !== lastRev) {
          lastRev = snapshot.rev;
          // A ghost the visitor deleted takes its gas with it.
          for (const pool of fluid.pools()) {
            if (pool.id === pool.bodyId && !snapshot.meta.some((m) => m.id === pool.bodyId)) fluid.retire(pool.id);
          }
        }
      }
      // The visitor's cooling choice (cooling.ts), from the next substep on.
      fluid.setShockHeating(shockHeatingOf((options.cooling ?? coolingMode)()));
      const result = fluid.step(snapshot, wallBudgetMs, until);
      for (const refusal of fluid.refusals()) {
        const payload: TdePayload = { kind: 'refused', scene: scene ?? -1, bodyId: refusal.bodyId, reason: refusal.reason };
        send({ type: 'report', system: TDE_SYSTEM_ID, payload });
      }
      const reports = fluid.reports();
      if (reports.length > 0) {
        // The hole takes the swallowed gas's energy at infinity with its sign (Rev 5: negative from a
        // spinning hole's ergosphere lowers its mass, as the point-body capture does).
        for (const r of reports) for (const a of r.accreted) if (a.mass !== 0 && Number.isFinite(a.mass)) send({ type: 'accrete', holeId: a.holeId, mass: a.mass, angMom: a.angMom });
        const payload: TdePayload = { kind: 'pools', scene: scene ?? -1, reports };
        send({ type: 'report', system: TDE_SYSTEM_ID, payload });
      }
      return result;
    },

    notices() {
      return said.splice(0);
    },

    reset() {
      fluid.reset();
      asked.clear();
      lastSnapshot = null;
      lastTime = -Infinity;
      lastRev = -1;
      scene = null;
    },
  };
}

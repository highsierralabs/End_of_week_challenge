// The debris layer (plan T33 Rev 2, backlog B11): the planets the Roche system has torn apart
// (src/sim/systems/roche), each laid out as a cloud of test particles where and as the planet was,
// stepped on the GPU with the swarm's engine and drawn with the swarm's points, so the cloud
// shears into a stream and, round a hole, a ring.
//
// The one thing to know before changing anything: a cloud starts at the moment the planet was
// torn, which is earlier than the snapshot that brings the news (inside the last advance). The
// layer lays the cloud out about the primary as it was then, and its first step runs from that
// moment to the snapshot's time, with the other bodies taken back along their velocities over
// that interval (`primeMemory`). An engine is compiled ahead (`warm`) as soon as the scene has a
// planet: a cloud laid out while its programs compile would wait, and its first step would then
// span many frames. Up to DEBRIS_CLOUDS clouds live at once; another one replaces the oldest. A
// new scene, or time running backwards, clears them all; a photo's held frame is not time running
// backwards (Rev 3, as in layer.ts): it draws the clouds as they were pinned, steps nothing and
// clears nothing.
import { type Vec3 } from '../../contracts/math';
import { type FrameContext, type QualityTier, type RenderLayer } from '../../contracts/render';
import { BODY_STRIDE, OFF_POS, OFF_VEL, type SimSnapshot } from '../../contracts/sim';
import { type Gfx } from '../../gfx/index';
import { ROCHE_SYSTEM_ID, type RocheDisruption, type RocheExtra } from '../../sim/systems/roche/protocol';
import { DEBRIS_COUNTS, debrisColour, debrisSeed, sampleDebris } from '../../swarm/debris';
import { buildFrameField, type BodyMemory } from '../../swarm/field';
import { SWARM_ETA, SWARM_MAX_SUBSTEPS, type SwarmField } from '../../swarm/integrate';
import { type SwarmLook } from '../../swarm/specs';
import { createFlatView } from '../bodies/view';
import { drawSwarmPoints, stageViewport } from './draw';
import { createPointUniforms, createSwarmEngine, type SwarmEngine } from './engine';
import { createStepUniforms, packStep } from './pack';

/** Clouds alive at once. */
export const DEBRIS_CLOUDS = 4;
/** Linear radiance of one debris point at its brightest channel, and its size in CSS pixels. */
const DEBRIS_GAIN = 1;
const DEBRIS_SIZE_PX = 1.3;
const READ_EVERY = 60;

/** What the debris layer did lately, for checks and scripts (also `globalThis.ergosphereDebris`). */
export const debrisStats = {
  clouds: 0,
  particles: 0,
  /** From the last readback (about once a second), over all clouds. */
  alive: 0,
  /** Mean distance of the newest cloud's live pieces from its primary, in Roche limits (from the last readback). */
  spread: 0,
  /** Ids of the planets whose debris is drawn. */
  bodies: [] as string[],
  gpuMs: null as number | null,
  available: true,
};

interface Cloud {
  readonly key: string;
  readonly record: RocheDisruption;
  readonly engine: SwarmEngine;
  readonly count: number;
  readonly unit: number;
  readonly looks: readonly SwarmLook[];
  readonly memory: BodyMemory;
  anchor: Vec3 | null;
  field: SwarmField;
  lastT: number;
  frames: number;
  alive: number;
  /** Rev 3: what was pinned for a photo's held frame. */
  pin: { snapshot: SimSnapshot; anchor: Vec3 | null; field: SwarmField } | null;
}

/** The Roche system's payload of a snapshot, or null when the system is not in the build. */
export function rocheExtraOf(snapshot: SimSnapshot): RocheExtra | null {
  const x = snapshot.extras[ROCHE_SYSTEM_ID] as RocheExtra | undefined;
  return x && typeof x.scene === 'number' && Array.isArray(x.disruptions) ? x : null;
}

/**
 * The bodies of `snapshot` as they were at the earlier time `t`, taken back along their present
 * velocities, with the primary's recorded state put in exactly: the memory a cloud's first step
 * starts from.
 */
export function primeMemory(snapshot: SimSnapshot, record: RocheDisruption, memory: BodyMemory): void {
  memory.clear();
  const back = snapshot.t - record.t;
  for (let i = 0; i < snapshot.n; i++) {
    const k = i * BODY_STRIDE;
    const s = snapshot.state;
    const vel: Vec3 = [s[k + OFF_VEL]!, s[k + OFF_VEL + 1]!, s[k + OFF_VEL + 2]!];
    memory.set(snapshot.meta[i]!.id, { pos: [s[k + OFF_POS]! - vel[0] * back, s[k + OFF_POS + 1]! - vel[1] * back, s[k + OFF_POS + 2]! - vel[2] * back], vel });
  }
  memory.set(record.primaryId, { pos: [...record.primaryPos], vel: [...record.primaryVel] });
}

export function createDebris(gfx: Gfx): RenderLayer {
  const clouds: Cloud[] = [];
  const spare: SwarmEngine[] = [];
  const seen = new Set<string>();
  let scene: number | null = null;
  let lastT = -Infinity;
  let lastRev = -1;
  let tier: QualityTier | null = null;
  // Rev 3: the snapshots stepped to and the newest of them (see layer.ts).
  const stepped = new WeakSet<SimSnapshot>();
  let current: SimSnapshot | null = null;
  const viewport = new Int32Array(4);
  const step = createStepUniforms();
  const point = createPointUniforms();
  const view = createFlatView();
  (globalThis as { ergosphereDebris?: typeof debrisStats }).ergosphereDebris = debrisStats;
  // After a lost context the textures are empty: the clouds are gone.
  const offRestore = gfx.onRestore(() => clear());

  function clear(): void {
    for (const c of clouds) spare.push(c.engine);
    clouds.length = 0;
    seen.clear();
  }

  /** An engine of the tier's size kept ready, so that its programs have compiled before a planet is torn. */
  function warm(count: number): SwarmEngine | null {
    let e = spare.find((x) => x.capacity >= count) ?? null;
    if (!e) {
      e = createSwarmEngine(gfx, count);
      debrisStats.available = e !== null;
      if (e) spare.push(e);
    }
    return e;
  }

  /** Lay a cloud out, or return false to try again next frame (the engine's programs are still compiling). */
  function lay(snapshot: SimSnapshot, sceneNo: number, record: RocheDisruption, count: number): boolean {
    const key = `${sceneNo}:${record.seq}`;
    if (!(record.t <= snapshot.t) || !(record.rocheLimit > 0)) {
      seen.add(key);
      return true;
    }
    const ready = warm(count);
    if (!ready) {
      seen.add(key);
      return true;
    }
    if (!ready.ready) return false;
    seen.add(key);
    spare.splice(spare.indexOf(ready), 1);
    if (clouds.length >= DEBRIS_CLOUDS) spare.push(clouds.shift()!.engine);
    const engine = ready;
    const unit = record.rocheLimit;
    const sample = sampleDebris(record, count, debrisSeed(sceneNo, record.seq));
    const n = engine.capacity;
    const pos = new Float32Array(4 * n);
    const vel = new Float32Array(4 * n);
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < 3; c++) {
        pos[4 * i + c] = sample.pos[3 * i + c]! / unit;
        vel[4 * i + c] = record.primaryVel[c]! + sample.vel[3 * i + c]!;
      }
      pos[4 * i + 3] = 1;
    }
    engine.seed(pos, vel);
    const memory: BodyMemory = new Map();
    primeMemory(snapshot, record, memory);
    clouds.push({
      key, record, engine, count, unit, memory,
      looks: [{ colour: debrisColour(record.color, DEBRIS_GAIN), sizePx: DEBRIS_SIZE_PX }],
      anchor: [...record.primaryPos],
      field: { span: 0, holes: [], bodies: [] },
      lastT: record.t,
      frames: 0,
      alive: count,
      pin: null,
    });
    return true;
  }

  function readAlive(c: Cloud): void {
    c.engine.read().then(({ pos }) => {
      let alive = 0;
      let sum = 0;
      for (let i = 0; i < c.count; i++) {
        if (!(pos[4 * i + 3]! > 0.5)) continue;
        alive++;
        sum += Math.hypot(pos[4 * i]!, pos[4 * i + 1]!, pos[4 * i + 2]!);
      }
      c.alive = alive;
      if (c === clouds[clouds.length - 1]) debrisStats.spread = alive > 0 ? sum / alive : 0;
    }).catch(() => undefined);
  }

  return {
    draw(ctx: FrameContext): void {
      const snapshot = ctx.snapshot;
      const own = stageViewport(gfx, ctx, viewport) ? viewport : null;
      if (snapshot !== current && stepped.has(snapshot)) {
        // A held frame of a photo the screen has stepped past (Rev 3): draw only, and only the
        // clouds that had been torn by then.
        for (const c of clouds) {
          if (!c.engine.ready || !(c.record.t <= snapshot.t)) continue;
          const held = c.pin !== null && c.pin.snapshot === snapshot ? c.pin : null;
          drawSwarmPoints(gfx, c.engine, point, view, ctx, c.unit, held ? held.anchor : c.anchor, held ? held.field : c.field, c.looks, c.count, own, held !== null);
        }
        return;
      }
      stepped.add(snapshot);
      current = snapshot;
      const extra = rocheExtraOf(snapshot);
      if (snapshot.t < lastT || (extra && scene !== null && extra.scene !== scene)) clear();
      lastT = snapshot.t;
      if (tier !== ctx.tier) {
        tier = ctx.tier;
        lastRev = -1;
        // Engines sized for another tier are dropped; the clouds already laid out keep theirs.
        for (const e of spare) e.dispose();
        spare.length = 0;
      }
      if (extra) {
        scene = extra.scene;
        const count = DEBRIS_COUNTS[ctx.tier];
        if (snapshot.rev !== lastRev) {
          lastRev = snapshot.rev;
          // A scene with a planet in it may tear one: have an engine compiled before it does.
          if (snapshot.meta.some((m) => m.kind === 'planet')) warm(count);
        }
        for (const record of extra.disruptions) {
          if (!seen.has(`${extra.scene}:${record.seq}`) && !lay(snapshot, extra.scene, record, count)) break;
        }
      }
      let particles = 0;
      let alive = 0;
      for (const c of clouds) {
        if (!c.engine.ready) continue;
        const span = snapshot.t - c.lastT;
        if (span > 0) {
          const ff = buildFrameField(snapshot, span, c.unit, c.record.primaryId, c.anchor, c.memory);
          packStep(step, ff.field, ff.shift, SWARM_MAX_SUBSTEPS[ctx.tier], SWARM_ETA);
          c.engine.step(step);
          c.anchor = ff.anchor;
          c.field = ff.field;
          c.lastT = snapshot.t;
          if (++c.frames % READ_EVERY === 1) readAlive(c);
        } else if (ctx.dt === 0 && (c.pin === null || c.pin.snapshot !== snapshot)) {
          // A still draw of the instant the cloud is at: pin it for a photo's later tiles.
          c.engine.pin();
          c.pin = { snapshot, anchor: c.anchor, field: c.field };
        }
        drawSwarmPoints(gfx, c.engine, point, view, ctx, c.unit, c.anchor, c.field, c.looks, c.count, own);
        particles += c.count;
        alive += c.alive;
      }
      debrisStats.clouds = clouds.length;
      debrisStats.particles = particles;
      debrisStats.alive = alive;
      if (debrisStats.bodies.length !== clouds.length) debrisStats.bodies = clouds.map((c) => c.record.bodyId);
      debrisStats.gpuMs = clouds.length > 0 ? gfx.timers.mean('scene:swarm-debris') : null;
    },
    dispose(): void {
      offRestore();
      for (const c of clouds) c.engine.dispose();
      for (const e of spare) e.dispose();
      clouds.length = 0;
      spare.length = 0;
    },
  };
}

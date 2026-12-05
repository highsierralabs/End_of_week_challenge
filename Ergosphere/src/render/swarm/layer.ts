// The swarm layer (plan T33): belts, rings and clusters of massless test particles, stepped on
// the GPU to each snapshot's time and drawn as points in the scene stage. The registry finds
// this file by its name.
//
// The one thing to know before changing anything: the layer is also the swarm's clock. Each
// frame it carries the particles from the last snapshot's time to this one's (nothing happens
// when time stands still), so drawing a frame twice does no harm, and time running backwards
// means a new scene: the swarm is laid out again from its spec. A spec is chosen by the marker
// body its scenario puts in the scene (src/swarm/specs.ts); a scene without one has no swarm and
// costs nothing but a scan of the body ids when the body list changes.
//
// Rev 3: a photo taken while time runs draws its tiles from one held snapshot while the screen
// steps on between them. A draw of a snapshot this layer has already stepped past is such a
// tile, not a rewind: it draws, never steps or lays out, from the positions pinned at the held
// instant (or as they are, when none were). A still draw (dt 0: a capture or a redraw) pins.
import { type Vec3 } from '../../contracts/math';
import { type FrameContext, type QualityTier, type RenderLayer, type RenderLayerDef } from '../../contracts/render';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_VEL, type SimSnapshot } from '../../contracts/sim';
import { type Gfx } from '../../gfx/index';
import { createFlatView } from '../bodies/view';
import { buildFrameField, type BodyMemory } from '../../swarm/field';
import { SWARM_ETA, SWARM_MAX_SUBSTEPS, type SwarmField } from '../../swarm/integrate';
import { sampleSwarm, type SampleBody } from '../../swarm/sample';
import { swarmSpecFor, type SwarmLook, type SwarmSpec } from '../../swarm/specs';
import { createPointUniforms, createSwarmEngine, type SwarmEngine } from './engine';
import { createDebris } from './debris';
import { drawSwarmPoints, stageViewport } from './draw';
import { createStepUniforms, packStep } from './pack';

/** What the swarm did lately, for checks and scripts (also `globalThis.ergosphereSwarm`). */
export const swarmStats = {
  /** Id of the spec drawn, or null. */
  spec: null as string | null,
  particles: 0,
  /** From the last readback (about once a second). */
  alive: 0,
  swallowed: 0,
  /** Particles more than one frame behind. */
  lagging: 0,
  /** Frames stepped since the swarm was laid out, and the GPU time of the whole layer (step and draw), ms. */
  frames: 0,
  gpuMs: null as number | null,
  /** False where RGBA32F targets are missing: there is no swarm on this GPU. */
  available: true,
};

const READ_EVERY = 60;
/** The layer's id: the pipeline times it as `scene:swarm`. */
const ID = 'swarm';

/** The tde system's scene number, when it is in the build: a reload of the same scene changes it. */
function sceneNumber(snapshot: SimSnapshot): number | null {
  const tde = snapshot.extras['tde'] as { scene?: unknown } | undefined;
  return tde && typeof tde.scene === 'number' ? tde.scene : null;
}

const looks = new Map<SwarmSpec, readonly SwarmLook[]>();
/** Each population's look, kept so the frame loop allocates nothing. */
function looksOf(spec: SwarmSpec): readonly SwarmLook[] {
  let out = looks.get(spec);
  if (!out) {
    out = spec.populations.map((p) => p.look);
    looks.set(spec, out);
  }
  return out;
}

function bodiesOf(snapshot: SimSnapshot): Map<string, SampleBody> {
  const out = new Map<string, SampleBody>();
  for (let i = 0; i < snapshot.n; i++) {
    const k = i * BODY_STRIDE;
    const s = snapshot.state;
    out.set(snapshot.meta[i]!.id, { mass: s[k + OFF_MASS]!, pos: [s[k + OFF_POS]!, s[k + OFF_POS + 1]!, s[k + OFF_POS + 2]!], vel: [s[k + OFF_VEL]!, s[k + OFF_VEL + 1]!, s[k + OFF_VEL + 2]!] });
  }
  return out;
}

function createSwarm(gfx: Gfx): RenderLayer {
  let engine: SwarmEngine | null = null;
  let spec: SwarmSpec | null = null;
  let tier: QualityTier | null = null;
  let seeded = false;
  let lastRev = -1;
  let lastT = 0;
  let lastScene: number | null = null;
  let anchor: Vec3 | null = null;
  let field: SwarmField = { span: 0, holes: [], bodies: [] };
  let count = 0;
  let reading = false;
  const memory: BodyMemory = new Map();
  // Rev 3: the snapshots stepped to (a later draw of one is a photo's held frame), the newest of
  // them, and what was pinned for a photo: the positions in the engine, the anchor and the field.
  const stepped = new WeakSet<SimSnapshot>();
  let current: SimSnapshot | null = null;
  let pin: { snapshot: SimSnapshot; anchor: Vec3 | null; field: SwarmField } | null = null;
  const viewport = new Int32Array(4);
  const step = createStepUniforms();
  const point = createPointUniforms();
  const view = createFlatView();
  (globalThis as { ergosphereSwarm?: typeof swarmStats }).ergosphereSwarm = swarmStats;
  const offRestore = gfx.onRestore(() => { seeded = false; pin = null; });

  const reset = (): void => {
    seeded = false;
    pin = null;
    anchor = null;
    memory.clear();
    swarmStats.frames = 0;
  };

  function seed(snapshot: SimSnapshot, s: SwarmSpec): boolean {
    const bodies = bodiesOf(snapshot);
    const host = bodies.get(s.host);
    if (!host || !engine) return false;
    const sample = sampleSwarm(s, count, bodies);
    const n = engine.capacity;
    const pos = new Float32Array(4 * n);
    const vel = new Float32Array(4 * n);
    // The anchor is the host now, so a particle's position in L is its offset from the host.
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < 3; c++) {
        pos[4 * i + c] = sample.pos[3 * i + c]! / s.unit;
        vel[4 * i + c] = host.vel[c]! + sample.vel[3 * i + c]!;
      }
      pos[4 * i + 3] = 1 + sample.population[i]!;
    }
    engine.seed(pos, vel);
    memory.clear();
    const first = buildFrameField(snapshot, 0, s.unit, s.host, null, memory);
    anchor = first.anchor;
    field = first.field;
    lastT = snapshot.t;
    seeded = true;
    swarmStats.frames = 0;
    return true;
  }

  function readStats(): void {
    if (reading || !engine) return;
    reading = true;
    const span = field.span;
    engine.read().then(({ pos, vel }) => {
      let alive = 0;
      let lagging = 0;
      for (let i = 0; i < count; i++) {
        if (pos[4 * i + 3]! > 0.5) {
          alive++;
          if (vel[4 * i + 3]! < -span) lagging++;
        }
      }
      swarmStats.alive = alive;
      swarmStats.swallowed = count - alive;
      swarmStats.lagging = lagging;
    }).catch(() => undefined).finally(() => { reading = false; });
  }

  return {
    draw(ctx: FrameContext): void {
      const snapshot = ctx.snapshot;
      // Before the step, which rebinds targets: the stage's viewport (a photo's window).
      const own = stageViewport(gfx, ctx, viewport) ? viewport : null;
      if (snapshot !== current && stepped.has(snapshot)) {
        // A held frame of a photo the screen has stepped past (Rev 3): draw only.
        if (spec && engine && engine.ready && seeded) {
          const held = pin !== null && pin.snapshot === snapshot ? pin : null;
          drawSwarmPoints(gfx, engine, point, view, ctx, spec.unit, held ? held.anchor : anchor, held ? held.field : field, looksOf(spec), count, own, held !== null);
        }
        return;
      }
      stepped.add(snapshot);
      current = snapshot;
      if (snapshot.rev !== lastRev) {
        lastRev = snapshot.rev;
        const found = swarmSpecFor(snapshot.meta);
        // A swarm outlives its marker (a hole swallowed or merged) while its host is there.
        const keep = spec !== null && found === null && snapshot.meta.some((m) => m.id === spec!.host);
        if (!keep && found !== spec) {
          spec = found;
          reset();
        }
      }
      const scene = sceneNumber(snapshot);
      if (seeded && (snapshot.t < lastT || (scene !== null && lastScene !== null && scene !== lastScene))) {
        // A new scene, or the same one loaded again: lay the swarm out afresh, if it is still wanted.
        spec = swarmSpecFor(snapshot.meta);
        reset();
      }
      lastScene = scene;
      swarmStats.spec = spec ? spec.id : null;
      if (!spec) {
        swarmStats.particles = 0;
        return;
      }
      if (tier !== ctx.tier) {
        tier = ctx.tier;
        count = spec.counts[ctx.tier];
        if (!engine || engine.capacity < count) {
          engine?.dispose();
          engine = createSwarmEngine(gfx, count);
          swarmStats.available = engine !== null;
        }
        reset();
      }
      if (!engine || !engine.ready) return;
      if (!seeded && !seed(snapshot, spec)) return;
      swarmStats.particles = count;

      const span = snapshot.t - lastT;
      if (span > 0) {
        const ff = buildFrameField(snapshot, span, spec.unit, spec.host, anchor, memory);
        packStep(step, ff.field, ff.shift, SWARM_MAX_SUBSTEPS[ctx.tier], SWARM_ETA);
        engine.step(step);
        anchor = ff.anchor;
        field = ff.field;
        lastT = snapshot.t;
        swarmStats.frames++;
        if (swarmStats.frames % READ_EVERY === 1) readStats();
      }
      swarmStats.gpuMs = gfx.timers.mean(`scene:${ID}`);
      // A still draw (a capture, or a redraw) of the instant the particles are at: pin them, so
      // that the photo's later tiles draw this instant even after the screen has stepped on.
      if (!(span > 0) && ctx.dt === 0 && (pin === null || pin.snapshot !== snapshot)) {
        engine.pin();
        pin = { snapshot, anchor, field };
      }

      // Draw: the camera and the holes relative to the anchor, in L, subtracted in Float64.
      drawSwarmPoints(gfx, engine, point, view, ctx, spec.unit, anchor, field, looksOf(spec), count, own);
    },
    dispose(): void {
      offRestore();
      engine?.dispose();
      engine = null;
    },
  };
}

export const layers: RenderLayerDef[] = [
  { id: ID, stage: 'scene', order: 25, create: (gfx: Gfx) => createSwarm(gfx) },
  // Rev 2 (backlog B11): the debris of planets the Roche system tore apart.
  { id: 'swarm-debris', stage: 'scene', order: 26, create: (gfx: Gfx) => createDebris(gfx) },
];

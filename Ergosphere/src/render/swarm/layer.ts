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
import { type Vec3 } from '../../contracts/math';
import { type FrameContext, type QualityTier, type RenderLayer, type RenderLayerDef } from '../../contracts/render';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_VEL, type SimSnapshot } from '../../contracts/sim';
import { type Gfx, type Target } from '../../gfx/index';
import { createFlatView, pixelScale, setFlatView } from '../bodies/view';
import { buildFrameField, type BodyMemory } from '../../swarm/field';
import { SWARM_ETA, SWARM_MAX_SUBSTEPS, type SwarmField } from '../../swarm/integrate';
import { sampleSwarm, type SampleBody } from '../../swarm/sample';
import { swarmSpecFor, type SwarmSpec } from '../../swarm/specs';
import { createPointUniforms, createSwarmEngine, type SwarmEngine } from './engine';
import { createStepUniforms, packLensHoles, packStep } from './pack';
import { SWARM_MAX_POPULATIONS } from './swarm.glsl';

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
  const step = createStepUniforms();
  const point = createPointUniforms();
  const view = createFlatView();
  (globalThis as { ergosphereSwarm?: typeof swarmStats }).ergosphereSwarm = swarmStats;
  const offRestore = gfx.onRestore(() => { seeded = false; });

  const reset = (): void => {
    seeded = false;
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

      // Draw: the camera and the holes relative to the anchor, in L, subtracted in Float64.
      const L = spec.unit;
      setFlatView(view, ctx.camera, ctx.frame, ctx.width, ctx.height);
      const a = anchor ?? [0, 0, 0];
      point.u_cam[0] = (ctx.camera.pos[0] - a[0]) / L;
      point.u_cam[1] = (ctx.camera.pos[1] - a[1]) / L;
      point.u_cam[2] = (ctx.camera.pos[2] - a[2]) / L;
      point.u_toRender = L / view.unit;
      point.u_right.set([view.rx, view.ry, view.rz]);
      point.u_up.set([view.ux, view.uy, view.uz]);
      point.u_fwd.set([view.fx, view.fy, view.fz]);
      point.u_tan[0] = view.tanX;
      point.u_tan[1] = view.tanY;
      point.u_holeCount = packLensHoles(field, point.u_hole);
      const px = pixelScale(gfx.canvas, ctx.width);
      point.u_look.fill(0);
      spec.populations.forEach((p, k) => {
        if (k >= SWARM_MAX_POPULATIONS) return;
        point.u_look[4 * k] = p.look.colour[0];
        point.u_look[4 * k + 1] = p.look.colour[1];
        point.u_look[4 * k + 2] = p.look.colour[2];
        point.u_look[4 * k + 3] = Math.max(p.look.sizePx * px, 1);
      });
      gfx.bind(ctx.targets.scene as Target);
      engine.draw(point, count);
    },
    dispose(): void {
      offRestore();
      engine?.dispose();
      engine = null;
    },
  };
}

export const layers: RenderLayerDef[] = [{ id: ID, stage: 'scene', order: 25, create: (gfx: Gfx) => createSwarm(gfx) }];

// The frame (architecture.md section 7): build the `FrameContext`, draw the registered layers
// stage by stage into the right targets, carry the lens stage's picture and hit distance into
// the scene stage, keep the frame rate by adapting the lens resolution, refine the picture
// while nothing moves, and capture a frame at any size.
//
// The one thing to know before changing anything: the pipeline knows no layer by name. It is
// given a list (src/registry/layers.ts in the app, anything in a dev page or a test) and
// treats every entry the same way: its target is bound and the state reset before it draws,
// and if it throws, in `create`, `resize` or `draw`, it is switched off, reported once, and the
// frame goes on without it. Nothing a layer does may be able to stop the frame.
//
// Second thing: the frame loop allocates nothing. The context handed to layers is one object
// whose fields are overwritten each frame, so a layer must not keep it, or anything in render
// units from it, from one frame to the next.
import { type CapturedFrame } from '../../contracts/hook';
import { type GwHistory } from '../../contracts/gw';
import { MAX_SPHERES } from '../../contracts/physics';
import {
  STAGES,
  TIER_BUDGET,
  type CameraState,
  type FrameContext,
  type QualityTier,
  type RenderFrame,
  type RenderLayer,
  type RenderLayerDef,
  type SkyResource,
  type Stage,
  type TargetCore,
  type TierBudget,
} from '../../contracts/render';
import { type ViewSettings } from '../../contracts/scene';
import { BODY_STRIDE, type SimSnapshot } from '../../contracts/sim';
import { type FluidTextures } from '../../contracts/sph';
import { FORMATS, FULLSCREEN_VERT, GfxError, ShaderError, type Gfx, type Program, type Target, type TargetFormat } from '../../gfx/index';
import { lensPreparing, lensUpgradeWaiting } from '../lens/prepare';
import { postControls } from '../post/state';
import { type SkyWithPoints } from '../sky/points';
import { SKY_POINTS_CHUNK, SKY_STAR_CHUNK } from '../sky/sky.glsl';
import { createAdaptive, isFixedTier, restScale, updateAdaptive, type AdaptiveAction, type AdaptiveState, type TimeSource } from './adaptive';
import { LENS_SKY_DISTANCE, distanceSkyFrom } from './depth';
import { chooseFrame, chooseLensSpheres, createFrame } from './frame';
import { ACCUMULATE_FRAG, COMPOSE_FRAG, DISTANCE_FRAG, FALLBACK_FRAG, HDR_SAFE_CHUNK, SCENE_DEPTH_CHUNK, SKY_RESOLVE_CHUNK } from './pipeline.glsl';
import { skyMaxSpread } from './resolve';
import { canvasSize, lensSide } from './sizes';
import { ACCUM_FRAMES, StillTracker, jitterAt } from './still';

export interface PipelineOptions {
  readonly tier: QualityTier;
  /** Called once for each layer that is switched off, with its id and what it threw. */
  readonly onLayerError?: (id: string, error: unknown) => void;
  /** A clock in milliseconds. Default `performance.now`. */
  readonly now?: () => number;
  /**
   * `'wall'` makes the adaptive controller use the time between frames even where the GPU can
   * be timed (a dev page uses it to watch that path). Default `'auto'`: the GPU's timer where
   * there is one.
   */
  readonly timeSource?: 'auto' | 'wall';
}

export interface LayerStatus {
  readonly id: string;
  readonly stage: Stage;
  readonly order: number;
  readonly enabled: boolean;
  /** Why it was switched off, or null. */
  readonly error: string | null;
  /** Mean GPU time of its draw in milliseconds, where the GPU can be timed. */
  readonly gpuMs: number | null;
}

/** What the pipeline is doing, for the debug display and the tests. A new object per call: do not ask every frame. */
export interface PipelineStats {
  readonly tier: QualityTier;
  /** Canvas size in device pixels and the pixel ratio in force (the device's, capped by the tier). */
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
  /** The lens target's size and its scale against the canvas, per axis, as drawn last frame. */
  readonly lensWidth: number;
  readonly lensHeight: number;
  readonly lensScale: number;
  /** The step cap handed to the lens stage last frame. */
  readonly maxSteps: number;
  /** The controller: its own scale and step cap (not the rest values), its smoothed load and last action. */
  readonly adaptive: {
    readonly scale: number;
    readonly steps: number;
    readonly load: number;
    readonly source: TimeSource;
    readonly action: AdaptiveAction;
    readonly changes: number;
    /** True when a failed raise is still blocking the next one. */
    readonly ceiling: boolean;
    /** True when a dev page or a clip holds the scale and the controller is not asked. */
    readonly held: boolean;
  };
  /** True while nothing the lens stage reads is changing; then how many frames are in the average. */
  readonly still: boolean;
  readonly accumulated: number;
  /** Wall time between the last two frames and its running mean, milliseconds. */
  readonly frameMs: number;
  readonly frameMeanMs: number;
  /** Sum of the mean GPU times of every timed pass, or null where the GPU cannot be timed. */
  readonly gpuMs: number | null;
  /** The pipeline's own passes between the lens and scene stages. */
  readonly resolveMs: number | null;
  readonly frame: RenderFrame;
  readonly lensSpheres: number;
  readonly layers: readonly LayerStatus[];
  /** Ids of the layers that were switched off after an error. */
  readonly disabled: readonly string[];
  /**
   * The post stage's exposure, for the debug display and the smoke test: the automatic stops
   * in use (the visitor's trim is added on top), what the newest measurement asks for, and
   * whether it is held. Read from the post stage's own record; all zero and null without one.
   */
  readonly exposure: { readonly stops: number; readonly metered: number | null; readonly locked: boolean };
  /** Frames drawn to the canvas so far. */
  readonly frames: number;
}

/** What a capture may ask besides its size (Rev 6, for plan T32's tiled photos). */
export interface CaptureOptions {
  /**
   * The whole picture this capture is a window of; the capture is `width` x `height` of it with
   * its top-left corner at (`x`, `y`), counted from the whole picture's top-left corner. Left out,
   * the capture is the whole picture.
   */
  readonly whole?: { readonly width: number; readonly height: number };
  readonly x?: number;
  readonly y?: number;
  /** Ray-step cap of the lens stage for this capture; the tier's when left out. */
  readonly maxSteps?: number;
  /** Lens scale for this capture; the tier's best when left out. */
  readonly lensScale?: number;
}

export interface Pipeline {
  /** Draw one frame to the canvas. `dt` is wall seconds since the previous frame. Nothing is drawn while the context is lost. */
  render(snapshot: SimSnapshot, camera: CameraState, view: ViewSettings, dt: number): void;
  /**
   * Size the canvas's drawing buffer for a box of CSS pixels, with the pixel ratio capped by
   * the tier, and draw the last frame again at once so that no stale or stretched picture is
   * ever shown. Call it from the resize observer.
   */
  resize(cssWidth: number, cssHeight: number, devicePixelRatio?: number): void;
  /**
   * Draw the last frame once more at exactly this size and give it back, independent of the
   * canvas and of the adaptive scale: the lens stage at the tier's best, no accumulation.
   * Rejects before the first `render`.
   */
  capture(width: number, height: number, options?: CaptureOptions): Promise<CapturedFrame>;
  /** True: `capture` draws windows of a larger picture (`CaptureOptions.whole`). Rev 6. */
  readonly canCaptureWindows: boolean;
  /**
   * Keep the frame drawn last (snapshot, camera, view) for every capture until the returned
   * function is called, so that the tiles of one photo show one instant. Frames drawn to the
   * canvas meanwhile are drawn as usual. Rev 6.
   */
  holdFrame(): () => void;
  stats(): PipelineStats;
  /**
   * Wait for every shader started so far, like `gfx.compile`, but never reject because one
   * failed: the failures are returned, and the layer that owns a failed shader is switched off
   * when it first draws.
   */
  compile(onProgress?: (done: number, total: number) => void): Promise<readonly ShaderError[]>;
  setTier(tier: QualityTier): void;
  /** The star map, when the app shell has loaded it. */
  setSky(sky: SkyResource | null): void;
  /** The fluid's particle textures while a pool is alive. */
  setFluid(fluid: FluidTextures | null): void;
  setGw(gw: GwHistory | null): void;
  /** Id of the selected body, for highlights. */
  setSelection(id: string | null): void;
  /** Id of the body the frame of reference centres on (the scene's `focus`). */
  setFocus(id: string | null): void;
  /** Hold the lens scale at this value (a dev page, a clip); null gives it back to the controller. */
  setLensScale(scale: number | null): void;
  /** Allow or forbid the still-frame refinement (on by default). */
  setAccumulation(on: boolean): void;
  dispose(): void;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** The context as the pipeline holds it: every field of `FrameContext`, writable, plus the jitter. */
interface PipelineContext {
  gfx: Gfx;
  tier: QualityTier;
  budget: Mutable<TierBudget>;
  time: number;
  dt: number;
  camera: CameraState;
  frame: RenderFrame;
  snapshot: SimSnapshot;
  view: ViewSettings;
  targets: { lens: TargetCore; scene: TargetCore; lensDistance: WebGLTexture };
  width: number;
  height: number;
  lensSpheres: number[];
  selection: string | null;
  sky: SkyResource | null;
  fluid: FluidTextures | null;
  gw: GwHistory | null;
  /** Sub-pixel shift of this frame's lens samples, in lens texels. */
  jitter: Float32Array;
  /** Set by `markPresented` when a post layer has drawn the finished picture into the stage's target this frame. */
  presented: boolean;
}

const NO_JITTER = new Float32Array(2);

/**
 * A post-stage layer calls this right after it has drawn the finished picture into the target
 * the pipeline bound (the canvas or a capture's target). If no layer of the post stage does so
 * in a frame, because the one that presents threw, was switched off or returned early, the
 * pipeline puts a plain copy of the scene there instead, so the screen is never left blank or
 * stale. Counting layers that returned without throwing is not enough: bloom draws only into
 * targets of its own and exposure draws nothing. Does nothing for a context that did not come
 * from this pipeline.
 */
export function markPresented(ctx: FrameContext): void {
  const own = ctx as Partial<PipelineContext>;
  if (own.presented !== undefined) own.presented = true;
}

/**
 * The sub-pixel shift the lens stage should give its sample positions this frame, in lens
 * texels (x, y), each in [-0.5, 0.5): zero while anything moves, a new value per frame while
 * the pipeline is averaging still frames. A lens layer adds it to `gl_FragCoord.xy` before
 * turning a fragment into a ray. Zero for a context that did not come from this pipeline.
 */
export function lensJitter(ctx: FrameContext): ArrayLike<number> {
  return (ctx as Partial<PipelineContext>).jitter ?? NO_JITTER;
}

interface Entry {
  readonly def: RenderLayerDef;
  layer: RenderLayer | null;
  enabled: boolean;
  error: string | null;
  /** Name of its pass in the kit's timers. */
  readonly timer: string;
}

type Mode = 'frame' | 'redraw' | 'capture';

const RESOLVE_TIMER = 'pipeline:resolve';
const CLEAR_COLOR = new Float32Array([0, 0, 0, 1]);
const CLEAR_DISTANCE = new Float32Array([LENS_SKY_DISTANCE, 0, 0, 1]);
/** The sky attachment starts as "not sky alone" everywhere, so a lens layer that does not write it changes nothing. */
const CLEAR_SKY = new Float32Array([0, 0, 0, 0]);
/**
 * The lens target's attachments: colour, hit distance, and the sky's direction and factor
 * (rev 6). The direction is kept in 32-bit floats: in half floats its steps are about 2.4e-4
 * rad, a third of a texel of the desktop tier's cube.
 */
const LENS_FORMATS: TargetFormat[] = ['rgba16f', 'r32f', 'rgba32f'];

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Make the pipeline for a kit and a list of layers. Every layer is created at once, so their
 * shaders start compiling; await `compile()` before the first frame to keep the page live.
 */
export function createPipeline(gfx: Gfx, defs: readonly RenderLayerDef[], options: PipelineOptions): Pipeline {
  const clock = options.now ?? ((): number => performance.now());
  const gl = gfx.gl;
  let tier = options.tier;
  let disposed = false;

  if (!gfx.hasChunk('scenedepth')) gfx.registerChunk('scenedepth', SCENE_DEPTH_CHUNK);
  if (!gfx.hasChunk('hdrsafe')) gfx.registerChunk('hdrsafe', HDR_SAFE_CHUNK);
  if (!gfx.hasChunk('skyresolve')) gfx.registerChunk('skyresolve', SKY_RESOLVE_CHUNK);
  // The sky's own chunks (plan T05): the compose pass draws its stars as points.
  if (!gfx.hasChunk('skystar')) gfx.registerChunk('skystar', SKY_STAR_CHUNK);
  if (!gfx.hasChunk('skypoints')) gfx.registerChunk('skypoints', SKY_POINTS_CHUNK);
  const distanceProgram: Program = gfx.program(FULLSCREEN_VERT, DISTANCE_FRAG, { name: 'pipeline distance' });
  const composeProgram: Program = gfx.program(FULLSCREEN_VERT, COMPOSE_FRAG, { name: 'pipeline compose' });
  const accumulateProgram: Program = gfx.program(FULLSCREEN_VERT, ACCUMULATE_FRAG, { name: 'pipeline accumulate' });
  const fallbackProgram: Program = gfx.program(FULLSCREEN_VERT, FALLBACK_FRAG, { name: 'pipeline fallback' });

  // ---- layers -----------------------------------------------------------------------------

  const entries: Entry[] = [];
  const byStage: Record<Stage, Entry[]> = { lens: [], scene: [], post: [], overlay: [] };
  const timed: string[] = [RESOLVE_TIMER];

  const fail = (entry: Entry, error: unknown): void => {
    if (!entry.enabled) return;
    entry.enabled = false;
    entry.error = describe(error);
    // A layer that threw between a timer's begin and end would leave every later pass untimed.
    for (let i = 0; i < 4; i++) gfx.timers.end();
    console.error(`Render layer "${entry.def.id}" was switched off: ${entry.error}`);
    try {
      options.onLayerError?.(entry.def.id, error);
    } catch {
      // A broken error handler must not stop the frame either.
    }
  };

  const sorted = [...defs].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const def of sorted) {
    const entry: Entry = { def, layer: null, enabled: true, error: null, timer: `${def.stage}:${def.id}` };
    entries.push(entry);
    if (!STAGES.includes(def.stage)) {
      fail(entry, new Error(`unknown stage "${String(def.stage)}"`));
      continue;
    }
    byStage[def.stage].push(entry);
    timed.push(entry.timer);
    try {
      entry.layer = def.create(gfx);
    } catch (error) {
      fail(entry, error);
    }
  }

  // ---- state ------------------------------------------------------------------------------

  let lens: Target | null = null;
  let scene: Target | null = null;
  let distance: Target | null = null;
  let accumulation: Target | null = null;
  let captureTarget: Target | null = null;

  let adaptive: AdaptiveState = createAdaptive(TIER_BUDGET[tier]);
  let source: TimeSource = 'wall';
  let heldScale: number | null = null;
  let accumulationOn = true;
  /** True when the last canvas frame was drawn at the controller's own settings, so its time is a fair sample. */
  let lastWasAdaptive = false;
  let still = false;
  let accumulated = 0;
  let frames = 0;
  let pixelRatio = 1;
  /** The size layers were last told about. */
  let toldWidth = 0;
  let toldHeight = 0;
  let lensScaleDrawn = 1;
  /** Id of the body the frame of reference centres on. */
  let focus: string | null = null;

  const tracker = new StillTracker();
  const keyNumbers = new Float64Array(3 + MAX_SPHERES);
  const keyObjects: unknown[] = [null, null, null];
  const frame = createFrame();

  let lastSnapshot: SimSnapshot | null = null;
  let lastCamera: CameraState | null = null;
  let lastView: ViewSettings | null = null;
  /** Rev 6: the frame `holdFrame` keeps for captures, with the number of holders. */
  let held: { snapshot: SimSnapshot; camera: CameraState; view: ViewSettings } | null = null;
  let holders = 0;
  /**
   * Rev 6: while a capture draws a window of a larger picture, what each stage needs: the lens
   * stage a camera with the window's narrower field of view and its pixel grid shifted to the
   * window (`lensJitter`), the rasterized stages the whole picture's size and a viewport that puts
   * the window on the target.
   */
  let win: { W: number; H: number; vx: number; vy: number; shiftX: number; shiftY: number; lensCamera: CameraState } | null = null;
  let captureSteps: number | null = null;
  let captureScale: number | null = null;

  const ctx: PipelineContext = {
    gfx,
    tier,
    budget: { ...TIER_BUDGET[tier] },
    time: 0,
    dt: 0,
    camera: null as unknown as CameraState,
    frame,
    snapshot: null as unknown as SimSnapshot,
    view: null as unknown as ViewSettings,
    targets: { lens: null as unknown as TargetCore, scene: null as unknown as TargetCore, lensDistance: null as unknown as WebGLTexture },
    width: 0,
    height: 0,
    lensSpheres: [],
    selection: null,
    sky: null,
    fluid: null,
    gw: null,
    jitter: new Float32Array(2),
    presented: false,
  };
  const context: FrameContext = ctx;

  // Uniform bags, made once and overwritten, so that a pass allocates nothing.
  const uDistance = { u_lensDistance: null as WebGLTexture | null, u_skyFrom: LENS_SKY_DISTANCE };
  const uCompose = {
    u_color: null as WebGLTexture | null,
    u_distance: null as WebGLTexture | null,
    u_skyDir: null as WebGLTexture | null,
    u_sky: null as WebGLTexture | null,
    u_skyResolve: new Float32Array(4),
    u_sharp: 0,
    u_points: 0,
    u_starIndex: null as WebGLTexture | null,
    u_starEntries: null as WebGLTexture | null,
  };
  const uAccumulate = { u_color: null as WebGLTexture | null, u_weight: 1 };
  const uFallback = { u_scene: null as WebGLTexture | null };

  // Read-only: the pipeline draws the post layers like any others and only reports their exposure.
  const post = postControls(gfx);

  const offRestore = gfx.onRestore(() => {
    // Every target is empty again: the average must start over.
    accumulated = 0;
    tracker.reset();
  });

  // ---- one frame --------------------------------------------------------------------------

  const drawStage = (stage: Stage, target: Target | null, timing: boolean): void => {
    const list = byStage[stage];
    // Rev 6: the rasterized stages draw the whole picture through a viewport that puts the window on the target.
    const windowed = win !== null && (stage === 'scene' || stage === 'overlay');
    for (let i = 0; i < list.length; i++) {
      const entry = list[i]!;
      if (!entry.enabled || !entry.layer) continue;
      gfx.bind(target);
      gfx.state();
      if (windowed) gl.viewport(win!.vx, win!.vy, win!.W, win!.H);
      if (timing) gfx.timers.begin(entry.timer);
      try {
        entry.layer.draw(context);
      } catch (error) {
        fail(entry, error);
      } finally {
        if (timing) gfx.timers.end();
      }
    }
  };

  const tellSize = (width: number, height: number): void => {
    if (width === toldWidth && height === toldHeight) return;
    toldWidth = width;
    toldHeight = height;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      if (!entry.enabled || !entry.layer?.resize) continue;
      try {
        entry.layer.resize(width, height);
      } catch (error) {
        fail(entry, error);
      }
    }
  };

  const drawFrame = (output: Target | null, width: number, height: number, dt: number, mode: Mode): void => {
    const fromHeld = mode === 'capture' && held !== null;
    const snapshot = fromHeld ? held!.snapshot : lastSnapshot!;
    const camera = fromHeld ? held!.camera : lastCamera!;
    const view = fromHeld ? held!.view : lastView!;
    const base = TIER_BUDGET[tier];
    const timing = mode === 'frame';
    const w = mode === 'capture' ? win : null;

    // What the frame is about (Rev 6: a window is part of the whole picture's frame).
    chooseFrame(snapshot, camera, focus, w ? w.W / w.H : width / height, frame);
    chooseLensSpheres(snapshot, base.farLimitM, ctx.lensSpheres);

    // Is it the same as the last one? Then the picture may refine.
    let same = false;
    if (mode === 'capture') tracker.reset();
    else {
      keyNumbers.fill(-1);
      keyNumbers[0] = base.farLimitM;
      keyNumbers[1] = base.skyCube;
      keyNumbers[2] = ctx.lensSpheres.length;
      for (let i = 0; i < ctx.lensSpheres.length; i++) keyNumbers[3 + i] = ctx.lensSpheres[i]!;
      keyObjects[0] = view;
      keyObjects[1] = ctx.sky;
      keyObjects[2] = ctx.fluid;
      same = tracker.observe(snapshot, camera, frame, width, height, keyNumbers, keyObjects);
    }
    // The fluid moves on its own clock, so a scene with gas in it is never still.
    still = same && accumulationOn && !camera.moving && ctx.fluid === null;

    let scale: number;
    let steps: number;
    if (mode === 'capture') {
      scale = captureScale ?? base.lensScaleMax;
      steps = captureSteps ?? base.maxSteps;
    } else if (heldScale !== null) {
      scale = heldScale;
      steps = base.maxSteps;
    } else if (still) {
      scale = restScale(adaptive, base);
      steps = base.maxSteps;
    } else {
      scale = adaptive.scale;
      steps = adaptive.steps;
    }
    const lensWidth = lensSide(width, scale);
    const lensHeight = lensSide(height, scale);
    lensScaleDrawn = scale;

    // Targets: made on first use, resized in place after that.
    if (!lens) lens = gfx.target({ width: lensWidth, height: lensHeight, format: LENS_FORMATS, filter: 'linear' });
    else lens.resize(lensWidth, lensHeight);
    if (!scene) scene = gfx.target({ width, height, format: 'rgba16f', depth: true, filter: 'linear' });
    else scene.resize(width, height);
    if (!distance) distance = gfx.target({ width, height, format: 'r32f' });
    else distance.resize(width, height);
    if (still) {
      if (!accumulation) {
        accumulation = gfx.target({ width: lensWidth, height: lensHeight, format: 'rgba16f', filter: 'linear' });
        accumulated = 0;
      } else if (accumulation.width !== lensWidth || accumulation.height !== lensHeight) {
        accumulation.resize(lensWidth, lensHeight);
        accumulated = 0;
      }
    } else accumulated = 0;
    tellSize(width, height);

    // The context.
    ctx.tier = tier;
    const budget = ctx.budget;
    budget.lensScaleMin = base.lensScaleMin;
    budget.lensScaleMax = scale;
    budget.maxSteps = steps;
    budget.farLimitM = base.farLimitM;
    budget.skyCube = base.skyCube;
    budget.fluidParticles = base.fluidParticles;
    budget.targetFps = base.targetFps;
    budget.maxPixelRatio = base.maxPixelRatio;
    budget.workerMs = base.workerMs;
    ctx.time = snapshot.t;
    ctx.dt = dt;
    ctx.camera = camera;
    ctx.snapshot = snapshot;
    ctx.view = view;
    ctx.width = width;
    ctx.height = height;
    ctx.targets.lens = lens;
    ctx.targets.scene = scene;
    ctx.targets.lensDistance = distance.textures[0]!;

    // Rev 10: while the lens prepares its program for several holes (plan T04 Rev 8) its picture is
    // the heaviest hole alone, a stand-in, and the lens layer finds out that the program is ready
    // only when it is drawn. So the average does not build up meanwhile: every still frame is the
    // first of a new average, the lens stage is drawn each frame, and the first frame with every
    // hole (the flag is still up as it starts) replaces the colour and the distance. Before this a
    // paused pair whose average finished within the flag's 400 ms stayed on the stand-in for good.
    if (still && lensPreparing()) accumulated = 0;
    // Polish rev (2026-12-05, final review): the same when the lens has a better program ready that
    // its last draw did not use (the photon ring's extra rays, the gas volume's light). Asked every
    // frame, drawn or not: a paused one-hole scene whose average finished before the ringed program
    // linked kept the first view's coarse ring for good.
    else if (still && accumulated > 0 && lensUpgradeWaiting()) accumulated = 0;

    // 1. The lens stage, unless the average is complete and nothing has changed.
    const complete = still && accumulated >= ACCUM_FRAMES;
    if (!complete) {
      jitterAt(still ? accumulated : 0, ctx.jitter);
      gfx.bind(lens);
      gfx.state();
      gl.clearBufferfv(gl.COLOR, 0, CLEAR_COLOR);
      gl.clearBufferfv(gl.COLOR, 1, CLEAR_DISTANCE);
      if (lens.textures.length > 2) gl.clearBufferfv(gl.COLOR, 2, CLEAR_SKY);
      if (w) {
        // Rev 6: the window's camera and the shift of its pixel grid, in lens texels.
        ctx.camera = w.lensCamera;
        ctx.jitter[0] = (w.shiftX * lensWidth) / width;
        ctx.jitter[1] = (w.shiftY * lensHeight) / height;
      }
      drawStage('lens', lens, timing);
      ctx.camera = camera;
    }

    // 2. Its picture and hit distance into the scene target.
    if (timing) gfx.timers.begin(RESOLVE_TIMER);
    gfx.state();
    if (!complete) {
      if (still && accumulation) {
        accumulated++;
        // The first frame replaces whatever the target held; later ones are blended in so that
        // the target is the mean of all of them.
        if (accumulated > 1) gfx.state({ blend: 'alpha' });
        uAccumulate.u_color = lens.textures[0]!;
        uAccumulate.u_weight = 1 / accumulated;
        gfx.pass(accumulateProgram, accumulation, uAccumulate);
        gfx.state();
      }
      // The distance is kept from the frame that was not shifted, so that edges hold still.
      if (!still || accumulated <= 1) {
        uDistance.u_lensDistance = lens.textures[1]!;
        // What the formats the kit really gave can hold: on a GPU without float targets both
        // are normalized 8-bit, and the pass then writes 0 (sky) everywhere.
        uDistance.u_skyFrom = distanceSkyFrom(FORMATS[lens.formats[1]!], FORMATS[distance.formats[0]!]);
        gfx.pass(distanceProgram, distance, uDistance);
      }
    }
    gfx.bind(scene);
    gfx.clear(0, 0, 0, 1, true);
    gfx.state({ depthTest: true, depthWrite: true });
    uCompose.u_color = still && accumulation && accumulated > 0 ? accumulation.textures[0]! : lens.textures[0]!;
    uCompose.u_distance = distance.textures[0]!;
    // Rev 6: the sky is looked up again at full size from the rays' directions, its stars drawn
    // as points where the sky has a point table (at any lens scale: the cube's texels are coarser
    // than a pixel on the phone and laptop tiers and on a desktop screen of pixel ratio 2), and
    // where the lens target is smaller than the screen the rest is upsampled by Catmull-Rom.
    const smaller = lens.width < width || lens.height < height;
    const skyFormat = lens.formats[2];
    const skyOn = ctx.sky !== null && skyFormat !== undefined && FORMATS[skyFormat].float;
    const points = ctx.sky ? (ctx.sky as Partial<SkyWithPoints>).points : undefined;
    uCompose.u_starIndex = points?.index ?? null;
    uCompose.u_starEntries = points?.entries ?? null;
    uCompose.u_points = uCompose.u_starIndex && uCompose.u_starEntries ? 1 : 0;
    uCompose.u_skyDir = lens.textures[2] ?? null;
    uCompose.u_sky = ctx.sky ? ctx.sky.cube : null;
    uCompose.u_skyResolve[0] = skyOn ? 1 : 0;
    uCompose.u_skyResolve[1] = skyMaxSpread(w ? w.lensCamera.fovY : camera.fovY, lens.height);
    // The shift of the frame whose directions are in the lens target: when the average is
    // complete the lens stage is not drawn and the last frame's shift still holds. A window's
    // shift moves its rays, not its texels: none here (Rev 6).
    uCompose.u_skyResolve[2] = w ? 0 : ctx.jitter[0]!;
    uCompose.u_skyResolve[3] = w ? 0 : ctx.jitter[1]!;
    uCompose.u_sharp = smaller ? 1 : 0;
    gfx.pass(composeProgram, scene, uCompose);
    gfx.state();
    if (timing) gfx.timers.end();

    // 3. Rasterized layers, 4. the picture, 5. diagrams on top of it. Rev 6: in a window the
    // rasterized stages see the whole picture's size (drawStage sets the viewport), the post
    // stage the window's.
    if (w) { ctx.width = w.W; ctx.height = w.H; }
    drawStage('scene', scene, timing);
    ctx.width = width;
    ctx.height = height;
    // The copy runs whenever no post layer said it presented the picture, not only when none
    // drew: bloom and exposure can succeed while the layer that presents has failed.
    ctx.presented = false;
    drawStage('post', output, timing);
    if (!ctx.presented) {
      gfx.state();
      uFallback.u_scene = scene.textures[0]!;
      gfx.pass(fallbackProgram, output, uFallback);
    }
    if (w) { ctx.width = w.W; ctx.height = w.H; }
    drawStage('overlay', output, timing);
    ctx.width = width;
    ctx.height = height;
    gfx.bind(null);
    gfx.state();
  };

  // ---- the interface ----------------------------------------------------------------------

  /** False when the snapshot's buffer has been handed back to the worker since it was drawn. */
  const usable = (snapshot: SimSnapshot | null): snapshot is SimSnapshot => snapshot !== null && snapshot.state.length >= snapshot.n * BODY_STRIDE;

  const feedController = (): void => {
    const base = TIER_BUDGET[tier];
    let ms = gfx.timers.frameMs;
    let from: TimeSource = 'wall';
    if (gfx.timers.gpu && options.timeSource !== 'wall') {
      let sum = 0;
      let any = false;
      for (let i = 0; i < timed.length; i++) {
        const t = gfx.timers.last(timed[i]!);
        if (t !== null) {
          sum += t;
          any = true;
        }
      }
      if (any) {
        ms = sum;
        from = 'gpu';
      }
    }
    if (from !== source) {
      // The two clocks are not on one scale: start the averages again.
      source = from;
      adaptive.load = 0;
      adaptive.fast = 0;
    }
    if (lastWasAdaptive) updateAdaptive(adaptive, base, ms, source);
  };

  const pipeline: Pipeline = {
    render(snapshot, camera, view, dt) {
      if (disposed) return;
      lastSnapshot = snapshot;
      lastCamera = camera;
      lastView = view;
      if (gfx.lost) return;
      gfx.timers.frame(clock());
      feedController();
      drawFrame(null, gl.drawingBufferWidth, gl.drawingBufferHeight, Number.isFinite(dt) && dt > 0 ? dt : 0, 'frame');
      lastWasAdaptive = !still && heldScale === null;
      frames++;
    },

    resize(cssWidth, cssHeight, devicePixelRatio = 1) {
      if (disposed) return;
      const size = canvasSize(cssWidth, cssHeight, devicePixelRatio, TIER_BUDGET[tier], gfx.caps.maxTextureSize);
      pixelRatio = size.pixelRatio;
      if (gfx.canvas.width === size.width && gfx.canvas.height === size.height) return;
      // Setting the size clears the canvas, so the picture is drawn again before the browser can show it empty.
      gfx.canvas.width = size.width;
      gfx.canvas.height = size.height;
      if (gfx.lost || !usable(lastSnapshot) || !lastCamera || !lastView) return;
      drawFrame(null, gl.drawingBufferWidth, gl.drawingBufferHeight, 0, 'redraw');
      lastWasAdaptive = false;
    },

    canCaptureWindows: true,

    holdFrame() {
      if (holders === 0 && lastSnapshot && lastCamera && lastView) held = { snapshot: lastSnapshot, camera: lastCamera, view: lastView };
      holders++;
      let done = false;
      return () => {
        if (done) return;
        done = true;
        if (--holders === 0) held = null;
      };
    },

    async capture(width, height, options) {
      if (disposed) throw new GfxError('The pipeline has been disposed.');
      if (gfx.lost) throw new GfxError('The WebGL context is lost: nothing can be captured.');
      const snap = held?.snapshot ?? lastSnapshot;
      if (!snap || !lastCamera || !lastView) throw new GfxError('Nothing has been drawn yet: call render once before capture.');
      if (!usable(snap)) throw new GfxError('The last snapshot was handed back to the worker: call render again before capture.');
      const max = gfx.caps.maxTextureSize;
      const w = Math.max(1, Math.min(max, Math.floor(Number.isFinite(width) ? width : 1)));
      const h = Math.max(1, Math.min(max, Math.floor(Number.isFinite(height) ? height : 1)));
      if (!captureTarget) captureTarget = gfx.target({ width: w, height: h, format: 'rgba8' });
      else captureTarget.resize(w, h);

      // Rev 6: a window of a larger picture. The whole picture's size bounds the viewport the
      // rasterized stages draw through, so it may not pass the GPU's viewport limit.
      const whole = options?.whole;
      if (whole) {
        const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
        const W = Math.floor(whole.width);
        const H = Math.floor(whole.height);
        if (!(W >= 1 && H >= 1 && W <= dims[0]! && H <= dims[1]!)) throw new GfxError(`A picture of ${W} x ${H} is larger than this GPU can draw (${dims[0]} x ${dims[1]}).`);
        const x = Math.floor(options?.x ?? 0);
        const y = Math.floor(options?.y ?? 0);
        const cam = held?.camera ?? lastCamera;
        const t = Math.tan(Math.min(Math.max(cam.fovY, 1e-6), Math.PI - 1e-6) / 2);
        const glY = H - (y + h);
        win = {
          W,
          H,
          vx: -x,
          vy: -glY,
          shiftX: x + w / 2 - W / 2,
          shiftY: glY + h / 2 - H / 2,
          lensCamera: { ...cam, fovY: 2 * Math.atan((t * h) / H) },
        };
      }
      captureSteps = options?.maxSteps !== undefined && Number.isFinite(options.maxSteps) ? Math.max(1, Math.round(options.maxSteps)) : null;
      captureScale = options?.lensScale !== undefined && Number.isFinite(options.lensScale) ? Math.min(1, Math.max(0.05, options.lensScale)) : null;

      // Everything GL happens now, in this task; only the copies out of the GPU are awaited.
      try {
        drawFrame(captureTarget, w, h, 0, 'capture');
      } finally {
        win = null;
        captureSteps = null;
        captureScale = null;
      }
      const picture = gfx.readPixelsAsync(captureTarget);
      const lensRaw = FORMATS[lens!.format].float ? gfx.readPixelsAsync(lens!) : null;
      const sceneRaw = FORMATS[scene!.format].float ? gfx.readPixelsAsync(scene!) : null;
      // The targets now have the capture's size; the next frame puts them back and starts its average over.
      accumulated = 0;
      tracker.reset();
      lastWasAdaptive = false;

      const [bottomUp, a, b] = await Promise.all([picture, lensRaw, sceneRaw]);
      const data = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) data.set(bottomUp.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      let badTexels = 0;
      for (const floats of [a, b]) {
        if (!floats) continue;
        for (let i = 0; i < floats.length; i += 4) {
          if (!Number.isFinite(floats[i]!) || !Number.isFinite(floats[i + 1]!) || !Number.isFinite(floats[i + 2]!) || !Number.isFinite(floats[i + 3]!)) badTexels++;
        }
      }
      return { width: w, height: h, data, badTexels };
    },

    stats() {
      const layers: LayerStatus[] = entries.map((e) => ({ id: e.def.id, stage: e.def.stage, order: e.def.order, enabled: e.enabled, error: e.error, gpuMs: gfx.timers.mean(e.timer) }));
      let gpuMs: number | null = null;
      for (const name of timed) {
        const t = gfx.timers.mean(name);
        if (t !== null) gpuMs = (gpuMs ?? 0) + t;
      }
      return {
        tier,
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        pixelRatio,
        lensWidth: lens?.width ?? 0,
        lensHeight: lens?.height ?? 0,
        lensScale: lensScaleDrawn,
        maxSteps: ctx.budget.maxSteps,
        adaptive: {
          scale: adaptive.scale,
          steps: adaptive.steps,
          load: adaptive.load,
          source,
          action: isFixedTier(TIER_BUDGET[tier]) ? 'fixed' : adaptive.action,
          changes: adaptive.changes,
          ceiling: adaptive.ceiling !== Infinity,
          held: heldScale !== null,
        },
        still,
        accumulated,
        frameMs: gfx.timers.frameMs,
        frameMeanMs: gfx.timers.frameMeanMs,
        gpuMs,
        resolveMs: gfx.timers.mean(RESOLVE_TIMER),
        frame: { origin: [frame.origin[0], frame.origin[1], frame.origin[2]], unit: frame.unit, holeId: frame.holeId },
        lensSpheres: ctx.lensSpheres.length,
        layers,
        disabled: entries.filter((e) => !e.enabled).map((e) => e.def.id),
        exposure: { stops: post.exposureStops, metered: post.meteredStops, locked: post.locked },
        frames,
      };
    },

    async compile(onProgress) {
      const failures: ShaderError[] = [];
      // Each failure ends one wait; the shaders still compiling are picked up by the next.
      for (let i = 0; i < 256; i++) {
        try {
          await gfx.compile(onProgress);
          // Rev 8 (backlog D4): every program that writes several attachments is also drawn once
          // into a probe now, while the page still shows its progress line. On ANGLE's Direct3D 11
          // back end that first draw rebuilds the shader and stalls the GPU process; done here, it
          // is not a frozen first picture (gfx/warm.ts). Rev 11: what is made by now is what the
          // first picture draws, and the lens's march programs write one output each (T04 Rev
          // 11), so this is only small programs (the lens's unpacking pass, the gas deposit):
          // about 0.1 s. Programs made later (the lens's others, the gas, the swarm) are linked in
          // the background and prepared by their owners.
          await gfx.prepare();
          return failures;
        } catch (error) {
          if (!(error instanceof ShaderError)) throw error;
          failures.push(error);
        }
      }
      return failures;
    },

    setTier(next) {
      if (next === tier) return;
      tier = next;
      adaptive = createAdaptive(TIER_BUDGET[tier]);
      accumulated = 0;
      tracker.reset();
    },
    setSky(sky) {
      ctx.sky = sky;
    },
    setFluid(fluid) {
      ctx.fluid = fluid;
    },
    setGw(gw) {
      ctx.gw = gw;
    },
    setSelection(id) {
      ctx.selection = id;
    },
    setFocus(id) {
      focus = id;
    },
    setLensScale(scale) {
      heldScale = scale === null || !Number.isFinite(scale) ? null : Math.min(1, Math.max(0.05, scale));
    },
    setAccumulation(on) {
      accumulationOn = on;
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      offRestore();
      for (const entry of entries) {
        try {
          entry.layer?.dispose();
        } catch {
          // Nothing more can be done with a layer that cannot even be thrown away.
        }
      }
      lens?.dispose();
      scene?.dispose();
      distance?.dispose();
      accumulation?.dispose();
      captureTarget?.dispose();
      distanceProgram.dispose();
      composeProgram.dispose();
      accumulateProgram.dispose();
      fallbackProgram.dispose();
      lastSnapshot = null;
      lastCamera = null;
      lastView = null;
    },
  };
  return pipeline;
}

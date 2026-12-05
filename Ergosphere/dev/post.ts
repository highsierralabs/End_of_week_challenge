// The dev page of the frame pipeline and the post stage (plan T06): a synthetic HDR test card
// drawn through the real pipeline and the real post layers, with checks that measure the
// picture. It is how the plan's GPU behaviour is observed: open it in a browser, or drive it
// from a script through `window.postDev`.
//
// The one thing to know before changing anything: the checks drive the pipeline themselves,
// frame by frame, with the page's own animation loop paused (`busy`), because most of them
// need to read the canvas in the same task that drew it. Every check puts back whatever it
// changed, so their order does not matter.
import { type CapturedFrame } from '../src/contracts/hook';
import { type CameraState, type FrameContext, type QualityTier, type RenderLayerDef, TIER_BUDGET } from '../src/contracts/render';
import { DEFAULT_VIEW, type ViewSettings } from '../src/contracts/scene';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_RADIUS, type BodyMeta, type SimSnapshot } from '../src/contracts/sim';
import { FULLSCREEN_VERT, createGfx, type Gfx, type Target } from '../src/gfx/index';
import { ACCUM_FRAMES, createPipeline, lensJitter, runPipelineSelfTest, type PipelineStats } from '../src/render/pipeline/index';
import { CURVES, autoExposureStops, linearToSrgb, luminance, meterFrame, meterRangeStops, postControls, runPostSelfTest, tonemap, type CurveId } from '../src/render/post/index';
import { layers as postLayers } from '../src/render/post/layer';
import { CARD, TEST_BARS_FRAG, TEST_CARD_FRAG, TEST_OVERLAY_FRAG } from '../src/render/post/testcard.glsl';

interface Check {
  readonly name: string;
  readonly pass: boolean;
  readonly detail: string;
}

interface Report {
  readonly renderer: string | null;
  readonly gpuTimer: boolean;
  readonly checks: readonly Check[];
  readonly allPass: boolean;
}

interface AdaptiveRun {
  readonly width: number;
  readonly height: number;
  readonly tier: QualityTier;
  readonly source: string;
  /** The cost setting that overloads the lens stage at full scale, and what a frame took there. */
  readonly cost: number;
  readonly fullScaleMs: number;
  /** Lens scale every 30 frames under the heavy load, then after the load is taken away. */
  readonly loaded: readonly number[];
  readonly relieved: readonly number[];
  readonly settledScale: number;
  readonly settledSteps: number;
  readonly settledLoad: number;
  /** Changes the controller made in the last 300 frames of the loaded run. */
  readonly lateChanges: number;
  readonly loadedFrameMs: number;
  readonly finalScale: number;
}

interface Timings {
  readonly width: number;
  readonly height: number;
  readonly frames: number;
  readonly frameMeanMs: number;
  readonly gpuMs: number | null;
  readonly passes: readonly { readonly id: string; readonly ms: number | null }[];
}

interface Look {
  curve?: CurveId;
  trim?: number;
  bloom?: boolean;
  dither?: boolean;
  bad?: number;
  cost?: number;
  auto?: boolean;
}

interface PostDev {
  readonly ready: Promise<Report>;
  runChecks(): Promise<Report>;
  /** Overload the lens stage and print what the controller does; then take the load away. */
  adaptive(width: number, height: number, tier: QualityTier, overload?: number): Promise<AdaptiveRun>;
  /** GPU time per pass of the pipeline and the post stage at a size, with a card that costs nothing. */
  timings(width: number, height: number, frames: number): Promise<Timings>;
  /** Lose the context, restore it, and check that the frame comes back. */
  loseAndRestore(): Promise<Check>;
  /** Draw the card with these settings at a size and give the canvas back as a PNG data URL. */
  picture(width: number, height: number, look: Look): Promise<string>;
  /** The 8-bit value of each patch of the white exposure ramp, for both curves, as drawn. */
  ramp(trim: number): Promise<{ readonly stop: number; readonly neutral: number; readonly filmic: number }[]>;
  stats(): PipelineStats;
}

declare global {
  interface Window {
    postDev?: PostDev;
  }
}

const el = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`no #${id}`);
  return node as T;
};

const canvas = el<HTMLCanvasElement>('view');
const statusLine = el<HTMLSpanElement>('status');
const gfx: Gfx = createGfx(canvas);
const post = postControls(gfx);

// ---- what the page can change -----------------------------------------------------------

const card = { cost: 0, bad: 0, draws: 0 };
let throwNow = false;
let layerErrors: string[] = [];
let spyArmed = false;
let spied: { scene: Promise<Float32Array | Uint8Array>; bloom: Promise<Float32Array | Uint8Array>; smallest: Promise<Float32Array | Uint8Array>; sceneSize: [number, number]; bloomSize: [number, number] } | null = null;
/** What the spy layer read during the last frame, if it was armed. A function, because the layer sets it from inside `frame()`. */
const takeSpied = (): typeof spied => spied;
let view: ViewSettings = DEFAULT_VIEW;
let autoExposure = false;
let sceneChanging = false;
let busy = false;

// ---- the dev layers ---------------------------------------------------------------------

const cardLayer: RenderLayerDef = {
  id: 'dev.card',
  stage: 'lens',
  order: 0,
  create(g: Gfx) {
    const program = g.program(FULLSCREEN_VERT, TEST_CARD_FRAG, { name: 'test card' });
    const bad = g.dataTexture({
      width: 4,
      height: 1,
      format: 'rgba32f',
      data: new Float32Array([Number.NaN, Number.NaN, Number.NaN, 1, Infinity, Infinity, Infinity, 1, -Infinity, -Infinity, -Infinity, 1, -5, -5, -5, 1]),
    });
    const size = new Float32Array(2);
    const lens = new Float32Array(2);
    const uniforms = { u_canvas: size, u_lens: lens, u_jitter: null as ArrayLike<number> | null, u_cost: 0, u_bad: 0, u_badTexels: null as WebGLTexture | null };
    return {
      draw(ctx: FrameContext): void {
        size[0] = ctx.width;
        size[1] = ctx.height;
        lens[0] = ctx.targets.lens.width;
        lens[1] = ctx.targets.lens.height;
        uniforms.u_jitter = lensJitter(ctx);
        // Like a ray march, the card costs less when the step cap is lowered.
        uniforms.u_cost = Math.round((card.cost * ctx.budget.maxSteps) / TIER_BUDGET[ctx.tier].maxSteps);
        uniforms.u_bad = card.bad;
        uniforms.u_badTexels = bad.texture;
        g.uniforms(program, uniforms);
        g.drawFullscreen();
        card.draws++;
      },
      dispose(): void {
        program.dispose();
        bad.dispose();
      },
    };
  },
};

const barsLayer: RenderLayerDef = {
  id: 'dev.bars',
  stage: 'scene',
  order: 10,
  create(g: Gfx) {
    const program = g.program(FULLSCREEN_VERT, TEST_BARS_FRAG, { name: 'test bars' });
    const size = new Float32Array(2);
    const uniforms = { u_canvas: size };
    return {
      draw(ctx: FrameContext): void {
        size[0] = ctx.width;
        size[1] = ctx.height;
        g.state({ depthTest: true, depthWrite: true });
        g.uniforms(program, uniforms);
        g.drawFullscreen();
      },
      dispose: () => program.dispose(),
    };
  },
};

const throwerLayer: RenderLayerDef = {
  id: 'dev.thrower',
  stage: 'scene',
  order: 20,
  create() {
    return {
      draw(): void {
        if (throwNow) throw new Error('thrown on purpose by the dev page');
      },
      dispose(): void {},
    };
  },
};

// Between the bloom layer and the output layer: reads the scene and the bloom image as the
// post stage sees them.
const spyLayer: RenderLayerDef = {
  id: 'dev.spy',
  stage: 'post',
  order: 150,
  create(g: Gfx) {
    return {
      draw(ctx: FrameContext): void {
        if (!spyArmed) return;
        spyArmed = false;
        const scene = ctx.targets.scene as Target;
        const levels = post.bloomLevels;
        const top = levels[0];
        const last = levels[levels.length - 1];
        if (!top || !last) return;
        spied = { scene: g.readPixelsAsync(scene), bloom: g.readPixelsAsync(top), smallest: g.readPixelsAsync(last), sceneSize: [scene.width, scene.height], bloomSize: [top.width, top.height] };
      },
      dispose(): void {},
    };
  },
};

const overlayLayer: RenderLayerDef = {
  id: 'dev.overlay',
  stage: 'overlay',
  order: 0,
  create(g: Gfx) {
    const program = g.program(FULLSCREEN_VERT, TEST_OVERLAY_FRAG, { name: 'test overlay' });
    return {
      draw(): void {
        program.use();
        g.drawFullscreen();
      },
      dispose: () => program.dispose(),
    };
  },
};

const pipeline = createPipeline(gfx, [cardLayer, barsLayer, throwerLayer, ...postLayers, spyLayer, overlayLayer], {
  tier: 'desktop',
  onLayerError: (id) => layerErrors.push(id),
  // "?clock=wall" watches the controller on the time between frames, as on a GPU that cannot be timed.
  timeSource: new URLSearchParams(location.search).get('clock') === 'wall' ? 'wall' : 'auto',
});

// ---- a scene to hand the pipeline -------------------------------------------------------

const body = (id: string, kind: BodyMeta['kind']): BodyMeta => ({ id, kind, name: id, color: null, disk: null, temperature: null, polytrope: null, type: null, piloted: false, ghost: false });
const state = new Float64Array(2 * BODY_STRIDE);
state[OFF_MASS] = 10;
state[BODY_STRIDE + OFF_POS] = 100;
state[BODY_STRIDE + OFF_MASS] = 1;
state[BODY_STRIDE + OFF_RADIUS] = 5;
const snapshot = {
  t: 0,
  rev: 1,
  n: 2,
  state,
  meta: [body('hole', 'blackhole'), body('star', 'star')],
  events: [],
  warpAchieved: 0,
  limiter: 'paused' as const,
  diag: { energy: 0, momentum: [0, 0, 0] as const, angMom: [0, 0, 0] as const, steps: 0, dt: 0 },
  extras: {},
};
const world: SimSnapshot = snapshot;
// Looking along +y from 300 lengths away: right is +x, up is +z.
const camera: CameraState = { pos: [0, -300, 0], u: [1, 0, 0, 0], tetrad: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0]], fovY: 0.8, rig: 'dev', moving: false };

/** Draw one frame. A changing scene is one whose time moves, which is what stops the still-frame average. */
function frame(dt = 1 / 60, changing = sceneChanging): void {
  if (changing) snapshot.t += dt;
  pipeline.render(world, camera, view, dt);
}

const nextFrame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve));

function setLook(look: Look): void {
  if (look.curve !== undefined) post.settings.curve = look.curve;
  if (look.dither !== undefined) post.settings.dither = look.dither;
  if (look.bad !== undefined) card.bad = look.bad;
  if (look.cost !== undefined) card.cost = look.cost;
  if (look.auto !== undefined) autoExposure = look.auto;
  if (look.trim !== undefined || look.bloom !== undefined) view = { ...view, exposureTrim: look.trim ?? view.exposureTrim, bloom: look.bloom ?? view.bloom };
  if (autoExposure) post.unlockExposure();
  else post.lockExposure(0);
}

/** The settings every measurement starts from: exposure held at 1, bloom on, dither on, a clean card, full scale, no averaging. */
function baseline(): void {
  setLook({ curve: CURVES.neutral, trim: 0, bloom: true, dither: true, bad: 0, cost: 0, auto: false });
  pipeline.setLensScale(1);
  pipeline.setAccumulation(false);
  throwNow = false;
}

// ---- reading the picture ----------------------------------------------------------------

interface Picture {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
}

/** The canvas as just drawn, bottom row first. Must be called in the task that drew it. */
async function readCanvas(): Promise<Picture> {
  const width = gfx.gl.drawingBufferWidth;
  const height = gfx.gl.drawingBufferHeight;
  const data = (await gfx.readPixelsAsync(null)) as Uint8Array;
  return { data, width, height };
}

/** RGB of the pixel at (x, y), y counted up from the bottom. */
const at = (p: Picture, x: number, y: number): [number, number, number] => {
  const i = (Math.min(p.height - 1, Math.max(0, Math.round(y))) * p.width + Math.min(p.width - 1, Math.max(0, Math.round(x)))) * 4;
  return [p.data[i]!, p.data[i + 1]!, p.data[i + 2]!];
};

const differing = (a: Picture, b: Picture): number => {
  if (a.data.length !== b.data.length) return Infinity;
  let count = 0;
  for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) count++;
  return count;
};

const badFloats = (texels: ArrayLike<number>): number => {
  let count = 0;
  for (let i = 0; i < texels.length; i++) if (!Number.isFinite(texels[i]!)) count++;
  return count;
};

async function check(name: string, bodyOf: () => Promise<{ pass: boolean; detail: string }>): Promise<Check> {
  try {
    baseline();
    const r = await bodyOf();
    return { name, pass: r.pass, detail: r.detail };
  } catch (error) {
    return { name, pass: false, detail: `threw: ${error instanceof Error ? error.message : String(error)}` };
  } finally {
    baseline();
  }
}

const fixed = (x: number, digits = 3): string => (Number.isFinite(x) ? x.toFixed(digits) : String(x));

// ---- the checks -------------------------------------------------------------------------

async function selfTests(): Promise<Check[]> {
  const out: Check[] = [];
  try {
    for (const r of [...(await runPostSelfTest(gfx)), ...(await runPipelineSelfTest(gfx))]) {
      out.push({ name: r.name, pass: r.pass, detail: `${r.cases} cases, worst error ${r.worstError.toExponential(2)} (allowed ${r.tolerance.toExponential(1)})` });
    }
  } catch (error) {
    out.push({ name: 'Shader self-tests', pass: false, detail: `threw: ${error instanceof Error ? error.message : String(error)}` });
  }
  return out;
}

/** The dark ramp, dithered and not: how far each column's mean is from the value it should show, and the longest flat run. */
async function banding(): Promise<{ pass: boolean; detail: string }> {
  setLook({ bloom: false });
  const measure = async (dither: boolean): Promise<{ error: number; run: number }> => {
    setLook({ dither });
    frame();
    const p = await readCanvas();
    const g = CARD.gradient;
    const y0 = Math.ceil(p.height * g.y0) + 4;
    const y1 = Math.floor(p.height * g.y1) - 4;
    const x0 = Math.ceil(p.width * g.x0) + 2;
    const x1 = Math.floor(p.width * g.x1) - 2;
    let error = 0;
    for (let x = x0; x < x1; x++) {
      const linear = (g.max * ((x + 0.5) / p.width - g.x0)) / (g.x1 - g.x0);
      const ideal = 255 * linearToSrgb(tonemap([linear, linear, linear])[0]);
      let sum = 0;
      for (let y = y0; y < y1; y++) sum += at(p, x, y)[0];
      error += Math.abs(sum / (y1 - y0) - ideal);
    }
    let run = 0;
    let longest = 0;
    const row = Math.round((y0 + y1) / 2);
    for (let x = x0 + 1; x < x1; x++) {
      run = at(p, x, row)[0] === at(p, x - 1, row)[0] ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    return { error: error / (x1 - x0), run: longest + 1 };
  };
  const off = await measure(false);
  const on = await measure(true);
  const pass = on.error < 0.1 && on.error < off.error / 2 && on.run < off.run / 2;
  return { pass, detail: `column means differ from the ideal ramp by ${fixed(on.error)} code values with dither and ${fixed(off.error)} without; longest run of equal pixels along a row ${on.run} with dither, ${off.run} without` };
}

async function bloomEnergy(): Promise<{ pass: boolean; detail: string }> {
  const parts: string[] = [];
  let pass = true;
  // In true colour: the display view holds glare under a ceiling (bloom.ts, Rev 9), which by
  // design takes light out of the brightest patches of the test card.
  const before = view;
  view = { ...view, trueColour: true };
  for (const [w, h] of [[1280, 720], [1279, 719], [824, 1830]] as const) {
    pipeline.resize(w, h, 1);
    spyArmed = true;
    spied = null;
    frame();
    const got = takeSpied();
    if (!got) return { pass: false, detail: 'the spy layer did not run' };
    const mean = (texels: ArrayLike<number>): number => {
      let sum = 0;
      for (let i = 0; i < texels.length; i += 4) sum += luminance(texels[i]!, texels[i + 1]!, texels[i + 2]!);
      return sum / (texels.length / 4);
    };
    const scene = mean(await got.scene);
    const bloom = mean(await got.bloom);
    const smallest = mean(await got.smallest);
    const off = bloom / scene - 1;
    if (!(Math.abs(off) <= 0.02)) pass = false;
    parts.push(`${w}x${h}: mean light of the scene ${fixed(scene, 5)}, of the bloom image ${fixed(bloom, 5)} (${(off * 100).toFixed(2)} percent), of the smallest level ${fixed(smallest, 5)} (${((smallest / scene - 1) * 100).toFixed(2)} percent)`);
  }
  view = before;
  pipeline.resize(1280, 720, 1);
  return { pass, detail: parts.join('; ') };
}

async function nanContainment(): Promise<{ pass: boolean; detail: string }> {
  const parts: string[] = [];
  let pass = true;
  for (const scale of [1, 0.5]) {
    pipeline.setLensScale(scale);
    // The same noise in both pictures: a frame with no time in it.
    frame(0, false);
    const clean = await readCanvas();
    card.bad = 1;
    frame(0, false);
    const dirty = await readCanvas();
    const moved = differing(clean, dirty);
    let levelsBad = 0;
    for (const level of post.bloomLevels) levelsBad += badFloats(await gfx.readPixelsAsync(level));
    const counted: CapturedFrame = await pipeline.capture(640, 360);
    card.bad = 2;
    frame(0, false);
    let levelsBadInf = 0;
    for (const level of post.bloomLevels) levelsBadInf += badFloats(await gfx.readPixelsAsync(level));
    card.bad = 0;
    const cleanCount: CapturedFrame = await pipeline.capture(640, 360);
    if (moved !== 0 || levelsBad !== 0 || levelsBadInf !== 0 || counted.badTexels === 0 || cleanCount.badTexels !== 0) pass = false;
    parts.push(`lens scale ${scale}: a patch of NaN, minus infinity and negative texels changes ${moved} pixels of the picture (it is black either way); bloom levels hold ${levelsBad} bad numbers with it and ${levelsBadInf} with plus infinity added; capture counts ${counted.badTexels} bad texels with the patch and ${cleanCount.badTexels} without`);
  }
  return { pass, detail: parts.join('; ') };
}

async function throwingLayer(): Promise<{ pass: boolean; detail: string }> {
  const before = pipeline.stats();
  if (before.disabled.includes('dev.thrower')) return { pass: true, detail: 'already switched off by an earlier run of the checks, and the frames above were drawn without it; reload the page to see it happen' };
  layerErrors = [];
  throwNow = true;
  let lit = 0;
  for (let i = 0; i < 5; i++) {
    frame();
    const p = await readCanvas();
    // The red corner marker is still there in every frame.
    if (at(p, CARD.marker.inset + 8, p.height - CARD.marker.inset - 8)[0] > 100) lit++;
  }
  const after = pipeline.stats();
  const disabled = after.disabled.includes('dev.thrower');
  const others = after.disabled.filter((id) => id !== 'dev.thrower');
  const pass = disabled && layerErrors.length === 1 && layerErrors[0] === 'dev.thrower' && lit === 5 && after.frames === before.frames + 5 && others.length === 0;
  return { pass, detail: `a layer that throws in draw: switched off ${String(disabled)}, reported ${layerErrors.length} time(s), ${after.frames - before.frames} of 5 frames drawn, ${lit} of them with the picture in place, other layers switched off: ${others.length}` };
}

/** After every resize the canvas already holds a picture of the new size: the corner markers are where the new size puts them. */
async function resizing(): Promise<{ pass: boolean; detail: string }> {
  const sizes = [[800, 450], [1280, 720], [640, 900], [1024, 512], [1280, 720]] as const;
  let pass = true;
  const parts: string[] = [];
  // Without the bloom, whose glare from the brightest patches would tint the markers.
  setLook({ bloom: false });
  frame();
  for (const [w, h] of sizes) {
    pipeline.resize(w, h, 1);
    // No render call here: resize itself must have drawn.
    const p = await readCanvas();
    const m = CARD.marker.inset + CARD.marker.size / 2;
    const corners = [at(p, m, p.height - m), at(p, p.width - m, p.height - m), at(p, m, m), at(p, p.width - m, m)];
    const inward = at(p, m + 40, p.height - m - 40);
    const ok = p.width === w && p.height === h && corners[0]![0] > 100 && corners[0]![1] < 40 && corners.slice(1).every((c) => c[1] > 100 && c[0] < 40) && inward[0] < 40 && inward[1] < 40;
    if (!ok) pass = false;
    parts.push(`${w}x${h} ${ok ? 'in place' : `WRONG (canvas ${p.width}x${p.height}, corners ${JSON.stringify(corners)})`}`);
  }
  // The pixel ratio is capped by the tier: a display of ratio 3 gets the desktop tier's 2.
  pipeline.resize(400, 300, 3);
  const capped = pipeline.stats();
  const cap = TIER_BUDGET[capped.tier].maxPixelRatio;
  if (capped.width !== 400 * cap || capped.height !== 300 * cap) pass = false;
  parts.push(`400x300 CSS pixels at device ratio 3 becomes ${capped.width}x${capped.height} (ratio ${capped.pixelRatio}, the tier's cap is ${cap})`);
  pipeline.resize(1280, 720, 1);
  return { pass, detail: `markers after each resize, read before any new render call: ${parts.join('; ')}` };
}

async function depthAndOverlay(): Promise<{ pass: boolean; detail: string }> {
  const parts: string[] = [];
  let pass = true;
  for (const scale of [1, 0.5]) {
    pipeline.setLensScale(scale);
    // The overlay is read from a frame three stops over, which must not touch it.
    setLook({ bloom: false, dither: false, trim: 3 });
    frame();
    const bright = await readCanvas();
    setLook({ trim: 0 });
    frame();
    const p = await readCanvas();
    const cx = CARD.disk.cx * p.width;
    const cy = CARD.disk.cy * p.height;
    const r = CARD.disk.radius * p.height;
    const b = CARD.bars;
    const nearOnRing = at(p, cx + ((b.nearX0 + b.nearX1) / 2) * r, cy);
    const farOnRing = at(p, cx + ((b.farX0 + b.farX1) / 2) * r, cy);
    const farOffRing = at(p, cx + ((b.farX0 + b.farX1) / 2) * r, cy + 1.25 * r);
    const o = CARD.overlay;
    const overlay = at(bright, ((o.x0 + o.x1) / 2) * p.width, ((o.y0 + o.y1) / 2) * p.height);
    const magenta = (c: number[]): boolean => c[0]! > 150 && c[1]! < 60 && c[2]! > 150;
    const cyan = (c: number[]): boolean => c[0]! < 60 && c[1]! > 150 && c[2]! > 150;
    const exact = overlay[0] === o.color[0] && overlay[1] === o.color[1] && overlay[2] === o.color[2];
    const ok = magenta(nearOnRing) && !cyan(farOnRing) && cyan(farOffRing) && exact;
    if (!ok) pass = false;
    parts.push(`lens scale ${scale}: the near bar shows over the ring ${String(magenta(nearOnRing))} (${nearOnRing.join(',')}), the far bar is hidden behind it ${String(!cyan(farOnRing))} (${farOnRing.join(',')}) and shows beside it ${String(cyan(farOffRing))} (${farOffRing.join(',')}); the overlay square is ${overlay.join(',')} at +3 stops, wanted ${o.color.join(',')}`);
  }
  return { pass, detail: parts.join('; ') };
}

async function capturing(): Promise<{ pass: boolean; detail: string }> {
  frame();
  pipeline.setLensScale(0.3);
  frame();
  const soft: CapturedFrame = await pipeline.capture(640, 360);
  pipeline.setLensScale(1);
  frame();
  const sharp: CapturedFrame = await pipeline.capture(640, 360);
  let same = soft.data.length === sharp.data.length;
  for (let i = 0; same && i < soft.data.length; i++) if (soft.data[i] !== sharp.data[i]) same = false;
  // Top row first: the red marker is in the first rows of the data.
  const m = CARD.marker.inset + CARD.marker.size / 2;
  const topLeft = (m * 640 + m) * 4;
  const bottomLeft = ((360 - m) * 640 + m) * 4;
  const oriented = sharp.data[topLeft]! > 100 && sharp.data[topLeft + 1]! < 40 && sharp.data[bottomLeft + 1]! > 100 && sharp.data[bottomLeft]! < 40;
  // The canvas was not touched by the capture and the next frame is back at its own size.
  frame();
  const p = await readCanvas();
  const back = p.width === 1280 && p.height === 720 && at(p, m, p.height - m)[0] > 100;
  const pass = sharp.width === 640 && sharp.height === 360 && sharp.data.length === 640 * 360 * 4 && same && oriented && sharp.badTexels === 0 && back;
  return { pass, detail: `640x360 capture from a 1280x720 canvas: ${sharp.width}x${sharp.height}, top row first ${String(oriented)}, identical whether the lens scale on screen was 0.3 or 1: ${String(same)}, bad texels ${sharp.badTexels}, canvas back at its own size afterwards ${String(back)}` };
}

async function stillFrames(): Promise<{ pass: boolean; detail: string }> {
  pipeline.setLensScale(null);
  pipeline.setAccumulation(true);
  // Frames with no time in them, so that the dither is the same in each and only the average differs.
  snapshot.t += 1;
  frame(0, false);
  const single = await readCanvas();
  const first = card.draws;
  let p = single;
  for (let i = 0; i < ACCUM_FRAMES + 20; i++) {
    frame(0, false);
    if (i === ACCUM_FRAMES + 19) p = await readCanvas();
  }
  const settled = pipeline.stats();
  const drawn = card.draws - first;
  const refined = differing(single, p);
  // Something changes: the average starts over and the lens stage draws again.
  snapshot.t += 1;
  frame(0, false);
  const restarted = pipeline.stats();
  const pass = settled.still && settled.accumulated === ACCUM_FRAMES && drawn === ACCUM_FRAMES && refined > 0 && restarted.accumulated <= 1 && card.draws === first + drawn + 1 && settled.lensScale === TIER_BUDGET[settled.tier].lensScaleMax;
  return { pass, detail: `with nothing changing for ${ACCUM_FRAMES + 20} frames: still ${String(settled.still)}, ${settled.accumulated} frames in the average, the lens stage drew ${drawn} times and then stopped, lens scale ${settled.lensScale}; ${refined} pixels differ between the first frame and the average; after a change the average holds ${restarted.accumulated} frame(s)` };
}

/** The automatic exposure: measured at once on the first frame, the same again from later readbacks, and held when asked. */
async function exposure(): Promise<{ pass: boolean; detail: string }> {
  setLook({ auto: true, bloom: false, dither: false });
  post.resetExposure();
  spyArmed = true;
  spied = null;
  frame(1 / 60, true);
  const first = post.exposureStops;
  const got = takeSpied();
  if (!got) return { pass: false, detail: 'the spy layer did not run' };
  // The same texels metered here on the CPU: what the layer should have found.
  // With the view's range (Rev 9) and the brightest patch (Rev 5), as the layer meters.
  const metered = meterFrame(await got.smallest, meterRangeStops(view.trueColour));
  const want = metered === null ? Number.NaN : autoExposureStops(metered.luminance, metered.high);
  // The readbacks that follow take a few frames each; the scene does not change, so neither may the exposure.
  for (let i = 0; i < 40; i++) {
    await nextFrame();
    frame(1 / 60, true);
  }
  const later = post.exposureStops;
  const laterMetered = post.meteredStops;
  // Held two stops over: a patch four stops under white is then at a quarter, which sRGB stores as 137.
  post.lockExposure(2);
  frame(1 / 60, true);
  const p = await readCanvas();
  const r = CARD.ramp;
  const patch = at(p, (r.x0 + ((r.x1 - r.x0) * (4 + 0.5)) / r.patches) * p.width, (r.y0 + ((r.y1 - r.y0) * 2.5) / 3) * p.height);
  const wanted = Math.round(255 * linearToSrgb(0.25));
  const pass = Math.abs(first - want) < 1e-3 && Math.abs(later - want) < 0.02 && laterMetered !== null && Math.abs(laterMetered - want) < 0.02 && post.locked && post.exposureStops === 2 && Math.abs(patch[0] - wanted) <= 1;
  return { pass, detail: `the first frame is exposed at ${fixed(first)} stops, the CPU metering of the same texels gives ${fixed(want)}; forty frames later ${fixed(later)} (last readback ${laterMetered === null ? 'none' : fixed(laterMetered)}); held at +2 stops the patch four stops under white is stored as ${patch[0]}, wanted ${wanted}` };
}

/** The frame of reference and the sphere list the layers were handed for the page's two-body scene. */
async function contextFields(): Promise<{ pass: boolean; detail: string }> {
  frame();
  const s = pipeline.stats();
  const off = s.disabled.filter((id) => id !== 'dev.thrower');
  const pass = s.frame.holeId === 'hole' && s.frame.unit === 10 && s.lensSpheres === 1 && off.length === 0;
  return { pass, detail: `frame of reference on "${String(s.frame.holeId)}" with unit ${s.frame.unit}; ${s.lensSpheres} body handed to the lens stage as a sphere; layers switched off unasked: ${off.length}` };
}

// ---- measurements a script asks for -----------------------------------------------------

async function timings(width: number, height: number, frames: number): Promise<Timings> {
  busy = true;
  try {
    baseline();
    pipeline.resize(width, height, 1);
    let last = await nextFrame();
    for (let i = 0; i < frames; i++) {
      const now = await nextFrame();
      frame((now - last) / 1000, true);
      last = now;
    }
    const s = pipeline.stats();
    return {
      width: s.width,
      height: s.height,
      frames,
      frameMeanMs: s.frameMeanMs,
      gpuMs: s.gpuMs,
      passes: [...s.layers.map((l) => ({ id: `${l.stage}:${l.id}`, ms: l.gpuMs })), { id: 'pipeline:resolve', ms: s.resolveMs }],
    };
  } finally {
    baseline();
    pipeline.resize(1280, 720, 1);
    busy = false;
  }
}

async function adaptive(width: number, height: number, tier: QualityTier, overload = 1.8): Promise<AdaptiveRun> {
  busy = true;
  try {
    baseline();
    pipeline.setTier(tier);
    pipeline.resize(width, height, 1);
    const budgetMs = 1000 / TIER_BUDGET[tier].targetFps;
    const run = async (frames: number, every: number, log: number[]): Promise<number> => {
      let last = await nextFrame();
      let sum = 0;
      for (let i = 0; i < frames; i++) {
        const now = await nextFrame();
        sum += now - last;
        frame((now - last) / 1000, true);
        last = now;
        if (i % every === every - 1) log.push(Number(pipeline.stats().lensScale.toFixed(3)));
      }
      return sum / frames;
    };

    // Find a cost that overloads the lens stage at the tier's full scale.
    pipeline.setLensScale(TIER_BUDGET[tier].lensScaleMax);
    let cost = 64;
    let fullScaleMs = 0;
    for (; cost <= 65536; cost *= 2) {
      card.cost = cost;
      const wall = await run(40, 1000, []);
      const s = pipeline.stats();
      fullScaleMs = s.gpuMs ?? wall;
      if (fullScaleMs > overload * budgetMs || wall > overload * budgetMs) break;
    }
    cost = Math.min(cost, 65536);
    card.cost = cost;

    // Let the controller have it.
    pipeline.setTier(tier === 'desktop' ? 'laptop' : 'desktop');
    pipeline.setTier(tier);
    pipeline.setLensScale(null);
    const loaded: number[] = [];
    await run(600, 30, loaded);
    const before = pipeline.stats().adaptive.changes;
    const loadedFrameMs = await run(300, 30, loaded);
    const settled = pipeline.stats();

    // Take the load away: the scale climbs back.
    card.cost = 0;
    const relieved: number[] = [];
    await run(900, 30, relieved);
    const end = pipeline.stats();
    return {
      width: settled.width,
      height: settled.height,
      tier,
      source: settled.adaptive.source,
      cost,
      fullScaleMs,
      loaded,
      relieved,
      settledScale: settled.adaptive.scale,
      settledSteps: settled.adaptive.steps,
      settledLoad: settled.adaptive.load,
      lateChanges: settled.adaptive.changes - before,
      loadedFrameMs,
      finalScale: end.adaptive.scale,
    };
  } finally {
    baseline();
    pipeline.setTier('desktop');
    pipeline.resize(1280, 720, 1);
    busy = false;
  }
}

function loseAndRestore(): Promise<Check> {
  const ext = gfx.gl.getExtension('WEBGL_lose_context');
  if (!ext) return Promise.resolve({ name: 'Context loss', pass: false, detail: 'this browser has no WEBGL_lose_context to simulate a loss with' });
  busy = true;
  return new Promise((resolve) => {
    const offLost = gfx.onLost(() => {
      offLost();
      // A frame asked for while the context is lost must do nothing and throw nothing.
      frame();
      setTimeout(() => ext.restoreContext(), 300);
    });
    const offRestore = gfx.onRestore(() => {
      offRestore();
      void (async () => {
        try {
          await pipeline.compile();
          baseline();
          for (let i = 0; i < 5; i++) frame();
          const p = await readCanvas();
          const m = CARD.marker.inset + CARD.marker.size / 2;
          const marker = at(p, m, p.height - m);
          const s = pipeline.stats();
          const pass = marker[0] > 100 && marker[1] < 40 && s.disabled.filter((id) => id !== 'dev.thrower').length === 0;
          resolve({ name: 'Context loss', pass, detail: `after a lost and restored context the picture is back (marker ${marker.join(',')}); layers switched off by it: ${s.disabled.filter((id) => id !== 'dev.thrower').length}` });
        } catch (error) {
          resolve({ name: 'Context loss', pass: false, detail: `threw: ${error instanceof Error ? error.message : String(error)}` });
        } finally {
          busy = false;
        }
      })();
    });
    ext.loseContext();
  });
}

async function picture(width: number, height: number, look: Look): Promise<string> {
  busy = true;
  try {
    baseline();
    setLook(look);
    pipeline.resize(width, height, 1);
    // Automatic exposure needs a moment to settle: give it two seconds of frames.
    for (let i = 0; i < (look.auto ? 120 : 2); i++) {
      if (look.auto) await nextFrame();
      frame(1 / 60, true);
    }
    return canvas.toDataURL('image/png');
  } finally {
    baseline();
    pipeline.resize(1280, 720, 1);
    busy = false;
  }
}

async function ramp(trim: number): Promise<{ stop: number; neutral: number; filmic: number }[]> {
  busy = true;
  try {
    const read = async (curve: CurveId): Promise<number[]> => {
      baseline();
      setLook({ curve, trim, bloom: false, dither: false });
      frame();
      const p = await readCanvas();
      const r = CARD.ramp;
      const out: number[] = [];
      // The white row is the top third of the ramp block.
      const y = (r.y0 + ((r.y1 - r.y0) * 2.5) / 3) * p.height;
      for (let i = 0; i < r.patches; i++) out.push(at(p, (r.x0 + ((r.x1 - r.x0) * (i + 0.5)) / r.patches) * p.width, y)[0]);
      return out;
    };
    const neutral = await read(CURVES.neutral);
    const filmic = await read(CURVES.filmic);
    return neutral.map((value, i) => ({ stop: CARD.ramp.firstStop + i, neutral: value, filmic: filmic[i]! }));
  } finally {
    baseline();
    busy = false;
  }
}

// ---- the page ---------------------------------------------------------------------------

function show(report: Report): void {
  const table = el<HTMLTableElement>('checks');
  table.replaceChildren();
  for (const c of report.checks) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = c.name;
    const verdict = document.createElement('td');
    verdict.textContent = c.pass ? 'pass' : 'FAIL';
    verdict.className = c.pass ? 'pass' : 'fail';
    const detail = document.createElement('td');
    detail.textContent = c.detail;
    tr.append(th, verdict, detail);
    table.append(tr);
  }
  const failed = report.checks.filter((c) => !c.pass).length;
  statusLine.textContent = `${failed === 0 ? 'All' : `${report.checks.length - failed} of`} ${report.checks.length} checks pass.`;
}

async function runChecks(): Promise<Report> {
  busy = true;
  try {
    pipeline.resize(1280, 720, 1);
    const checks: Check[] = [];
    checks.push(...(await selfTests()));
    checks.push(await check('What the layers are handed', contextFields));
    checks.push(await check('No banding in a dark ramp', banding));
    checks.push(await check('Bloom conserves light', bloomEnergy));
    checks.push(await check('Exposure', exposure));
    checks.push(await check('Bad texels stay where they are', nanContainment));
    checks.push(await check('Depth from the lens distance, and overlays after tone mapping', depthAndOverlay));
    checks.push(await check('Resizing', resizing));
    checks.push(await check('Capture at a given size', capturing));
    checks.push(await check('Still frames refine', stillFrames));
    checks.push(await check('A layer that throws', throwingLayer));
    const report: Report = { renderer: gfx.caps.renderer, gpuTimer: gfx.timers.gpu, checks, allPass: checks.every((c) => c.pass) };
    show(report);
    return report;
  } finally {
    syncControls();
    busy = false;
  }
}

const curveBox = el<HTMLSelectElement>('curve');
const trimBox = el<HTMLInputElement>('trim');
const autoBox = el<HTMLInputElement>('auto');
const bloomBox = el<HTMLInputElement>('bloom');
const ditherBox = el<HTMLInputElement>('dither');
const movingBox = el<HTMLInputElement>('moving');
const costBox = el<HTMLInputElement>('cost');
const badBox = el<HTMLSelectElement>('bad');

/** Put the page's controls into force: for looking, the lens scale and the averaging are the pipeline's own. */
function syncControls(): void {
  setLook({
    curve: curveBox.value === '1' ? CURVES.filmic : CURVES.neutral,
    trim: Number(trimBox.value),
    auto: autoBox.checked,
    bloom: bloomBox.checked,
    dither: ditherBox.checked,
    cost: Number(costBox.value),
    bad: Number(badBox.value),
  });
  sceneChanging = movingBox.checked;
  el<HTMLOutputElement>('trimOut').textContent = trimBox.value;
  pipeline.setLensScale(null);
  pipeline.setAccumulation(true);
}
for (const box of [curveBox, trimBox, autoBox, bloomBox, ditherBox, movingBox, costBox, badBox]) box.addEventListener('input', syncControls);

let previous = 0;
let shown = 0;
function loop(now: number): void {
  if (!busy) {
    frame(previous === 0 ? 1 / 60 : Math.min(0.25, (now - previous) / 1000));
    if (now - shown > 500) {
      shown = now;
      const s = pipeline.stats();
      el<HTMLPreElement>('stats').textContent = [
        `tier ${s.tier}; canvas ${s.width}x${s.height} at pixel ratio ${s.pixelRatio}; lens ${s.lensWidth}x${s.lensHeight} (scale ${s.lensScale.toFixed(3)}), step cap ${s.maxSteps}`,
        `controller: scale ${s.adaptive.scale.toFixed(3)}, steps ${s.adaptive.steps}, load ${s.adaptive.load.toFixed(2)} of budget by the ${s.adaptive.source} clock, last action ${s.adaptive.action}, ${s.adaptive.changes} changes`,
        `still ${String(s.still)}, ${s.accumulated} frames averaged; frame ${s.frameMeanMs.toFixed(2)} ms, GPU ${s.gpuMs === null ? 'not timed' : `${s.gpuMs.toFixed(2)} ms`}`,
        `exposure ${post.exposureStops.toFixed(2)} stops${post.locked ? ' (held)' : ''}, metered ${post.meteredStops === null ? 'nothing yet' : post.meteredStops.toFixed(2)}`,
        `frame of reference: ${s.frame.holeId ?? 'no hole'}, unit ${s.frame.unit}; switched off: ${s.disabled.join(', ') || 'none'}`,
        ...s.layers.map((l) => `  ${l.stage}:${l.id} ${l.gpuMs === null ? '' : `${l.gpuMs.toFixed(3)} ms`}${l.enabled ? '' : ` OFF (${l.error ?? ''})`}`),
      ].join('\n');
    }
  }
  previous = now;
  requestAnimationFrame(loop);
}

async function start(): Promise<Report> {
  const failures = await pipeline.compile((done, total) => {
    statusLine.textContent = `Compiling shaders: ${done} of ${total}.`;
  });
  if (failures.length) throw failures[0]!;
  const report = await runChecks();
  requestAnimationFrame(loop);
  return report;
}

const dev: PostDev = { ready: start(), runChecks, adaptive, timings, loseAndRestore, picture, ramp, stats: () => pipeline.stats() };
window.postDev = dev;
dev.ready.catch((error: unknown) => {
  statusLine.textContent = `Failed: ${error instanceof Error ? error.message : String(error)}`;
});

const runButton = el<HTMLButtonElement>('run');
runButton.addEventListener('click', () => {
  runButton.disabled = true;
  void dev.runChecks().finally(() => {
    runButton.disabled = false;
  });
});

// The lens pass's dev page (plan T04): one hole drawn through the real pipeline and the real
// post stage, with sliders for the hole and the camera, the debug views, and checks that
// compare the shader with the Kerr module's Float64 reference on this GPU. Open it in a
// browser, or drive it from a script through `window.lensDev`.
//
// The one thing to know before changing anything: the picture on the canvas goes through the
// pipeline (adaptive resolution, still-frame average, bloom, exposure, tone curve), but the
// checks do not. They draw the lens layer by itself into a 32-bit float target at a size of
// their own and read the numbers back, so what they measure is the lens shader and nothing else.
import { type CapturedFrame } from '../src/contracts/hook';
import { basisFromAxis, cross, normalize, scale, add, type Vec3 } from '../src/contracts/math';
import { type DiskSpec, type HoleParams } from '../src/contracts/physics';
import { TIER_BUDGET, type CameraState, type FrameContext, type QualityTier, type RenderLayer } from '../src/contracts/render';
import { DEFAULT_VIEW, type ViewSettings } from '../src/contracts/scene';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type BodyMeta, type SimSnapshot } from '../src/contracts/sim';
import { createGfx, FULLSCREEN_VERT, type Gfx, type Target } from '../src/gfx/index';
import { LENS_FRAG } from '../src/render/lens/lens.glsl';
import { diskShaderParams, pageThorneFluxNorm } from '../src/physics/disk/params';
import { diskRedshift } from '../src/physics/disk/redshift';
import { circularOrbitState, kerrHole, shadowCurve, sliceObserver, traceRay } from '../src/physics/kerr/index';
import { LENS, LENS_DEBUG_VIEWS, LENS_OUTCOME, type LensDebugView } from '../src/render/lens/constants';
import { diskDisplayScale } from '../src/render/lens/scene';
import { setLensDebugView } from '../src/render/lens/debug';
import { layers as lensLayers } from '../src/render/lens/layer';
import { lensRay } from '../src/render/lens/march';
import { measureShadow, pixelsPerM, type ShadowMeasure } from '../src/render/lens/measure';
import { lensSetup, lensToScene } from '../src/render/lens/setup';
import { createPipeline, type PipelineStats } from '../src/render/pipeline/index';
import { postControls } from '../src/render/post/index';
import { layers as postLayers } from '../src/render/post/layer';
import { layers as bodyLayers } from '../src/render/bodies/layer';
import { loadSky, type Sky } from '../src/render/sky/index';

/** Everything the page's controls set. Angles in degrees, lengths in M of the hole. */
interface Params {
  spin: number;
  /** Angle of the hole's spin axis from the scene's z axis, to exercise the rotation into the hole's frame. */
  tilt: number;
  inclination: number;
  azimuth: number;
  distance: number;
  fov: number;
  /** The camera's aim, in degrees off the hole. */
  panX: number;
  panY: number;
  mdot: number;
  outer: number;
  kelvin: number;
  trim: number;
  disk: boolean;
  sky: boolean;
  trueColour: boolean;
  pattern: boolean;
  bloom: boolean;
  animate: boolean;
  star: boolean;
  planet: boolean;
  /** Radius of the star's orbit and of the planet's, in M; the star's own radius in M. */
  starOrbit: number;
  planetOrbit: number;
  starRadius: number;
  /** Where on its orbit the star is at time zero, in degrees. */
  starPhase: number;
  /** True holds the nearby bodies at rest, so that their light is shifted by the hole alone. */
  bodiesAtRest: boolean;
  /** A second hole, 0.6 of the first one's mass, this many M away along the scene's x axis; 0 for none. */
  companion: number;
  tier: QualityTier;
  debug: LensDebugView;
}

const DEFAULTS: Params = {
  spin: 0.6,
  tilt: 0,
  inclination: 80,
  azimuth: 0,
  distance: 30,
  fov: 50,
  panX: 0,
  panY: 0,
  mdot: 0.1,
  outer: 20,
  kelvin: 4500,
  trim: 0,
  disk: true,
  sky: true,
  trueColour: false,
  pattern: true,
  bloom: true,
  animate: false,
  star: false,
  planet: false,
  starOrbit: 14,
  planetOrbit: 22,
  starRadius: 1.3,
  starPhase: 35,
  bodiesAtRest: false,
  companion: 0,
  tier: 'desktop',
  debug: 'off',
};

interface Compare {
  readonly size: number;
  /** Pixels whose outcome (sky or not) agrees with the reference, of all. */
  readonly agree: number;
  readonly total: number;
  /** Of the pixels where both reach the sky: how many are within 1e-3 rad, and the spread of the error. */
  readonly bothSky: number;
  readonly within: number;
  readonly median: number;
  readonly p90: number;
  readonly p99: number;
  readonly max: number;
  /** The same against the Float64 mirror of the shader (march.ts). */
  readonly mirrorAgree: number;
  readonly mirrorMedian: number;
  readonly mirrorMax: number;
  readonly exhausted: number;
}

interface ShadowCheck {
  readonly measure: ShadowMeasure;
  readonly pixelsPerM: number;
  /** Size in M: the diameter from the area, the width and height of the box, the offset of the centre from the aim. */
  readonly diameterM: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly centerXM: number;
  readonly centerYM: number;
  /** The left and right edges of the dark region, in M from the aim. */
  readonly leftM: number;
  readonly rightM: number;
}

interface DiskPair {
  readonly offsetM: number;
  /** Luminance on the approaching and on the receding side, from the shader and from the reference. */
  readonly gpu: readonly [number, number];
  readonly reference: readonly [number, number];
  readonly gpuRatio: number;
  readonly referenceRatio: number;
}

interface Timing {
  readonly tier: QualityTier;
  readonly width: number;
  readonly height: number;
  readonly lensWidth: number;
  readonly lensHeight: number;
  readonly maxSteps: number;
  readonly frames: number;
  readonly lensMs: number | null;
  readonly gpuMs: number | null;
  readonly frameMs: number;
}

interface LensDev {
  readonly ready: Promise<void>;
  readonly params: Params;
  set(patch: Partial<Params>): void;
  /** Draw frames until the still picture has refined, or `frames` of them. */
  settle(frames?: number): Promise<PipelineStats>;
  stats(): PipelineStats;
  capture(width: number, height: number): Promise<CapturedFrame>;
  /** Hold the exposure at this many stops, or give it back to the meter with null. */
  lockExposure(stops: number | null): void;
  /** The lens layer alone into a float target: RGBA floats, bottom row first. */
  probe(view: LensDebugView, width: number, height: number): Promise<Float32Array>;
  compare(size?: number): Promise<Compare>;
  shadow(size?: number): Promise<ShadowCheck>;
  /** Pixels that held a NaN, an infinity or a negative number before the clean-up. */
  badPixels(width?: number, height?: number): Promise<number>;
  diskPairs(offsetsM: readonly number[]): Promise<DiskPair[]>;
  timing(tier: QualityTier, cssWidth: number, cssHeight: number, scale: number | null, frames?: number): Promise<Timing>;
  /** Milliseconds per lens draw at this size by a blocking read, as a check on the GPU timer. */
  burst(count: number, width: number, height: number): number;
  /** Rev 9: link and first-draw time of one variant of the lens program, uncached. */
  buildTime(variant: 'single' | 'several' | 'packed'): Promise<BuildTime>;
  runChecks(): Promise<string>;
  readonly errors: readonly string[];
}

declare global {
  interface Window {
    lensDev?: LensDev;
  }
}

const el = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`The page has no element "${id}".`);
  return node as T;
};
const rad = (deg: number): number => (deg * Math.PI) / 180;

const canvas = el<HTMLCanvasElement>('view');
const stage = el<HTMLDivElement>('stage');
const statusLine = el<HTMLSpanElement>('status');
const statsBox = el<HTMLPreElement>('stats');
const reportBox = el<HTMLPreElement>('report');

const params: Params = { ...DEFAULTS };
const errors: string[] = [];
const gfx: Gfx = createGfx(canvas);
const pipeline = createPipeline(gfx, [...lensLayers, ...bodyLayers, ...postLayers], { tier: params.tier, onLayerError: (id, error) => errors.push(`${id}: ${error instanceof Error ? error.message : String(error)}`) });
const post = postControls(gfx);
/** A second lens layer, for the checks: it draws where it is told, outside the pipeline. */
const probeLayer: RenderLayer = lensLayers[0]!.create(gfx);
let probeTarget: Target | null = null;
let sky: Sky | null = null;

// ---- the scene --------------------------------------------------------------------------

/** Mass of the hole in sim units. Nothing in the picture depends on it; ten solar masses. */
const MASS = 10;

function spinVector(p: Params): Vec3 {
  const t = rad(p.tilt);
  return [p.spin * Math.sin(t), 0, p.spin * Math.cos(t)];
}

function holeOf(p: Params): HoleParams {
  return { mass: MASS, chi: spinVector(p), pos: [0, 0, 0], vel: [0, 0, 0] };
}

/** The second hole, when there is one: no disk, a spin of 0.5 tipped away from the first one's. */
function companionOf(p: Params): HoleParams | null {
  return p.companion > 0 ? { mass: 0.6 * MASS, chi: [0.3, 0.4, 0], pos: [p.companion * MASS, 0, 0], vel: [0, 0, 0] } : null;
}

/** Every hole of the scene, heaviest first. */
function holesOfScene(p: Params): HoleParams[] {
  const second = companionOf(p);
  return second ? [holeOf(p), second] : [holeOf(p)];
}

function diskOf(p: Params): DiskSpec | null {
  return p.disk ? { mdot: p.mdot, outer: p.outer, displayKelvin: p.kelvin } : null;
}

const meta = (id: string, kind: BodyMeta['kind'], disk: DiskSpec | null, temperature: number | null): BodyMeta => ({ id, kind, name: id, color: null, disk, temperature, polytrope: null, type: null, piloted: false, ghost: false });

let simTime = 0;
let rev = 1;

/** A new snapshot object for the current parameters and time: the pipeline compares snapshots by identity. */
function makeSnapshot(p: Params): SimSnapshot {
  const bodies: BodyMeta[] = [meta('hole', 'blackhole', diskOf(p), null)];
  const extra: { pos: Vec3; vel: Vec3; radius: number }[] = [];
  const hole = kerrHole(MASS, p.spin);
  const [ex, ey, ez] = basisFromAxis(p.spin > 0 ? spinVector(p) : [0, 0, 1]);
  const toScene = (v: Vec3): Vec3 => add(add(scale(ex, v[0]), scale(ey, v[1])), scale(ez, v[2]));
  const orbit = (rM: number, phase0: number): { pos: Vec3; vel: Vec3 } => {
    const r = rM * MASS;
    const omega = Math.sqrt(MASS) / (r * Math.sqrt(r) + hole.a * Math.sqrt(MASS));
    const o = circularOrbitState(r, hole, 1, phase0 + omega * simTime);
    return { pos: toScene(o.pos), vel: p.bodiesAtRest ? [0, 0, 0] : toScene(o.vel) };
  };
  if (p.star) {
    bodies.push(meta('star', 'star', null, 5800));
    extra.push({ ...orbit(p.starOrbit, rad(p.starPhase)), radius: p.starRadius * MASS });
  }
  if (p.planet) {
    bodies.push(meta('planet', 'planet', null, null));
    extra.push({ ...orbit(p.planetOrbit, rad(p.starPhase) + 1.8), radius: 0.8 * MASS });
  }
  const second = companionOf(p);
  if (second) bodies.push(meta('hole2', 'blackhole', null, null));
  const state = new Float64Array(bodies.length * BODY_STRIDE);
  state[OFF_MASS] = MASS;
  const chi = spinVector(p);
  state[OFF_CHI] = chi[0];
  state[OFF_CHI + 1] = chi[1];
  state[OFF_CHI + 2] = chi[2];
  extra.forEach((b, i) => {
    const k = (i + 1) * BODY_STRIDE;
    state.set(b.pos, k + OFF_POS);
    state.set(b.vel, k + OFF_VEL);
    state[k + OFF_MASS] = 1e-6;
    state[k + OFF_RADIUS] = b.radius;
  });
  if (second) {
    const k = (bodies.length - 1) * BODY_STRIDE;
    state.set(second.pos, k + OFF_POS);
    state[k + OFF_MASS] = second.mass;
    state.set(second.chi, k + OFF_CHI);
  }
  return {
    t: simTime,
    rev,
    n: bodies.length,
    state,
    meta: bodies,
    events: [],
    warpAchieved: 0,
    limiter: 'none',
    diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 },
    extras: {},
  };
}

/** The camera: on a sphere round the hole, aimed at it (or off it by the pan), riding the time slices. */
function makeCamera(p: Params, moving: boolean): CameraState {
  const [ex, ey, ez] = basisFromAxis(p.spin > 0 ? spinVector(p) : [0, 0, 1]);
  const inc = rad(Math.min(Math.max(p.inclination, 0.01), 179.99));
  const az = rad(p.azimuth);
  const out = add(add(scale(ex, Math.sin(inc) * Math.cos(az)), scale(ey, Math.sin(inc) * Math.sin(az))), scale(ez, Math.cos(inc)));
  const pos = scale(out, p.distance * MASS);
  let forward = scale(out, -1);
  // Up is the spin axis as far as the view allows.
  let up = normalize(add(ez, scale(forward, -(ez[0] * forward[0] + ez[1] * forward[1] + ez[2] * forward[2]))), ex);
  let right = cross(forward, up);
  if (p.panX !== 0 || p.panY !== 0) {
    const ax = rad(p.panX);
    const ay = rad(p.panY);
    forward = normalize(add(add(scale(forward, Math.cos(ax) * Math.cos(ay)), scale(right, Math.sin(ax) * Math.cos(ay))), scale(up, Math.sin(ay))));
    right = normalize(cross(forward, up));
    up = cross(right, forward);
  }
  const frame = sliceObserver(pos, holesOfScene(p), { right, up, forward });
  return { pos, u: frame.u, tetrad: frame.tetrad, fovY: rad(p.fov), rig: 'dev', moving };
}

function makeView(p: Params): ViewSettings {
  return { ...DEFAULT_VIEW, trueColour: p.trueColour, diskTexture: p.pattern, bloom: p.bloom, exposureTrim: p.trim };
}

let snapshot = makeSnapshot(params);
let camera = makeCamera(params, false);
let view = makeView(params);
let dirty = true;
let movingUntil = 0;
let busy = false;

function rebuild(): void {
  rev++;
  snapshot = makeSnapshot(params);
  camera = makeCamera(params, performance.now() < movingUntil);
  view = makeView(params);
  pipeline.setTier(params.tier);
  pipeline.setSky(params.sky ? sky : null);
  setLensDebugView(params.debug);
  dirty = false;
}

function set(patch: Partial<Params>): void {
  Object.assign(params, patch);
  dirty = true;
  syncControls();
}

function drawFrame(dt: number): void {
  if (params.animate) {
    simTime += dt * 30 * MASS;
    dirty = true;
  }
  if (dirty) rebuild();
  pipeline.render(snapshot, camera, view, dt);
}

const nextFrame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve));

async function settle(frames = 48): Promise<PipelineStats> {
  busy = true;
  try {
    for (let i = 0; i < frames; i++) {
      drawFrame(1 / 60);
      await nextFrame();
    }
    return pipeline.stats();
  } finally {
    busy = false;
  }
}

// ---- probes: the lens layer alone, read back as numbers ---------------------------------

/** Draw the lens layer alone, `times` over, into the float target. Nothing is read back. */
function drawProbe(debug: LensDebugView, width: number, height: number, p: Params, times = 1): Target {
  if (!gfx.caps.colorFloat32) throw new Error('This GPU cannot draw into 32-bit float textures, so the lens pass cannot be read back.');
  if (!probeTarget) probeTarget = gfx.target({ width, height, format: 'rgba32f' });
  else probeTarget.resize(width, height);
  const snap = makeSnapshot(p);
  const spheres: number[] = [];
  for (let i = 1; i < snap.n; i++) if (snap.meta[i]!.kind !== 'blackhole') spheres.push(i);
  const ctx: FrameContext = {
    gfx,
    tier: p.tier,
    budget: { ...TIER_BUDGET[p.tier] },
    time: snap.t,
    dt: 0,
    camera: makeCamera(p, false),
    frame: { origin: [0, 0, 0], unit: MASS, holeId: 'hole' },
    snapshot: snap,
    view: makeView(p),
    targets: { lens: probeTarget, scene: probeTarget, lensDistance: probeTarget.textures[0]! },
    width,
    height,
    lensSpheres: spheres,
    selection: null,
    sky: p.sky ? sky : null,
    fluid: null,
    gw: null,
  };
  setLensDebugView(debug);
  try {
    gfx.bind(probeTarget);
    gfx.state();
    gfx.clear(0, 0, 0, 0);
    for (let i = 0; i < times; i++) probeLayer.draw(ctx);
  } finally {
    setLensDebugView(params.debug);
  }
  return probeTarget;
}

async function probe(debug: LensDebugView, width: number, height: number, p: Params = params): Promise<Float32Array> {
  const target = drawProbe(debug, width, height, p);
  gfx.bind(null);
  return gfx.readFloatsAsync(target);
}

/**
 * Wall time of one lens draw at this size, measured without the GPU timer: the layer is drawn
 * `count` times and once, each followed by a one-pixel read that cannot return before the GPU
 * has finished, and the difference is divided by `count - 1`.
 */
function burst(count: number, width: number, height: number): number {
  const gl = gfx.gl;
  const pixel = new Float32Array(4);
  const run = (times: number): number => {
    const t0 = performance.now();
    drawProbe('off', width, height, params, times);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, pixel);
    return performance.now() - t0;
  };
  run(1);
  const one = run(1);
  const many = run(count);
  gfx.bind(null);
  return (many - one) / Math.max(1, count - 1);
}

const angleBetween = (a: Vec3, b: Vec3): number => {
  const c = cross(a, b);
  return Math.atan2(Math.hypot(c[0], c[1], c[2]), a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
};
const quantile = (sorted: readonly number[], f: number): number => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))]! : 0);

/** The shader against the reference tracer and against its own Float64 mirror, on a square grid of pixels. */
async function compare(size = 64): Promise<Compare> {
  const p: Params = { ...params, disk: false, star: false, planet: false };
  const data = await probe('direction', size, size, p);
  const cam = makeCamera(p, false);
  const holes = [holeOf(p)];
  const setup = lensSetup(cam, holes, { aspect: 1, lensHeight: size, farLimitM: TIER_BUDGET[p.tier].farLimitM });
  const steps = TIER_BUDGET[p.tier].maxSteps;
  const errs: number[] = [];
  const mirrorErrs: number[] = [];
  let agree = 0;
  let mirrorAgree = 0;
  let within = 0;
  let exhausted = 0;
  for (let iy = 0; iy < size; iy++) {
    for (let ix = 0; ix < size; ix++) {
      const o = 4 * (iy * size + ix);
      const x = ((ix + 0.5) / size) * 2 - 1;
      const y = ((iy + 0.5) / size) * 2 - 1;
      const outcome = Math.floor(data[o + 3]!);
      if (outcome === LENS_OUTCOME.exhausted) exhausted++;
      const gpuSky = outcome === LENS_OUTCOME.sky;
      const gpuDir = lensToScene(setup, [data[o]!, data[o + 1]!, data[o + 2]!]);
      const ref = traceRay(cam, [x * setup.tanFov[0], y * setup.tanFov[1], 1], holes, { farRadius: 1e6 * MASS * Math.max(1, p.distance / 1e4) });
      const refSky = ref.outcome === 'escaped';
      if (gpuSky === refSky) agree++;
      if (gpuSky && refSky) {
        const e = angleBetween(gpuDir, ref.direction);
        errs.push(e);
        if (e < 1e-3) within++;
      }
      const mirror = lensRay(setup, x, y, { maxSteps: steps });
      const mirrorSky = mirror.outcome === 'sky';
      if (mirrorSky === gpuSky) mirrorAgree++;
      if (mirrorSky && gpuSky) mirrorErrs.push(angleBetween(gpuDir, lensToScene(setup, mirror.direction)));
    }
  }
  errs.sort((a, b) => a - b);
  mirrorErrs.sort((a, b) => a - b);
  return {
    size,
    agree,
    total: size * size,
    bothSky: errs.length,
    within,
    median: quantile(errs, 0.5),
    p90: quantile(errs, 0.9),
    p99: quantile(errs, 0.99),
    max: quantile(errs, 1),
    mirrorAgree,
    mirrorMedian: quantile(mirrorErrs, 0.5),
    mirrorMax: quantile(mirrorErrs, 1),
    exhausted,
  };
}

/** The shadow's size in the rendered picture, with the disk and the bodies off and every other pixel lit. */
async function shadow(size = 512): Promise<ShadowCheck> {
  const p: Params = { ...params, disk: false, star: false, planet: false, panX: 0, panY: 0 };
  const data = await probe('direction', size, size, p);
  // Lit wherever the ray reached the sky, black where it did not.
  const mask = new Float32Array(data.length);
  for (let i = 0; i < size * size; i++) mask[4 * i] = Math.floor(data[4 * i + 3]!) === LENS_OUTCOME.sky ? 1 : 0;
  const m = measureShadow(mask, size, size, { threshold: 0.5 });
  const ppm = pixelsPerM(p.distance, rad(p.fov), size);
  return {
    measure: m,
    pixelsPerM: ppm,
    diameterM: m.diameter / ppm,
    widthM: m.width / ppm,
    heightM: m.height / ppm,
    centerXM: (m.centerX - size / 2) / ppm,
    centerYM: (m.centerY - size / 2) / ppm,
    leftM: (m.minX - size / 2) / ppm,
    rightM: (m.maxX - size / 2) / ppm,
  };
}

async function badPixels(width = 256, height = 256): Promise<number> {
  const data = await probe('nan', width, height);
  let bad = 0;
  for (let i = 0; i < width * height; i++) {
    const r = data[4 * i]!;
    const g = data[4 * i + 1]!;
    const b = data[4 * i + 2]!;
    // The view paints a bad pixel pure red; a number that is itself not finite is bad too.
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b) || (r === 1 && g === 0 && b === 0)) bad++;
  }
  return bad;
}

const luminanceOf = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Brightness of the disk on the two sides of the hole, at the same distance from it on screen,
 * from the shader and from the reference (a traced ray's first crossing of the disk, the
 * redshift of the disk module, the blackbody table).
 */
async function diskPairs(offsetsM: readonly number[]): Promise<DiskPair[]> {
  const size = 512;
  const p: Params = { ...params, disk: true, sky: false, pattern: false, star: false, planet: false, panX: 0, panY: 0, trueColour: false };
  const data = await probe('off', size, size, p);
  const cam = makeCamera(p, false);
  const hole = holeOf(p);
  const disk = diskOf(p)!;
  const shader = diskShaderParams(disk, hole);
  const tan = Math.tan(rad(p.fov) / 2);
  const a = p.spin * MASS;
  const reference = (x: number): number => {
    const ray = traceRay(cam, [x * tan, 0, 1], [hole]);
    const energy = -ray.momentum[0];
    for (const c of ray.crossings) {
      const r = c.r / MASS;
      // The shader's disk is fully opaque inside the faded outer edge.
      if (r < shader.inner || r > shader.outer * (1 - LENS.diskEdgeFade)) continue;
      const b = (c.pos[0] * c.momentum[2] - c.pos[1] * c.momentum[1]) / energy / MASS;
      const g = diskRedshift(r, a / MASS, b) / energy;
      // The display view: total brightness, g^4 times the flux, on the disk's own scale (scene.ts).
      return diskDisplayScale(shader) * pageThorneFluxNorm(r, shader.spin, shader.roots, shader.coef) * g ** 4;
    }
    return 0;
  };
  const gpu = (x: number): number => {
    const ix = Math.min(size - 1, Math.max(0, Math.floor(((x + 1) / 2) * size)));
    const iy = size / 2;
    // The mean of the two rows that straddle the middle of the picture.
    const at = (row: number): number => luminanceOf(data[4 * (row * size + ix)]!, data[4 * (row * size + ix) + 1]!, data[4 * (row * size + ix) + 2]!);
    return 0.5 * (at(iy) + at(iy - 1));
  };
  const pairs: DiskPair[] = [];
  for (const offsetM of offsetsM) {
    // Pixel centres, so that both sides are sampled where the reference is traced.
    const exact = offsetM / (p.distance * tan);
    const ix = Math.floor(((exact + 1) / 2) * size);
    const x = ((ix + 0.5) / size) * 2 - 1;
    const left = -x;
    // With the camera's up along the spin, gas on the left of the picture comes towards it.
    const gpuPair: [number, number] = [gpu(left), gpu(x)];
    const refPair: [number, number] = [reference(left), reference(x)];
    pairs.push({ offsetM, gpu: gpuPair, reference: refPair, gpuRatio: gpuPair[0] / Math.max(gpuPair[1], 1e-30), referenceRatio: refPair[0] / Math.max(refPair[1], 1e-30) });
  }
  return pairs;
}

async function timing(tier: QualityTier, cssWidth: number, cssHeight: number, lensScale: number | null, frames = 90): Promise<Timing> {
  busy = true;
  const before = { tier: params.tier, w: canvas.clientWidth, h: canvas.clientHeight };
  try {
    set({ tier });
    pipeline.resize(cssWidth, cssHeight, 1);
    pipeline.setLensScale(lensScale);
    pipeline.setAccumulation(false);
    let wall = 0;
    for (let i = 0; i < frames; i++) {
      // A scene that changes every frame, so that every frame is drawn in full.
      simTime += 1e-6;
      dirty = true;
      const t0 = performance.now();
      drawFrame(1 / 60);
      gfx.gl.finish();
      if (i >= frames / 3) wall += performance.now() - t0;
      await nextFrame();
    }
    const stats = pipeline.stats();
    const lens = stats.layers.find((l) => l.id === 'lens');
    return {
      tier,
      width: stats.width,
      height: stats.height,
      lensWidth: stats.lensWidth,
      lensHeight: stats.lensHeight,
      maxSteps: stats.maxSteps,
      frames,
      lensMs: lens ? lens.gpuMs : null,
      gpuMs: stats.gpuMs,
      frameMs: wall / (frames - Math.floor(frames / 3)),
    };
  } finally {
    pipeline.setLensScale(null);
    pipeline.setAccumulation(true);
    set({ tier: before.tier });
    pipeline.resize(before.w, before.h, window.devicePixelRatio);
    busy = false;
  }
}

/** What `buildTime` measured, milliseconds. */
interface BuildTime {
  readonly variant: string;
  /** From asking for the program to its link being done (the kit's `ready`). */
  readonly link: number;
  /** The first draw into the lens's four attachments, to a finish: on Direct3D 11 the pixel shader is built again here. */
  readonly firstDraw: number;
  readonly secondDraw: number;
}

/**
 * Rev 9: how long one variant of the lens program takes to link and to make its first draw into
 * the lens's four attachments, uncached (a fresh define in the source each time, so neither the
 * kit nor the browser's shader cache knows it). Uniforms are left at zero: the build does not
 * depend on them.
 */
async function buildTime(variant: 'single' | 'several' | 'packed' | Record<string, number | boolean>): Promise<BuildTime> {
  busy = true;
  const gl = gfx.gl;
  try {
    const defines: Record<string, number | boolean> = { LENS_BUILD_NONCE: 1 + Math.floor(Math.random() * 1e9) };
    if (variant === 'single') defines['LENS_SINGLE'] = true;
    if (variant === 'packed') defines['LENS_PACKED'] = true;
    // Rev 11: any set of the shader's defines (LENS_SINGLE, LENS_PACKED, LENS_GAS, LENS_GAS_ONLY, LENS_RING_BOUND).
    if (typeof variant === 'object') Object.assign(defines, variant);
    const packed = variant === 'packed' || (typeof variant === 'object' && variant['LENS_PACKED'] === true);
    const gasOnly = typeof variant === 'object' && variant['LENS_GAS_ONLY'] === true;
    gl.finish();
    const t0 = performance.now();
    const program = gfx.program(FULLSCREEN_VERT, LENS_FRAG, { name: `lens build ${JSON.stringify(variant)}`, defines });
    while (program.status === 'pending' && !program.ready()) await nextFrame();
    const t1 = performance.now();
    // The packed program writes one integer texel; the gas program one float texel; the others the lens's four attachments.
    const target = packed ? null : gfx.target({ width: 1, height: 1, format: gasOnly ? 'rgba16f' : ['rgba16f', 'r32f', 'rgba32f', 'r8'] });
    let texture: WebGLTexture | null = null;
    let fbo: WebGLFramebuffer | null = null;
    if (target) {
      gfx.bind(target);
    } else {
      texture = gl.createTexture();
      fbo = gl.createFramebuffer();
      gl.activeTexture(gl.TEXTURE0 + Math.max(0, gfx.caps.maxTextureUnits - 1));
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, 1, 1, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.viewport(0, 0, 1, 1);
    }
    gfx.state();
    const t2 = performance.now();
    program.use();
    gfx.drawFullscreen();
    gl.finish();
    const t3 = performance.now();
    gfx.drawFullscreen();
    gl.finish();
    const t4 = performance.now();
    gfx.bind(null);
    target?.dispose();
    if (fbo) gl.deleteFramebuffer(fbo);
    if (texture) gl.deleteTexture(texture);
    program.dispose();
    return { variant: typeof variant === 'object' ? JSON.stringify(variant) : variant, link: t1 - t0, firstDraw: t3 - t2, secondDraw: t4 - t3 };
  } finally {
    busy = false;
  }
}

async function runChecks(): Promise<string> {
  busy = true;
  const keep = { ...params };
  const lines: string[] = [];
  const f = (x: number, digits = 4): string => x.toFixed(digits);
  try {
    // 1. The shadow of a hole with no spin from 1,000 M: 2 sqrt(27) M across (the Kerr module's tests pin sqrt(27)).
    set({ spin: 0, tilt: 0, inclination: 90, azimuth: 0, distance: 1000, fov: 1.6, tier: 'desktop' });
    const s0 = await shadow();
    const want = 2 * Math.sqrt(27);
    lines.push(`Shadow, spin 0, from 1,000 M: diameter ${f(s0.diameterM)} M from its area, ${f(s0.widthM)} by ${f(s0.heightM)} M; 2 sqrt(27) = ${f(want)}; off by ${f((100 * (s0.diameterM - want)) / want, 2)} percent.`);

    // 2. Spin 0.998 seen edge-on: the edges on the spin's two sides against the Kerr module's shadow curve.
    set({ spin: 0.998 });
    const s1 = await shadow();
    const curve = shadowCurve(kerrHole(1, 0.998), Math.PI / 2, 181);
    let lo = Infinity;
    let hi = -Infinity;
    let top = 0;
    for (const [alpha, beta] of curve) {
      lo = Math.min(lo, alpha);
      hi = Math.max(hi, alpha);
      top = Math.max(top, beta);
    }
    lines.push(`Shadow, spin 0.998, edge-on: edges at ${f(s1.leftM, 3)} and ${f(s1.rightM, 3)} M (reference ${f(lo, 3)} and ${f(hi, 3)}), height ${f(s1.heightM, 3)} M (reference ${f(2 * top, 3)}).`);

    // 3. Outcome and direction against the reference, pixel by pixel.
    for (const view of [
      { spin: 0, inclination: 90, distance: 1000, fov: 1.6 },
      { spin: 0.998, inclination: 90, distance: 1000, fov: 1.6 },
      { spin: 0.9, inclination: 60, distance: 30, fov: 60 },
      { spin: 0.998, tilt: 35, inclination: 20, distance: 12, fov: 90 },
      // From inside the horizon: the slice observer at 1.5 M of a hole with no spin.
      { spin: 0, inclination: 70, distance: 1.5, fov: 139 },
      // The phone tier's far limit and step cap, from far enough that most rays take the closed form.
      { spin: 0.7, inclination: 75, distance: 400, fov: 20, tier: 'phone' as QualityTier },
    ]) {
      set({ tilt: 0, tier: 'desktop', ...view });
      const c = await compare(64);
      lines.push(
        `Against the reference, spin ${view.spin}, ${view.inclination} degrees, ${view.distance} M: outcome agrees for ${c.agree} of ${c.total} pixels (${f((100 * c.agree) / c.total, 2)} percent); of ${c.bothSky} that reach the sky ${c.within} are within 1e-3 rad (median ${c.median.toExponential(1)}, 90th percentile ${c.p90.toExponential(1)}, largest ${c.max.toExponential(1)}); against the mirror ${c.mirrorAgree} agree, median ${c.mirrorMedian.toExponential(1)}; ${c.exhausted} ran out of steps.`,
      );
    }

    // 4. The disk's two sides.
    set({ spin: 0.6, tilt: 0, inclination: 75, distance: 60, fov: 40, mdot: 0.1, outer: 22, kelvin: 4500 });
    for (const pair of await diskPairs([8, 12, 17])) {
      lines.push(`Disk at ${pair.offsetM} M on screen: approaching over receding ${f(pair.gpuRatio, 3)} in the picture, ${f(pair.referenceRatio, 3)} from the reference (${f(pair.gpu[0], 3)} and ${f(pair.gpu[1], 3)} against ${f(pair.reference[0], 3)} and ${f(pair.reference[1], 3)}).`);
    }

    // 5. No bad numbers from awkward places.
    const awkward: [string, Partial<Params>][] = [
      ['just outside the horizon', { spin: 0.9, inclination: 60, distance: 1.01 * (1 + Math.sqrt(1 - 0.81)), fov: 100 }],
      ['on the spin axis', { spin: 0.998, inclination: 0, distance: 8, fov: 90 }],
      ['in the equatorial plane', { spin: 0.998, inclination: 90, distance: 6, fov: 90 }],
      ['inside the horizon', { spin: 0.5, inclination: 70, distance: 1.2, fov: 110 }],
      ['inside the horizon, no spin', { spin: 0, inclination: 70, distance: 1.5, fov: 110 }],
      ['far away', { spin: 0.7, inclination: 80, distance: 1e7, fov: 1e-4 }],
      ['with two holes 24 M apart', { spin: 0.7, inclination: 70, distance: 60, fov: 60, companion: 24 }],
      ['with two holes 6 M apart', { spin: 0.7, inclination: 70, distance: 40, fov: 60, companion: 6 }],
    ];
    for (const [name, patch] of awkward) {
      set({ tilt: 0, disk: true, sky: true, star: false, planet: false, companion: 0, ...patch });
      lines.push(`Bad pixels ${name}: ${await badPixels()}.`);
    }
  } catch (error) {
    lines.push(`Failed: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    Object.assign(params, keep);
    dirty = true;
    syncControls();
    busy = false;
  }
  const text = lines.join('\n');
  reportBox.textContent = text;
  return text;
}

// ---- controls ---------------------------------------------------------------------------

interface SliderSpec {
  readonly key: keyof Params;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** True for a slider that moves in powers of ten. */
  readonly log?: boolean;
  readonly unit: string;
}

const SLIDERS: readonly SliderSpec[] = [
  { key: 'spin', label: 'Spin', min: 0, max: 0.998, step: 0.002, unit: '' },
  { key: 'tilt', label: 'Spin axis tilt', min: 0, max: 90, step: 1, unit: 'deg' },
  { key: 'inclination', label: 'Inclination', min: 0, max: 180, step: 0.5, unit: 'deg' },
  { key: 'azimuth', label: 'Azimuth', min: -180, max: 180, step: 1, unit: 'deg' },
  { key: 'distance', label: 'Distance', min: 0, max: 5, step: 0.01, log: true, unit: 'M' },
  { key: 'fov', label: 'Field of view', min: -2, max: 2.08, step: 0.01, log: true, unit: 'deg' },
  { key: 'panX', label: 'Aim right', min: -60, max: 60, step: 0.5, unit: 'deg' },
  { key: 'panY', label: 'Aim up', min: -60, max: 60, step: 0.5, unit: 'deg' },
  { key: 'mdot', label: 'Disk rate', min: -3, max: 0, step: 0.05, log: true, unit: 'Edd' },
  { key: 'outer', label: 'Disk outer edge', min: 0.8, max: 3, step: 0.01, log: true, unit: 'M' },
  { key: 'kelvin', label: 'Shown at', min: 3, max: 4.5, step: 0.01, log: true, unit: 'K' },
  { key: 'trim', label: 'Exposure trim', min: -6, max: 6, step: 0.25, unit: 'stops' },
  { key: 'starOrbit', label: 'Star orbit', min: 0.8, max: 2.5, step: 0.005, log: true, unit: 'M' },
  { key: 'starPhase', label: 'Star phase', min: 0, max: 360, step: 1, unit: 'deg' },
  { key: 'planetOrbit', label: 'Planet orbit', min: 0.8, max: 2.5, step: 0.005, log: true, unit: 'M' },
  { key: 'companion', label: 'Second hole at', min: 0, max: 80, step: 1, unit: 'M' },
];

const TOGGLES: readonly { key: keyof Params; label: string }[] = [
  { key: 'disk', label: 'Disk' },
  { key: 'sky', label: 'Stars' },
  { key: 'trueColour', label: 'True colour' },
  { key: 'pattern', label: 'Disk pattern' },
  { key: 'bloom', label: 'Bloom' },
  { key: 'animate', label: 'Run time' },
  { key: 'star', label: 'A star nearby' },
  { key: 'planet', label: 'A planet nearby' },
  { key: 'bodiesAtRest', label: 'Hold them still' },
];

const syncers: (() => void)[] = [];
function syncControls(): void {
  for (const sync of syncers) sync();
}

function buildControls(): void {
  const sliders = el<HTMLDivElement>('sliders');
  for (const spec of SLIDERS) {
    const row = document.createElement('div');
    row.className = 'row';
    const label = document.createElement('label');
    label.textContent = spec.label;
    label.htmlFor = `s-${spec.key}`;
    const input = document.createElement('input');
    input.type = 'range';
    input.id = `s-${spec.key}`;
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(spec.step);
    const out = document.createElement('output');
    out.htmlFor.add(input.id);
    const show = (): void => {
      const v = params[spec.key] as number;
      input.value = String(spec.log ? Math.log10(Math.max(v, 1e-12)) : v);
      out.textContent = `${Math.abs(v) >= 1000 || (Math.abs(v) < 0.01 && v !== 0) ? v.toExponential(2) : String(Number(v.toPrecision(4)))} ${spec.unit}`;
    };
    input.addEventListener('input', () => {
      const raw = Number(input.value);
      set({ [spec.key]: spec.log ? 10 ** raw : raw } as Partial<Params>);
    });
    syncers.push(show);
    row.append(label, input, out);
    sliders.append(row);
  }
  const toggles = el<HTMLDivElement>('toggles');
  for (const spec of TOGGLES) {
    const label = document.createElement('label');
    label.className = 'check';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => set({ [spec.key]: input.checked } as Partial<Params>));
    syncers.push(() => {
      input.checked = params[spec.key] as boolean;
    });
    label.append(input, document.createTextNode(spec.label));
    toggles.append(label);
  }
  const tier = el<HTMLSelectElement>('tier');
  tier.addEventListener('change', () => set({ tier: tier.value as QualityTier }));
  syncers.push(() => {
    tier.value = params.tier;
  });
  const debug = el<HTMLSelectElement>('debug');
  for (const name of LENS_DEBUG_VIEWS) debug.add(new Option(name, name));
  debug.addEventListener('change', () => set({ debug: debug.value as LensDebugView }));
  syncers.push(() => {
    debug.value = params.debug;
  });

  // Drag to go round the hole, wheel to come closer, arrow keys for both.
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  const nudge = (dAz: number, dInc: number): void => {
    movingUntil = performance.now() + 200;
    let az = params.azimuth + dAz;
    if (az > 180) az -= 360;
    if (az < -180) az += 360;
    set({ azimuth: az, inclination: Math.min(180, Math.max(0, params.inclination + dInc)) });
  };
  stage.addEventListener('pointerdown', (ev) => {
    dragging = true;
    lastX = ev.clientX;
    lastY = ev.clientY;
    stage.setPointerCapture(ev.pointerId);
  });
  stage.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    nudge(-(ev.clientX - lastX) * 0.25, -(ev.clientY - lastY) * 0.25);
    lastX = ev.clientX;
    lastY = ev.clientY;
  });
  const stop = (): void => {
    dragging = false;
  };
  stage.addEventListener('pointerup', stop);
  stage.addEventListener('pointercancel', stop);
  stage.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      movingUntil = performance.now() + 200;
      set({ distance: Math.min(1e5, Math.max(1.05, params.distance * Math.exp(ev.deltaY * 0.001))) });
    },
    { passive: false },
  );
  stage.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowLeft') nudge(3, 0);
    else if (ev.key === 'ArrowRight') nudge(-3, 0);
    else if (ev.key === 'ArrowUp') nudge(0, -3);
    else if (ev.key === 'ArrowDown') nudge(0, 3);
    else return;
    ev.preventDefault();
  });
}

function showStats(): void {
  const s = pipeline.stats();
  const lens = s.layers.find((l) => l.id === 'lens');
  const ms = (x: number | null): string => (x === null ? 'not timed' : `${x.toFixed(2)} ms`);
  statsBox.textContent = [
    `GPU: ${gfx.caps.renderer ?? 'not told'}`,
    `Canvas ${s.width} by ${s.height}; lens ${s.lensWidth} by ${s.lensHeight} (scale ${s.lensScale.toFixed(2)}), at most ${s.maxSteps} steps, tier ${s.tier}`,
    `Lens pass ${ms(lens ? lens.gpuMs : null)}; all passes ${ms(s.gpuMs)}; frame ${s.frameMeanMs.toFixed(1)} ms`,
    `Still: ${s.still ? `yes, ${s.accumulated} frames averaged` : 'no'}; exposure ${post.exposureStops.toFixed(2)} stops`,
    errors.length ? `Layers switched off: ${errors.join('; ')}` : 'No layer has failed.',
  ].join('\n');
}

// ---- start ------------------------------------------------------------------------------

const dev: LensDev = {
  ready: (async (): Promise<void> => {
    buildControls();
    syncControls();
    try {
      sky = await loadSky(gfx, TIER_BUDGET.desktop, { url: '../data/stars.bin' });
    } catch (error) {
      errors.push(`sky: ${error instanceof Error ? error.message : String(error)}`);
    }
    const failed = await pipeline.compile((done, total) => {
      statusLine.textContent = `Compiling shaders, ${done} of ${total}.`;
    });
    for (const e of failed) errors.push(e.message);
    await gfx.compile().catch((error: unknown) => {
      errors.push(error instanceof Error ? error.message : String(error));
    });
    pipeline.setFocus('hole');
    const resize = (): void => pipeline.resize(stage.clientWidth, stage.clientHeight, window.devicePixelRatio);
    new ResizeObserver(resize).observe(stage);
    resize();
    dirty = true;
    statusLine.textContent = errors.length ? `Started with errors: ${errors[0]}` : 'Running.';
    let last = performance.now();
    let shown = 0;
    const loop = (now: number): void => {
      requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (busy || gfx.lost) return;
      // The camera counts as moving for a moment after the last input, as a rig would report it.
      if (camera.moving !== now < movingUntil) dirty = true;
      drawFrame(dt);
      if (now - shown > 500) {
        shown = now;
        showStats();
      }
    };
    requestAnimationFrame(loop);
  })(),
  params,
  set,
  settle,
  stats: () => pipeline.stats(),
  capture: (width, height) => {
    if (dirty) rebuild();
    drawFrame(0);
    return pipeline.capture(width, height);
  },
  lockExposure: (stops) => {
    if (stops === null) post.unlockExposure();
    else post.lockExposure(stops);
  },
  probe: (debug, width, height) => probe(debug, width, height),
  compare,
  shadow,
  badPixels,
  diskPairs,
  timing,
  burst,
  buildTime,
  runChecks,
  errors,
};
window.lensDev = dev;
dev.ready.catch((error: unknown) => {
  statusLine.textContent = `Failed: ${error instanceof Error ? error.message : String(error)}`;
});

const runButton = el<HTMLButtonElement>('run');
runButton.addEventListener('click', () => {
  runButton.disabled = true;
  statusLine.textContent = 'Running the checks.';
  void runChecks().finally(() => {
    runButton.disabled = false;
    statusLine.textContent = 'Checks done.';
  });
});

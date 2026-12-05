// The dev page of plan T26: the wave grid and slice drawn through the real frame pipeline (T06)
// round a synthetic circular binary, the GPU self-test of the field, and the GPU cost of the two
// displays. Open it in a browser, or drive it from a script through `window.gwDev`.
//
// The one thing to know before changing anything: the binary is made by formula
// (src/render/gw/synthetic.ts), not simulated, and there is no lens stage: what is looked at here
// is the wave layers, not the holes. The history is made again each frame so that it slides with
// the clock as the worker's would.
import { type GwHistory } from '../src/contracts/gw';
import { type Vec3 } from '../src/contracts/math';
import { type CameraState } from '../src/contracts/render';
import { DEFAULT_VIEW, type ViewSettings } from '../src/contracts/scene';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type BodyMeta, type SimSnapshot } from '../src/contracts/sim';
import { createGfx } from '../src/gfx/index';
import { layers as gwLayers } from '../src/render/gw/layer';
import { runGwSelfTest, type GwSelfTestReport } from '../src/render/gw/selftest';
import { waveDisplay } from '../src/render/gw/shared';
import { binaryState, circularBinaryHistory, orbitalOmega, type CircularBinary } from '../src/render/gw/synthetic';
import { createPipeline } from '../src/render/pipeline/index';
import { layers as postLayers } from '../src/render/post/layer';

const M1 = 36;
const M2 = 29;
const SEP = 10 * (M1 + M2);
const OMEGA = Math.sqrt((M1 + M2) / SEP ** 3);
const COUNT = 4096;
/** 64 samples an orbit, as the wave system of plan T25 keeps. */
const DT = (2 * Math.PI) / OMEGA / 64;
/** One wave cycle every two wall seconds. */
const WARP = Math.PI / OMEGA / 2;
const LAMBDA = Math.PI / OMEGA;

interface Timing {
  readonly width: number;
  readonly height: number;
  readonly frames: number;
  readonly gpu: boolean;
  /** Mean GPU milliseconds of each wave layer, and of the two scene layers together. */
  readonly layers: Readonly<Record<string, number | null>>;
  readonly both: number | null;
}

interface GwDev {
  readonly ready: Promise<void>;
  selfTest(): Promise<GwSelfTestReport>;
  setView(patch: Partial<ViewSettings['waves']>): void;
  setCamera(distance: number, elevation: number, azimuth: number): void;
  /** Draw `frames` frames at this canvas size and give the GPU time of each wave layer. */
  timings(width: number, height: number, frames: number): Promise<Timing>;
  display(): typeof waveDisplay;
  readonly errors: string[];
}

declare global {
  interface Window {
    gwDev?: GwDev;
  }
}

const canvas = document.getElementById('view') as HTMLCanvasElement;
const status = document.getElementById('status')!;
const out = document.getElementById('out')!;
const errors: string[] = [];
const gfx = createGfx(canvas);
const pipeline = createPipeline(gfx, [...gwLayers, ...postLayers], {
  tier: 'desktop',
  onLayerError: (id, error) => errors.push(`${id}: ${error instanceof Error ? error.message : String(error)}`),
});
pipeline.setLensScale(1);
pipeline.setAccumulation(false);

let view: ViewSettings = { ...DEFAULT_VIEW, waves: { grid: true, gridStyle: 'planes', slice: true, sliceScalar: 'plus', exaggeration: null } };
const cam = { distance: 3.2 * LAMBDA, elevation: 0.55, azimuth: -0.9 };
let time = COUNT * DT;
let busy = false;

const binary = (): CircularBinary => ({ m1: M1, m2: M2, a: SEP, dt: DT, count: COUNT, t0: time - (COUNT - 1) * DT });

const meta: BodyMeta[] = [
  { id: 'primary', kind: 'blackhole', name: 'Primary', color: null, disk: null, temperature: null, polytrope: null, type: null, piloted: false, ghost: false },
  { id: 'secondary', kind: 'blackhole', name: 'Secondary', color: null, disk: null, temperature: null, polytrope: null, type: null, piloted: false, ghost: false },
];

function snapshotAt(t: number, history: GwHistory): SimSnapshot {
  const pos: number[] = [0, 0, 0, 0, 0, 0];
  const vel: number[] = [0, 0, 0, 0, 0, 0];
  const acc: number[] = [0, 0, 0, 0, 0, 0];
  binaryState({ m1: M1, m2: M2, a: SEP, dt: DT, count: 1, t0: 0 }, t, pos, vel, acc);
  const state = new Float64Array(2 * BODY_STRIDE);
  [M1, M2].forEach((m, i) => {
    const k = i * BODY_STRIDE;
    state.set(pos.slice(3 * i, 3 * i + 3), k + OFF_POS);
    state.set(vel.slice(3 * i, 3 * i + 3), k + OFF_VEL);
    state[k + OFF_MASS] = m;
    state[k + OFF_RADIUS] = 2 * m;
  });
  return {
    t,
    rev: 1,
    n: 2,
    state,
    meta,
    events: [],
    warpAchieved: WARP,
    limiter: 'none',
    diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 },
    extras: { gw: history },
  };
}

function camera(): CameraState {
  const dir: Vec3 = [Math.cos(cam.elevation) * Math.cos(cam.azimuth), Math.cos(cam.elevation) * Math.sin(cam.azimuth), Math.sin(cam.elevation)];
  const pos: Vec3 = [dir[0] * cam.distance, dir[1] * cam.distance, dir[2] * cam.distance];
  const f: Vec3 = [-dir[0], -dir[1], -dir[2]];
  // right = f x z, up = right x f
  let r: Vec3 = [f[1], -f[0], 0];
  const rl = Math.hypot(r[0], r[1], r[2]) || 1;
  r = [r[0] / rl, r[1] / rl, r[2] / rl];
  const u: Vec3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { pos, u: [1, 0, 0, 0], tetrad: [[1, 0, 0, 0], [0, ...r], [0, ...u], [0, ...f]], fovY: 0.9, rig: 'dev', moving: false };
}

function draw(dt: number): void {
  time += dt * WARP;
  const history = circularBinaryHistory(binary());
  pipeline.setGw(history);
  pipeline.render(snapshotAt(time, history), camera(), view, dt);
}

function resize(): void {
  const rect = canvas.getBoundingClientRect();
  pipeline.resize(rect.width, rect.height, window.devicePixelRatio || 1);
}

let last = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!busy) {
    draw(dt);
    out.textContent = JSON.stringify({ display: waveDisplay, wavelengthSim: LAMBDA, orbitalOmega: orbitalOmega(binary()), errors }, null, 2);
  }
  requestAnimationFrame(loop);
}

const bind = (id: string, on: (el: HTMLInputElement & HTMLSelectElement) => void): void => {
  const el = document.getElementById(id) as HTMLInputElement & HTMLSelectElement;
  el.addEventListener('change', () => on(el));
};
bind('grid', (el) => (view = { ...view, waves: { ...view.waves, grid: el.checked } }));
bind('slice', (el) => (view = { ...view, waves: { ...view.waves, slice: el.checked } }));
bind('style', (el) => (view = { ...view, waves: { ...view.waves, gridStyle: el.value === 'lattice' ? 'lattice' : 'planes' } }));
bind('scalar', (el) => (view = { ...view, waves: { ...view.waves, sliceScalar: el.value === 'power' ? 'power' : 'plus' } }));
bind('exag', (el) => (view = { ...view, waves: { ...view.waves, exaggeration: el.value === 'auto' ? null : Number(el.value) } }));

const ready = (async () => {
  resize();
  new ResizeObserver(resize).observe(canvas);
  const failures = await pipeline.compile();
  for (const f of failures) errors.push(f.message);
  status.textContent = 'Running.';
  requestAnimationFrame(loop);
})();

document.getElementById('run')!.addEventListener('click', () => {
  void runGwSelfTest(gfx).then((r) => {
    status.textContent = `${r.pass ? 'Pass' : 'FAIL'}: ${r.cases} cases, worst ${r.worst.toExponential(2)} (${r.worstWhat}).`;
  });
});

window.gwDev = {
  ready,
  errors,
  selfTest: () => runGwSelfTest(gfx),
  setView(patch) {
    view = { ...view, waves: { ...view.waves, ...patch } };
  },
  setCamera(distance, elevation, azimuth) {
    cam.distance = distance;
    cam.elevation = elevation;
    cam.azimuth = azimuth;
  },
  display: () => ({ ...waveDisplay }),
  async timings(width, height, frames) {
    busy = true;
    try {
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      canvas.style.aspectRatio = 'auto';
      pipeline.resize(width, height, 1);
      for (let i = 0; i < frames; i++) {
        draw(1 / 60);
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      const stats = pipeline.stats();
      const ms: Record<string, number | null> = {};
      for (const l of stats.layers) if (l.id.startsWith('gw.')) ms[l.id] = l.gpuMs;
      const g = ms['gw.grid'];
      const s = ms['gw.slice'];
      return { width, height, frames, gpu: gfx.timers.gpu, layers: ms, both: g !== null && g !== undefined && s !== null && s !== undefined ? g + s : null };
    } finally {
      busy = false;
    }
  },
};

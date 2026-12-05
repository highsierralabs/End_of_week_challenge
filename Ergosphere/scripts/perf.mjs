// PURPOSE: Measure where the time of a frame goes, on the production build, the way a visitor's
//          browser runs it: GPU time per pass from the pipeline's own timer queries (the lens,
//          each scene layer by id, the sky resolve, post, overlays, the gas, the swarm, the fluid's
//          substeps), the main thread's CPU time per frame, the interval between frames, the
//          simulation worker's time per step and the simulation seconds reached per wall second,
//          for a fixed set of scenes at each quality tier. Median and 95th percentile over many
//          frames. Backlog D1; plan T17 Rev 4.
// USAGE:   npm run build -- --outDir shots/perf/dist
//          node scripts/perf.mjs [options]
//            --dist <folder>     the build to serve (default shots/perf/dist if it exists, else dist/;
//                                relative to Ergosphere/)
//            --build             build into shots/perf/dist first (npm run build -- --outDir ...)
//            --scenes a,b        a subset of the scenes (default all; --list prints them)
//            --tiers a,b         a subset of ultra, desktop, laptop, phone (default all four)
//            --frames <n>        frames measured per scene (default 300)
//            --max-seconds <s>   stop a scene's measurement after this long (default 30)
//            --window <w>        auto (default: the phone tier in a phone window, the others in a
//                                1440 x 900 window at pixel ratio 1), desktop or phone for every tier
//            --wait-idle <s>     before each tier, wait up to this long for the GPU to be idle
//            --json <file>       also write every number as JSON (relative to Ergosphere/)
//            --view <json>       a patch of the view settings applied after each scene opens, for a
//                                what-if ('{"bloom":false}'); the output says it was used
//            --port <n>          port for the local server (default 5327)
//            --list              print the scenes and stop
// OUTPUT:  ASCII: the machine's GPU, its utilisation before each tier (other load present or not),
//          the commit measured, then two tables (GPU per pass; CPU, frame interval, worker, sim
//          time) with median/95th percentile cells in milliseconds, and one line per scene with
//          every timed pass. Exit 0, or 1 when the site could not be served or booted.
// VERSION HISTORY:
//   1.0  2026-12-05  Initial release (plan T17 Rev 4, backlog D1).
//
// The one thing to know before changing anything: nothing here imports from src/ or asks the
// app for anything it does not already offer. The per-frame numbers are taken in the page by an
// init script that wraps three browser functions before the app starts: requestAnimationFrame
// (CPU time of each frame's callbacks, and the interval between frames), Map.prototype.set (to
// see each pass record of the kit's timers as it is made, and so learn which pass a timer query
// belongs to) and WebGL2's getQueryParameter (each timer result the app reads, one per pass per
// frame). The worker's step time comes from wrapping its message handler. So the numbers are the
// pipeline's own timer queries, per frame, not the running means the 'stats' probe gives; if the
// kit's timer record changes shape (src/gfx/timers.ts: { waiting, last, mean } in a Map keyed by
// pass name), the GPU columns come out empty and the script says so.
//
// Vsync is ON: Chromium is started without --disable-gpu-vsync or --disable-frame-rate-limit, so
// frames are paced at the display rate as a visitor's are (uncapped, the GPU queue backs up and
// stalls appear that a display never shows). The GPU times are per pass and do not depend on it.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { startServer } from './serve.mjs';
import { GPU_ARGS, SIZES, arrive, ascii, hookOf, launch, nudgeWarp, sleep, until, watch, within } from './smoke/harness.mjs';

const root = join(import.meta.dirname, '..');
const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] ?? '' : null; };
const list = (name) => flag(name)?.split(',').map((s) => s.trim()).filter(Boolean) ?? null;

const TIERS = ['ultra', 'desktop', 'laptop', 'phone'];
/** Frames drawn before a scene is measured: the adaptive controller and the timers settle. */
const WARM_FRAMES = 90;
/** Utilisation, percent, at or below which the GPU counts as idle. */
const IDLE_PERCENT = 10;
const SCENE_TIMEOUT_MS = 240_000;

const WINDOWS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: SIZES.phone,
};

// ---- the scenes ---------------------------------------------------------------------------------
// Each one puts the page in a state and says whether the state still holds (`holds`) while it is
// measured; a scene whose state ends early is cut short and the output says so.

const heaviestHole = (scene) => scene.bodies.filter((b) => b.kind === 'blackhole').sort((a, b) => b.mass - a.mass)[0] ?? null;

const SCENES = [
  {
    id: 'ton618',
    title: 'TON 618 at the first view',
    async setup({ hook, page }) {
      // The page was just opened with no link and no last session: the first visit's own view.
      const state = await hook.state();
      if (state.scenario !== 'known-ton-618') throw new Error(`the first scene is ${state.scenario}, not TON 618 (measure it first, in a fresh page)`);
      const later = page.getByRole('button', { name: 'No thanks', exact: true });
      if (await later.count()) await later.first().click();
      // The faint stars and the sky cube arrive after the first picture: let them land first.
      await sleep(3000);
      return 'first view as booted (72 M, 80 degrees from the spin axis)';
    },
  },
  {
    id: 'cygx1',
    title: 'Cygnus X-1 edge-on',
    async setup({ hook }) {
      await hook.load('known-cygnus-x-1');
      const hole = heaviestHole(await hook.scene());
      if (!hole) throw new Error('Cygnus X-1 has no hole');
      // A direction at right angles to the spin, level with the scene's xy plane where it can be.
      const s = Math.hypot(...hole.chi);
      const u = s > 0 ? hole.chi.map((x) => x / s) : [0, 0, 1];
      let back = [u[1], -u[0], 0];
      const n = Math.hypot(...back);
      back = n > 1e-6 ? back.map((x) => x / n) : [0, -1, 0];
      await hook.probe('lookAt', { target: hole.id, distance: 30 * hole.mass, azimuth: Math.atan2(back[1], back[0]), elevation: Math.asin(back[2]), fovY: (50 * Math.PI) / 180 });
      return '30 M, 90 degrees from the spin axis, 50 degree field';
    },
  },
  {
    id: 'gw-inspiral',
    title: 'GW150914 inspiral',
    needs: ['merger'],
    async setup({ hook }) {
      await hook.load('gw150914');
      return 'as opened, at the scene\'s own warp';
    },
    async holds({ hook }) {
      const [state, merger] = await Promise.all([hook.state(), hook.probe('extra', 'merger')]);
      return state.bodies >= 2 && !(merger && merger.active && merger.active.length > 0);
    },
  },
  {
    id: 'gw-merger',
    title: 'GW150914 merger',
    needs: ['merger'],
    async setup({ hook, page }) {
      await hook.load('gw150914');
      const asked = await hook.probe('time').then((t) => t.warp);
      // Up three rungs to reach the merger in a few seconds, then back down to the scene's own
      // warp the moment the merger model takes the pair over: the plunge and ringdown then last
      // about 14 s of wall time (measured 2026-12-05) instead of about 1.4.
      await nudgeWarp(page, 3);
      await until(() => hook.probe('extra', 'merger'), (m) => m && m.active && m.active.length > 0, 90_000, 'the merger model taking the pair over', 20);
      const warp = await nudgeWarp(page, -3);
      return `from the merger model's hand-over, warp ${warp} (scene's own ${asked})`;
    },
    async holds({ hook }) {
      const merger = await hook.probe('extra', 'merger');
      return Boolean(merger && merger.active && merger.active.length > 0);
    },
  },
  {
    id: 'tde',
    title: 'Tidal disruption, live gas',
    needs: ['tde', 'gas'],
    async setup({ hook }) {
      await hook.load('tde-star-torn-apart');
      const t0 = Date.now();
      const f = await until(() => hook.probe('fluid'), (x) => x.particles > 0, 90_000, 'gas from the star', 200);
      return `tde-star-torn-apart, ${f.particles} particles after ${((Date.now() - t0) / 1000).toFixed(1)} s`;
    },
    async holds({ hook }) {
      return (await hook.probe('fluid')).particles > 0;
    },
  },
  {
    id: 'swarm',
    title: 'Asteroid belt swarm',
    needs: ['swarm'],
    async setup({ hook }) {
      await hook.load('swarm-asteroid-belt');
      return 'swarm-asteroid-belt as opened';
    },
  },
  {
    id: 'intruder',
    title: 'Solar system with an intruder',
    async setup({ hook }) {
      await hook.load('intruder');
      return 'intruder as opened';
    },
  },
];

if (argv.includes('--list')) {
  for (const s of SCENES) console.log(`${s.id.padEnd(12)} ${s.title}`);
  process.exit(0);
}

const sceneIds = list('--scenes') ?? SCENES.map((s) => s.id);
const tiers = list('--tiers') ?? TIERS;
const unknown = [...sceneIds.filter((id) => !SCENES.some((s) => s.id === id)), ...tiers.filter((t) => !TIERS.includes(t))];
if (unknown.length) {
  console.log(`perf: unknown scene or tier: ${unknown.join(', ')} (scenes: ${SCENES.map((s) => s.id).join(', ')}; tiers: ${TIERS.join(', ')})`);
  process.exit(1);
}
const scenes = SCENES.filter((s) => sceneIds.includes(s.id));
const frameCount = Math.max(30, Number(flag('--frames') ?? 300) || 300);
const maxMs = 1000 * (Number(flag('--max-seconds') ?? 30) || 30);
const windowChoice = flag('--window') ?? 'auto';
const waitIdleS = Number(flag('--wait-idle') ?? 0) || 0;
const port = Number(flag('--port') ?? 5327);
const viewPatch = flag('--view') ? JSON.parse(flag('--view')) : null;
const distArg = flag('--dist') ?? (argv.includes('--build') || existsSync(join(root, 'shots/perf/dist/index.html')) ? 'shots/perf/dist' : 'dist');

// ---- the page's instruments ---------------------------------------------------------------------
// Runs in the page before any of its scripts. Stores per-frame numbers only while `on`.

function instrument() {
  const P = {
    on: false, frame: 0, startFrame: 0, curTs: -1, curCpu: 0, prevTs: -1,
    cpu: [], gap: [], names: [], ids: new Map(), qName: new WeakMap(), qFrame: new WeakMap(), res: [], passes: 0,
  };
  window.__ergoPerf = P;
  const QUERY_RESULT = 0x8866;

  // 1. Each pass record of the kit's timers, as it is put in its Map: its queries get the pass's name.
  const mapSet = Map.prototype.set;
  Map.prototype.set = function set(key, value) {
    if (typeof key === 'string' && value !== null && typeof value === 'object' && Array.isArray(value.waiting) && 'mean' in value && 'last' in value) {
      const name = key;
      P.passes++;
      Object.defineProperty(value.waiting, 'push', {
        configurable: true,
        writable: true,
        value(query) {
          P.qName.set(query, name);
          P.qFrame.set(query, P.frame);
          return Array.prototype.push.call(this, query);
        },
      });
    }
    return mapSet.call(this, key, value);
  };

  // 2. Each timer result the app reads.
  const gqp = WebGL2RenderingContext.prototype.getQueryParameter;
  WebGL2RenderingContext.prototype.getQueryParameter = function getQueryParameter(query, pname) {
    const r = gqp.call(this, query, pname);
    if (P.on && pname === QUERY_RESULT && typeof r === 'number') {
      const name = P.qName.get(query);
      const frame = P.qFrame.get(query);
      if (name !== undefined && frame !== undefined && frame >= P.startFrame) {
        let id = P.ids.get(name);
        if (id === undefined) { id = P.names.length; P.names.push(name); P.ids.set(name, id); }
        P.res.push(frame, id, r / 1e6);
      }
    }
    return r;
  };

  // 3. The CPU time of each frame's callbacks, and the interval between frames.
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = function requestAnimationFrame(cb) {
    return raf.call(window, (ts) => {
      if (ts !== P.curTs) {
        if (P.on && P.curTs >= 0 && P.frame > P.startFrame) {
          P.cpu.push(P.curCpu);
          if (P.prevTs >= 0) P.gap.push(P.curTs - P.prevTs);
        }
        P.prevTs = P.curTs;
        P.curTs = ts;
        P.curCpu = 0;
        P.frame++;
      }
      const t0 = performance.now();
      try {
        cb(ts);
      } finally {
        P.curCpu += performance.now() - t0;
      }
    });
  };

  P.start = () => {
    P.cpu = []; P.gap = []; P.res = [];
    P.startFrame = P.frame + 1;
    P.on = true;
    return P.passes;
  };
  P.stop = () => {
    P.on = false;
    const byName = {};
    const perFrame = new Map();
    for (let i = 0; i < P.res.length; i += 3) {
      const f = P.res[i]; const name = P.names[P.res[i + 1]]; const ms = P.res[i + 2];
      (byName[name] ||= []).push(ms);
      let m = perFrame.get(f);
      if (!m) { m = { count: 0, sum: 0 }; perFrame.set(f, m); }
      m.count++; m.sum += ms;
    }
    let most = 0;
    for (const m of perFrame.values()) most = Math.max(most, m.count);
    const totals = [...perFrame.values()].filter((m) => m.count === most).map((m) => m.sum);
    return { byName, totals, framesTimed: perFrame.size, framesComplete: totals.length, cpu: P.cpu, gap: P.gap, rafFrames: P.frame - P.startFrame, passes: P.passes };
  };
}

// The worker's message handler, wrapped: the wall time of each 'advance', from the command's
// arrival to the snapshot posted back (integration, systems, and the copy onto the port).
function instrumentWorker() {
  if (self.__ergoPerf) return true;
  const P = { on: false, ms: [] };
  self.__ergoPerf = P;
  const original = self.onmessage;
  if (typeof original !== 'function') return false;
  self.onmessage = function onmessage(ev) {
    if (!P.on || !ev.data || ev.data.type !== 'advance') return original.call(self, ev);
    const t0 = performance.now();
    try {
      return original.call(self, ev);
    } finally {
      P.ms.push(performance.now() - t0);
    }
  };
  return true;
}

// ---- numbers ------------------------------------------------------------------------------------

function quantile(values, q) {
  if (!values || values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))];
}
const summary = (values) => ({ n: values?.length ?? 0, median: quantile(values, 0.5), p95: quantile(values, 0.95) });
const ms = (x, digits = 2) => (x === null || x === undefined ? '-' : x.toFixed(digits));
const cell = (s, digits = 2) => (!s || s.n === 0 ? '-' : `${ms(s.median, digits)}/${ms(s.p95, digits)}`);
const sci = (x) => (x === null || !Number.isFinite(x) ? '-' : Math.abs(x) >= 1e4 || (Math.abs(x) < 1e-2 && x !== 0) ? x.toExponential(2) : x.toPrecision(3));

/** Per-frame sums of several passes, from their own samples: a pass that is not drawn in a frame adds nothing. */
function sumOf(byName, test) {
  const names = Object.keys(byName).filter(test);
  if (names.length === 0) return { names, s: null };
  // Sum the medians and the 95th percentiles: an upper bound for the 95th percentile of the sum.
  const parts = names.map((n) => summary(byName[n]));
  return { names, s: { n: Math.min(...parts.map((p) => p.n)), median: parts.reduce((a, p) => a + p.median, 0), p95: parts.reduce((a, p) => a + p.p95, 0) } };
}

// ---- the machine --------------------------------------------------------------------------------

function nvidia(query) {
  try {
    return execFileSync('nvidia-smi', [`--query-gpu=${query}`, '--format=csv,noheader,nounits'], { encoding: 'utf8', timeout: 10_000, windowsHide: true }).trim().split(/\r?\n/)[0];
  } catch {
    return null;
  }
}

/** GPU utilisation over about two seconds, percent: mean and highest of the samples. */
async function gpuLoad(samples = 8) {
  const seen = [];
  for (let i = 0; i < samples; i++) {
    const v = Number(nvidia('utilization.gpu'));
    if (Number.isFinite(v)) seen.push(v);
    await sleep(250);
  }
  if (seen.length === 0) return null;
  return { mean: seen.reduce((a, b) => a + b, 0) / seen.length, max: Math.max(...seen), samples: seen.length };
}

function git(args) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', timeout: 10_000, windowsHide: true }).trim();
  } catch {
    return null;
  }
}

// ---- one tier -----------------------------------------------------------------------------------

async function openTier(browser, base, tier) {
  const options = windowChoice === 'phone' || (windowChoice === 'auto' && tier === 'phone') ? WINDOWS.phone : WINDOWS.desktop;
  const ctx = await browser.newContext(options);
  ctx.setDefaultTimeout(10_000);
  await ctx.addInitScript(instrument);
  const page = await ctx.newPage();
  const watched = watch(page, base);
  const bootMs = await arrive(page, `${base}?tier=${tier}`);
  const hook = hookOf(page);
  const status = await hook.status();
  if (!status.ready) throw new Error(`the page did not boot at the ${tier} tier: ${status.error}`);
  const worker = page.workers().find((w) => /worker/i.test(w.url())) ?? null;
  const workerOk = worker ? await worker.evaluate(instrumentWorker).catch(() => false) : false;
  return { ctx, page, hook, worker: workerOk ? worker : null, watched, bootMs, window: options === WINDOWS.phone ? 'phone' : 'desktop' };
}

async function measureScene(open, scene) {
  const { page, hook, worker } = open;
  const features = new Set(await hook.features());
  const missing = (scene.needs ?? []).filter((f) => !features.has(f));
  if (missing.length) return { skipped: `the page has no ${missing.join(', ')}` };
  // The frame intervals are watched from the moment the scene starts to open, so that a freeze
  // while it opens (a main thread busy for seconds) is seen and reported apart from the measurement.
  await page.evaluate(() => window.__ergoPerf.start());
  const opening0 = Date.now();
  let setupNote = await scene.setup({ hook, page });
  if (viewPatch) {
    await hook.probe('view', viewPatch);
    setupNote += `, view patched with ${JSON.stringify(viewPatch)}`;
  }
  await hook.frames(WARM_FRAMES);
  const opening = await page.evaluate(() => {
    const g = window.__ergoPerf.gap;
    return { longest: g.length ? Math.max(...g) : 0, over50: g.filter((x) => x > 50).length };
  });
  opening.seconds = (Date.now() - opening0) / 1000;

  // The probes are read in the same task as the instruments start and stop, so no stall can fall
  // between them and the wall time.
  const read = async (what) => {
    const [loop, time] = await Promise.all([window.ergosphere.probe('loop'), window.ergosphere.probe('time')]);
    let fluid = null;
    try { fluid = await window.ergosphere.probe('fluid'); } catch { fluid = null; }
    const out = { loop, time, fluid };
    if (what === 'start') out.passes = window.__ergoPerf.start();
    else out.data = window.__ergoPerf.stop();
    out.now = performance.now();
    return out;
  };
  if (worker) await worker.evaluate(() => { self.__ergoPerf.ms.length = 0; self.__ergoPerf.on = true; });
  const before = await page.evaluate(read, 'start');
  const passes = before.passes;
  const t0 = Date.now();
  let drawn = 0;
  let ended = 'frames';
  while (drawn < frameCount) {
    const n = Math.min(30, frameCount - drawn);
    await hook.frames(n);
    drawn += n;
    if (Date.now() - t0 > maxMs) { ended = 'time'; break; }
    if (scene.holds && !(await scene.holds({ hook, page }))) { ended = 'state ended'; break; }
  }
  const after = await page.evaluate(read, 'stop');
  const data = after.data;
  const workerMs = worker ? await worker.evaluate(() => { self.__ergoPerf.on = false; return self.__ergoPerf.ms.splice(0); }) : [];
  const stats = await hook.probe('stats');

  const wallS = (after.now - before.now) / 1000;
  const appFrames = after.loop.frames - before.loop.frames;
  const simPerWall = wallS > 0 ? (after.time.seconds - before.time.seconds) / wallS : null;
  const byName = data.byName;
  const passStats = Object.fromEntries(Object.entries(byName).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, summary(v)]));
  const fluidSubsteps = before.fluid && after.fluid && Number.isFinite(after.fluid.substeps) && appFrames > 0 ? (after.fluid.substeps - before.fluid.substeps) / appFrames : null;
  return {
    setup: setupNote,
    opening,
    ended,
    passesSeen: passes,
    appFrames,
    rafFrames: data.rafFrames,
    wallS,
    framesTimed: data.framesTimed,
    framesComplete: data.framesComplete,
    gpu: {
      lens: sumOf(byName, (n) => n.startsWith('lens:')).s,
      resolve: passStats['pipeline:resolve'] ?? null,
      gas: passStats['scene:gas'] ?? null,
      swarm: passStats['scene:swarm'] ?? null,
      sceneOther: sumOf(byName, (n) => n.startsWith('scene:') && n !== 'scene:gas' && n !== 'scene:swarm').s,
      post: sumOf(byName, (n) => n.startsWith('post:')).s,
      overlay: sumOf(byName, (n) => n.startsWith('overlay:')).s,
      fluid: sumOf(byName, (n) => n.startsWith('sph ')).s,
      total: summary(data.totals),
    },
    passes: passStats,
    cpu: summary(data.cpu),
    gap: summary(data.gap),
    longestGap: data.gap.length ? Math.max(...data.gap) : null,
    longGaps: data.gap.filter((g) => g > 50).length,
    worker: summary(workerMs),
    workerBusy: wallS > 0 ? workerMs.reduce((a, b) => a + b, 0) / (wallS * 1000) : null,
    simPerWall,
    warpAsked: after.time.warp,
    limiter: after.time.limiter,
    fluidSubstepsPerFrame: fluidSubsteps,
    fluidParticles: after.fluid?.particles ?? null,
    pipeline: {
      width: stats.width, height: stats.height, pixelRatio: stats.pixelRatio,
      lensWidth: stats.lensWidth, lensHeight: stats.lensHeight, lensScale: stats.lensScale, maxSteps: stats.maxSteps,
      adaptiveAction: stats.adaptive?.action, still: stats.still, disabled: stats.disabled,
    },
  };
}

// ---- the run ------------------------------------------------------------------------------------

if (argv.includes('--build')) {
  console.log('perf: building into shots/perf/dist');
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build', '--', '--outDir', 'shots/perf/dist'], { cwd: root, stdio: 'ignore', shell: process.platform === 'win32' });
}

const date = new Date().toISOString().slice(0, 10);
const gpuName = nvidia('name') ?? 'unknown (nvidia-smi not available)';
const commit = git(['rev-parse', '--short', 'HEAD']);
const dirty = git(['status', '--porcelain']);
const dirtyCount = dirty === null ? null : dirty.split(/\r?\n/).filter(Boolean).length;

let server = null;
let browser = null;
let code = 0;
const results = [];
// The commit and working tree are read now, but the build may be older: its own time is printed
// beside them, so a build made before the last commit is not taken for that commit.
let builtAt = null;
try {
  builtAt = statSync(join(isAbsolute(distArg) ? distArg : join(root, distArg), 'index.html')).mtime.toISOString().slice(0, 16).replace('T', ' ');
} catch {
  builtAt = null;
}
const env = { date, gpu: gpuName, view: viewPatch, commit, uncommittedPaths: dirtyCount, dist: distArg, builtAt, vsync: 'on', frames: frameCount, window: windowChoice, tiers: {} };
try {
  server = await startServer(port, distArg);
  browser = await launch(GPU_ARGS);
  env.chromium = browser.version();
  console.log(`perf: ${date}, GPU ${gpuName}, Chromium ${env.chromium}, vsync on, ${frameCount} frames a scene`);
  console.log(`perf: commit ${commit ?? 'unknown'}${dirtyCount ? `, working tree with ${dirtyCount} uncommitted paths` : ', clean working tree'} now; build ${distArg}, made ${builtAt ?? 'at an unknown time'} UTC`);

  for (const tier of tiers) {
    let load = await gpuLoad();
    if (waitIdleS > 0 && load && load.mean > IDLE_PERCENT) {
      const t0 = Date.now();
      while (Date.now() - t0 < waitIdleS * 1000 && load && load.mean > IDLE_PERCENT) load = await gpuLoad();
    }
    const busy = load ? load.mean > IDLE_PERCENT : null;
    env.tiers[tier] = { load, otherLoad: busy };
    console.log(`perf: ${tier} tier: GPU before start ${load ? `${load.mean.toFixed(0)} percent mean, ${load.max.toFixed(0)} highest` : 'not read'}: ${busy === null ? 'other load unknown' : busy ? 'OTHER GPU LOAD PRESENT' : 'idle'}`);

    const open = await openTier(browser, server.base, tier);
    try {
      console.log(`perf: ${tier} tier: booted in ${(open.bootMs / 1000).toFixed(1)} s in the ${open.window} window; ${open.worker ? 'worker timed' : 'worker NOT timed'}`);
      for (const scene of scenes) {
        let r;
        try {
          r = await within(measureScene(open, scene), SCENE_TIMEOUT_MS, `${scene.id} at ${tier}`);
        } catch (e) {
          r = { failed: ascii(e instanceof Error ? e.message.split('\n')[0] : e) };
        }
        results.push({ scene: scene.id, title: scene.title, tier, window: open.window, otherLoad: busy, ...r });
        const head = `perf: ${scene.id.padEnd(11)} ${tier.padEnd(7)}`;
        if (r.skipped) console.log(`${head} skip: ${r.skipped}`);
        else if (r.failed) console.log(`${head} FAIL: ${r.failed}`);
        else console.log(`${head} ${r.appFrames} frames in ${r.wallS.toFixed(1)} s (${r.ended}), GPU ${cell(r.gpu.total)} ms, CPU ${cell(r.cpu)} ms, frame ${cell(r.gap, 1)} ms, longest ${ms(r.longestGap, 0)} ms; opening took ${r.opening.seconds.toFixed(1)} s, longest frame interval then ${ms(r.opening.longest, 0)} ms`);
      }
      if (open.watched.errors.length) console.log(`perf: ${tier} tier: the page reported ${open.watched.errors.length} errors; the first: ${ascii(open.watched.errors[0]).slice(0, 200)}`);
      env.tiers[tier].errors = open.watched.errors.length;
    } finally {
      await open.ctx.close();
    }
  }
} catch (e) {
  console.log(`perf: FAIL ${ascii(e instanceof Error ? e.message.split('\n')[0] : e)}`);
  code = 1;
} finally {
  if (browser) await browser.close();
  if (server) await server.close();
}

// ---- the tables ---------------------------------------------------------------------------------

const done = results.filter((r) => !r.skipped && !r.failed);
if (done.length) {
  const pad = (s, n) => String(s).padEnd(n);
  const padl = (s, n) => String(s).padStart(n);
  console.log('');
  console.log('GPU time per frame, ms, median/95th percentile (pipeline timer queries)');
  const g = ['scene', 'tier', 'lens px', 'lens', 'resolve', 'scene', 'gas', 'swarm', 'post', 'overlay', 'fluid', 'total'];
  const gw = [11, 7, 15, 13, 11, 11, 11, 11, 11, 11, 13, 13];
  console.log(g.map((h, i) => (i < 3 ? pad(h, gw[i]) : padl(h, gw[i]))).join(' '));
  for (const r of done) {
    const p = r.pipeline;
    const row = [r.scene, r.tier, `${p.lensWidth}x${p.lensHeight}`, cell(r.gpu.lens), cell(r.gpu.resolve), cell(r.gpu.sceneOther), cell(r.gpu.gas), cell(r.gpu.swarm), cell(r.gpu.post), cell(r.gpu.overlay), cell(r.gpu.fluid), cell(r.gpu.total)];
    console.log(row.map((c, i) => (i < 3 ? pad(c, gw[i]) : padl(c, gw[i]))).join(' '));
  }
  console.log('');
  console.log('CPU, frames, worker and simulation time; ms median/95th percentile');
  const c = ['scene', 'tier', 'canvas', 'CPU frame', 'interval', 'fps', 'worker step', 'busy', 'sim s/wall s', 'warp asked'];
  const cw = [11, 7, 15, 13, 13, 6, 13, 6, 13, 11];
  console.log(c.map((h, i) => (i < 3 ? pad(h, cw[i]) : padl(h, cw[i]))).join(' '));
  for (const r of done) {
    const p = r.pipeline;
    const row = [r.scene, r.tier, `${p.width}x${p.height}`, cell(r.cpu), cell(r.gap, 1), (r.appFrames / r.wallS).toFixed(1), cell(r.worker), r.workerBusy === null ? '-' : `${(100 * r.workerBusy).toFixed(0)}%`, sci(r.simPerWall), sci(r.warpAsked)];
    console.log(row.map((x, i) => (i < 3 ? pad(x, cw[i]) : padl(x, cw[i]))).join(' '));
  }
  console.log('');
  console.log('Every timed pass, ms median/95th percentile (samples)');
  for (const r of done) {
    const parts = Object.entries(r.passes).map(([k, s]) => `${k} ${cell(s)} (${s.n})`).join('; ');
    console.log(`${r.scene} ${r.tier}: ${parts || 'no timer results'}`);
    const extra = [`setup: ${r.setup}`, `opening ${r.opening.seconds.toFixed(1)} s with its longest frame interval ${ms(r.opening.longest, 0)} ms (${r.opening.over50} over 50 ms)`, `ended by ${r.ended}`,`${r.appFrames} app frames, ${r.rafFrames} browser frames, longest interval ${ms(r.longestGap, 0)} ms, ${r.longGaps} over 50 ms`,`lens scale ${ms(r.pipeline.lensScale)}, steps ${r.pipeline.maxSteps}, ${r.pipeline.adaptiveAction}`, `limiter ${r.limiter}`];
    if (r.fluidParticles) extra.push(`${r.fluidParticles} particles, ${ms(r.fluidSubstepsPerFrame, 1)} substeps a frame`);
    if (r.framesTimed) extra.push(`${r.framesComplete} of ${r.framesTimed} frames with every pass timed`);
    if (r.pipeline.disabled?.length) extra.push(`switched off: ${r.pipeline.disabled.join(', ')}`);
    console.log(`  ${ascii(extra.join('; '))}`);
  }
  if (done.some((r) => r.passesSeen === 0)) console.log('perf: note: no timer pass records were seen in some pages; the GPU columns there are empty (see the header of this file)');
}

const jsonOut = flag('--json');
if (jsonOut) {
  const target = isAbsolute(jsonOut) ? jsonOut : join(root, jsonOut);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify({ env, results }, null, 1)}\n`);
  console.log(`perf: wrote ${jsonOut}`);
}
if (results.some((r) => r.failed)) code = 1;
console.log(`perf: ${code === 0 ? 'done' : 'done with failures'}`);
process.exit(code);

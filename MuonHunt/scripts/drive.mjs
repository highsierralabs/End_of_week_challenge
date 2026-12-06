// PURPOSE: What the smoke test, the screenshot script and the clip script share: launching GPU
//          Chromium, opening the served build with every problem collected, and the steps of a
//          visitor's first level (start it, place a telescope, count, build the 3D picture, put the
//          marker on the room, dig). Steps read and act through window.__muonhunt (src/app/boot.ts).
// USAGE:   import from smoke.mjs, shot.mjs, clip.mjs; not run on its own.
// OUTPUT:  none of its own.
// VERSION HISTORY:
//   1.0  2026-12-05  Initial release.
import { chromium } from 'playwright';

/** Headless Chromium on the GPU (the flags every build here uses). */
export const GPU_ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];

export const launchGpu = () => chromium.launch({ headless: true, channel: 'chromium', args: GPU_ARGS });

export const ascii = (text) => String(text).replace(/[^\x20-\x7e]+/g, '?');

/**
 * A page on the served build with everything that should never happen written into `problems`:
 * page errors, console errors, failed requests, responses of 400 or more, and any
 * request that is not under `base` (data: and blob: aside). Console warnings are only collected in
 * `warnings` (the GPU driver sometimes comments on a read-back).
 */
export async function openApp(browser, base, { viewport, touch = false, scale = 1, init, timezoneId, fixedTime } = {}) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    isMobile: touch,
    hasTouch: touch,
    serviceWorkers: 'block',
    ...(timezoneId ? { timezoneId } : {}),
  });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  // a moment the page believes it is (Date.now and new Date), for the date checks
  if (fixedTime) await page.clock.setFixedTime(fixedTime);
  const problems = [];
  const warnings = [];
  page.on('pageerror', (e) => problems.push(`page error: ${ascii(e.message)}`));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console error: ${ascii(m.text()).slice(0, 200)}`);
    else if (m.type() === 'warning') warnings.push(ascii(m.text()).slice(0, 200));
  });
  page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
  });
  page.on('request', (r) => {
    const url = r.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    if (!url.startsWith(base)) problems.push(`request outside the folder: ${url}`);
  });
  return { context, page, problems, warnings };
}

/** Load the page and wait for the hook, then for its `ready` promise. Returns milliseconds taken. */
export async function boot(page, url, { timeout = 60000 } = {}) {
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__muonhunt, null, { timeout });
  await page.evaluate(() => window.__muonhunt.ready);
  return Date.now() - t0;
}

/** Wait for the store to finish every queued engine call. */
export const idle = (page) => page.evaluate(() => window.__muonhunt.store.idle());

/** Wait until the store says it is not counting (a run is over) and the queue is empty. */
export async function settled(page, timeout = 60000) {
  await page.waitForFunction(() => !window.__muonhunt.store.running.value, null, { timeout });
  await idle(page);
}

export const state = (page) =>
  page.evaluate(() => {
    const s = window.__muonhunt.store;
    const exp = s.exposure.value;
    return {
      screen: s.screen.value,
      level: s.level.value?.id ?? null,
      placed: s.placements.value.length,
      day: exp?.day ?? 0,
      muons: exp?.muons ?? 0,
      detectorDays: exp?.detectorDays ?? 0,
      peaks: exp?.peaks.length ?? 0,
      running: s.running.value,
      recon: !!s.recon.value,
      claim: !!s.claim.value,
      result: s.result.value ? { correct: s.result.value.correct, stars: s.result.value.stars, distanceM: s.result.value.distanceM } : null,
      revealed: s.revealed.value !== null,
    };
  });

/** Click a visible button by its text. */
export async function press(page, text, { exact = false, timeout = 8000 } = {}) {
  const button = page.getByRole('button', { name: text, exact }).first();
  await button.click({ timeout });
}

/** Centre of the first hidden body of the current level, from the store (a test may read it). */
export const roomOfLevel = (page) =>
  page.evaluate(() => {
    const body = window.__muonhunt.store.level.value.secrets[0];
    const s = body.shape;
    const c = s.center ?? s.base ?? s.a;
    return { id: body.id, center: [...c], kind: s.kind };
  });

/** Where a world point is on the page, in CSS pixels (the scene's dev projection). */
export const project = (page, point) => page.evaluate((p) => window.__muonhunt.scene.dev.project(p), point);

/** Angle in degrees between the peak's line of sight and the direction to a point. */
export const peakOffAxisDeg = (peak, point) => {
  const d = [point[0] - peak.origin[0], point[1] - peak.origin[1], point[2] - peak.origin[2]];
  const len = Math.hypot(...d);
  const dot = (d[0] * peak.direction[0] + d[1] * peak.direction[1] + d[2] * peak.direction[2]) / (len * Math.hypot(...peak.direction));
  return (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
};

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The variation of the pixels of a canvas element's content: 0 for a blank picture. */
export const canvasSpread = (page, selector) =>
  page.evaluate((sel) => {
    const canvas = document.querySelector(sel);
    if (!canvas || !canvas.width || !canvas.height) return { width: 0, spread: 0, colors: 0 };
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    let sq = 0;
    const seen = new Set();
    const n = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const v = (data[i] + data[i + 1] + data[i + 2]) / 3;
      sum += v;
      sq += v * v;
      if (seen.size < 64) seen.add((data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4));
    }
    return { width: canvas.width, spread: Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)), colors: seen.size };
  }, selector);

/** Count in whole weeks until a peak shows or `limitDays` have passed. Returns the state. */
export async function countUntilSignal(page, { weeks = 1, limitDays = 90 } = {}) {
  let s = await state(page);
  while (s.peaks === 0 && s.day < limitDays) {
    await page.evaluate((d) => window.__muonhunt.store.actions.expose(d), weeks * 7);
    await settled(page);
    s = await state(page);
  }
  return s;
}

/** Distance from point `p` to the straight line through `a` and `b`, metres. */
export const pointToLine = (p, a, b) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d);
  const u = d.map((v) => v / len);
  const w = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = w[0] * u[0] + w[1] * u[1] + w[2] * u[2];
  return Math.hypot(w[0] - t * u[0], w[1] - t * u[1], w[2] - t * u[2]);
};

/**
 * The store's 3D picture the way the scene reads it: the strongest voxel among the well seen ones
 * (coverage above 0.15), how many voxels are strong enough to show at the default threshold (35 %
 * of that), whether every value is finite, and the picture's own spots. null when there is none.
 */
export const reconStats = (page) =>
  page.evaluate(() => {
    const r = window.__muonhunt.store.recon.value;
    if (!r) return null;
    const [nx, ny] = r.dims;
    let finite = true;
    let norm = 0;
    let at = -1;
    for (let i = 0; i < r.delta.length; i++) {
      if (!Number.isFinite(r.delta[i]) || !Number.isFinite(r.coverage[i])) finite = false;
      else if (r.coverage[i] > 0.15 && Math.abs(r.delta[i]) > norm) {
        norm = Math.abs(r.delta[i]);
        at = i;
      }
    }
    const scale = Math.max(norm, 0.05);
    let visible = 0;
    for (let i = 0; i < r.delta.length; i++) if (r.coverage[i] > 0.15 && Math.abs(r.delta[i]) / scale > 0.35) visible++;
    const strongest = at < 0 ? null : [
      r.min[0] + ((at % nx) + 0.5) * r.voxelM,
      r.min[1] + ((Math.floor(at / nx) % ny) + 0.5) * r.voxelM,
      r.min[2] + (Math.floor(at / (nx * ny)) + 0.5) * r.voxelM,
    ];
    return { finite, max: norm, visible, strongest, sign: at < 0 ? 0 : Math.sign(r.delta[at]), voidPeak: r.voidPeak, densePeak: r.densePeak, dims: r.dims };
  });

/** Everything the game keeps that a visitor could lose or gain: for "the tour changed nothing". */
export const keepsake = (page) =>
  page.evaluate(() => {
    const storage = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        storage[key] = localStorage.getItem(key);
      }
    } catch {
      // no storage
    }
    return JSON.stringify({ storage, stars: window.__muonhunt.store.progress.value.stars });
  });

/** Is the level screen clean: nothing placed, counted, marked, picked or opened? */
export const levelIsFresh = (page) =>
  page.evaluate(() => {
    const s = window.__muonhunt.store;
    return {
      screen: s.screen.value,
      level: s.level.value?.id ?? null,
      first: s.levels[0].id,
      placements: s.placements.value.length,
      muons: s.exposure.value?.muons ?? 0,
      day: s.exposure.value?.day ?? 0,
      running: s.running.value,
      claim: s.claim.value !== null,
      result: s.result.value !== null,
      revealed: s.revealed.value !== null,
      recon: s.recon.value !== null,
      hints: s.hintsShown.value,
      mode: s.view.value.imageMode,
      showRecon: s.view.value.showRecon,
    };
  });

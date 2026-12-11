// PURPOSE: Smoke-test the production build of Murmuration the way a visitor meets it: dist/ served
//          from a subfolder (/murmuration/), in headless Chromium on the GPU. Desktop (1920 x 1080):
//          no page error, console error or request outside the folder; frames advancing; the sky
//          brighter at the horizon than at the top, with birds in it; the bird count; the mouse
//          taking the falcon and the autopilot taking it back; the Birds slider, Pause, Play and
//          Reset flock; frame time. Phone (390 x 844, touch): nothing overflowing sideways, frames
//          advancing, a finger drag taking the falcon, the HUD opening and closing. No WebGL: the
//          plain message and no page error. Everything is read through window.__murmuration.
// USAGE:   npm run build && npm run smoke          (node scripts/smoke.mjs --dir <folder>: another build)
// OUTPUT:  one ASCII line per check ("ok  " or "FAIL"), then "smoke: PASS" or "smoke: FAIL";
//          exit 0 / 1. Limits on time are wide on purpose, so a busy machine does not fail the run.
// VERSION HISTORY:
//   1.0  2026-12-11  Initial release.
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

const root = join(import.meta.dirname, '..');
const GPU_ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
const SOFTWARE = /swiftshader|llvmpipe|software|basic render|microsoft basic|softpipe/i;

/** the limits: wide on purpose */
const LIMITS = {
  bootMs: 20000, // the hook present and a first frame drawn
  framesIn2s: 30, // desktop: about a quarter of 60 frames a second
  phoneFramesIn2s: 10,
  frameMs: 50, // fail only above this
  minBirds: 600, // the quality floor
  startBirds: 4000,
  autopilotBackMs: 10000, // the page says 4 s; the plan says 5 s; a busy machine gets 10
  totalMs: 150000, // the whole run; past this the run is stopped and fails
};

const ascii = (text) => String(text).replace(/[^\x20-\x7e]+/g, '?');
let failed = false;
const check = (ok, msg) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${ascii(msg)}`);
  if (!ok) failed = true;
};
const note = (msg) => console.log(`     ${ascii(msg)}`);

const dirArg = process.argv.indexOf('--dir');
const dir = dirArg > 0 ? resolve(process.argv[dirArg + 1]) : join(root, 'dist');

/** a page on the served build, with everything that should not happen collected */
async function open(browser, base, { viewport, touch = false, scale = 1, init } = {}) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    isMobile: touch,
    hasTouch: touch,
    reducedMotion: 'no-preference',
    serviceWorkers: 'block',
  });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const network = [];
  let listening = true;
  page.on('pageerror', (error) => listening && pageErrors.push(`page error: ${error?.message ?? error}`));
  page.on('console', (message) => {
    if (listening && message.type() === 'error') consoleErrors.push(`console error: ${message.text()}`);
  });
  page.on('request', (request) => {
    const url = request.url();
    if (listening && !url.startsWith(base) && !url.startsWith('data:') && !url.startsWith('blob:')) network.push(`request outside the folder: ${url}`);
  });
  page.on('requestfailed', (request) => listening && network.push(`request failed: ${request.url()}`));
  page.on('response', (response) => {
    if (listening && response.status() >= 400) network.push(`status ${response.status()}: ${response.url()}`);
  });
  reported = () => [...pageErrors, ...consoleErrors, ...network];
  await page.goto(base, { waitUntil: 'load', timeout: LIMITS.bootMs });
  const close = async () => {
    listening = false;
    await context.close();
  };
  return { context, page, pageErrors, consoleErrors, network, problems: () => [...pageErrors, ...consoleErrors, ...network], close };
}

/** the hook's numbers at one moment, or null if there is no hook */
const snap = (page) =>
  page.evaluate(() => {
    const m = window.__murmuration;
    if (!m) return null;
    return { frames: Number(m.frames), steps: Number(m.steps), birds: Number(m.birds), autopilot: !!m.autopilot, paused: !!m.paused, t: performance.now() };
  });

/** wait until the page has a hook and has drawn a frame */
async function booted(page) {
  await page.waitForFunction(() => window.__murmuration && Number(window.__murmuration.frames) > 0, undefined, { timeout: LIMITS.bootMs });
}

/** ask `read` every 100 ms until `good(value)` or the time is up; resolves to { ok, value, ms } */
async function until(page, read, good, timeout) {
  const t0 = Date.now();
  let value = await read();
  while (!good(value) && Date.now() - t0 < timeout) {
    await page.waitForTimeout(100);
    value = await read();
  }
  return { ok: good(value), value, ms: Date.now() - t0 };
}

/** how far `frames` and `steps` moved over `ms` */
async function advance(page, ms) {
  const a = await snap(page);
  await page.waitForTimeout(ms);
  const b = await snap(page);
  return { frames: b.frames - a.frames, steps: b.steps - a.steps, ms: b.t - a.t, birds: b.birds };
}

/** points (CSS pixels) where the canvas itself is the top element, so a pointer there reaches it */
const canvasPoints = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return [];
    const spots = [[0.5, 0.45], [0.35, 0.3], [0.65, 0.3], [0.5, 0.25], [0.3, 0.6], [0.7, 0.6], [0.5, 0.7], [0.2, 0.45], [0.8, 0.45]];
    const out = [];
    for (const [fx, fy] of spots) {
      const x = Math.round(innerWidth * fx);
      const y = Math.round(innerHeight * fy);
      if (document.elementFromPoint(x, y) === canvas) out.push({ x, y });
    }
    return out;
  });

/** the WebGL renderer string, asked of a canvas of our own so the page's context is left alone */
const rendererOf = (page) =>
  page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return '';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  });

/** set the range input labelled Birds, the way a drag ends: value, then input and change events */
const setBirds = (page, value) =>
  page.evaluate((wanted) => {
    const named = (input) =>
      [input.getAttribute('aria-label') ?? '', input.id, input.name, ...[...(input.labels ?? [])].map((label) => label.textContent ?? '')].join(' ');
    const input = [...document.querySelectorAll('input[type="range"]')].find((candidate) => /birds/i.test(named(candidate)));
    if (!input) return null;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(wanted));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return { value: input.value, min: input.min, max: input.max, step: input.step };
  }, value);

/** whether the panel is open, read two ways: the Birds slider can be seen, and the toggle's aria-expanded */
const panelState = (page) =>
  page.evaluate(() => {
    const named = (input) =>
      [input.getAttribute('aria-label') ?? '', input.id, input.name, ...[...(input.labels ?? [])].map((label) => label.textContent ?? '')].join(' ');
    const input = [...document.querySelectorAll('input[type="range"]')].find((candidate) => /birds/i.test(named(candidate)));
    let seen = false;
    if (input) {
      const box = input.getBoundingClientRect();
      const style = getComputedStyle(input);
      seen =
        input.getClientRects().length > 0 && box.width > 1 && box.height > 1 && style.visibility !== 'hidden' &&
        box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight &&
        (typeof input.checkVisibility !== 'function' || input.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    }
    const toggle = document.querySelector('button[aria-expanded]');
    return `${seen ? 'slider seen' : 'slider hidden'}, aria-expanded ${toggle ? toggle.getAttribute('aria-expanded') : 'absent'}`;
  });

/** the lines of text a visitor can see, without digits (slider values change) */
const visibleLines = (page) =>
  page.evaluate(() =>
    (document.body.innerText ?? '')
      .split('\n')
      .map((line) => line.replace(/[0-9.,]+/g, '').replace(/\s+/g, ' ').trim())
      .filter((line) => line.length > 0),
  );

/** what the pages of the section being run have reported, for the line an exception prints */
let reported = () => [];

async function section(name, fn) {
  reported = () => [];
  try {
    await fn();
  } catch (error) {
    check(false, `${name}: stopped by an exception: ${ascii(error?.message ?? error).slice(0, 300)}${listed(reported())}`);
  }
}

const listed = (items) => (items.length ? ` (${items.slice(0, 3).map((item) => ascii(item).slice(0, 160)).join(' | ')})` : '');

// ---------------------------------------------------------------------------------------------

async function desktop(browser, server, shared) {
  const app = await open(browser, server.url, { viewport: { width: 1920, height: 1080 } });
  const { page } = app;
  try {
    const renderer = await rendererOf(page);
    note(`renderer: ${renderer || '(none)'}`);
    check(!!renderer && !SOFTWARE.test(renderer), 'desktop: WebGL 2 is on the GPU, not a software renderer');

    await booted(page);
    shared.lines = await visibleLines(page);
    const first = await snap(page);
    check((await page.locator('canvas').count()) > 0, 'desktop: the page has a canvas');

    // birds at the start
    if (first.birds !== LIMITS.startBirds) note(`birds at the start: ${first.birds} (the page starts at ${LIMITS.startBirds}; the quality step may have lowered it)`);
    check(first.birds >= LIMITS.minBirds, `desktop: ${first.birds} birds at the start (at least ${LIMITS.minBirds})`);

    // frames
    const two = await advance(page, 2000);
    check(two.frames >= LIMITS.framesIn2s, `desktop: frames advance (${two.frames} in 2 s; at least ${LIMITS.framesIn2s})`);

    // frame time, measured before anything is changed, with the bird count it was measured at
    const three = await advance(page, 3000);
    const frameMs = three.frames > 0 ? three.ms / three.frames : Infinity;
    note(`frame time: ${frameMs.toFixed(1)} ms over ${(three.ms / 1000).toFixed(1)} s with ${three.birds} birds`);
    check(frameMs <= LIMITS.frameMs, `desktop: frame time ${frameMs.toFixed(1)} ms (fails only above ${LIMITS.frameMs} ms)`);

    // the picture: asked a few times, since one frame can catch the flock between cells
    const picture = await until(
      page,
      () =>
        page.evaluate(async () => {
          const p = await window.__murmuration.probe();
          const flat = Array.isArray(p.cells) ? p.cells.flat(4).map((cell) => (typeof cell === 'number' ? cell : JSON.stringify(cell))) : null;
          return {
            topLuma: Number(p.topLuma),
            horizonLuma: Number(p.horizonLuma),
            darkCells: Number(p.darkCells),
            cellCount: flat ? flat.length : Number(p.cells),
            distinct: flat ? new Set(flat).size : null,
          };
        }),
      (p) => p.horizonLuma > p.topLuma && p.darkCells > 0,
      6000,
    );
    const p = picture.value;
    note(`probe: top ${p.topLuma.toFixed(3)}, horizon ${p.horizonLuma.toFixed(3)}, dark cells ${p.darkCells} of ${p.cellCount}${p.distinct === null ? '' : `, ${p.distinct} distinct values`}`);
    check(p.horizonLuma > p.topLuma, 'desktop: the sky is brighter at the horizon than at the top');
    check(p.darkCells > 0, 'desktop: some cells are dark (birds are drawn)');
    // `cells` as a list: more than one value in it. `cells` as a count: not every cell dark.
    check(p.distinct === null ? p.darkCells < p.cellCount : p.distinct > 1, 'desktop: the cells are not all the same');

    // mouse, then autopilot
    const spots = await canvasPoints(page);
    if (spots.length < 2) {
      check(false, 'desktop: the canvas can be reached by the pointer in at least two places');
    } else {
      await page.mouse.move(spots[1].x, spots[1].y);
      await page.mouse.move(spots[0].x, spots[0].y, { steps: 12 });
      await page.mouse.move(spots[1].x, spots[1].y, { steps: 12 });
      const taken = await until(page, () => snap(page), (s) => s.autopilot === false, 2000);
      check(taken.ok, 'desktop: moving the mouse over the canvas turns the autopilot off');
      const back = await until(page, () => snap(page), (s) => s.autopilot === true, LIMITS.autopilotBackMs);
      check(back.ok, `desktop: with no input the autopilot comes back (${(back.ms / 1000).toFixed(1)} s; limit ${LIMITS.autopilotBackMs / 1000} s)`);
    }

    // the Birds slider
    const slider = await setBirds(page, 1000);
    if (!slider) {
      check(false, 'desktop: a range input labelled Birds exists');
    } else {
      const birds = await until(page, () => snap(page), (s) => s.birds === 1000, 3000);
      check(birds.ok, `desktop: the Birds slider at 1000 gives 1000 birds (got ${birds.value.birds}; slider ${slider.min} to ${slider.max}, step ${slider.step || '1'}, now ${slider.value})`);
    }

    // Pause and Play: the same button, whatever it reads afterwards
    const pause = await page.getByRole('button', { name: /pause/i }).first().elementHandle({ timeout: 5000 });
    await pause.click({ timeout: 5000 });
    await until(page, () => snap(page), (s) => s.paused === true, 2000);
    await page.waitForTimeout(300);
    const held = await advance(page, 1200);
    check(held.steps === 0, `desktop: Pause stops the simulation (${held.steps} steps in 1.2 s)`);
    check(held.frames >= 10, `desktop: the picture keeps drawing while paused (${held.frames} frames in 1.2 s)`);
    await pause.click({ timeout: 5000 });
    await page.waitForTimeout(300);
    const resumed = await advance(page, 1200);
    check(resumed.steps >= 10, `desktop: Play resumes the simulation (${resumed.steps} steps in 1.2 s)`);

    // Reset flock
    await page.getByRole('button', { name: /reset/i }).first().click({ timeout: 5000 });
    await page.waitForTimeout(300);
    const after = await advance(page, 1200);
    check(after.frames >= 10 && after.steps >= 10, `desktop: after Reset flock the scene keeps running (${after.frames} frames, ${after.steps} steps in 1.2 s)`);

    check(app.pageErrors.length === 0, `desktop: no page error${listed(app.pageErrors)}`);
    check(app.consoleErrors.length === 0, `desktop: no console error${listed(app.consoleErrors)}`);
    check(app.network.length === 0, `desktop: every request is under /murmuration/ and answered${listed(app.network)}`);
  } finally {
    await app.close();
  }
}

async function phone(browser, server) {
  const app = await open(browser, server.url, { viewport: { width: 390, height: 844 }, touch: true, scale: 3 });
  const { page, context } = app;
  try {
    await booted(page);
    const first = await snap(page);
    note(`phone: ${first.birds} birds at the start`);
    const width = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: innerWidth }));
    check(width.scroll <= width.inner, `phone: nothing overflows sideways (page ${width.scroll} px wide, window ${width.inner} px)`);

    const two = await advance(page, 2000);
    check(two.frames >= LIMITS.phoneFramesIn2s, `phone: frames advance (${two.frames} in 2 s; at least ${LIMITS.phoneFramesIn2s})`);

    // a finger drag on the canvas; the autopilot is read while the finger is still down
    const spots = await canvasPoints(page);
    if (spots.length < 2) {
      check(false, 'phone: the canvas can be touched in at least two places');
    } else {
      const cdp = await context.newCDPSession(page);
      const [from, to] = spots;
      let taken = false;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y, id: 1 }] });
      try {
        for (let pass = 0; pass < 3 && !taken; pass++) {
          for (let i = 1; i <= 10; i++) {
            const k = pass % 2 === 0 ? i / 10 : 1 - i / 10;
            await cdp.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [{ x: Math.round(from.x + (to.x - from.x) * k), y: Math.round(from.y + (to.y - from.y) * k), id: 1 }],
            });
            await page.waitForTimeout(40);
          }
          taken = (await snap(page)).autopilot === false;
        }
      } finally {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
      check(taken, 'phone: a finger drag on the canvas turns the autopilot off');
      const scrolled = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
      check(scrolled.x === 0 && scrolled.y === 0, `phone: the drag did not scroll the page (scroll ${scrolled.x}, ${scrolled.y})`);
    }

    // the HUD toggle
    let toggle = page.locator('button[aria-expanded]').first();
    if ((await toggle.count()) === 0) toggle = page.getByRole('button', { name: /controls|settings|menu|options|panel|sliders/i }).first();
    if ((await toggle.count()) === 0) {
      check(false, 'phone: the HUD has a toggle button (one with aria-expanded, or named Controls, Settings, Menu or Options)');
    } else {
      const start = await panelState(page);
      await toggle.tap({ timeout: 5000 });
      const once = await until(page, () => panelState(page), (state) => state !== start, 2000);
      await page.waitForTimeout(400);
      const middle = await panelState(page);
      await toggle.tap({ timeout: 5000 });
      const twice = await until(page, () => panelState(page), (state) => state === start, 2000);
      note(`phone: panel at the start: ${start}; after one tap: ${middle}; after two: ${twice.value}`);
      check(once.ok && twice.ok && middle !== start, 'phone: the HUD toggle opens and closes the panel');
    }

    check(app.pageErrors.length === 0, `phone: no page error${listed(app.pageErrors)}`);
    check(app.consoleErrors.length === 0, `phone: no console error${listed(app.consoleErrors)}`);
    check(app.network.length === 0, `phone: every request is under /murmuration/ and answered${listed(app.network)}`);
  } finally {
    await app.close();
  }
}

async function noWebgl(browser, server, shared) {
  const app = await open(browser, server.url, {
    viewport: { width: 1920, height: 1080 },
    init: () => {
      const refuse = (proto) => {
        const original = proto.getContext;
        proto.getContext = function getContext(type, ...rest) {
          if (/webgl/i.test(String(type))) return null;
          return original.call(this, type, ...rest);
        };
      };
      refuse(HTMLCanvasElement.prototype);
      if (typeof OffscreenCanvas === 'function') refuse(OffscreenCanvas.prototype);
    },
  });
  const { page } = app;
  try {
    // the message: a line of words a visitor can see here that the working page does not show
    const usual = new Set(shared.lines ?? []);
    const found = await until(
      page,
      async () => (await visibleLines(page)).filter((line) => !usual.has(line) && /[a-z]{3,}\W+[a-z]{2,}/i.test(line) && line.length >= 12),
      (lines) => lines.length > 0,
      4000,
    );
    if (found.ok) note(`no WebGL: the page says: ${found.value[0].slice(0, 160)}`);
    check(found.ok, shared.lines ? 'no WebGL: a plain message is shown' : 'no WebGL: a plain message is shown (the desktop page did not load, so there was nothing to compare with)');
    check(app.pageErrors.length === 0, `no WebGL: no page error${listed(app.pageErrors)}`);
    check(app.network.length === 0, `no WebGL: every request is under /murmuration/ and answered${listed(app.network)}`);
  } finally {
    await app.close();
  }
}

// ---------------------------------------------------------------------------------------------

let server;
let browser;
const stopAll = async () => {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
};
// a run that hangs is a failed run, and it still lets go of the browser and the server
const watchdog = setTimeout(async () => {
  console.log(`FAIL the run took more than ${LIMITS.totalMs / 1000} s and was stopped`);
  console.log('smoke: FAIL');
  await stopAll();
  process.exit(1);
}, LIMITS.totalMs);
watchdog.unref();

const T0 = Date.now();
try {
  server = await startServer({ dir });
  browser = await chromium.launch({ headless: true, channel: 'chromium', args: GPU_ARGS });
  const shared = {};
  await section('desktop', () => desktop(browser, server, shared));
  await section('phone', () => phone(browser, server));
  await section('no WebGL', () => noWebgl(browser, server, shared));
  check(server.outside.length === 0, `the server was asked for nothing outside /murmuration/${listed(server.outside)}`);
} catch (error) {
  check(false, `the run stopped: ${ascii(error?.message ?? error).slice(0, 300)}`);
} finally {
  await stopAll();
  clearTimeout(watchdog);
}
note(`${((Date.now() - T0) / 1000).toFixed(1)} s`);
console.log(failed ? 'smoke: FAIL' : 'smoke: PASS');
process.exit(failed ? 1 : 0);

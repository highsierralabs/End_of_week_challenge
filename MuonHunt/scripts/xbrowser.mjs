// PURPOSE: Play the production build of Muon Hunt in more than one browser engine (Chromium as the
//          control, Firefox, WebKit) the way a visitor meets it, and say where they differ. Per
//          browser: the renderer string and what WebGL 2 offers; console messages, page errors,
//          failed requests; the time to ready; then title -> campaign -> level 1 -> a telescope
//          placed by clicking its ring and by its chip -> a week counted -> the radiograph read
//          through window.__muonhunt -> the 3D picture -> mark and dig -> result; the camera (wheel,
//          drag, keyboard, cursor, focus ring); Save picture (a real download); sound; the tour's
//          first stops; the lab, a share link opened in a fresh browser context, the clipboard
//          fallback; validation.html and sky.html; the plain page without WebGL 2, a 3D view that
//          will not start, a blocked worker; a phone-sized window by touch. Screenshots of the
//          title, the level, the 3D picture, the result, the tour, the lab and the phone are kept
//          and compared with the control's (a coarse block average, so a colour or bloom difference
//          shows as a number; the eyes decide the rest).
// USAGE:   npx vite build --outDir shots/xb/dist --emptyOutDir
//          node scripts/xbrowser.mjs [--only=chromium,firefox,webkit] [--dist=shots/xb/dist]
//                                    [--port=0] [--shots=shots/xb] [--sections=play,tour,...]
//          Browsers are Playwright's own (npx playwright install firefox webkit). It does not touch
//          dist/ unless told to (--dist=dist), and starts and stops its own server (scripts/serve.mjs).
// OUTPUT:  ASCII lines "ok  ", "warn" (a difference worth knowing, not a failure) or "FAIL" with the
//          browser in brackets, a table at the end, and "xbrowser: PASS" or "xbrowser: FAIL";
//          exit 0 / 1. Screenshots go to <shots>/<browser>-<name>.png.
//          What it cannot tell: Playwright's WebKit is the WebKit engine built for Windows (it draws
//          through ANGLE and Direct3D, not Metal), so a real Safari on macOS or iOS, its audio policy,
//          its toolbars and its touch gestures are not covered; Firefox here runs on one GPU.
// VERSION HISTORY:
//   1.0  2026-12-06  Initial release (plan T09, section "Cross-browser").
import { mkdirSync, statSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { firefox, webkit } from 'playwright';
import {
  ascii, canvasSpread, countUntilSignal, idle, launchGpu, peakOffAxisDeg, pointToLine, press, project, reconStats, roomOfLevel,
  settled, state,
} from './drive.mjs';
import { startServer } from './serve.mjs';

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const ONLY = arg('only', 'chromium,firefox,webkit').split(',').filter(Boolean);
const SECTIONS = arg('sections', '').split(',').filter(Boolean);
const DIST = arg('dist', 'shots/xb/dist');
const PORT = Number(arg('port', '0'));
const SHOTS = arg('shots', 'shots/xb');
// `?quality=` for the pages opened here: 'auto' (no query, the visitor's own case), 'high' or 'low'. Per browser: --quality=webkit:high
const QUALITY = Object.fromEntries(arg('quality', '').split(',').filter(Boolean).map((x) => x.split(':')));
mkdirSync(SHOTS, { recursive: true });

const SOFTWARE = /swiftshader|llvmpipe|software|basic render|microsoft basic|softpipe/i;
const LIMITS = { readyMs: 12000, offAxisDeg: 8, streakM: 3, visibleVoxels: 10, minFps: 10, blockDiff: 18, benchmarkMs: 120 };

// ---------------------------------------------------------------------------------------------------
// reporting

let current = null;
const results = [];
let anyFailed = false;
const line = (kind, msg) => console.log(`${kind} [${current?.name ?? '-'}] ${ascii(msg)}`);
const check = (ok, msg) => {
  line(ok ? 'ok  ' : 'FAIL', msg);
  current.checks.push({ ok, msg });
  if (!ok) anyFailed = true;
  return ok;
};
const warn = (msg) => {
  line('warn', msg);
  current.warns.push(msg);
};
const note = (msg) => console.log(`     [${current?.name ?? '-'}] ${ascii(msg)}`);

async function step(name, fn) {
  if (SECTIONS.length && !SECTIONS.some((s) => name.includes(s))) return;
  try {
    await fn();
  } catch (error) {
    check(false, `${name}: stopped by an exception: ${ascii(error?.message ?? error).slice(0, 260)}`);
  }
}

// ---------------------------------------------------------------------------------------------------
// screenshots and a coarse comparison (a PNG reader small enough to keep here: 8-bit, not interlaced)

function decodePng(buffer) {
  let at = 8;
  let header = null;
  const parts = [];
  while (at < buffer.length) {
    const length = buffer.readUInt32BE(at);
    const type = buffer.toString('latin1', at + 4, at + 8);
    const body = buffer.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') header = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12] };
    else if (type === 'IDAT') parts.push(body);
    at += 12 + length;
  }
  if (!header || header.depth !== 8 || header.interlace !== 0) return null;
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[header.color];
  if (!channels) return null;
  const raw = inflateSync(Buffer.concat(parts));
  const stride = header.width * channels;
  const out = Buffer.alloc(stride * header.height);
  for (let y = 0; y < header.height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= channels ? out[row + x - channels] : 0;
      const b = y > 0 ? out[row - stride + x] : 0;
      const c = x >= channels && y > 0 ? out[row - stride + x - channels] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[row + x] = (v + add) & 255;
    }
  }
  return { width: header.width, height: header.height, channels, data: out };
}

/** mean colour of each cell of a grid, and the picture's overall mean */
function gridOf(buffer, cols = 32, rows = 18) {
  const png = decodePng(buffer);
  if (!png) return null;
  const cells = new Float64Array(cols * rows * 3);
  const counts = new Float64Array(cols * rows);
  for (let y = 0; y < png.height; y++) {
    const gy = Math.min(rows - 1, Math.floor((y * rows) / png.height));
    for (let x = 0; x < png.width; x++) {
      const gx = Math.min(cols - 1, Math.floor((x * cols) / png.width));
      const i = (y * png.width + x) * png.channels;
      const cell = gy * cols + gx;
      const r = png.data[i];
      const g = png.channels >= 3 ? png.data[i + 1] : r;
      const b = png.channels >= 3 ? png.data[i + 2] : r;
      cells[cell * 3] += r;
      cells[cell * 3 + 1] += g;
      cells[cell * 3 + 2] += b;
      counts[cell]++;
    }
  }
  for (let c = 0; c < cols * rows; c++) for (let k = 0; k < 3; k++) cells[c * 3 + k] /= counts[c] || 1;
  let mean = 0;
  for (let c = 0; c < cols * rows * 3; c++) mean += cells[c];
  mean /= cols * rows * 3;
  let variance = 0;
  for (let c = 0; c < cols * rows * 3; c++) variance += (cells[c] - mean) ** 2;
  return { cells, mean, spread: Math.sqrt(variance / (cols * rows * 3)), width: png.width, height: png.height };
}

const control = {}; // chromium's grids by shot name

async function shot(page, name, options = {}) {
  const path = `${SHOTS}/${current.name}-${name}.png`;
  const buffer = await page.screenshot({ path, type: 'png', ...options });
  const grid = gridOf(buffer);
  if (!grid) {
    note(`shot ${name}: ${buffer.length} bytes (not compared)`);
    return null;
  }
  if (current.name === 'chromium') control[name] = grid;
  else if (control[name] && control[name].cells.length === grid.cells.length) {
    let sum = 0;
    for (let i = 0; i < grid.cells.length; i++) sum += Math.abs(grid.cells[i] - control[name].cells[i]);
    const diff = sum / grid.cells.length;
    const brightness = grid.mean - control[name].mean;
    const text = `shot ${name}: mean block difference from chromium ${diff.toFixed(1)} of 255, brightness ${brightness >= 0 ? '+' : ''}${brightness.toFixed(1)}, spread ${grid.spread.toFixed(1)} (chromium ${control[name].spread.toFixed(1)})`;
    if (diff > LIMITS.blockDiff) warn(`${text}: far from the control, look at ${path}`);
    else note(text);
  } else note(`shot ${name}: spread ${grid.spread.toFixed(1)}, mean ${grid.mean.toFixed(1)}`);
  if (grid.spread < 6) check(false, `shot ${name}: the picture is nearly one colour (spread ${grid.spread.toFixed(1)}), a blank or black window?`);
  return path;
}

// ---------------------------------------------------------------------------------------------------
// opening a page with everything that should not happen written down

async function open(browser, base, { viewport = { width: 1600, height: 900 }, touch = false, scale = 1, init } = {}) {
  const options = { viewport, deviceScaleFactor: scale, serviceWorkers: 'block', acceptDownloads: true };
  let context = null;
  const tries = touch ? [{ isMobile: true, hasTouch: true }, { hasTouch: true }, {}] : [{}];
  for (const extra of tries) {
    try {
      context = await browser.newContext({ ...options, ...extra });
      break;
    } catch (error) {
      note(`context options ${Object.keys(extra).join('+') || 'none'} refused: ${ascii(error.message).slice(0, 80)}`);
    }
  }
  if (!context) throw new Error('no context');
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const problems = [];
  const messages = [];
  page.on('pageerror', (e) => problems.push(`page error: ${ascii(e.message).slice(0, 200)}`));
  page.on('console', (m) => {
    messages.push({ type: m.type(), text: ascii(m.text()).slice(0, 220) });
    if (m.type() === 'error') problems.push(`console error: ${ascii(m.text()).slice(0, 200)}`);
  });
  page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()} (${r.failure()?.errorText ?? ''})`));
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`);
  });
  page.on('request', (r) => {
    const url = r.url();
    if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) return;
    if (!url.startsWith(base)) problems.push(`request outside the folder: ${url}`);
  });
  return { context, page, problems, messages, viewport };
}

const noProblems = (name, problems, allow) => {
  const rest = allow ? problems.filter((p) => !allow.test(p)) : problems;
  check(rest.length === 0, `${name}: no page error, console error, failed request or request outside the folder${rest.length ? ` (${rest.slice(0, 3).join(' | ')})` : ''}`);
};

/** the address to open: the build's folder, with `?quality=` when this browser was asked for a fixed one */
const address = (url, quality = null) => {
  const q = QUALITY[current.name] && (quality ?? QUALITY[current.name]);
  if (!q || url.includes('?')) return url;
  const at = url.indexOf('#');
  return at < 0 ? `${url}?quality=${q}` : `${url.slice(0, at)}?quality=${q}${url.slice(at)}`;
};

async function boot(page, url, timeout = 60000, quality = null) {
  const t0 = Date.now();
  await page.goto(address(url, quality), { waitUntil: 'load' });
  await page.waitForFunction(() => window.__muonhunt, null, { timeout });
  await page.evaluate(() => window.__muonhunt.ready);
  return Date.now() - t0;
}

/** wait until a world point stops moving on screen (the camera has finished its glide) */
async function steady(page, point, timeout = 8000) {
  const t0 = Date.now();
  let last = await project(page, point);
  let still = 0;
  while (Date.now() - t0 < timeout) {
    await page.waitForTimeout(120);
    const now = await project(page, point);
    still = Math.hypot(now.x - last.x, now.y - last.y) < 0.6 ? still + 1 : 0;
    last = now;
    if (still >= 3) break;
  }
  return last;
}

const screenIs = (page, screen) =>
  page.waitForFunction((want) => window.__muonhunt.store.screen.value === want, screen, { timeout: 6000 }).then(() => true, () => false);

/** what a fresh canvas says about WebGL 2, in the page's own words */
const probeGL = (page) =>
  page.evaluate(() => {
    const out = { webgl2: false };
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return out;
      out.webgl2 = true;
      out.version = gl.getParameter(gl.VERSION);
      out.glsl = gl.getParameter(gl.SHADING_LANGUAGE_VERSION);
      out.vendor = gl.getParameter(gl.VENDOR);
      out.rendererPlain = gl.getParameter(gl.RENDERER);
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      out.rendererUnmasked = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
      out.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      out.max3d = gl.getParameter(gl.MAX_3D_TEXTURE_SIZE);
      out.maxSamples = gl.getParameter(gl.MAX_SAMPLES);
      out.maxDrawBuffers = gl.getParameter(gl.MAX_DRAW_BUFFERS);
      const wanted = ['EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear', 'EXT_float_blend', 'KHR_parallel_shader_compile', 'EXT_texture_filter_anisotropic'];
      out.ext = Object.fromEntries(wanted.map((n) => [n, !!gl.getExtension(n)]));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch (error) {
      out.error = String(error);
    }
    out.api = {
      requestIdleCallback: typeof requestIdleCallback, OffscreenCanvas: typeof OffscreenCanvas, structuredClone: typeof structuredClone,
      webkitAudioContext: typeof webkitAudioContext, AudioContext: typeof AudioContext, ResizeObserver: typeof ResizeObserver,
      inert: 'inert' in HTMLElement.prototype, has: CSS.supports('selector(:has(a))'), dvh: CSS.supports('height', '1dvh'),
      container: CSS.supports('container-type', 'inline-size'), backdrop: CSS.supports('backdrop-filter', 'blur(2px)'),
      clipboard: typeof navigator.clipboard?.writeText, userActivation: typeof navigator.userActivation, pointer: typeof PointerEvent,
    };
    return out;
  });

// ---------------------------------------------------------------------------------------------------
// the sections

/** start, what the browser is, what WebGL 2 offers, how fast it is ready */
async function startup(browser, base) {
  const a = await open(browser, base);
  try {
    const t0 = Date.now();
    await a.page.goto(address(base), { waitUntil: 'load' });
    const gl = await probeGL(a.page);
    current.gl = gl;
    check(gl.webgl2, `startup: a fresh canvas hands out a WebGL 2 context (${gl.version ?? 'none'}${gl.error ? `, ${gl.error}` : ''})`);
    if (gl.webgl2) {
      note(`WebGL: vendor ${gl.vendor}; renderer ${gl.rendererPlain}; unmasked ${gl.rendererUnmasked ?? 'not offered'}; ${gl.glsl}`);
      note(`limits: texture ${gl.maxTexture}, 3D texture ${gl.max3d}, samples ${gl.maxSamples}, draw buffers ${gl.maxDrawBuffers}; extensions ${Object.entries(gl.ext).map(([k, v]) => `${k.replace(/^(EXT|OES|KHR)_/, '')} ${v ? 'yes' : 'NO'}`).join(', ')}`);
    }
    note(`APIs: ${Object.entries(gl.api).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    current.api = gl.api;
    await a.page.waitForFunction(() => window.__muonhunt, null, { timeout: 60000 });
    await a.page.evaluate(() => window.__muonhunt.ready);
    const ms = Date.now() - t0;
    const hook = await a.page.evaluate(() => {
      const h = window.__muonhunt;
      return { failed: h.failed, renderer: h.renderer, quality: h.quality, engine: h.engine?.kind, levels: h.store?.levels.length, film: h.scene?.quality().film, level: h.scene?.quality().name, ratio: h.scene?.quality().pixelRatio, ua: navigator.userAgent };
    });
    current.renderer = hook.renderer;
    current.ua = hook.ua;
    current.readyMs = ms;
    current.film = hook.film;
    check(!hook.failed && ms < LIMITS.readyMs, `startup: ready in ${ms} ms (limit ${LIMITS.readyMs}), quality ${hook.quality}, ${hook.levels} levels${hook.failed ? `, failed: ${hook.failed}` : ''}`);
    note(`the page says its renderer is "${hook.renderer}"; the picture is drawn with ${hook.film?.type} and ${hook.film?.samples} samples at quality "${hook.level}", pixel ratio ${hook.ratio}`);
    if (current.name !== 'chromium' && hook.film?.type !== 'half') warn(`startup: the picture falls back to ${hook.film?.type} buffers here (flatter glow)`);
    check(!!hook.renderer && !SOFTWARE.test(hook.renderer), 'startup: the renderer is not a software renderer');
    check(hook.engine === 'worker', `startup: the engine runs in a module worker (${hook.engine})`);
    const timings = await a.page.evaluate(() => window.__muonhunt.timings());
    note(`start marks, ms: ${Object.entries(timings.marks).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    await a.page.waitForTimeout(1500);
    const title = await a.page.evaluate(() => ({
      h1: document.querySelector('h1')?.textContent ?? '', splash: !!document.getElementById('boot'), screen: window.__muonhunt.store.screen.value,
      buttons: [...document.querySelectorAll('.menu button')].map((b) => b.textContent.trim().split(/\s+/)[0]),
      font: getComputedStyle(document.querySelector('h1')).fontFamily.slice(0, 50),
    }));
    check(title.h1 === 'Muon Hunt' && title.screen === 'title' && !title.splash, `startup: the title shows ("${title.h1}", menu: ${title.buttons.join(', ')}; heading font ${title.font})`);
    await shot(a.page, 'title');
    const f0 = await a.page.evaluate(() => window.__muonhunt.scene.stats().frames);
    await a.page.waitForTimeout(1500);
    const f1 = await a.page.evaluate(() => window.__muonhunt.scene.stats().frames);
    const rate = ((f1 - f0) * 1000) / 1500;
    check(rate >= LIMITS.minFps, `startup: the scene draws at ${rate.toFixed(0)} frames a second on the title (at least ${LIMITS.minFps})`);
    const messages = a.messages.filter((m) => m.type === 'warning' || m.type === 'error');
    current.messages.push(...messages);
    if (messages.length) note(`console during start: ${[...new Set(messages.map((m) => `${m.type}: ${m.text.slice(0, 110)}`))].slice(0, 6).join(' || ')}`);
    noProblems('startup', a.problems);
  } finally {
    await a.context.close();
  }
}

/** the first level, the whole way, by the page's own controls */
async function play(browser, base) {
  const a = await open(browser, base);
  const { page } = a;
  try {
    await boot(page, base);
    await page.waitForTimeout(1200);
    await press(page, 'Campaign');
    await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'campaign');
    await page.waitForTimeout(700);
    await shot(page, 'campaign');
    const level1 = await page.evaluate(() => ({ title: window.__muonhunt.store.levels[0].title, id: window.__muonhunt.store.levels[0].id }));
    await page.getByRole('button', { name: new RegExp(level1.title) }).first().click();
    await page.waitForFunction((id) => window.__muonhunt.store.level.value?.id === id, level1.id);
    await idle(page);
    let s = await state(page);
    check(s.screen === 'level' && s.level === level1.id, `play: the campaign opens level 1 "${level1.title}"`);
    const pad = await page.evaluate(() => {
      const st = window.__muonhunt.store;
      const id = st.level.value.pads[0] ?? st.site.value.pads[0].id;
      return st.site.value.pads.find((p) => p.id === id);
    });

    // by its chip first: a telescope on the pad it names, then take it away again
    const chips = await page.locator('.add-scope .chip').count();
    if (chips > 0) {
      await page.locator('.add-scope .chip').first().click();
      const one = await page.waitForFunction(() => window.__muonhunt.store.placements.value.length === 1, null, { timeout: 4000 }).then(() => true, () => false);
      check(one, `play: a chip in the Telescopes panel places a telescope (${chips} chips offered)`);
      await idle(page);
      await page.evaluate(() => { const st = window.__muonhunt.store; st.actions.removeDetector(st.placements.value[0].id); });
      await idle(page);
      s = await state(page);
      check(s.placed === 0, 'play: and it can be taken away again');
    } else check(false, 'play: the Telescopes panel offers no chip on a fresh level');

    // hover: the cursor says the ring is a button; click: a telescope
    const at = await steady(page, pad.position);
    await page.mouse.move(at.x - 40, at.y - 40);
    await page.mouse.move(at.x, at.y, { steps: 4 });
    await page.waitForTimeout(300);
    const cursor = await page.evaluate(() => document.getElementById('stage').style.cursor);
    check(cursor === 'pointer', `play: hovering the pad ring makes the cursor "${cursor}" (pointer wanted)`);
    await page.mouse.click(at.x, at.y);
    const placed = await page.waitForFunction(() => window.__muonhunt.store.placements.value.length === 1, null, { timeout: 4000 }).then(() => true, () => false);
    await idle(page);
    const onPad = await page.evaluate((id) => window.__muonhunt.store.placements.value[0]?.padId === id, pad.id);
    check(placed && onPad, `play: a click on the pad ring "${pad.label}" in the 3D view places a telescope on it`);
    if (!placed) await page.evaluate((id) => window.__muonhunt.store.actions.addDetector(id), pad.id);

    // count a week
    const f0 = await page.evaluate(() => window.__muonhunt.scene.stats().frames);
    await press(page, '1 week');
    const counting = await page.waitForFunction(() => window.__muonhunt.store.running.value, null, { timeout: 4000 }).then(() => true, () => false);
    await settled(page);
    const f1 = await page.evaluate(() => window.__muonhunt.scene.stats().frames);
    s = await state(page);
    check(counting && s.day === 7 && s.muons > 100000, `play: the 1 week button counts: day ${s.day}, ${s.muons} muons, ${f1 - f0} frames drawn meanwhile`);

    // the radiograph, until a signal shows
    s = await countUntilSignal(page, { weeks: 1, limitDays: 90 });
    const room = await roomOfLevel(page);
    const peaks = await page.evaluate(() => window.__muonhunt.store.exposure.value.peaks);
    const strongest = [...peaks].sort((x, y) => y.sigma - x.sigma)[0];
    const off = strongest ? peakOffAxisDeg(strongest, room.center) : 999;
    check(!!strongest && strongest.sign > 0 && off <= LIMITS.offAxisDeg, `play: the Excess picture's strongest region (${strongest ? `+${strongest.sigma.toFixed(1)} sigma` : 'none'}) is ${off.toFixed(1)} degrees from the room after ${s.day} days`);
    await page.waitForTimeout(500);
    const pix = await canvasSpread(page, '.radio-panel canvas.pixels');
    check(pix.width > 100 && pix.spread > 8 && pix.colors >= 8, `play: the radiograph canvas is not blank (${pix.width} px wide, spread ${pix.spread.toFixed(1)}, ${pix.colors}+ colors)`);
    const readout = await page.evaluate(() => document.querySelector('.radio-panel .readout')?.textContent ?? '');
    check(/emptier/.test(readout), `play: the readout says it in words ("${readout.replace(/\s+/g, ' ').slice(0, 60)}")`);
    await shot(page, 'level');

    // Save picture: a real download, the way a visitor gets it
    const save = page.getByRole('button', { name: 'Save picture' }).first();
    if (await save.count()) {
      const got = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).then((d) => d, () => null), save.click()]).then((r) => r[0]);
      if (got) {
        const path = await got.path().catch(() => null);
        const size = path ? statSync(path).size : 0;
        check(/\.png$/i.test(got.suggestedFilename()) && size > 20000, `play: Save picture downloads "${got.suggestedFilename()}" (${size} bytes)`);
        await got.delete().catch(() => {});
      } else check(false, 'play: Save picture did not start a download in 8 s');
    } else warn('play: no Save picture button on this screen');

    // the 3D picture and the marker
    await press(page, 'Build 3D picture');
    await page.waitForFunction(() => !!window.__muonhunt.store.recon.value, null, { timeout: 30000 }).catch(() => {});
    await idle(page);
    const recon = await reconStats(page);
    check(!!recon && recon.finite && recon.max > 0 && recon.visible >= LIMITS.visibleVoxels, `play: the 3D picture builds (${recon ? `${recon.dims.join('x')} voxels, ${recon.visible} bright, largest ${recon.max.toFixed(2)} g/cm^3` : 'none'})`);
    const origin = strongest?.origin ?? (await page.evaluate(() => window.__muonhunt.store.placements.value[0].position));
    const offLine = recon?.strongest ? pointToLine(recon.strongest, origin, room.center) : null;
    check(offLine !== null && recon.sign > 0 && offLine <= LIMITS.streakM, `play: the 3D picture's strongest voxel is ${offLine === null ? 'missing' : `${offLine.toFixed(1)} m`} from the line of sight through the room (limit ${LIMITS.streakM} m)`);
    await page.waitForTimeout(800);
    await shot(page, 'recon');

    await press(page, 'Mark a find');
    await page.waitForFunction(() => !!window.__muonhunt.store.claim.value, null, { timeout: 4000 });
    const start = await page.evaluate(() => [...window.__muonhunt.store.claim.value.center]);
    const grab = await steady(page, start);
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x + 70, grab.y + 10, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const dragged = await page.evaluate((c) => window.__muonhunt.store.claim.value.center.some((v, i) => Math.abs(v - c[i]) > 0.3), start);
    check(dragged, 'play: dragging the marker in the 3D view moves the claim (pointer capture)');
    await page.evaluate((c) => window.__muonhunt.store.actions.updateClaim({ center: c, radiusM: 2 }), room.center);
    await idle(page);
    await page.getByRole('button', { name: /Dig here/ }).click();
    await page.waitForFunction(() => window.__muonhunt.store.result.value !== null, null, { timeout: 20000 });
    s = await state(page);
    check(s.result?.correct === true && s.result.stars >= 2, `play: the dig is right with ${s.result?.stars} stars, ${s.result?.distanceM?.toFixed?.(1)} m from the middle`);
    await page.waitForFunction(() => window.__muonhunt.wiring().revealsDone >= 1, null, { timeout: 9000 }).catch(() => {});
    await page.waitForTimeout(1800);
    const done = await page.evaluate(() => ({ w: window.__muonhunt.wiring(), revealed: window.__muonhunt.store.revealed.value !== null, card: document.querySelector('.result')?.textContent ?? '' }));
    check(done.revealed && done.w.revealsDone >= 1, `play: the stone opened (reveal ran ${done.w.reveals}, finished ${done.w.revealsDone})`);
    check(/Spot on|Found it/.test(done.card), `play: the result card is up ("${done.card.replace(/\s+/g, ' ').slice(0, 40)}")`);
    await shot(page, 'result');
    const bench = await page.evaluate(() => window.__muonhunt.scene.dev.benchmark(30));
    check(bench.meanMs < LIMITS.benchmarkMs, `play: a frame costs ${bench.meanMs.toFixed(1)} ms on average at ${bench.width}x${bench.height} (limit ${LIMITS.benchmarkMs})`);
    noProblems('play', a.problems);
    current.messages.push(...a.messages.filter((m) => m.type === 'warning'));
  } finally {
    await a.context.close();
  }
}

/** the camera by hand: wheel, drag, keys, the focus ring */
async function camera(browser, base) {
  const a = await open(browser, base);
  const { page } = a;
  try {
    await boot(page, base);
    await page.evaluate(async () => {
      const st = window.__muonhunt.store;
      st.actions.startLevel(st.levels[0].id);
      await st.idle();
    });
    const target = await page.evaluate(() => {
      const t = window.__muonhunt.store.site.value.view.target;
      return [t[0] + 10, t[1] + 10, t[2]];
    });
    const home = await steady(page, target);
    const box = await page.locator('#stage').boundingBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, -900);
    await page.waitForTimeout(700);
    const zoomed = await project(page, target);
    const zoomMoved = Math.hypot(zoomed.x - home.x, zoomed.y - home.y);
    check(zoomMoved > 40, `camera: the wheel zooms (${zoomMoved.toFixed(0)} px)`);
    const scrolled = await page.evaluate(() => ({ y: window.scrollY, x: window.scrollX }));
    check(scrolled.y === 0 && scrolled.x === 0, 'camera: the wheel does not scroll or zoom the page itself');
    // Safari on a Mac sends a trackpad pinch as gesture events: stood in for here by events of the same names
    const pinch = await page.evaluate(async (point) => {
      const canvas = document.getElementById('stage');
      const fire = (type, scale) => {
        const e = new Event(type, { bubbles: true, cancelable: true });
        e.scale = scale;
        canvas.dispatchEvent(e);
        return e.defaultPrevented;
      };
      const before = window.__muonhunt.scene.dev.project(point);
      const prevented = [fire('gesturestart', 1), fire('gesturechange', 1.3), fire('gesturechange', 1.8), fire('gestureend', 1.8)];
      await new Promise((r) => setTimeout(r, 700));
      const after = window.__muonhunt.scene.dev.project(point);
      return { prevented, moved: Math.hypot(after.x - before.x, after.y - before.y) };
    }, target);
    check(pinch.prevented.every(Boolean) && pinch.moved > 15, `camera: gesture events (a Mac trackpad pinch in Safari) are cancelled so the page does not zoom, and zoom the view (${pinch.moved.toFixed(0)} px)`);
    await page.mouse.down();
    await page.mouse.move(cx + 150, cy + 30, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    const turned = await project(page, target);
    check(Math.hypot(turned.x - zoomed.x, turned.y - zoomed.y) > 15, `camera: dragging turns the view (${Math.hypot(turned.x - zoomed.x, turned.y - zoomed.y).toFixed(0)} px)`);
    // a drag that runs to the edge of the window and is let go there still ends (the pointer is captured).
    // Letting go outside the window cannot be driven: Playwright's Firefox sends nothing for a position
    // outside the page, so it is not tried.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, 2, { steps: 6 });
    await page.mouse.move(cx, 0, { steps: 2 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const cursor = await page.evaluate(() => document.getElementById('stage').style.cursor);
    check(cursor === 'grab', `camera: the cursor is back to "grab" after a drag let go at the window's edge (${cursor})`);

    // keys: the 3D view comes first in the page, so Shift+Tab from the first control of the interface lands on it
    // (Tab from the top would depend on where the browser starts: Firefox starts from the last focused heading)
    await page.evaluate(() => {
      const first = document.querySelector('#ui :is(button, input, select, [tabindex="0"]):not([disabled])');
      first?.focus();
    });
    await page.keyboard.press('Shift+Tab');
    const reached = await page.evaluate(() => document.activeElement?.id === 'stage');
    check(reached, 'camera: Shift+Tab from the first control reaches the 3D view');
    if (reached) {
      const before = await project(page, target);
      for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
      await page.waitForTimeout(700);
      const after = await project(page, target);
      check(Math.hypot(after.x - before.x, after.y - before.y) > 20, `camera: the arrow keys orbit the view (${Math.hypot(after.x - before.x, after.y - before.y).toFixed(0)} px)`);
      const ring = await page.evaluate(() => {
        const canvas = document.getElementById('stage');
        const el = canvas.nextElementSibling;
        return { focusVisible: canvas.matches(':focus-visible'), display: el ? getComputedStyle(el).display : null };
      });
      check(ring.focusVisible && ring.display === 'block', `camera: the focus ring is drawn when the keyboard has the 3D view (:focus-visible ${ring.focusVisible}, ring ${ring.display})`);
      await shot(page, 'focus');
    }
    noProblems('camera', a.problems);
  } finally {
    await a.context.close();
  }
}

/** sound: the gesture rule, the context, mute; and the game staying quiet and whole where there is no Web Audio */
async function sound(browser, base) {
  const a = await open(browser, base, {
    viewport: { width: 1280, height: 800 },
    init: () => {
      window.__contexts = [];
      window.__starts = 0;
      if (window.AudioScheduledSourceNode) {
        const start = AudioScheduledSourceNode.prototype.start;
        AudioScheduledSourceNode.prototype.start = function (...args) {
          window.__starts++;
          return start.apply(this, args);
        };
      }
      const Original = window.AudioContext ?? window.webkitAudioContext;
      if (!Original) return;
      const Wrapped = class extends Original {
        constructor(...args) {
          super(...args);
          window.__contexts.push(this);
        }
      };
      if (window.AudioContext) window.AudioContext = Wrapped;
      else window.webkitAudioContext = Wrapped;
    },
  });
  const { page } = a;
  const states = () => page.evaluate(() => window.__contexts.map((c) => c.state));
  try {
    await boot(page, base);
    await page.waitForTimeout(600);
    const has = await page.evaluate(() => ({ plain: typeof AudioContext, prefixed: typeof webkitAudioContext }));
    if (has.plain === 'undefined' && has.prefixed === 'undefined') {
      // this build has no Web Audio at all (Playwright's WebKit for Windows): the page must stay whole and silent
      warn('sound: this browser build has no Web Audio (AudioContext and webkitAudioContext are both undefined): sound itself cannot be tested here');
      await page.getByRole('button', { name: 'Campaign' }).first().click();
      await page.getByRole('button', { name: 'Sound', exact: true }).first().click();
      await page.waitForTimeout(300);
      const kept = await page.evaluate(() => ({ screen: window.__muonhunt.store.screen.value, muted: window.__muonhunt.store.view.value.muted }));
      check(kept.screen === 'campaign' && kept.muted === true, `sound: with no Web Audio the game goes on and the Sound button still toggles (screen ${kept.screen}, muted ${kept.muted})`);
    } else {
      const before = await states();
      const early = await page.evaluate(() => window.__starts);
      check(before.length === 0 && early === 0, `sound: before the first gesture there is no audio context and nothing started (${before.join(', ') || 'none yet'}, ${early} sources)`);
      await page.getByRole('button', { name: 'Campaign' }).first().click();
      const running = await page.waitForFunction(() => window.__contexts.length === 1 && window.__contexts[0].state === 'running', null, { timeout: 5000 }).then(() => true, () => false);
      check(running, `sound: the first click starts one audio context and it runs (${(await states()).join(', ') || 'none'})`);
      await page.getByRole('button', { name: 'Sound', exact: true }).first().click();
      const quiet = await page.waitForFunction(() => window.__contexts[0]?.state === 'suspended', null, { timeout: 5000 }).then(() => true, () => false);
      check(quiet, 'sound: one click on the sound button mutes it (the context is suspended)');
    }
    noProblems('sound', a.problems);
  } finally {
    await a.context.close();
  }
}

/** the tour's first stops */
async function tour(browser, base) {
  const a = await open(browser, base);
  const { page } = a;
  try {
    await boot(page, base);
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /^Tour/ }).first().click();
    const first = await page.waitForFunction(() => /1 of 11/.test(document.querySelector('.tour-head .eyebrow')?.textContent ?? ''), null, { timeout: 8000 }).then(() => true, () => false);
    check(first, 'tour: the Tour button opens "1 of 11"');
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(700);
    }
    await page.waitForTimeout(2200);
    const at = await page.evaluate(() => /(\d+) of (\d+)/.exec(document.querySelector('.tour-head .eyebrow')?.textContent ?? '')?.[1] ?? null);
    check(at === '4', `tour: the arrow key steps to stop ${at} of 11`);
    const card = await page.evaluate(() => {
      const el = document.querySelector('.tour');
      const r = el?.getBoundingClientRect();
      return r ? { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight } : null;
    });
    check(!!card && card.x >= 0 && card.y >= 0 && card.x + card.w <= card.vw + 1 && card.y + card.h <= card.vh + 1, `tour: the card sits inside the window (${card ? `${Math.round(card.w)}x${Math.round(card.h)} at ${Math.round(card.x)},${Math.round(card.y)}` : 'none'})`);
    await shot(page, 'tour');
    await page.keyboard.press('Escape');
    const gone = await page.waitForFunction(() => !document.querySelector('.tour'), null, { timeout: 10000 }).then(() => true, () => false);
    check(gone, 'tour: Escape closes it');
    noProblems('tour', a.problems);
  } finally {
    await a.context.close();
  }
}

/** the lab, a share link opened in a fresh context, the clipboard fallback */
async function lab(browser, base) {
  const a = await open(browser, base);
  const room = { id: 'xb-room', material: 'air', label: 'room', shape: { kind: 'box', center: [4, 18, -3], size: [3, 2.5, 3] } };
  let link = '';
  try {
    await boot(a.page, base);
    await press(a.page, 'Lab');
    const blockName = await a.page.evaluate(() => window.__muonhunt.store.sites.block.name);
    await a.page.getByRole('button', { name: blockName }).first().click();
    await a.page.waitForFunction(() => window.__muonhunt.store.screen.value === 'lab', null, { timeout: 5000 });
    await idle(a.page);
    const made = await a.page.evaluate(async (r) => {
      const st = window.__muonhunt.store;
      st.actions.labSet({ secrets: [r], revealed: false });
      st.actions.addDetector(st.site.value.pads[0].id);
      await st.idle();
      const link = st.actions.shareLink();
      const first = { secrets: st.lab.value.secrets, placements: st.placements.value };
      st.actions.openLab('vault');
      await st.idle();
      return { link, ...first, other: st.actions.shareLink() };
    }, room);
    link = made.link;
    await a.page.waitForTimeout(800);
    await shot(a.page, 'lab');
    check(/#lab=[A-Za-z0-9_-]+$/.test(link) && link.startsWith(base), `lab: the share link is an address inside the folder (${link.length} characters)`);
    const b = await open(browser, base);
    try {
      await b.page.goto(address(link), { waitUntil: 'load' });
      await b.page.waitForFunction(() => window.__muonhunt?.store, null, { timeout: 30000 });
      await b.page.evaluate(() => window.__muonhunt.ready);
      await idle(b.page);
      const got = await b.page.evaluate(() => {
        const st = window.__muonhunt.store;
        return { screen: st.screen.value, secrets: st.lab.value.secrets, placements: st.placements.value, revealed: st.revealed.value };
      });
      check(got.screen === 'lab' && JSON.stringify(got.secrets) === JSON.stringify(made.secrets) && JSON.stringify(got.placements) === JSON.stringify(made.placements) && got.revealed === null,
        `lab: the link restores the lab in a fresh browser context (screen ${got.screen}, ${got.secrets.length} room, ${got.placements.length} telescope, hidden)`);
      // the same page follows a changed address hash, and ignores one that is not a lab link
      await b.page.evaluate((hash) => { location.hash = hash; }, new URL(made.other).hash);
      const followed = await b.page.waitForFunction(() => window.__muonhunt.store.site.value?.id === 'vault', null, { timeout: 5000 }).then(() => true, () => false);
      check(followed, 'lab: a changed address hash opens that other lab in the same page');
      await b.page.evaluate(() => { location.hash = '#nonsense'; });
      await b.page.waitForTimeout(300);
      check((await b.page.evaluate(() => window.__muonhunt.store.site.value?.id)) === 'vault', 'lab: a hash that is not a lab link changes nothing');
      noProblems('lab (friend)', b.problems);
    } finally {
      await b.context.close();
    }
    noProblems('lab', a.problems);
  } finally {
    await a.context.close();
  }

  // the Copy button with no clipboard at all, and with one that says no: the link stays selected, the page says so
  for (const [what, init] of [
    ['no clipboard', () => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })],
    ['a clipboard that refuses', () => Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true })],
  ]) {
    const c = await open(browser, base, { init });
    try {
      await boot(c.page, base);
      await c.page.evaluate(() => window.__muonhunt.store.actions.openLab('block'));
      await c.page.waitForFunction(() => window.__muonhunt.store.screen.value === 'lab', null, { timeout: 5000 });
      await idle(c.page);
      await c.page.getByRole('button', { name: /Make a share link/ }).click();
      await c.page.getByRole('button', { name: /^Copy$/ }).click();
      await c.page.waitForTimeout(400);
      const said = await c.page.evaluate(() => {
        const input = document.querySelector('.share-row input');
        return { text: document.querySelector('.share .note')?.textContent ?? '', selected: !!input && input.selectionStart === 0 && input.selectionEnd === input.value.length && input.value.length > 10 };
      });
      check(/Could not copy by itself/.test(said.text) && said.selected, `lab: with ${what} the page says to copy it by hand, and the link is selected`);
      noProblems(`lab (${what})`, c.problems);
    } finally {
      await c.context.close();
    }
  }
}

/** screens are addresses: forward by clicking, Back and Forward, a reload, a bookmark */
async function routes(browser, base) {
  const a = await open(browser, base);
  const { page } = a;
  const whereIs = () => page.evaluate(() => {
    const s = window.__muonhunt.store;
    return { len: history.length, hash: location.hash, screen: s.screen.value, level: s.level.value?.id ?? null };
  });
  try {
    await boot(page, base);
    const start = await whereIs();
    check(start.screen === 'title' && start.hash === '', 'routes: the title has no hash');
    const level1 = await page.evaluate(() => window.__muonhunt.store.levels[0]);
    await press(page, 'Campaign');
    await screenIs(page, 'campaign');
    const campaign = await whereIs();
    await page.getByRole('button', { name: new RegExp(level1.title) }).first().click();
    await screenIs(page, 'level');
    await idle(page);
    const level = await whereIs();
    check(campaign.hash === '#campaign' && level.hash === `#level=${level1.id}` && level.len === start.len + 2, `routes: #campaign and #level=${level1.id}, one history entry each (${start.len} to ${level.len})`);
    await page.getByRole('button', { name: /Expeditions/ }).first().click();
    await screenIs(page, 'campaign');
    const up = await whereIs();
    check(up.hash === '#campaign' && up.len === level.len, `routes: the Expeditions button goes up a step without adding an entry (${level.len} to ${up.len})`);
    await page.goBack();
    check(await screenIs(page, 'title') && (await whereIs()).hash === '', 'routes: Back from the campaign is the title, with no hash');
    await page.goForward();
    await screenIs(page, 'campaign');
    await page.goForward();
    await screenIs(page, 'level');
    await idle(page);
    check((await whereIs()).level === level1.id, 'routes: Forward twice opens level 1 again');
    await page.goBack();
    const fromLevel = (await screenIs(page, 'campaign')) ? await whereIs() : null;
    await page.goBack();
    check(fromLevel?.hash === '#campaign' && (await screenIs(page, 'title')), 'routes: Back from a level goes to the campaign, and then the title');
    await page.getByRole('button', { name: /Daily hunt/ }).first().click();
    await screenIs(page, 'level');
    const daily = await whereIs();
    await page.goBack();
    const dailyBack = (await screenIs(page, 'campaign')) ? await whereIs() : null;
    check(daily.hash === '#daily' && dailyBack?.hash === '#campaign', `routes: the daily hunt is #daily and Back from it is the campaign (${daily.hash}, then ${dailyBack?.hash})`);

    // a bookmark and a reload: the address is the screen
    await page.goto(address(`${base}#level=${level1.id}`), { waitUntil: 'load' });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__muonhunt?.store, null, { timeout: 30000 });
    await page.evaluate(() => window.__muonhunt.ready);
    const there = await whereIs();
    check(there.screen === 'level' && there.level === level1.id, `routes: a reload at #level=${level1.id} stays on that level`);
    await page.goBack();
    const upThere = (await screenIs(page, 'campaign')) ? await whereIs() : null;
    await page.goBack();
    check(upThere?.hash === '#campaign' && (await screenIs(page, 'title')), 'routes: and from there Back goes to the campaign, then the title');

    // the address typed or pasted into the same page
    await page.evaluate(() => { location.hash = '#campaign'; });
    check(await screenIs(page, 'campaign'), 'routes: a changed hash (#campaign) in the same page opens that screen');
    for (const [what, hash] of [['a made-up lab link', '#lab=garbage'], ['a bare #challenge=', '#challenge=']]) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForTimeout(500);
      const bad = await page.evaluate(() => ({ screen: window.__muonhunt.store.screen.value, toast: [...document.querySelectorAll('.toast, .app-toast')].map((n) => n.textContent.trim()).join(' | ') }));
      check(bad.screen !== 'lab' && /That link could not be opened/.test(bad.toast), `routes: ${what} is turned away with "${bad.toast.slice(0, 38)}" (screen ${bad.screen})`);
    }
    noProblems('routes', a.problems);
  } finally {
    await a.context.close();
  }
}

/** the daily hunt is today on the visitor's own calendar (a time zone and a clock set for the page) */
async function daily(browser, base) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 }, timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
  const page = await context.newPage();
  try {
    // 20:44 on 5 December in Los Angeles is already 6 December in UTC
    await page.clock.setFixedTime(new Date('2026-12-06T04:44:00Z'));
    await boot(page, base);
    const today = await page.evaluate(() => window.__muonhunt.store.today());
    check(today === '2026-12-05', `daily: the date is the visitor's own, 2026-12-05, not the UTC date 2026-12-06 (${today})`);
    await page.getByRole('button', { name: /Daily hunt/ }).first().click();
    await screenIs(page, 'level');
    await page.waitForTimeout(500);
    const hunt = await page.evaluate(() => ({ id: window.__muonhunt.store.level.value.id, h1: document.querySelector('.level-head h1, .phone-title h1')?.textContent ?? '' }));
    check(hunt.id === 'daily-2026-12-05' && /5 Dec/.test(hunt.h1), `daily: the hunt is ${hunt.id} and says "${hunt.h1}"`);
  } finally {
    await context.close();
  }
}

/** the two other pages */
async function pages(browser, base) {
  for (const name of ['validation.html', 'sky.html']) {
    const a = await open(browser, base, { viewport: { width: 1280, height: 900 } });
    try {
      await a.page.goto(base + name, { waitUntil: 'load' });
      await a.page.waitForTimeout(2500);
      const info = await a.page.evaluate(() => ({
        h1: document.querySelector('h1')?.textContent ?? '', text: document.body.innerText.length,
        back: document.querySelector('a[href="./"]')?.href ?? null, canvases: document.querySelectorAll('canvas, svg').length,
        wide: document.documentElement.scrollWidth - window.innerWidth,
      }));
      check(info.h1.length > 0 && info.text > 300 && info.back === base, `pages: ${name} loads ("${info.h1.slice(0, 40)}", ${info.text} characters, ${info.canvases} charts, links back ${info.back === base})`);
      check(info.wide <= 1, `pages: ${name} does not scroll sideways (${info.wide} px over)`);
      await shot(a.page, name.replace('.html', ''));
      noProblems(`pages: ${name}`, a.problems);
    } finally {
      await a.context.close();
    }
  }
}

/** the failure paths, which a visitor on a machine that cannot do WebGL 2 meets */
async function failures(browser, base) {
  // no WebGL 2 at all
  const n = await open(browser, base, {
    viewport: { width: 1280, height: 800 },
    init: () => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/.test(String(type)) ? null : original.call(this, type, ...rest);
      };
    },
  });
  try {
    await n.page.goto(base, { waitUntil: 'load' });
    await n.page.waitForSelector('#nogl', { timeout: 10000 });
    const info = await n.page.evaluate(() => ({
      h1: document.querySelector('#nogl h1')?.textContent, text: document.querySelector('#nogl')?.textContent ?? '',
      links: [...document.querySelectorAll('#nogl a')].map((a) => a.href), failed: window.__muonhunt?.failed ?? null, splash: !!document.getElementById('boot'),
    }));
    check(info.h1 === 'Muon Hunt' && /WebGL 2/.test(info.text) && /hardware acceleration/.test(info.text) && info.links.includes(`${base}sky.html`) && info.links.includes(`${base}validation.html`),
      'no WebGL 2: a plain page says so, what to do, and links the Sky and validation pages');
    check(info.failed === 'no WebGL 2' && !info.splash, 'no WebGL 2: the hook says why and the loading splash is gone');
    await shot(n.page, 'nowebgl');
    noProblems('no WebGL 2', n.problems);
  } finally {
    await n.context.close();
  }

  // WebGL 2 for the probe, refused to the stage
  const s = await open(browser, base, {
    viewport: { width: 1280, height: 800 },
    init: () => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return this.id === 'stage' && /webgl/.test(String(type)) ? null : original.call(this, type, ...rest);
      };
    },
  });
  try {
    await s.page.goto(base, { waitUntil: 'load' });
    await s.page.waitForSelector('#nogl', { timeout: 10000 });
    const info = await s.page.evaluate(() => ({ text: document.querySelector('#nogl')?.textContent ?? '', menu: !!document.querySelector('.menu'), failed: window.__muonhunt?.failed ?? null }));
    check(/3D view needs WebGL 2/.test(info.text) && !info.menu && !!info.failed, 'scene fails: the page says what the scene said, with no menu over a black window');
    const stray = s.problems.filter((p) => !/WebGL|webgl|context/i.test(p));
    check(stray.length === 0, `scene fails: no other error${stray.length ? ` (${stray.slice(0, 2).join(' | ')})` : ''}`);
  } finally {
    await s.context.close();
  }

  // a worker that will not load: the same-thread engine counts
  const w = await open(browser, base);
  try {
    await w.context.route(/\/assets\/worker-[^/]*\.js$/, (route) => route.abort());
    await boot(w.page, base);
    const r = await w.page.evaluate(async () => {
      const st = window.__muonhunt.store;
      st.actions.startLevel(st.levels[0].id);
      await st.idle();
      st.actions.addDetector(st.level.value.pads[0]);
      await st.idle();
      st.actions.expose(2);
      for (let i = 0; i < 400 && st.running.value; i++) await new Promise((res) => setTimeout(res, 50));
      await st.idle();
      return { kind: window.__muonhunt.engine.kind, day: st.exposure.value?.day ?? 0, muons: st.exposure.value?.muons ?? 0, notice: !!document.querySelector('.app-notice') };
    });
    check(r.kind === 'local' && r.day === 2 && r.muons > 0 && !r.notice, `worker blocked: the same-thread engine counts without a word (engine ${r.kind}, day ${r.day}, ${r.muons} muons)`);
    const stray = w.problems.filter((p) => !/worker/i.test(p) && !/ERR_FAILED|NS_ERROR|Load failed|aborted|cancelled/i.test(p));
    check(stray.length === 0, `worker blocked: no other error${stray.length ? ` (${stray.slice(0, 2).join(' | ')})` : ''}`);
  } finally {
    await w.context.close();
  }

  // a browser without module workers: the constructor refuses the type
  const m = await open(browser, base, {
    init: () => {
      const Real = window.Worker;
      window.Worker = function (url, options) {
        if (options && options.type === 'module') throw new TypeError('module workers are not supported');
        return new Real(url, options);
      };
    },
  });
  try {
    await boot(m.page, base);
    const r = await m.page.evaluate(async () => {
      const st = window.__muonhunt.store;
      st.actions.startLevel(st.levels[0].id);
      await st.idle();
      st.actions.addDetector(st.level.value.pads[0]);
      await st.idle();
      st.actions.expose(1);
      for (let i = 0; i < 400 && st.running.value; i++) await new Promise((res) => setTimeout(res, 50));
      await st.idle();
      return { kind: window.__muonhunt.engine.kind, day: st.exposure.value?.day ?? 0 };
    });
    check(r.kind === 'local' && r.day === 1, `no module workers: the same-thread engine counts (engine ${r.kind}, day ${r.day})`);
    noProblems('no module workers', m.problems);
  } finally {
    await m.context.close();
  }

  // a context that is lost and comes back: the picture returns
  const l = await open(browser, base);
  try {
    await boot(l.page, base);
    await l.page.evaluate(async () => {
      const st = window.__muonhunt.store;
      st.actions.startLevel(st.levels[0].id);
      await st.idle();
    });
    await l.page.waitForTimeout(800);
    const lost = await l.page.evaluate(async () => {
      const gl = window.__muonhunt.scene.dev && document.getElementById('stage').getContext('webgl2');
      const ext = gl?.getExtension('WEBGL_lose_context');
      if (!ext) return { ok: false, why: 'no WEBGL_lose_context' };
      ext.loseContext();
      await new Promise((r) => setTimeout(r, 400));
      ext.restoreContext();
      const before = window.__muonhunt.scene.stats().frames;
      await new Promise((r) => setTimeout(r, 2500));
      return { ok: window.__muonhunt.scene.stats().frames > before + 5, frames: window.__muonhunt.scene.stats().frames - before };
    });
    if (lost.why) warn(`context loss: not tried (${lost.why})`);
    else check(lost.ok, `context loss: after a lost and restored context the scene draws again (${lost.frames} frames in 2.5 s)`);
    await shot(l.page, 'restored');
    const stray = l.problems.filter((p) => !/context/i.test(p));
    check(stray.length === 0, `context loss: no other error${stray.length ? ` (${stray.slice(0, 2).join(' | ')})` : ''}`);
  } finally {
    await l.context.close();
  }
}

/** a phone-sized window by touch */
async function phone(browser, base) {
  const a = await open(browser, base, { viewport: { width: 390, height: 844 }, touch: true, scale: 2 });
  const { page } = a;
  try {
    // a browser held at a fixed quality for the sake of its screenshots gets the phone's own (low) build here
    await boot(page, base, 60000, 'low');
    const quality = await page.evaluate(() => window.__muonhunt.quality);
    note(`phone window: quality "${quality}", coarse pointer ${await page.evaluate(() => matchMedia('(pointer: coarse)').matches)}`);
    await page.waitForTimeout(1200);
    const sideways = () => page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
    let o = await sideways();
    check(o.scroll <= o.inner, `phone: the title does not overflow sideways (page ${o.scroll} of ${o.inner} px)`);
    await shot(page, 'phone-title');
    const tap = (loc) => loc.tap().catch(() => loc.click());
    await tap(page.getByRole('button', { name: /Campaign/ }));
    await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'campaign');
    const level1 = await page.evaluate(() => window.__muonhunt.store.levels[0]);
    await tap(page.getByRole('button', { name: new RegExp(level1.title) }).first());
    await page.waitForFunction((id) => window.__muonhunt.store.level.value?.id === id, level1.id);
    await idle(page);
    const pad = await page.evaluate(() => {
      const st = window.__muonhunt.store;
      const id = st.level.value.pads[0] ?? st.site.value.pads[0].id;
      return st.site.value.pads.find((p) => p.id === id);
    });
    const at = await steady(page, pad.position);
    await page.touchscreen.tap(at.x, at.y);
    const placed = await page.waitForFunction(() => window.__muonhunt.store.placements.value.length === 1, null, { timeout: 4000 }).then(() => true, () => false);
    check(placed, 'phone: a tap on the pad ring in the 3D view places a telescope');
    if (!placed) await page.evaluate((id) => window.__muonhunt.store.actions.addDetector(id), pad.id);
    await tap(page.getByRole('button', { name: '1 week' }));
    await settled(page);
    const s = await state(page);
    check(s.day === 7 && s.muons > 100000, `phone: the 1 week button counts by touch (day ${s.day}, ${s.muons} muons)`);
    await page.waitForTimeout(500);
    o = await sideways();
    check(o.scroll <= o.inner, `phone: the picture tab does not overflow sideways (page ${o.scroll} of ${o.inner} px)`);
    await shot(page, 'phone');
    noProblems('phone', a.problems);
  } finally {
    await a.context.close();
  }
}

// ---------------------------------------------------------------------------------------------------

const ENGINES = {
  chromium: () => launchGpu(),
  firefox: () => firefox.launch({ headless: true }),
  webkit: () => webkit.launch({ headless: true }),
};

const server = await startServer(PORT, DIST);
const base = server.url;
console.log(`serving ${DIST} at ${base}`);
const opened = [];
try {
  for (const name of ONLY) {
    current = { name, checks: [], warns: [], messages: [], gl: null, renderer: null, version: null };
    results.push(current);
    let browser = null;
    try {
      browser = await ENGINES[name]();
      opened.push(browser);
      current.version = browser.version();
      console.log(`--- ${name} ${current.version}`);
      await step('startup', () => startup(browser, base));
      if (current.gl && !current.gl.webgl2) {
        note('no WebGL 2 here: only what does not need it is run');
        await step('failures', () => failures(browser, base));
        await step('pages', () => pages(browser, base));
      } else {
        await step('play', () => play(browser, base));
        await step('camera', () => camera(browser, base));
        await step('sound', () => sound(browser, base));
        await step('tour', () => tour(browser, base));
        await step('lab', () => lab(browser, base));
        await step('routes', () => routes(browser, base));
        await step('daily', () => daily(browser, base));
        await step('pages', () => pages(browser, base));
        await step('failures', () => failures(browser, base));
        await step('phone', () => phone(browser, base));
      }
    } catch (error) {
      check(false, `could not run ${name}: ${ascii(error?.message ?? error).slice(0, 240)}`);
    } finally {
      await browser?.close().catch(() => {});
    }
  }
  current = { name: 'all', checks: [], warns: [] };
  check(server.outside.length === 0, `the server saw no request outside the folder in the whole run (${server.outside.slice(0, 4).join(', ') || 'none'})`);
} finally {
  for (const b of opened) await b.close().catch(() => {});
  await server.close().catch(() => {});
}

console.log('\nbrowser     version        passed  failed  warned  renderer');
for (const r of results.filter((x) => x.version !== undefined && x.name !== 'all')) {
  const pass = r.checks.filter((c) => c.ok).length;
  const fail = r.checks.length - pass;
  console.log(`${r.name.padEnd(11)} ${String(r.version ?? '-').padEnd(14)} ${String(pass).padStart(6)}  ${String(fail).padStart(6)}  ${String(r.warns.length).padStart(6)}  ${ascii(r.renderer ?? '-').slice(0, 70)}`);
  for (const c of r.checks.filter((x) => !x.ok)) console.log(`   FAIL ${ascii(c.msg).slice(0, 200)}`);
}
console.log(anyFailed ? 'xbrowser: FAIL' : 'xbrowser: PASS');
process.exit(anyFailed ? 1 : 0);

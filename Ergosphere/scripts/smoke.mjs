// PURPOSE: Smoke-test the production build of Ergosphere the way a visitor meets it
//          (architecture.md section 10): served from a subfolder (/ergosphere/), in GPU
//          Chromium at a desktop and a phone size, then once on the software renderer as a
//          stand-in for a device without a usable GPU. This file opens the pages, checks that
//          each boots and stays clean (no page error, no request outside the folder, nothing
//          switched off), and runs the checks it finds in scripts/smoke/checks/, one file per
//          subject: the GPU self-tests, the shadow's size in the picture, the disk's bright
//          side, the dynamics, the editor, a share link, the controls, the frame time, touch,
//          and the build-out features (merger, ship, throw, fluid, tour, missions), each skipped while its
//          feature is absent. A feature adds its checks by adding a file there; see "Adding a check".
// USAGE:   npm run build && node scripts/smoke.mjs
//          node scripts/smoke.mjs --list                 the checks, in the order they run
//          node scripts/smoke.mjs --only shadow,disk     only these checks, in the windows they need
//          node scripts/smoke.mjs --port 5291            another port (default 5262, or ERGOSPHERE_SMOKE_PORT)
//          ERGOSPHERE_DIST=some/folder node scripts/smoke.mjs      a build that is not in dist/
// OUTPUT:  one ASCII line per check ("ok  ", "FAIL" or "skip"), indented lines with what was
//          measured, and "smoke: PASS" or "smoke: FAIL"; exit 0 / 1. A picture that failed a
//          measurement is written to shots/smoke/ (not tracked).
// VERSION HISTORY:
//   0.1  2026-12-04  Scaffold: boot checks only.
//   1.0  2026-12-04  The checks of architecture.md section 10, one file each in scripts/smoke/checks/;
//                    the build is copied to a temporary folder and served from there.
//   1.1  2026-12-05  Plan T17 Rev 2: 94-tour and 95-missions added; 93-fluid needs the real ids
//                    and plays a disruption; 80-frametime counts the app's own frames; 60-share
//                    compares the whole scene; 85-touch flies with the stick and fires a pad.
//
// Adding a check: put a file in scripts/smoke/checks/ whose name starts with two digits (they
// run in name order) and which exports
//   export const check = {
//     id: 'merger',                       // for --only and for the output
//     where: ['desktop'],                 // any of 'desktop', 'phone', 'software'
//     needs: ['merger'],                  // feature ids (the page's 'features' probe); the check
//                                         // is skipped, and says so, while one is absent
//     async run(t) { ... },               // t is described at `context` below
//   };
// A check loads the scene it needs itself and may leave the page in any state: the next one does
// the same. It reports with t.check(ok, text) and t.note(text); a throw is a FAIL of the check.
//
// The one thing to know before changing anything: the repository's gate runs this before every
// push, so a check must give the same answer every time on the development machine. Measure
// what the physics fixes (a size, a ratio, a conserved number) and print it; assert a wall-clock
// time only with a wide margin.
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from './serve.mjs';
import { GPU_ARGS, SIZES, SOFTWARE_ARGS, arrive, ascii, hookOf, launch, openPage, overflowsSideways, watch, within } from './smoke/harness.mjs';
import { brightness, captureFrame, encodePng } from './smoke/image.mjs';

/** A check may take this long before it is failed, milliseconds. */
const CHECK_TIMEOUT_MS = 120_000;
/** The software renderer compiles and draws on the CPU: it gets longer to boot. */
const SOFTWARE_BOOT_MS = 120_000;

const argv = process.argv.slice(2);
const flag = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] ?? '' : null; };
const only = flag('--only')?.split(',').filter(Boolean) ?? null;
const port = Number(flag('--port') ?? process.env.ERGOSPHERE_SMOKE_PORT ?? 5262);

const root = join(import.meta.dirname, '..');
const checksDir = join(import.meta.dirname, 'smoke', 'checks');
const checks = [];
for (const file of readdirSync(checksDir).filter((f) => /^\d\d-.*\.mjs$/.test(f)).sort()) {
  const mod = await import(pathToFileURL(join(checksDir, file)).href);
  const c = mod.check;
  if (!c || typeof c.id !== 'string' || !Array.isArray(c.where) || typeof c.run !== 'function') {
    console.log(`FAIL scripts/smoke/checks/${file} does not export a check with id, where and run`);
    console.log('smoke: FAIL');
    process.exit(1);
  }
  checks.push({ ...c, file });
}

if (argv.includes('--list')) {
  for (const c of checks) console.log(`${c.id.padEnd(12)} ${c.where.join(', ').padEnd(16)} ${(c.needs ?? []).length ? `needs ${c.needs.join(', ')}` : ''}  (${c.file})`);
  process.exit(0);
}
if (only) {
  const unknown = only.filter((id) => !checks.some((c) => c.id === id));
  if (unknown.length) { console.log(`FAIL --only names no check: ${unknown.join(', ')}`); console.log('smoke: FAIL'); process.exit(1); }
}

let failed = 0;
let passed = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${ascii(msg)}`); if (ok) passed++; else failed++; return Boolean(ok); };
const note = (msg) => console.log(`     ${ascii(msg)}`);
const skip = (msg) => console.log(`skip ${ascii(msg)}`);
const describe = (e) => ascii(e instanceof Error ? e.message : String(e)).split('\n')[0].slice(0, 400);

/** Write a frame where a person can look at it afterwards; returns the path, relative to Ergosphere/. */
function saveFrame(name, frame) {
  mkdirSync(join(root, 'shots', 'smoke'), { recursive: true });
  const rel = `shots/smoke/${name}.png`;
  writeFileSync(join(root, rel), encodePng(frame.width, frame.height, frame.data));
  return rel;
}

/** What a check's `run` receives. */
function context(where, base, browser, opened) {
  const { ctx, page, errors, outside } = opened;
  return {
    where,
    base,
    browser,
    ctx,
    page,
    /** The page's errors and outside requests so far (live lists). */
    errors,
    outside,
    /** window.ergosphere, shortened: probe, state, load, scene, selfTest, settle, frames, features, hasProbe. */
    hook: hookOf(page),
    check: (ok, msg) => check(ok, `${where}: ${msg}`),
    note,
    /** Keep a picture for whoever reads a failure; returns where it was written. */
    save: (name, frame) => saveFrame(`${where}-${name}`, frame),
    /** Keep a screenshot of the whole window (interface included); returns where it was written. */
    async screenshot(name) {
      mkdirSync(join(root, 'shots', 'smoke'), { recursive: true });
      const rel = `shots/smoke/${where}-${name}.png`;
      await page.screenshot({ path: join(root, rel) });
      return rel;
    },
    /** Another page of the same visitor (same storage and clipboard), watched the same way. Close its `page` when done. */
    async openOther(query) {
      const other = await ctx.newPage();
      const seen = watch(other, base);
      const bootMs = await arrive(other, query.startsWith('http') ? query : base + query);
      return { page: other, hook: hookOf(other), errors: seen.errors, outside: seen.outside, bootMs };
    },
  };
}

/** Run the checks meant for `where` on an open page, one after another. */
async function runChecks(where, base, browser, opened) {
  const t = context(where, base, browser, opened);
  let features = [];
  try { features = await t.hook.features(); } catch { /* A page that failed to boot has no probes; every check that needs a feature is then skipped. */ }
  for (const c of checks) {
    if (!c.where.includes(where) || (only && !only.includes(c.id))) continue;
    const missing = (c.needs ?? []).filter((f) => !features.includes(f));
    if (missing.length) { skip(`${where}: ${c.id} (the page has no ${missing.join(', ')})`); continue; }
    const t0 = Date.now();
    try {
      await within(c.run(t), CHECK_TIMEOUT_MS, `the check "${c.id}"`);
    } catch (e) {
      check(false, `${where}: ${c.id} stopped: ${describe(e)}`);
    }
    note(`${c.id}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
}

/** The last look at a page: it stayed inside its folder, raised nothing and switched nothing off. */
async function closing(where, opened) {
  const { page, errors, outside } = opened;
  check(outside.length === 0, `${where}: no request leaves the folder${outside.length ? ` (${outside[0]})` : ''}`);
  check(errors.length === 0, `${where}: no page error${errors.length ? ` (${errors.length}: ${errors.slice(0, 3).join(' | ')})` : ''}`);
  try {
    const state = await hookOf(page).state();
    check(state.disabled.length === 0, `${where}: no layer or system was switched off${state.disabled.length ? ` (${state.disabled.join(', ')})` : ''}`);
    check(!(await overflowsSideways(page)), `${where}: nothing overflows the window sideways`);
    const banner = await page.evaluate(() => document.querySelector('[role="alert"]')?.textContent?.trim().slice(0, 200) ?? '');
    check(banner === '', `${where}: no error message is showing${banner ? ` ("${banner}")` : ''}`);
  } catch (e) {
    check(false, `${where}: the page stopped answering: ${describe(e)}`);
  }
}

/** A window on the GPU: boot, the checks, the closing look. */
async function gpuWindow(browser, base, where, query = '') {
  console.log(`-- ${where} (${SIZES[where].viewport.width} by ${SIZES[where].viewport.height}), GPU`);
  let opened;
  try {
    opened = await openPage(browser, base, SIZES[where], query);
  } catch (e) {
    check(false, `${where}: boots under /ergosphere/ (${describe(e)})`);
    return;
  }
  try {
    const hook = hookOf(opened.page);
    const status = await hook.status();
    const state = await hook.state();
    if (!check(status.ready && !status.error && state.stage === 'running', `${where}: boots under /ergosphere/ (${status.error ?? `ready in ${opened.bootMs} ms`})`)) return;
    check(state.webgl2 === true, `${where}: WebGL2 context available`);
    check(state.scenario !== null && state.bodies >= 1, `${where}: a first scene is open (${state.scenario}, ${state.bodies} ${state.bodies === 1 ? 'body' : 'bodies'})`);
    if (where === 'phone') check(state.tier === 'phone', `${where}: runs at the phone tier (${state.tier})`);
    else check(['desktop', 'ultra', 'laptop'].includes(state.tier), `${where}: runs at a tier for a large screen (${state.tier})`);
    const first = await captureFrame(opened.page, 320, 200);
    const light = brightness(first);
    check(first.badTexels === 0 && light.max > 40 && light.black < 0.999, `${where}: the first picture is not black (brightest ${light.max} of 255, ${(100 * (1 - light.black)).toFixed(1)} percent lit, ${first.badTexels} bad texels)`);
    await runChecks(where, base, browser, opened);
    await closing(where, opened);
  } catch (e) {
    check(false, `${where}: stopped: ${describe(e)}`);
  } finally {
    await opened.ctx.close();
  }
}

/** The software renderer: the page must come up drawing, or say plainly why it cannot. It must not hang or throw. */
async function softwareWindow(base) {
  console.log('-- software renderer (1440 by 900)');
  const browser = await launch(SOFTWARE_ARGS);
  try {
    let opened;
    try {
      opened = await openPage(browser, base, SIZES.desktop, '', SOFTWARE_BOOT_MS);
    } catch (e) {
      check(false, `software: the page answers without a GPU (${describe(e)})`);
      return;
    }
    const hook = hookOf(opened.page);
    const status = await hook.status();
    const state = await hook.state();
    if (status.ready) {
      check(state.stage === 'running', `software: boots without a GPU (ready in ${opened.bootMs} ms, tier ${state.tier})`);
      const first = await within(captureFrame(opened.page, 160, 100), 60_000, 'a picture on the software renderer');
      const light = brightness(first);
      check(first.badTexels === 0 && light.max > 40, `software: it draws (brightest ${light.max} of 255, ${first.badTexels} bad texels)`);
      await runChecks('software', base, browser, opened);
    } else {
      // Not able to run here is an acceptable answer, as long as the visitor is told in words.
      const told = await opened.page.evaluate(() => document.body.innerText.trim().length);
      check(typeof status.error === 'string' && status.error.length > 20 && told > 20, `software: cannot run, and says why ("${String(status.error).slice(0, 120)}")`);
    }
    const thrown = opened.errors.filter((e) => e.startsWith('pageerror'));
    check(thrown.length === 0, `software: nothing was thrown${thrown.length ? ` (${thrown[0]})` : ''}`);
    check(opened.outside.length === 0, `software: no request leaves the folder${opened.outside.length ? ` (${opened.outside[0]})` : ''}`);
  } catch (e) {
    check(false, `software: stopped: ${describe(e)}`);
  } finally {
    await browser.close();
  }
}

// With --only, a window is opened only if one of the named checks runs in it.
const wanted = (where) => !only || checks.some((c) => only.includes(c.id) && c.where.includes(where));

const started = Date.now();
let server;
// Serve a copy of the build taken now: in a tree shared with other agents a rebuild during the
// run would otherwise swap the hashed files under a page that has already loaded (seen once:
// a lazily loaded chunk answered 404).
const built = process.env.ERGOSPHERE_DIST ?? 'dist';
const snapshot = mkdtempSync(join(tmpdir(), 'ergosphere-smoke-'));
try {
  cpSync(isAbsolute(built) ? built : join(root, built), snapshot, { recursive: true });
  server = await startServer(port, snapshot);
} catch (e) {
  rmSync(snapshot, { recursive: true, force: true });
  console.log(`FAIL the test server could not start on port ${port} with ${built}/: ${describe(e)}`);
  console.log('smoke: FAIL');
  process.exit(1);
}
try {
  const browser = await launch(GPU_ARGS);
  try {
    if (wanted('desktop')) await gpuWindow(browser, server.base, 'desktop');
    if (wanted('phone')) await gpuWindow(browser, server.base, 'phone');
  } finally {
    await browser.close();
  }
  if (wanted('software')) await softwareWindow(server.base);
} catch (e) {
  check(false, `the smoke test itself stopped: ${describe(e)}`);
} finally {
  await server.close();
  rmSync(snapshot, { recursive: true, force: true });
}

console.log(`smoke: ${passed} passed, ${failed} failed, ${((Date.now() - started) / 1000).toFixed(1)} s`);
console.log(`smoke: ${failed ? 'FAIL' : 'PASS'}`);
process.exit(failed ? 1 : 0);

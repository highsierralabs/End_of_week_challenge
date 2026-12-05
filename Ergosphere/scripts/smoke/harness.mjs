// PURPOSE: What the smoke test, its checks and the capture scripts share: how Chromium is
//          started, how a page of the built site is opened and watched, and short ways to call
//          window.ergosphere (the hook of src/contracts/hook.ts; its probe names are listed at
//          the top of src/app/hook.ts).
// USAGE:   import { GPU_ARGS, launch, openPage, hookOf } from './smoke/harness.mjs';
// OUTPUT:  none of its own.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//   1.1  2026-12-04  until, sleep, openFromCatalog, setRunning, nudgeWarp.
//
// The one thing to know before changing anything: everything here reaches the page the way a
// visitor's browser does, through the built files under /ergosphere/. Nothing imports from
// src/, so a check cannot pass because the test and the app share a mistake.
import { chromium } from 'playwright';

/** Chromium on the machine's GPU through ANGLE's Direct3D 11 back end (AGENTS.md, Gotchas). */
export const GPU_ARGS = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
/** Chromium drawing on the CPU: the stand-in for a device without a usable GPU. */
export const SOFTWARE_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

/** The two windows of architecture.md section 10. */
export const SIZES = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true },
};

/** How long a page may take to say it is ready, milliseconds. The boot was 6.6 s cold on the development machine. */
export const BOOT_TIMEOUT_MS = 60_000;
/** How long a click or a wait for an element may take, milliseconds. */
export const ACTION_TIMEOUT_MS = 10_000;

export const ascii = (s) => String(s).replace(/[^\x20-\x7e]/g, '?');

export function launch(args = GPU_ARGS) {
  return chromium.launch({ headless: true, channel: 'chromium', args });
}

/** Reject after `ms` with a sentence that names what was being waited for. */
export function within(promise, ms, what) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} did not finish within ${Math.round(ms / 1000)} s`)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** Watch a page: every page error, failed request and answer of 400 or more, and every request that leaves `base`. */
export function watch(page, base) {
  const errors = [];
  const outside = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text().slice(0, 300)}`); });
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  return { errors, outside };
}

/** Go to a URL of the site and wait until the hook says ready or error. Returns the milliseconds it took. */
export async function arrive(page, url, timeout = BOOT_TIMEOUT_MS) {
  const t0 = Date.now();
  const answer = await page.goto(url, { waitUntil: 'commit' });
  // A missing build answers 404 at once; say so instead of waiting a minute for a hook that cannot come.
  if (answer && !answer.ok()) throw new Error(`${url} answered ${answer.status()} (is there a build in the folder served?)`);
  await page.waitForFunction(() => window.ergosphere && (window.ergosphere.ready || window.ergosphere.error), null, { timeout });
  return Date.now() - t0;
}

/**
 * A new browser context with one page on the site. `options` are Playwright's context options
 * (one of SIZES, say); `query` is appended to the address ("?tier=phone", "#s=...").
 */
export async function openPage(browser, base, options = SIZES.desktop, query = '', timeout = BOOT_TIMEOUT_MS) {
  const ctx = await browser.newContext(options);
  // A control that is not there should fail its check in seconds, not after Playwright's 30.
  ctx.setDefaultTimeout(ACTION_TIMEOUT_MS);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
  const page = await ctx.newPage();
  const { errors, outside } = watch(page, base);
  const bootMs = await arrive(page, base + query, timeout);
  return { ctx, page, errors, outside, bootMs };
}

/** Short ways to call the hook of one page. Every one returns plain data. */
export function hookOf(page) {
  const probe = (name, args) => page.evaluate(([n, a]) => window.ergosphere.probe(n, a), [name, args]);
  return {
    probe,
    status: () => page.evaluate(() => ({ ready: window.ergosphere.ready, error: window.ergosphere.error })),
    state: () => page.evaluate(() => window.ergosphere.state()),
    /** Open a scenario by id and wait for its first frame. */
    load: (id) => page.evaluate((x) => window.ergosphere.load(x), id),
    /** The live world as a scene (sim units: G = c = 1, solar masses). */
    scene: () => page.evaluate(() => window.ergosphere.exportScene()),
    selfTest: () => page.evaluate(() => window.ergosphere.selfTest()),
    /** Wait until undo and redo are done and a frame has been drawn after every command sent. */
    settle: () => probe('settle'),
    frames: (count) => probe('frames', count),
    /** Feature ids the page has: systems, panels, tools, layers and camera rigs. */
    features: () => probe('features'),
    /** True when the page answers this probe name at all. */
    async hasProbe(name, args) {
      try {
        await probe(name, args);
        return true;
      } catch (e) {
        if (/There is no probe/.test(String(e))) return false;
        throw e;
      }
    },
  };
}

/**
 * Controls on the page that a screen reader could not name: every visible button, link, field
 * and ARIA widget whose label, labelling element and text are all empty. Returns a short piece
 * of each one's markup.
 */
export function unnamedControls(page) {
  return page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('button, a[href], input, select, textarea, [role="slider"], [role="switch"], [role="tab"], [role="radio"], [role="spinbutton"], [role="option"], canvas')) {
      if (el.closest('[hidden], [inert]') || el.getClientRects().length === 0) continue;
      const labelled = el.getAttribute('aria-labelledby');
      const name = (el.getAttribute('aria-label')
        || (labelled && labelled.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' '))
        || (el.labels && el.labels[0]?.textContent)
        || el.textContent
        || el.getAttribute('title')
        || '').trim();
      if (!name) out.push(el.outerHTML.slice(0, 120));
    }
    return out;
  });
}

/** True when the page is wider than its window, so that it scrolls sideways. */
export function overflowsSideways(page) {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
}

/** Fingers on a touch page, through the browser's own input pipeline. `points` is a list of [x, y] in CSS pixels. */
export async function fingers(ctx, page) {
  const cdp = await ctx.newCDPSession(page);
  const send = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  return {
    down: (points) => send('touchStart', points),
    move: (points) => send('touchMove', points),
    up: () => send('touchEnd', []),
  };
}

/**
 * Open a panel by the button the shell gives it ("Catalog", "Editor", "Physics notes"): the rail
 * on a wide window, the tab bar on a phone. Does nothing when it is already open.
 */
export async function showPanel(page, title, press = (l) => l.click()) {
  const show = page.getByRole('button', { name: `Show ${title}`, exact: true });
  if (await show.count()) await press(show.first());
  await page.getByRole('button', { name: `Close ${title}`, exact: true }).first().waitFor({ state: 'visible', timeout: 5000 });
}

/** Close a panel by its own close button. Does nothing when it is not open. */
export async function closePanel(page, title, press = (l) => l.click()) {
  const close = page.getByRole('button', { name: `Close ${title}`, exact: true });
  if (await close.count()) await press(close.first());
}

/**
 * Clear the picture for a gesture on it: close every open panel (each has a "Close <title>"
 * button, the bottom ones such as Waves included) and say "No thanks" to an offered tour.
 */
export async function clearPicture(page) {
  const later = page.getByRole('button', { name: 'No thanks', exact: true });
  if (await later.count()) await later.first().click();
  for (let round = 0; round < 6; round++) {
    const close = page.getByRole('button', { name: /^Close / });
    if (!(await close.count())) break;
    await close.first().click();
  }
}

/**
 * Open a body in the editor's inspector by clicking its row in the list of bodies. `name` is
 * the body's name as the list shows it. Returns the locator of the editor panel.
 */
export async function inspectBody(page, name, press = (l) => l.click()) {
  await showPanel(page, 'Editor', press);
  const back = page.getByRole('button', { name: 'Back to the list of bodies' });
  if (await back.count()) await press(back.first());
  const tab = page.getByRole('tab', { name: 'Bodies', exact: true });
  if (await tab.count() && (await tab.first().getAttribute('aria-selected')) !== 'true') await press(tab.first());
  // A row's accessible name is "<name>, <kind>, <mass>".
  const row = page.getByRole('list', { name: 'Bodies in the scene' }).getByRole('button').filter({ hasText: name }).first();
  await press(row);
  await page.getByRole('button', { name: `Delete ${name}`, exact: true }).waitFor({ state: 'visible', timeout: 5000 });
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Poll `read` (async) until `done(value)` holds; returns the last value. Rejects after `ms` with `what` named. */
export async function until(read, done, ms, what, every = 100) {
  const t0 = Date.now();
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() - t0 > ms) throw new Error(`${what} did not happen within ${Math.round(ms / 1000)} s (last: ${JSON.stringify(value)?.slice(0, 160)})`);
    await sleep(every);
  }
}

/**
 * Open a scenario the way a visitor does: the catalog's "Open <title>" button. Waits until the
 * page says that scenario is open and a frame has been drawn from it; returns its id.
 */
export async function openFromCatalog(page, title, press = (l) => l.click()) {
  await showPanel(page, 'Catalog', press);
  const before = await page.evaluate(() => window.ergosphere.state().scenario);
  const button = page.getByRole('button', { name: `Open ${title}`, exact: true }).first();
  await button.scrollIntoViewIfNeeded();
  await press(button);
  // Opening the scene that is already open changes no id; otherwise wait for the id to move.
  const id = await until(() => page.evaluate(() => window.ergosphere.state().scenario), (s) => s !== null && s !== before, 15_000, `opening "${title}"`).catch(() => before);
  await page.evaluate(() => window.ergosphere.probe('settle'));
  return id;
}

/** The time bar's play and pause button: make the simulation run (true) or stop (false). */
export async function setRunning(page, running) {
  const paused = await page.evaluate(() => window.ergosphere.probe('time').then((t) => t.paused));
  if (paused === !running) return;
  await page.getByRole('button', { name: running ? 'Play' : 'Pause', exact: true }).first().click();
  await until(() => page.evaluate(() => window.ergosphere.probe('time').then((t) => t.paused)), (p) => p === !running, 5000, running ? 'play' : 'pause');
}

/** Press the time bar's "Speed time up" (n > 0) or "Slow time down" (n < 0) |n| times; returns the warp asked for. */
export async function nudgeWarp(page, n) {
  const name = n > 0 ? 'Speed time up' : 'Slow time down';
  for (let i = 0; i < Math.abs(n); i++) await page.getByRole('button', { name, exact: true }).first().click();
  return page.evaluate(() => window.ergosphere.probe('time').then((t) => t.warp));
}

/** Type a value into a field of the editor and commit it with Enter, then wait for the world to answer. */
export async function typeInto(page, field, text) {
  await field.click();
  await field.fill(text);
  await field.press('Enter');
  await page.evaluate(() => window.ergosphere.probe('settle'));
}

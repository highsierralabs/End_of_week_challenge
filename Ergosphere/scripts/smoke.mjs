// PURPOSE: Smoke-test the production build of Ergosphere the way a visitor meets it: served from
//          a subfolder (/ergosphere/), in GPU Chromium, at a desktop and a phone size.
//          THIS IS THE SCAFFOLD'S VERSION. It checks only what exists today: the page boots
//          inside the subfolder, sets window.ergosphere.ready, has a WebGL2 context, asks for
//          nothing outside its own folder and raises no page error. Plan T17 replaces the body
//          with the checks listed in architecture.md section 10, keeping the output format.
// USAGE:   npm run build && node scripts/smoke.mjs
// OUTPUT:  one ASCII line per check and "smoke: PASS" or "smoke: FAIL"; exit 0 / 1.
// VERSION HISTORY:
//   0.1  2026-12-04  Scaffold: boot checks only.
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

const { base, close } = await startServer(5262);
let failed = false;
const ascii = (s) => String(s).replace(/[^\x20-\x7e]/g, '?');
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${ascii(msg)}`); if (!ok) failed = true; return ok; };

const GPU = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];

async function open(browser, opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errors = [];
  const outside = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.ergosphere && (window.ergosphere.ready || window.ergosphere.error), null, { timeout: 30000 });
  return { ctx, page, errors, outside };
}

const browser = await chromium.launch({ headless: true, channel: 'chromium', args: GPU });
try {
  for (const [name, opts] of [
    ['desktop', { viewport: { width: 1440, height: 900 } }],
    ['phone', { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true }],
  ]) {
    const { ctx, page, errors, outside } = await open(browser, opts);
    const hook = await page.evaluate(() => ({ ready: window.ergosphere.ready, error: window.ergosphere.error, state: window.ergosphere.state() }));
    check(hook.ready && !hook.error, `${name}: boots under /ergosphere/ (${hook.error ?? 'ready'})`);
    check(hook.state.webgl2 === true, `${name}: WebGL2 context available`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    check(!overflow, `${name}: nothing overflows the viewport sideways`);
    check(outside.length === 0, `${name}: no request leaves the folder${outside.length ? ` (${outside[0]})` : ''}`);
    check(errors.length === 0, `${name}: no page error${errors.length ? ` (${errors[0]})` : ''}`);
    await ctx.close();
  }
} finally {
  await browser.close();
  await close();
}

console.log(`smoke: ${failed ? 'FAIL' : 'PASS'}`);
process.exit(failed ? 1 : 0);

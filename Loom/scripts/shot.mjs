// PURPOSE: Screenshot a Loom page in GPU Chromium, optionally after running a script in it.
// USAGE:   node scripts/shot.mjs --url "http://127.0.0.1:5210/" --out shots/x.png [--w 1440 --h 900] [--eval "js"] [--wait 1500]
// OUTPUT:  the PNG, and any console errors printed as lines starting "console:".
// VERSION HISTORY:
//   1.0  2026-11-28  Initial release.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const url = arg('url', 'http://127.0.0.1:5210/');
const out = arg('out', 'shots/shot.png');
const w = Number(arg('w', 1440)), h = Number(arg('h', 900));
const js = arg('eval', '');
const wait = Number(arg('wait', 1500));
const mobile = process.argv.includes('--mobile');
await mkdir(dirname(out), { recursive: true });
const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 3 : 1, isMobile: mobile, hasTouch: mobile });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`console: ${m.type()} ${m.text()}`); });
page.on('pageerror', (e) => console.log(`console: pageerror ${e.message}`));
await page.goto(url);
await page.waitForFunction(() => window.loom?.ready || window.loomValidation?.done, null, { timeout: 60000 }).catch(() => console.log('console: not ready'));
if (js) { const r = await page.evaluate(js); if (r !== undefined) console.log('eval:', typeof r === 'string' ? r : JSON.stringify(r)); }
await page.waitForTimeout(wait);
await page.screenshot({ path: out });
await browser.close();
console.log(`wrote ${out}`);

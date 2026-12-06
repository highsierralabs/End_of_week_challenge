// PURPOSE: Take named screenshots of the states of the production build, in GPU Chromium, for the
//          README and for looking at: the title, the campaign list, level 1 at its start, with a
//          telescope placed, mid-count, with the Excess picture read, with the 3D picture built,
//          with the marker down, the result, the lab, and the phone layout.
// USAGE:   npm run build && node scripts/shot.mjs [state ...] [--out shots] [--w 1920] [--h 1080]
//          States: title campaign level-start placed counting picture picture3d claim result lab
//                  phone-title phone-level phone      (none named: all of them)
//          The desktop states run as one visit, so naming "result" plays the whole level.
// OUTPUT:  <out>/<state>.png, one "shot: <path>" line each; exit 0 (1 on an error).
// VERSION HISTORY:
//   1.0  2026-12-05  Initial release.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from './serve.mjs';
import { boot, countUntilSignal, idle, launchGpu, openApp, press, project, roomOfLevel, settled } from './drive.mjs';

const DESKTOP = ['title', 'campaign', 'level-start', 'placed', 'counting', 'picture', 'picture3d', 'claim', 'result'];
const LAB = ['lab'];
const PHONE = ['phone-title', 'phone-level', 'phone'];
const ALL = [...DESKTOP, ...LAB, ...PHONE];

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const valued = new Set(['--out', '--w', '--h']);
const names = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
for (const n of names) {
  if (!ALL.includes(n)) {
    console.log(`shot: unknown state "${n}"; the states are ${ALL.join(', ')}`);
    process.exit(1);
  }
}
const wanted = names.length ? names : ALL;
const out = option('out', 'shots');
const width = Number(option('w', 1920));
const height = Number(option('h', 1080));
mkdirSync(out, { recursive: true });

const needs = (list) => list.some((n) => wanted.includes(n));
const lastIndex = (list) => Math.max(...wanted.map((n) => list.indexOf(n)));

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

const snap = async (page, name) => {
  if (!wanted.includes(name)) return;
  const path = join(out, `${name}.png`);
  await page.screenshot({ path });
  console.log(`shot: ${path}`);
};

async function desktop(base, browser) {
  const stop = lastIndex(DESKTOP);
  const at = (name) => DESKTOP.indexOf(name) <= stop;
  const { context, page, problems } = await openApp(browser, base, { viewport: { width, height } });
  try {
    await boot(page, base);
    await page.waitForTimeout(3200);
    await snap(page, 'title');
    if (!at('campaign')) return problems;
    await press(page, 'Campaign');
    await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'campaign');
    await page.waitForTimeout(2400);
    await snap(page, 'campaign');
    if (!at('level-start')) return problems;
    const level1 = await page.evaluate(() => window.__muonhunt.store.levels[0]);
    await page.getByRole('button', { name: new RegExp(level1.title) }).first().click();
    await page.waitForFunction((id) => window.__muonhunt.store.level.value?.id === id, level1.id);
    const pad = await page.evaluate(() => {
      const st = window.__muonhunt.store;
      return st.site.value.pads.find((p) => p.id === (st.level.value.pads[0] ?? st.site.value.pads[0].id));
    });
    const spot = await steady(page, pad.position);
    await page.waitForTimeout(500);
    await snap(page, 'level-start');
    if (!at('placed')) return problems;
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.click(spot.x, spot.y);
    await page.waitForFunction(() => window.__muonhunt.store.placements.value.length === 1, null, { timeout: 4000 });
    await page.mouse.move(spot.x + 300, spot.y - 200);
    await idle(page);
    await page.waitForTimeout(900);
    await snap(page, 'placed');
    if (!at('counting')) return problems;
    await press(page, '1 week');
    await page.waitForTimeout(1150);
    await snap(page, 'counting');
    await settled(page);
    await countUntilSignal(page);
    await page.waitForTimeout(900);
    await snap(page, 'picture');
    if (!at('picture3d')) return problems;
    await press(page, 'Build 3D picture');
    await page.waitForFunction(() => !!window.__muonhunt.store.recon.value, null, { timeout: 20000 });
    await page.waitForTimeout(1500);
    await snap(page, 'picture3d');
    if (!at('claim')) return problems;
    const room = await roomOfLevel(page);
    await press(page, 'Mark a find');
    await page.waitForFunction(() => !!window.__muonhunt.store.claim.value, null, { timeout: 4000 });
    await page.evaluate((c) => window.__muonhunt.store.actions.updateClaim({ center: c, radiusM: 2 }), room.center);
    await idle(page);
    await page.waitForTimeout(1500);
    await snap(page, 'claim');
    if (!at('result')) return problems;
    await page.getByRole('button', { name: /Dig here/ }).click();
    await page.waitForFunction(() => window.__muonhunt.store.result.value !== null, null, { timeout: 15000 });
    await page.waitForTimeout(3600);
    await snap(page, 'result');
    return problems;
  } finally {
    await context.close();
  }
}

async function lab(base, browser) {
  const { context, page, problems } = await openApp(browser, base, { viewport: { width, height } });
  try {
    await boot(page, base);
    await page.evaluate(async () => {
      const st = window.__muonhunt.store;
      st.actions.openLab('pyramid');
      await st.idle();
      const room = { id: 'shot-room', material: 'air', label: 'room', shape: { kind: 'box', center: [14, 52, -18], size: [7, 4, 8] } };
      st.actions.labSet({ secrets: [room], revealed: false });
      const pads = st.site.value.pads;
      for (const pad of pads.slice(0, Math.min(2, st.level.value.maxDetectors))) st.actions.addDetector(pad.id);
      await st.idle();
      st.actions.expose(40);
      await new Promise((resolve) => {
        const t = setInterval(() => { if (!st.running.value) { clearInterval(t); resolve(); } }, 50);
      });
      await st.idle();
      st.actions.reconstruct();
      await st.idle();
    });
    await page.waitForTimeout(3200);
    await snap(page, 'lab');
    return problems;
  } finally {
    await context.close();
  }
}

async function phone(base, browser) {
  const stop = lastIndex(PHONE);
  const at = (name) => PHONE.indexOf(name) <= stop;
  const { context, page, problems } = await openApp(browser, base, { viewport: { width: 390, height: 844 }, touch: true, scale: 2 });
  try {
    await boot(page, base);
    await page.waitForTimeout(3000);
    await snap(page, 'phone-title');
    if (!at('phone-level')) return problems;
    await page.getByRole('button', { name: /Campaign/ }).tap();
    await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'campaign');
    const level1 = await page.evaluate(() => window.__muonhunt.store.levels[0]);
    await page.getByRole('button', { name: new RegExp(level1.title) }).first().tap();
    await page.waitForFunction((id) => window.__muonhunt.store.level.value?.id === id, level1.id);
    await page.waitForTimeout(2800);
    await snap(page, 'phone-level');
    if (!at('phone')) return problems;
    const pad = await page.evaluate(() => {
      const st = window.__muonhunt.store;
      return st.site.value.pads.find((p) => p.id === (st.level.value.pads[0] ?? st.site.value.pads[0].id));
    });
    const spot = await steady(page, pad.position);
    await page.touchscreen.tap(spot.x, spot.y);
    await page.waitForFunction(() => window.__muonhunt.store.placements.value.length === 1, null, { timeout: 4000 });
    await page.getByRole('button', { name: '1 week' }).tap();
    await settled(page);
    await page.waitForTimeout(900);
    await snap(page, 'phone');
    return problems;
  } finally {
    await context.close();
  }
}

let server = null;
let browser = null;
let code = 0;
try {
  server = await startServer(0);
  browser = await launchGpu();
  const problems = [];
  if (needs(DESKTOP)) problems.push(...(await desktop(server.url, browser)));
  if (needs(LAB)) problems.push(...(await lab(server.url, browser)));
  if (needs(PHONE)) problems.push(...(await phone(server.url, browser)));
  for (const p of problems) console.log(`shot: problem: ${p}`);
} catch (error) {
  console.log(`shot: ${String(error?.message ?? error).replace(/[^\x20-\x7e]+/g, ' ').slice(0, 300)}`);
  code = 1;
} finally {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
}
process.exit(code);

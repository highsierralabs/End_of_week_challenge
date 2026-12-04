// PURPOSE: Take the README's pictures and the gallery card of Afterglow from the production
//          build, served under /afterglow/ as on Pages, in GPU Chromium with real audio: the
//          studio playing the first demo, the piano roll, a synth panel, the mixer, the export
//          dialog, play mode, and the phone's four views. Everything pictured is the running
//          studio; nothing is drawn or composed by hand.
// USAGE:   npm run build && node scripts/shot.mjs          (AFTERGLOW_DIST=<folder> for another build)
// OUTPUT:  docs/screenshots/studio.jpg, roll.jpg, synth.jpg, mixer.jpg, export.jpg, play.jpg,
//          phone.jpg (four views side by side), card.jpg (1200x675, for the gallery).
//          One ASCII line per picture with its size.
// VERSION HISTORY:
//   1.0  2026-12-03  Initial release.
//   1.1  2026-12-04  Declines the tour offered on a first visit.
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

const root = join(import.meta.dirname, '..');
const out = join(root, 'docs', 'screenshots');
const tmp = join(root, 'shots', 'stills');
mkdirSync(out, { recursive: true });
mkdirSync(tmp, { recursive: true });

const ffmpeg = (args, label) => {
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { encoding: 'utf8' });
  if (r.status !== 0) console.log(`${label}: ffmpeg failed: ${String(r.stderr).split('\n').slice(-3).join(' ')}`);
  return r.status === 0;
};
const jpg = (png, name, filter = 'null', q = 4) => {
  const file = join(out, name);
  if (ffmpeg(['-i', png, '-vf', filter, '-q:v', String(q), file], name)) console.log(`${name}: ${(statSync(file).size / 1024).toFixed(0)} kB`);
};

const { base, close } = await startServer(5231);
const browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const sleep = (page, ms) => page.waitForTimeout(ms);

async function studio(opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.afterglow && (window.afterglow.ready || window.afterglow.error), null, { timeout: 30000 });
  await page.getByRole('button', { name: /^start/i }).first().click();
  await page.waitForFunction(() => window.afterglow.state().audio === 'running', null, { timeout: 30000 });
  // A first visit is offered the tour; the pictures show the studio, so decline it.
  const notNow = page.getByRole('region', { name: /tour offer/i }).getByRole('button', { name: /not now/i });
  if (await notNow.isVisible().catch(() => false)) await notNow.click();
  // Park the pointer in a corner: left over a knob, it would show the knob's value.
  await page.mouse.move(2, 2);
  // The first demo, from its busiest section, so every track is sounding.
  await page.evaluate(() => {
    const { app, store } = window.afterglow;
    const demos = app.content.demos();
    if (demos.length) app.open(demos[0].song);
    const song = store.song.value;
    let busiest = 0;
    song.sections.forEach((s, i) => { if (Object.keys(s.clips).length > Object.keys(song.sections[busiest].clips).length) busiest = i; });
    window.afterglow.host.play(busiest, 0);
  });
  await sleep(page, 2600);
  return { ctx, page };
}
/** Select the first track of a role and the clip it plays in the section that is playing. */
const select = (page, role) => page.evaluate((r) => {
  const { store } = window.afterglow;
  const song = store.song.value;
  const t = song.tracks.find((x) => x.role === r) ?? song.tracks[0];
  const sec = song.sections[window.afterglow.state().position.section] ?? song.sections[0];
  const pick = song.sections.find((s) => s.id === sec.id && s.clips[t.id]) ?? song.sections.find((s) => s.clips[t.id]);
  if (pick) store.select({ trackId: t.id, sectionId: pick.id, clipId: pick.clips[t.id] });
}, role);

// Desktop.
{
  const { ctx, page } = await studio({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await select(page, 'drums');
  await sleep(page, 500);
  await page.screenshot({ path: join(tmp, 'studio.png') });
  jpg(join(tmp, 'studio.png'), 'studio.jpg');
  jpg(join(tmp, 'studio.png'), 'card.jpg', 'crop=1440:810:0:0,scale=1200:675:flags=lanczos', 7);

  await select(page, 'lead');
  await sleep(page, 600);
  await page.screenshot({ path: join(tmp, 'roll.png') });
  jpg(join(tmp, 'roll.png'), 'roll.jpg');

  await select(page, 'bass');
  await page.getByRole('tab', { name: /^sound$/i }).click();
  await sleep(page, 600);
  await page.screenshot({ path: join(tmp, 'synth.png') });
  jpg(join(tmp, 'synth.png'), 'synth.jpg');

  await page.getByRole('tab', { name: /^mixer$/i }).click();
  await sleep(page, 600);
  await page.screenshot({ path: join(tmp, 'mixer.png') });
  jpg(join(tmp, 'mixer.png'), 'mixer.jpg');

  await page.getByRole('button', { name: /song menu/i }).click();
  await page.getByRole('menuitem', { name: /export and share/i }).click();
  await page.getByRole('dialog').waitFor({ timeout: 5000 });
  await sleep(page, 900);
  await page.screenshot({ path: join(tmp, 'export.png') });
  jpg(join(tmp, 'export.png'), 'export.jpg');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /song menu/i }).click();
  await page.getByRole('menuitem', { name: /play mode/i }).click();
  await sleep(page, 2500);
  await page.screenshot({ path: join(tmp, 'play.png') });
  jpg(join(tmp, 'play.png'), 'play.jpg');
  await ctx.close();
}

// Phone: the four views a thumb moves between, side by side.
{
  const { ctx, page } = await studio({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const views = [['song', 'drums'], ['notes', 'lead'], ['sound', 'bass'], ['scene', 'drums']];
  for (const [tab, role] of views) {
    await select(page, role);
    await page.getByRole('tab', { name: new RegExp(tab, 'i') }).click();
    await sleep(page, 900);
    await page.screenshot({ path: join(tmp, `phone-${tab}.png`) });
  }
  const inputs = views.flatMap(([tab]) => ['-i', join(tmp, `phone-${tab}.png`)]);
  const file = join(out, 'phone.jpg');
  if (ffmpeg([...inputs, '-filter_complex', '[0][1][2][3]hstack=inputs=4,scale=1560:-2:flags=lanczos', '-q:v', '4', file], 'phone.jpg')) console.log(`phone.jpg: ${(statSync(file).size / 1024).toFixed(0)} kB`);
  await ctx.close();
}

await browser.close();
await close();

// PURPOSE: Make the README pictures and the lead clip of Loom from the production build: stills
//          as JPEG, and the clip as a GIF of frames stepped one at a time (so it is the same on
//          every run and never drops a frame), assembled by ffmpeg.
// USAGE:   npm run build && npx vite preview   (port 5211), then
//          node scripts/clip.mjs stills | clip | all
// OUTPUT:  docs/screenshots/*.jpg, validation.png, card.jpg, loom.gif
// VERSION HISTORY:
//   1.0  2026-11-28  Initial release.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const which = process.argv[2] ?? 'all';
const base = 'http://127.0.0.1:5211/';
const root = join(import.meta.dirname, '..');
const outDir = join(root, 'docs', 'screenshots');
mkdirSync(outDir, { recursive: true });
const launch = () => chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const ready = (page) => page.waitForFunction(() => window.loom?.ready, null, { timeout: 90000 });
const weave = (n) => `for (let i = 0; i < ${n}; i++) window.loom.model.weave();`;
const view = (pos, target, fov = 40) => `window.loom.stage.setView(window.loom.stage.view, 0, { pos: [${pos}], target: [${target}], fov: ${fov} });`;
const settleOff = "window.loom.offLoom.settleNow(10);";

async function stills() {
  const browser = await launch();
  const shots = [
    // name, viewport, draft, script run after boot, wait (ms), canvas only
    ['app.jpg', [1440, 810], 'whigrose', `${weave(330)}`, 900, false],
    ['fell.jpg', [1440, 810], 'honeysuckle', `${weave(140)} window.loom.stage.setView('fell', 0); window.loom.loom.speed = 0.35; window.loom.app.weaveOne();`, 1350, true],
    ['coverlet.jpg', [1440, 810], 'whigrose', `${weave(420)} window.loom.stage.setView('top', 0);`, 900, true],
    ['draft.jpg', [1440, 810], 'honeysuckle', `${weave(60)} window.loom.app.setTab('draft');`, 900, false],
    ['doubleweave.jpg', [1440, 810], 'dw-blocks', `${weave(200)} window.loom.stage.setView('top', 0);`, 900, true],
    ['treadles.jpg', [1440, 810], 'twill22', `${weave(90)} window.loom.stage.setView('under', 0); window.loom.loom.speed = 0.4; window.loom.app.weaveOne();`, 600, true],
    ['side.jpg', [1440, 810], 'lily', `${weave(500)} window.loom.stage.setView('side', 0);`, 900, true],
    ['scarf.jpg', [1440, 810], 'houndstooth', `window.loom.offLoom.show('scarf'); ${settleOff} ${view([0.75, 1.15, 1.2], [0, 0.72, 0], 36)}`, 900, true],
    ['runner.jpg', [1440, 810], 'whigrose', `window.loom.offLoom.show('runner'); ${settleOff} ${view([1.15, 1.35, 1.25], [0.1, 0.62, 0], 36)}`, 900, true],
    ['cushion.jpg', [1440, 810], 'dw-blocks', `window.loom.offLoom.show('cushion'); ${settleOff} ${view([0.5, 0.9, 0.62], [0, 0.5, 0], 36)}`, 900, true],
    ['yarn.jpg', [1440, 810], 'twill22', 'window.loom.offLoom.macro();', 1800, true],
    ['phone.jpg', [390, 800], 'honeysuckle', `${weave(220)}`, 900, false],
  ];
  for (const [name, [w, h], draft, script, wait, canvasOnly] of shots) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1, isMobile: w < 500, hasTouch: w < 500 });
    await page.goto(`${base}?d=${draft}`);
    await ready(page);
    await page.evaluate(script);
    await page.waitForTimeout(wait);
    if (canvasOnly) {
      await page.evaluate(() => { document.querySelector('.transport').style.display = 'none'; document.querySelector('.tooltip').style.display = 'none'; });
      await page.locator('canvas.stage').screenshot({ path: join(outDir, name), type: 'jpeg', quality: 88 });
    }
    else await page.screenshot({ path: join(outDir, name), type: 'jpeg', quality: 88 });
    console.log(`still: ${name}`);
    await page.close();
  }
  // The card: the coverlet on the loom from the weaver's seat, cropped 16:9.
  {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await page.goto(`${base}?d=honeysuckle`);
    await ready(page);
    await page.evaluate(`${weave(140)} document.querySelector('.drawer').style.display = 'none'; document.querySelector('.transport').style.display = 'none'; document.querySelector('#app').style.gridTemplateColumns = '1fr'; window.dispatchEvent(new Event('resize'));`);
    await page.waitForTimeout(400);
    // The shed open and the shuttle half way across.
    await page.evaluate(() => { window.loom.stage.setView('fell', 0); window.loom.loom.speed = 0.35; window.loom.app.weaveOne(); });
    await page.waitForTimeout(1350);
    await page.locator('canvas.stage').screenshot({ path: join(outDir, 'card-full.jpg'), type: 'jpeg', quality: 92 });
    const r = spawnSync('ffmpeg', ['-y', '-i', join(outDir, 'card-full.jpg'), '-vf', 'crop=ih*16/9:ih,scale=1200:675:flags=lanczos', '-q:v', '4', join(outDir, 'card.jpg')], { encoding: 'utf8' });
    if (r.status !== 0) console.log(r.stderr.split('\n').slice(-5).join('\n')); else console.log('still: card.jpg');
    rmSync(join(outDir, 'card-full.jpg'), { force: true });
    await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 1100, height: 1000 } });
  await page.goto(`${base}validation.html`);
  await page.waitForFunction(() => window.loomValidation?.done, null, { timeout: 180000 });
  await page.screenshot({ path: join(outDir, 'validation.png'), fullPage: false });
  console.log('still: validation.png');
  await browser.close();
}

/**
 * The lead clip: picks woven at the fell, the shed opening and closing, the shuttle crossing and
 * the beater packing each pick, then the camera drawing back to the weaver's seat and up over the
 * coverlet. Frames are stepped at a fixed rate with the loop stopped, and read straight from the
 * canvas in the same task as they are drawn.
 */
async function clip() {
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await page.goto(`${base}?d=whigrose`);
  await ready(page);
  await page.evaluate(`${weave(260)} document.querySelector('.drawer').style.display = 'none'; document.querySelector('.transport').style.display = 'none'; document.querySelector('header').style.display = 'none'; document.querySelector('#app').style.gridTemplateColumns = '1fr'; document.querySelector('#app').style.gridTemplateRows = '0 1fr'; window.dispatchEvent(new Event('resize'));`);
  await page.waitForTimeout(600);
  await page.evaluate(() => { window.loom.stage.stop(); window.loom.stage.resize(); });
  const frames = join(root, 'shots', 'clip');
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const fps = 20, total = fps * 9;
  // Camera path: fell close-up, then back and up to the weaver's view, then over the cloth.
  await page.evaluate(() => {
    const s = window.loom.stage, l = window.loom.loom;
    const z = l.fellZ;
    s.setView('fell', 0, { pos: [0.1, 0.9, z + 0.16], target: [0, 0.79, z - 0.04], fov: 36 });
    l.speed = 1.0;
    window.__clip = { t: 0 };
  });
  for (let f = 0; f < total; f++) {
    const data = await page.evaluate(([f, fps]) => {
      const s = window.loom.stage, l = window.loom.loom, app = window.loom.app;
      const t = f / fps;
      if (!l.busy && t < 7.2) app.weaveOne();
      if (f === Math.round(3.4 * fps)) s.setView('weaver', 2.4, { pos: [0.12, 1.12, 0.36], target: [0, 0.77, -0.3], fov: 46 });
      if (f === Math.round(6.4 * fps)) s.setView('top', 2.2);
      s.frame(1 / fps, t);
      return s.canvas.toDataURL('image/png');
    }, [f, fps]);
    writeFileSync(join(frames, `f${String(f).padStart(4, '0')}.png`), Buffer.from(data.split(',')[1], 'base64'));
  }
  const out = join(outDir, 'loom.gif');
  const r = spawnSync('ffmpeg', ['-y', '-framerate', String(fps), '-i', join(frames, 'f%04d.png'), '-vf', 'fps=10,scale=480:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=5', '-loop', '0', out], { encoding: 'utf8' });
  if (r.status !== 0) console.log(r.stderr.split('\n').slice(-8).join('\n')); else console.log('clip: loom.gif');
  await browser.close();
}

if (which === 'stills' || which === 'all') await stills();
if (which === 'clip' || which === 'all') await clip();

// PURPOSE: Record the README lead clip from the production build, as a 16:9 GIF under 4 MB, with a
//          drawn pointer. Two cuts: "tour" (the default) takes the guided tour's best seconds, the
//          camera sweeping down from the sky to the test block, a telescope going down, a week of
//          counting while the radiograph forms, then the marker and the dig with the stone opening;
//          "plain" plays level 1 by hand (campaign, a telescope on its pad, a week of counting, the
//          marker onto the room, the dig). Frames are real-time screenshots with their real gaps, so
//          the pace in the clip is the pace on screen; ffmpeg turns them into the GIF.
// USAGE:   npm run build && node scripts/clip.mjs [--cut tour|plain] [--out shots/clip/muon-hunt.gif] [--keep]
//          Needs ffmpeg on the PATH. --keep leaves the frames in shots/clip/frames/.
// OUTPUT:  the GIF, and one line saying its width, frame rate, length and size. If no setting
//          gets it under 4 MB it keeps the smallest and says so (exit 1).
// VERSION HISTORY:
//   1.0  2026-12-05  Initial release (the plain cut).
//   1.1  2026-12-05  The guided tour's cut, now the default.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { startServer } from './serve.mjs';
import { boot, idle, launchGpu, openApp, project, roomOfLevel, settled } from './drive.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const root = join(import.meta.dirname, '..');
const outPath = resolve(root, option('out', 'shots/clip/muon-hunt.gif'));
const cut = option('cut', 'tour');
const frames = join(root, 'shots', 'clip', 'frames');
const LIMIT = 4 * 1000 * 1000;
const VIEW = { width: 1280, height: 720 };

/** settings tried in turn; the first GIF under the limit wins */
const LADDER = [
  { width: 1280, fps: 8, colors: 64 },
  { width: 1120, fps: 8, colors: 64 },
  { width: 960, fps: 8, colors: 64 },
  { width: 960, fps: 6, colors: 48 },
  { width: 800, fps: 8, colors: 48 },
  { width: 800, fps: 6, colors: 48 },
  { width: 720, fps: 8, colors: 48 },
  { width: 720, fps: 6, colors: 48 },
  { width: 640, fps: 8, colors: 48 },
  { width: 640, fps: 6, colors: 48 },
  { width: 560, fps: 6, colors: 40 },
];

// A pointer drawn into the page, because a screenshot has none.
const pointer = () => {
  addEventListener('DOMContentLoaded', () => {
    const node = document.createElement('div');
    node.style.cssText = 'position:fixed;left:0;top:0;width:26px;height:26px;z-index:99999;pointer-events:none;transform:translate(-100px,-100px);'
      + 'filter:drop-shadow(0 2px 3px rgba(0,0,0,.65));transition:scale .08s;'
      + "background:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 26 26'%3E%3Cpath d='M3 2l17 8.5-7.5 2.4L9 20.5z' fill='%23f3e6cc' stroke='%23120f18' stroke-width='1.6' stroke-linejoin='round'/%3E%3C/svg%3E\") no-repeat";
    document.documentElement.appendChild(node);
    addEventListener('mousemove', (e) => { node.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; }, true);
    addEventListener('mousedown', () => { node.style.scale = '0.8'; }, true);
    addEventListener('mouseup', () => { node.style.scale = '1'; }, true);
  });
};

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** level 1 played by hand */
async function plainCut(page, { clickOn, glide }) {
  await sleep(1700);
  await clickOn(page.getByRole('button', { name: 'Campaign' }).first());
  await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'campaign');
  await sleep(600);
  const level1 = await page.evaluate(() => window.__muonhunt.store.levels[0]);
  await clickOn(page.getByRole('button', { name: new RegExp(level1.title) }).first());
  await page.waitForFunction((id) => window.__muonhunt.store.level.value?.id === id, level1.id);
  await sleep(2100);
  const pad = await page.evaluate(() => {
    const st = window.__muonhunt.store;
    return st.site.value.pads.find((p) => p.id === (st.level.value.pads[0] ?? st.site.value.pads[0].id));
  });
  const spot = await project(page, pad.position);
  await glide(spot.x, spot.y);
  await sleep(250);
  await page.mouse.click(spot.x, spot.y);
  await page.waitForFunction(() => window.__muonhunt.store.placements.value.length === 1, null, { timeout: 4000 });
  await sleep(600);
  await clickOn(page.getByRole('button', { name: '1 week' }).first());
  await page.waitForFunction(() => window.__muonhunt.store.running.value, null, { timeout: 4000 });
  await settled(page);
  await sleep(800);
  await clickOn(page.getByRole('button', { name: /Mark a find/ }).first());
  await page.waitForFunction(() => !!window.__muonhunt.store.claim.value, null, { timeout: 4000 });
  const room = await roomOfLevel(page);
  const from = await page.evaluate(() => [...window.__muonhunt.store.claim.value.center]);
  // the marker travels to the room in steps, as if dragged
  for (let i = 1; i <= 20; i++) {
    const t = i / 20;
    const e = t * t * (3 - 2 * t);
    const center = from.map((v, k) => v + (room.center[k] - v) * e);
    await page.evaluate((c) => window.__muonhunt.store.actions.updateClaim({ center: c, radiusM: 2 }), center);
    await sleep(45);
  }
  await idle(page);
  await sleep(500);
  await clickOn(page.getByRole('button', { name: /Dig here/ }).first());
  await page.waitForFunction(() => window.__muonhunt.store.result.value !== null, null, { timeout: 15000 });
  await sleep(3200);
}

/** the guided tour, joined at its best stops by clicking their dots; the dull stretches are not filmed */
async function tourCut(page, { clickOn, skip }) {
  const t0 = Date.now();
  const lap = (what) => console.log(`clip:   ${((Date.now() - t0) / 1000).toFixed(1)} s ${what}`);
  const dot = (n) => page.locator('.tour-dots button').nth(n - 1);
  const counted = (days) => page.waitForFunction((d) => {
    const st = window.__muonhunt.store;
    return !st.running.value && (st.exposure.value?.day ?? 0) >= d;
  }, days, { timeout: 20000 });
  await sleep(300);
  await clickOn(page.getByRole('button', { name: /^Tour/ }).first());
  // the level opens behind a dark curtain
  await skip(async () => {
    await page.waitForFunction(() => /1 of 11/.test(document.querySelector('.tour-head .eyebrow')?.textContent ?? ''), null, { timeout: 8000 });
    await page.waitForFunction(() => !document.querySelector('.tour-curtain.is-on'), null, { timeout: 8000 });
  });
  lap('the sky');
  await sleep(800);
  // the telescope stop: the camera flies in from the sky, and the first part of the flight is cut
  await clickOn(dot(5));
  await skip(() => sleep(1000));
  await page.waitForFunction(() => window.__muonhunt.store.placements.value.length === 1, null, { timeout: 8000 });
  lap('telescope down');
  await sleep(400);
  // a week at once: the radiograph forms out of the noise
  await clickOn(dot(7));
  await counted(7);
  lap('a week counted');
  await sleep(500);
  // the marker and the dig: the marker's glide is cut, the sweep and the opened room are filmed
  await clickOn(dot(10));
  await skip(() => sleep(2000));
  await page.waitForFunction(() => !!document.querySelector('.tour-chip.is-good'), null, { timeout: 25000 });
  lap('stone open');
  await sleep(1100);
  lap('end');
}

async function record() {
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  const server = await startServer(0);
  const browser = await launchGpu();
  const stamps = [];
  try {
    const { context, page, problems } = await openApp(browser, server.url, { viewport: VIEW, init: pointer });
    let recording = false;
    let hidden = false;
    let hiddenSince = 0;
    let hiddenTotal = 0;
    let n = 0;
    // the camera: screenshots as fast as the page gives them, each with the time it was taken
    // (minus the time spent in `skip`, which the clip leaves out)
    const camera = async () => {
      while (recording) {
        const t = Date.now();
        const file = `f${String(n).padStart(5, '0')}.jpg`;
        await page.screenshot({ path: join(frames, file), type: 'jpeg', quality: 90 }).catch(() => {});
        if (hidden) continue;
        stamps.push({ file, t: t - hiddenTotal });
        n++;
      }
    };
    // run `fn` without filming it: a wait that would only be dull
    const skip = async (fn) => {
      hidden = true;
      hiddenSince = Date.now();
      await sleep(120);
      try {
        await fn();
      } finally {
        hiddenTotal += Date.now() - hiddenSince;
        hidden = false;
      }
    };
    const glide = async (x, y) => page.mouse.move(x, y, { steps: 16 });
    const clickOn = async (locator) => {
      const box = await locator.boundingBox();
      await glide(box.x + box.width / 2, box.y + box.height / 2);
      await sleep(180);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };

    await page.mouse.move(1100, 700);
    await boot(page, server.url);
    recording = true;
    const filming = camera();
    await (cut === 'plain' ? plainCut : tourCut)(page, { clickOn, glide, skip });
    recording = false;
    await filming;
    await context.close();
    if (problems.length) console.log(`clip: problems while recording: ${problems.slice(0, 3).join(' | ')}`);
  } finally {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
  }
  // list of frames with their real durations, for ffmpeg's concat reader
  const lines = ['ffconcat version 1.0'];
  for (let i = 0; i < stamps.length; i++) {
    const next = stamps[i + 1]?.t ?? stamps[i].t + 400;
    lines.push(`file '${stamps[i].file}'`, `duration ${((next - stamps[i].t) / 1000).toFixed(4)}`);
  }
  lines.push(`file '${stamps.at(-1).file}'`);
  writeFileSync(join(frames, 'list.txt'), `${lines.join('\n')}\n`);
  return { count: stamps.length, seconds: (stamps.at(-1).t - stamps[0].t) / 1000 };
}

function encode(setting) {
  mkdirSync(dirname(outPath), { recursive: true });
  // a little temporal denoise first: the scene's own dither noise would otherwise change every pixel
  // of every frame and the GIF could never reuse the last one
  const filter = `fps=${setting.fps},hqdn3d=4:3:10:8,scale=${setting.width}:-2:flags=lanczos,split[a][b];`
    + `[a]palettegen=max_colors=${setting.colors}:stats_mode=diff[p];`
    + '[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle';
  const run = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'list.txt', '-vf', filter, '-loop', '0', outPath], { cwd: frames, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`ffmpeg failed: ${(run.stderr || run.error?.message || '').slice(0, 300)}`);
  return statSync(outPath).size;
}

let code = 0;
try {
  if (cut !== 'tour' && cut !== 'plain') throw new Error(`unknown cut "${cut}": tour or plain`);
  const { count, seconds } = await record();
  console.log(`clip: the ${cut} cut, ${count} frames over ${seconds.toFixed(1)} s (${(count / seconds).toFixed(1)} a second as taken)`);
  let size = 0;
  let used = null;
  for (const setting of LADDER) {
    size = encode(setting);
    used = setting;
    console.log(`clip: ${setting.width} wide, ${setting.fps} fps, ${setting.colors} colors: ${(size / 1e6).toFixed(2)} MB`);
    if (size < LIMIT) break;
  }
  const height = Math.round((used.width * 9) / 16 / 2) * 2;
  console.log(`clip: ${outPath} (${used.width}x${height}, ${(size / 1e6).toFixed(2)} MB${size < LIMIT ? '' : ', OVER the 4 MB limit'})`);
  if (size >= LIMIT) code = 1;
  if (!args.includes('--keep')) rmSync(frames, { recursive: true, force: true });
} catch (error) {
  console.log(`clip: ${String(error?.message ?? error).replace(/[^\x20-\x7e]+/g, ' ').slice(0, 300)}`);
  code = 1;
}
process.exit(code);

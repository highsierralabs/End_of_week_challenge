// PURPOSE: Make the README's lead clip of Afterglow from the production build, served under
//          /afterglow/ in GPU Chromium with real audio: a few seconds of the studio playing the
//          first demo (the playhead, the meters, the scene in its dock), then play mode, where
//          the scene fills the window. Frames are screenshots of the running studio taken as
//          fast as the browser gives them and assembled by ffmpeg at the rate they were taken.
//          A GIF has no sound; the clip shows that the picture moves with the song, no more.
// USAGE:   npm run build && node scripts/clip.mjs          (AFTERGLOW_DIST=<folder> for another build)
// OUTPUT:  docs/screenshots/afterglow.gif (16:9), and one ASCII line with its size and length.
//          CLIP_REUSE=1 encodes the frames of the last capture again (to try CLIP_FPS, CLIP_WIDTH,
//          CLIP_COLOURS, CLIP_DENOISE) without starting a browser.
// VERSION HISTORY:
//   1.0  2026-12-03  Initial release.
//   1.1  2026-12-04  Declines the tour offered on a first visit.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

const root = join(import.meta.dirname, '..');
const out = join(root, 'docs', 'screenshots');
const tmp = join(root, 'shots', 'clip');
mkdirSync(out, { recursive: true });
const REUSE = process.env.CLIP_REUSE === '1' && existsSync(join(tmp, 'rate.txt'));
if (!REUSE) rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });

const STUDIO_SECONDS = Number(process.env.CLIP_STUDIO ?? 3);
const PLAY_SECONDS = Number(process.env.CLIP_PLAY ?? 6);
const WIDTH = Number(process.env.CLIP_WIDTH ?? 640);
const COLOURS = Number(process.env.CLIP_COLOURS ?? 96);
// The clip's own frame rate (frames are taken faster and resampled), and a light denoise before
// the palette is made: the scene's film grain changes every pixel of every frame, which a GIF
// stores at full cost. 0 turns the denoise off. The defaults were chosen on 2026-12-04 from one
// capture of 9.2 s: 640 px, 128 colours, denoise 3 gave 4.56 MB, over the gallery's 4 MB limit;
// 640 px, 96 colours, denoise 8 gave 3.51 MB with the studio's text still readable.
const OUT_FPS = Number(process.env.CLIP_FPS ?? 10);
const DENOISE = Number(process.env.CLIP_DENOISE ?? 8);

let n = 0;
let fps = 0;
if (REUSE) {
  const [count, rate] = readFileSync(join(tmp, 'rate.txt'), 'utf8').split(' ').map(Number);
  n = count;
  fps = rate;
} else {
  const { base, close } = await startServer(5231);
  const browser = await chromium.launch({ headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.afterglow && (window.afterglow.ready || window.afterglow.error), null, { timeout: 30000 });
  await page.getByRole('button', { name: /^start/i }).first().click();
  await page.waitForFunction(() => window.afterglow.state().audio === 'running', null, { timeout: 30000 });
  // A first visit is offered the tour; the pictures show the studio, so decline it.
  const notNow = page.getByRole('region', { name: /tour offer/i }).getByRole('button', { name: /not now/i });
  if (await notNow.isVisible().catch(() => false)) await notNow.click();
  // Park the pointer in a corner: left over a knob, it would show the knob's value.
  await page.mouse.move(2, 2);
  await page.evaluate(() => {
    const { app, store } = window.afterglow;
    const demos = app.content.demos();
    if (demos.length) app.open(demos[0].song);
    const song = store.song.value;
    let busiest = 0;
    song.sections.forEach((s, i) => { if (Object.keys(s.clips).length > Object.keys(song.sections[busiest].clips).length) busiest = i; });
    const t = song.tracks.find((x) => x.kind === 'drums') ?? song.tracks[0];
    const sec = song.sections[busiest];
    if (sec.clips[t.id]) store.select({ trackId: t.id, sectionId: sec.id, clipId: sec.clips[t.id] });
    window.afterglow.host.play(busiest, 0);
  });
  await page.waitForTimeout(1200);

  const started = Date.now();
  const shoot = async (seconds) => {
    const until = Date.now() + seconds * 1000;
    // JPEG frames: compressing a PNG of this size takes about four times as long, and the frame
    // rate of the clip is the rate at which frames can be taken.
    while (Date.now() < until) await page.screenshot({ path: join(tmp, `f${String(n++).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
  };
  await shoot(STUDIO_SECONDS);
  await page.getByRole('button', { name: /song menu/i }).click();
  await page.getByRole('menuitem', { name: /play mode/i }).click();
  await page.waitForTimeout(700);
  await shoot(PLAY_SECONDS);
  fps = n / ((Date.now() - started - 700) / 1000);
  await browser.close();
  await close();
  writeFileSync(join(tmp, 'rate.txt'), `${n} ${fps}`);

}

const file = join(out, 'afterglow.gif');
const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', fps.toFixed(2), '-i', join(tmp, 'f%04d.jpg'), '-vf',
  `fps=${OUT_FPS},${DENOISE > 0 ? `hqdn3d=${DENOISE}:${DENOISE}:${DENOISE * 2}:${DENOISE * 2},` : ''}scale=${WIDTH}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=${COLOURS}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`,
  file], { encoding: 'utf8' });
if (r.status !== 0) { console.log(`afterglow.gif: ffmpeg failed: ${String(r.stderr).split('\n').slice(-3).join(' ')}`); process.exit(1); }
console.log(`afterglow.gif: ${(n / fps).toFixed(1)} s at ${OUT_FPS} frames per second (${n} taken at ${fps.toFixed(1)}), ${WIDTH} px wide, ${COLOURS} colours, denoise ${DENOISE}, ${(statSync(file).size / 1024 / 1024).toFixed(2)} MB`);

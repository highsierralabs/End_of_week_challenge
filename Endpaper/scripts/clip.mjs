// PURPOSE: Make the README pictures and the lead clip of Endpaper from the production build.
//          The papers are traced by the page's own picture export; the clip is the show stepped
//          a frame at a time (so it is the same on every run and never drops a frame) and
//          assembled by ffmpeg.
// USAGE:   npm run build && node scripts/clip.mjs papers | stills | clip | all
// OUTPUT:  docs/screenshots/paper-<id>.jpg, bench.jpg, show.jpg, lay.jpg, make.jpg, outlines.png,
//          phone.jpg, card.jpg, endpaper.gif
// VERSION HISTORY:
//   1.0  2026-11-28  Initial release.
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const which = process.argv[2] ?? 'all';
const root = join(import.meta.dirname, '..');
const outDir = join(root, 'docs', 'screenshots');
const tmp = join(root, 'shots', 'clip');
mkdirSync(outDir, { recursive: true });
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let rel = normalize(path.replace(/^\/endpaper\//, ''));
  if (rel === '.' || rel === '' || rel.endsWith('/')) rel = 'index.html';
  try {
    const body = await readFile(join(root, 'dist', rel));
    res.writeHead(200, { 'content-type': TYPES[extname(rel)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(5223, '127.0.0.1', r));
const base = 'http://127.0.0.1:5223/endpaper/';

const launch = () => chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const ready = (page) => page.waitForFunction(() => window.endpaper?.ready, null, { timeout: 90000 });
const ffmpeg = (args, label) => {
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { encoding: 'utf8' });
  if (r.status !== 0) console.log(`${label}: ffmpeg failed\n${r.stderr.split('\n').slice(-6).join('\n')}`);
  else console.log(label);
};
const settle = (page) => page.waitForFunction(() => { window.endpaper.run(0.1); return window.endpaper.state().settled; }, null, { timeout: 120000 });
const PAPERS = ['stone', 'vein', 'getgel', 'nonpareil', 'bouquet', 'curl', 'hearts', 'shawl', 'suminagashi', 'spanish', 'frost'];

/** Every paper in the pattern book, as the page's own picture export draws it. */
async function papers() {
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  for (const id of PAPERS) {
    await page.goto(`${base}?make=${id}&seed=20261128`);
    await ready(page);
    // Lay the sheet, so a paper that depends on the laying is laid its own way.
    await page.evaluate(() => { document.querySelector('#dock .primary').click(); window.endpaper.run(4.5); });
    const bytes = await page.evaluate(async () => {
      const blob = await window.endpaper.picture({ longSide: 1440, grain: 1 });
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    });
    const png = join(tmp, `${id}.png`);
    writeFileSync(png, Buffer.from(bytes));
    ffmpeg(['-i', png, '-vf', 'scale=720:-2:flags=lanczos', '-q:v', '3', join(outDir, `paper-${id}.jpg`)], `paper: ${id}`);
  }
  await browser.close();
}

async function stills() {
  const browser = await launch();
  const shot = async (name, url, viewport, script, wait = 600, opts = {}) => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: viewport.width < 500 ? 2 : 1, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    await page.goto(`${base}${url}`);
    await ready(page);
    if (script) await page.evaluate(script);
    if (opts.settle) await settle(page);
    if (opts.after) await opts.after(page);
    await page.waitForTimeout(wait);
    await page.screenshot({ path: join(outDir, name), type: name.endsWith('.png') ? 'png' : 'jpeg', ...(name.endsWith('.png') ? {} : { quality: 86 }) });
    console.log(`still: ${name}`);
    await page.close();
  };
  await shot('bench.jpg', '?make=bouquet&seed=7', { width: 1440, height: 900 }, null, 400, { settle: true });
  await shot('show.jpg', '?pattern=nonpareil&seed=7', { width: 1440, height: 900 }, 'window.endpaper.hold(true); window.endpaper.run(11.4);', 300);
  await shot('lay.jpg', '?make=hearts&seed=7', { width: 1440, height: 900 },
    "window.endpaper.hold(true); document.querySelector('#dock .primary').click(); window.endpaper.run(0.95);", 500);
  await shot('make.jpg', '?make=curl&seed=7', { width: 1440, height: 900 },
    "document.querySelector('#dock .primary').click(); window.endpaper.run(4.5);", 600, {
      after: async (page) => {
        await page.click('#printbar >> text=Make it real');
        await page.click('#drawer .choice button >> nth=4');
        await page.click('#drawer .field .pill.dark >> nth=0');
        await page.waitForSelector('#drawer button:has-text("Download"):visible', { timeout: 120000 });
        await page.evaluate(() => document.querySelector('#drawer .body').scrollTo(0, 330));
      },
    });
  await shot('phone.jpg', '?make=getgel&seed=7', { width: 390, height: 800 }, null, 400, { settle: true });

  // What a pen plotter is handed: the outlines of a bouquet, as the SVG file draws them.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const page = await ctx.newPage();
    await page.goto(`${base}?make=bouquet&seed=7`);
    await ready(page);
    await page.evaluate(() => { document.querySelector('#dock .primary').click(); window.endpaper.run(4.5); });
    await page.waitForTimeout(500);
    await page.click('#printbar >> text=Make it real');
    await page.click('#drawer .choice button >> nth=0');
    await page.click('#drawer .field .pill.dark >> nth=0');
    await page.waitForSelector('#drawer button:has-text("Download"):visible', { timeout: 120000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#drawer button:has-text("Download")')]);
    const svg = join(tmp, 'outlines.svg');
    await dl.saveAs(svg);
    const view = await ctx.newPage();
    await view.setViewportSize({ width: 1188, height: 840 });
    await view.goto(`file:///${svg.replace(/\\/g, '/')}`);
    await view.waitForTimeout(800);
    await view.screenshot({ path: join(outDir, 'outlines.png'), clip: { x: 0, y: 0, width: 1188, height: 560 } });
    console.log('still: outlines.png');
    await ctx.close();
  }

  // The card for the index: a bouquet on the bath, no interface, 16:9.
  {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await page.goto(`${base}?make=bouquet&seed=7&bare=1`);
    await ready(page);
    await page.addStyleTag({ content: '#caption { display: none !important; }' });
    await settle(page);
    await page.waitForTimeout(400);
    const full = join(tmp, 'card.png');
    await page.screenshot({ path: full });
    ffmpeg(['-i', full, '-vf', 'crop=1280:720:160:90,scale=1200:675:flags=lanczos', '-q:v', '12', join(outDir, 'card.jpg')], 'still: card.jpg');
    await page.close();
  }
  await browser.close();
}

/**
 * The lead clip: the show making a paper from the first throw of colour to the print, with the
 * interface hidden and time speeded up. Every frame is stepped by hand with the page held.
 */
async function clip() {
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  await page.goto(`${base}?pattern=hearts&seed=11&bare=1`);
  await ready(page);
  await page.evaluate(() => window.endpaper.hold(true));
  const fps = 10;
  // Bench seconds per frame: brisk while colour is thrown, slower for the stylus and the print.
  let f = 0;
  const grab = async (seconds) => {
    await page.evaluate((s) => window.endpaper.run(s), seconds);
    await page.screenshot({ path: join(tmp, `f${String(f++).padStart(4, '0')}.png`) });
  };
  for (let guard = 0; guard < 400; guard++) {
    const s = await page.evaluate(() => ({ ...window.endpaper.state(), clock: window.endpaper.bench.clock, busy: window.endpaper.bench.busy }));
    if (s.mode === 'print') break;
    await grab(s.mode === 'bath' ? 0.36 : 0.16);
  }
  for (let i = 0; i < 22; i++) await grab(0.12);
  console.log(`clip: ${f} frames`);
  ffmpeg(['-framerate', String(fps), '-i', join(tmp, 'f%04d.png'), '-vf',
    'scale=480:270:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=5',
    '-loop', '0', join(outDir, 'endpaper.gif')], 'clip: endpaper.gif');
  await browser.close();
}

if (which === 'papers' || which === 'all') await papers();
if (which === 'stills' || which === 'all') await stills();
if (which === 'clip' || which === 'all') await clip();
server.close();

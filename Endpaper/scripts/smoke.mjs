// PURPOSE: Smoke-test the production build of Endpaper the way a visitor meets it: served from a
//          subfolder (/endpaper/), in GPU Chromium, on a desktop and a phone viewport. Checks the
//          boot; that the bath is drawn; every tool by pointer (drop, held drop, sprinkle, stylus,
//          rake, comb, curl), throwing, undo and redo; that the shader agrees with the
//          double-precision reference on every paper in the pattern book; the show (it plays, it
//          prints, it hands over at a touch); the pattern book; laying the paper and the print;
//          a saved picture (decoded and compared with the screen); every "Make it real" file
//          (SVG parsed, zips read back, solids reported closed); keeping a paper and putting it
//          back; the sounds; the about page; and that no page errors were raised. Then boots on
//          the software renderer as a stand-in for a slow device.
// USAGE:   npm run build && node scripts/smoke.mjs
// OUTPUT:  one ASCII line per check and "smoke: PASS" or "smoke: FAIL"; exit 0 / 1.
// VERSION HISTORY:
//   1.0  2026-11-28  Initial release.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { inflateSync } from 'node:zlib';
import { chromium } from 'playwright';

const root = join(import.meta.dirname, '..');
const dist = join(root, process.env.ENDPAPER_DIST ?? 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith('/endpaper/')) { res.writeHead(404); res.end(); return; }
  let rel = normalize(path.slice('/endpaper/'.length));
  if (rel === '.' || rel.endsWith('/') || rel === '') rel = join(rel, 'index.html');
  if (rel.startsWith('..')) { res.writeHead(403); res.end(); return; }
  try {
    const body = await readFile(join(dist, rel));
    res.writeHead(200, { 'content-type': TYPES[extname(rel)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(5222, '127.0.0.1', r));
const base = 'http://127.0.0.1:5222/endpaper/';

let failed = false;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failed = true; };
const ascii = (s) => String(s).replace(/[^\x20-\x7e]/g, '?');

async function open(browser, opts) {
  const ctx = await browser.newContext({ acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  return { ctx, page, errors };
}
const ready = (page, timeout = 90000) => page.waitForFunction(() => window.endpaper && (window.endpaper.ready || window.endpaper.error), null, { timeout });
const W = (page, fn, arg) => page.evaluate(fn, arg);
const state = (page) => W(page, () => window.endpaper.state());
const run = (page, s) => W(page, (sec) => window.endpaper.run(sec), s);

// Mean colour and spread of the bath as drawn on screen, from a small copy of the canvas.
const picture = (page) => W(page, () => {
  window.endpaper.run(0.05);
  const src = document.getElementById('bath');
  const c = document.createElement('canvas');
  c.width = 160; c.height = 100;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0, 160, 100);
  const d = g.getImageData(0, 0, 160, 100).data;
  let sum = 0, sq = 0;
  const seen = new Set();
  for (let i = 0; i < d.length; i += 4) {
    const v = d[i] + d[i + 1] + d[i + 2];
    sum += v; sq += v * v;
    seen.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4));
  }
  const n = d.length / 4;
  return { mean: sum / n, sd: Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)), colours: seen.size };
});

// Where a point of the sheet (in sheet units) is on the page, in CSS px.
const at = (page, x, y) => W(page, ([sx, sy]) => {
  const b = window.endpaper.bench;
  const dpr = document.getElementById('bath').width / innerWidth;
  return { x: (b.view.x + sx * b.view.scale) / dpr, y: (b.view.y + sy * b.view.scale) / dpr };
}, [x, y]);

async function drag(page, pts, steps = 12) {
  const p0 = await at(page, pts[0][0], pts[0][1]);
  await page.mouse.move(p0.x, p0.y);
  await page.mouse.down();
  for (let i = 1; i < pts.length; i++) {
    const p = await at(page, pts[i][0], pts[i][1]);
    await page.mouse.move(p.x, p.y, { steps });
  }
  await page.mouse.up();
}
const tool = (page, name) => page.click(`#dock button[aria-label="${name}"]`);

// The central directory of a zip: names and sizes, and each entry's CRC checked.
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function readZip(buf) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = buf.length - 22;
  while (eocd >= 0 && view.getUint32(eocd, true) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('no end of central directory');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const files = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('bad central entry');
    const crc = view.getUint32(p + 16, true);
    const size = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extra = view.getUint16(p + 30, true);
    const comment = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const lName = view.getUint16(local + 26, true);
    const lExtra = view.getUint16(local + 28, true);
    const data = buf.subarray(local + 30 + lName + lExtra, local + 30 + lName + lExtra + size);
    files.push({ name, size, ok: crc32(data) === crc, data });
    p += 46 + nameLen + extra + comment;
  }
  return files;
}
// A binary STL: triangle count against file length, and whether every edge is shared by two
// triangles in opposite directions (vertices matched exactly as written).
function stlClosed(buf) {
  const n = buf.readUInt32LE(80);
  if (buf.length !== 84 + 50 * n) return { triangles: n, sized: false, closed: false };
  const ids = new Map();
  const id = (o) => {
    const key = buf.toString('latin1', o, o + 12);
    let v = ids.get(key);
    if (v === undefined) { v = ids.size; ids.set(key, v); }
    return v;
  };
  const edges = new Map();
  const uses = new Map();
  for (let t = 0; t < n; t++) {
    const o = 84 + 50 * t + 12;
    const a = id(o), b = id(o + 12), c = id(o + 24);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const key = u < v ? `${u},${v}` : `${v},${u}`;
      edges.set(key, (edges.get(key) ?? 0) + (u < v ? 1 : -1));
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }
  // With points that coincide joined, as a slicer joins them: every edge must be used exactly
  // twice, once each way.
  let open = 0;
  let shared = 0;
  for (const [, v] of edges) if (v !== 0) open++;
  for (const c of uses.values()) if (c !== 2) shared++;
  return { triangles: n, sized: true, closed: open === 0, sound: open === 0 && shared === 0 };
}
// Decode an 8-bit RGB PNG written with one filter type per row (none, sub or up).
function decodePng(buf) {
  const width = buf.readUInt32BE(16), height = buf.readUInt32BE(20);
  const channels = buf[25] === 2 ? 3 : 4;
  const idat = [];
  let p = 8;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('latin1', p + 4, p + 8);
    if (type === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const left = x >= channels ? out[y * stride + x - channels] : 0;
      const up = y > 0 ? out[(y - 1) * stride + x] : 0;
      out[y * stride + x] = (v + (f === 1 ? left : f === 2 ? up : 0)) & 255;
    }
  }
  return { width, height, channels, pixels: out };
}

const gpu = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
try {
  // ------------------------------------------------------------------ desktop
  {
    const { ctx, page, errors } = await open(gpu, { viewport: { width: 1440, height: 900 } });
    const t0 = Date.now();
    await page.goto(`${base}?show=0`);
    await ready(page);
    const boot = await W(page, () => ({ error: window.endpaper.error ?? null }));
    check(!boot.error, `desktop: boots from a subfolder in ${Date.now() - t0} ms${boot.error ? ` (${ascii(boot.error)})` : ''}`);
    const bare = await picture(page);
    check(bare.mean > 60 && bare.colours > 8, `desktop: the bench and the bare bath are drawn (${bare.colours} colours)`);

    // Tools, by pointer.
    await tool(page, 'Drop');
    let p = await at(page, 0.5, 0.5);
    await page.mouse.click(p.x, p.y);
    await run(page, 0.6);
    let s = await state(page);
    check(s.gestures === 1 && s.ops === 1, 'desktop: a click lets one drop fall');
    const r1 = await W(page, () => window.endpaper.bench.ops[0].r);
    p = await at(page, 0.9, 0.5);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await run(page, 1.6);
    await page.mouse.up();
    await run(page, 0.2);
    const r2 = await W(page, () => window.endpaper.bench.ops[1].r);
    check(r2 > r1 * 1.5, `desktop: holding makes a bigger drop (${r1.toFixed(3)} then ${r2.toFixed(3)})`);
    const withDrops = await picture(page);
    check(Math.abs(withDrops.mean - bare.mean) > 1, 'desktop: the drops show on the bath');

    await page.click('#dock .jar >> nth=1');
    await tool(page, 'Sprinkle');
    await drag(page, [[0.3, 0.3], [0.6, 0.35], [0.9, 0.3]], 6);
    await run(page, 1);
    s = await state(page);
    check(s.ops > 12, `desktop: dragging the brush sprinkles droplets (${s.ops} operations)`);
    await page.click('#dock button[title^="Throw"]');
    await run(page, 2.5);
    const afterThrow = (await state(page)).ops;
    check(afterThrow > s.ops + 50, `desktop: Throw covers the bath (${afterThrow} operations)`);

    await tool(page, 'Stylus');
    await drag(page, [[0.2, 0.7], [0.7, 0.75], [1.2, 0.6]]);
    s = await state(page);
    const afterStylus = s.ops;
    check(afterStylus > afterThrow + 20, `desktop: the stylus draws a stroke (${afterStylus - afterThrow} steps)`);
    await tool(page, 'Rake');
    await drag(page, [[0.3, 0.2], [0.35, 0.5], [0.3, 0.85]]);
    s = await state(page);
    const rows = await W(page, () => window.endpaper.bench.ops.filter((o) => o.kind === 'row').length);
    check(rows > 10, `desktop: the rake draws an endless row of pins (${rows} steps)`);
    await tool(page, 'Comb');
    const beforeComb = s.gestures;
    await drag(page, [[0.4, 0.5], [0.9, 0.52]]);
    await run(page, 2.5);
    s = await state(page);
    const comb = await W(page, () => window.endpaper.bench.ops.findLast((o) => o.kind === 'comb'));
    check(s.gestures === beforeComb + 1 && comb && Math.abs(comb.angle) < 1e-9 && comb.travel >= 1e6, 'desktop: a swipe pulls the comb straight through, to the end');
    await tool(page, 'Curl');
    p = await at(page, 0.7, 0.4);
    await page.mouse.click(p.x, p.y);
    await run(page, 0.8);
    const swirl = await W(page, () => window.endpaper.bench.ops.findLast((o) => o.kind === 'swirl'));
    check(swirl && Math.abs(swirl.theta - 2 * Math.PI) < 0.2, 'desktop: a touch of the curl makes one full turn');

    const full = await state(page);
    await page.keyboard.press('Control+z');
    await run(page, 0.3);
    const undone = await state(page);
    await page.keyboard.press('Control+y');
    await run(page, 0.3);
    const redone = await state(page);
    check(undone.gestures === full.gestures - 1 && redone.gestures === full.gestures && redone.ops === full.ops, 'desktop: undo and redo');
    check(await W(page, () => window.endpaper.faithful()), 'desktop: the piece, saved and read back, gives exactly the operations on the bath');
    const agree0 = await W(page, () => window.endpaper.agree(96));
    check(agree0.differ <= agree0.points * 0.01, `desktop: shader and reference agree on a hand-made bath (${agree0.differ} of ${agree0.points} points differ)`);
    await page.selectOption('#dock select', 'peacock');
    const recoloured = await W(page, () => window.endpaper.bench.piece.palette.inks[0].name);
    check(recoloured === 'Teal', 'desktop: changing the set of colours recolours the bath');
    await page.click('#dock button[aria-label="Skim the bath clean"]');
    await run(page, 0.3);
    check((await state(page)).gestures === 0, 'desktop: skimming clears the bath');

    // A bath cleared by one press comes back with one Undo, and the key that pressed Skim
    // cannot press it again once the visitor is back at work on the bath.
    await page.click('#dock button[title^="Throw"]');
    await run(page, 2.5);
    await page.click('#dock button[aria-label="Rock the sheet as it is laid"]');
    const before = await W(page, () => ({ saved: window.endpaper.saved(), ops: JSON.stringify(window.endpaper.bench.ops) }));
    await page.click('#dock button[aria-label="Skim the bath clean"]');
    await run(page, 0.3);
    check((await state(page)).gestures === 0 && !(await page.locator('#dock button[aria-label="Undo"]').isDisabled()), 'desktop: after Skim the bath is clean and Undo is offered');
    await page.click('#dock button[aria-label="Undo"]');
    await run(page, 0.3);
    const after = await W(page, () => ({ saved: window.endpaper.saved(), ops: JSON.stringify(window.endpaper.bench.ops), rock: document.querySelector('#dock button[aria-label="Rock the sheet as it is laid"]').getAttribute('aria-pressed') }));
    check(after.saved === before.saved && after.ops === before.ops && after.rock === 'true', 'desktop: Undo brings the cleared bath back: the same piece, operation for operation, colours and laying included');
    // A drop still under the finger is taken back by Undo, not left behind.
    await page.click('#dock button[aria-label="Skim the bath clean"]');
    await page.click('#dock button[aria-label="Undo"]');
    await page.click('#dock button[aria-label="Skim the bath clean"]');
    await page.click('#dock button[aria-label="Skim the bath clean"]');
    await run(page, 0.3);
    check(await W(page, () => window.endpaper.bench.canUndo), 'desktop: skimming a clean bath does not throw the shelved one away');
    await tool(page, 'Drop');
    p = await at(page, 0.5, 0.5);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await run(page, 0.5);
    await page.keyboard.press('Control+z');
    await page.mouse.up();
    await run(page, 0.5);
    s = await state(page);
    check(s.gestures === 0 && s.ops === 0, 'desktop: Undo while a drop is held takes that drop back');
    await page.click('#dock button[aria-label="Skim the bath clean"]');
    await tool(page, 'Drop');
    p = await at(page, 0.5, 0.5);
    await page.mouse.click(p.x, p.y);
    await run(page, 0.6);
    await page.keyboard.press('Space');
    await page.keyboard.press('Enter');
    await run(page, 0.3);
    check((await state(page)).gestures === 1, 'desktop: Space and Enter after working on the bath do not press the last button again');
    const reach = await W(page, () => ({ dock: document.getElementById('dock').inert, bar: document.getElementById('printbar').inert, drawer: document.getElementById('drawer').inert }));
    check(!reach.dock && reach.bar && reach.drawer, 'desktop: on the bath, the print buttons and the closed panel are out of the keyboard\'s reach');
    await page.click('#dock button[aria-label="Skim the bath clean"]');
    await run(page, 0.3);

    // Hurried hands: two taps before the first drop has spread, then a tool changed mid-press.
    await tool(page, 'Drop');
    p = await at(page, 0.4, 0.4);
    await page.mouse.click(p.x, p.y);
    p = await at(page, 0.8, 0.6);
    await page.mouse.click(p.x, p.y);
    await run(page, 0.8);
    const taps = await W(page, () => window.endpaper.bench.ops.map((o) => o.r));
    check(taps.length === 2 && taps.every((r) => Math.abs(r - 0.055) < 1e-9), `desktop: two quick taps both get their full spread (${taps.map((r) => r.toFixed(3)).join(', ')})`);
    p = await at(page, 1.0, 0.3);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await run(page, 0.5);
    await page.keyboard.press('3');
    await page.mouse.up();
    await run(page, 0.5);
    s = await state(page);
    check(s.gestures === 3 && s.ops === 3 && await W(page, () => window.endpaper.faithful()), 'desktop: a drop is kept when the tool is changed while it is held');
    await page.keyboard.press('Control+z');
    await page.click('#dock .primary');
    await run(page, 4.5);
    await page.keyboard.press('Control+y');
    await page.click('#printbar >> text=Back to the bath');
    await run(page, 0.2);
    check(await W(page, () => window.endpaper.bench.canRedo), 'desktop: redo pressed while the print is up is not thrown away');
    await page.click('#dock button[aria-label="Skim the bath clean"]');
    await run(page, 0.3);

    // Every paper in the pattern book: on the bath, and the shader against the reference.
    await page.click('#top button[aria-label="The pattern book"]');
    await page.waitForSelector('#drawer.open .recipe');
    const recipes = await page.locator('#drawer .recipe').count();
    check(recipes === 11, `desktop: the pattern book lists ${recipes} papers`);
    await page.waitForFunction(() => [...document.querySelectorAll('#drawer .recipe canvas')].every((c) => {
      const g = c.getContext('2d');
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let lo = 255, hi = 0;
      for (let i = 0; i < d.length; i += 16) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); }
      return hi - lo > 30;
    }), null, { timeout: 60000 }).then(() => check(true, 'desktop: every paper in the book has its picture'), () => check(false, 'desktop: every paper in the book has its picture'));
    const names = await page.locator('#drawer .recipe h4').evaluateAll((els) => els.map((e) => e.firstChild.textContent));
    let worst = 0;
    let worstName = '';
    for (let i = 0; i < recipes; i++) {
      if (!(await page.locator('#drawer.open').count())) await page.click('#top button[aria-label="The pattern book"]');
      await page.locator('#drawer .recipe').nth(i).locator('text=On the bath now').click();
      const st = await state(page);
      const a = await W(page, () => window.endpaper.agree(72));
      const frac = a.differ / a.points;
      if (frac > worst) { worst = frac; worstName = names[i]; }
      if (st.gestures < 3 || frac > 0.02) check(false, `desktop: ${ascii(names[i])} (${st.gestures} gestures, ${a.differ} of ${a.points} points differ)`);
    }
    check(worst <= 0.02, `desktop: all ${recipes} papers go on the bath, shader and reference agreeing (worst ${(worst * 100).toFixed(2)}% of points, ${ascii(worstName)})`);

    // Stone uses a set of seven inks. Changing to a set of six keeps the seventh, and the paper still saves.
    await page.click('#top button[aria-label="The pattern book"]');
    await page.locator('#drawer .recipe').nth(0).locator('text=On the bath now').click();
    await page.selectOption('#dock select', 'bindery');
    const fewer = await W(page, () => ({ inks: window.endpaper.bench.piece.palette.inks.length, faithful: window.endpaper.faithful(), jars: document.querySelectorAll('#dock .jar').length, set: document.querySelector('#dock select').value }));
    check(fewer.inks === 7 && fewer.faithful && fewer.jars === 8 && fewer.set === 'custom', `desktop: a set with fewer inks keeps the ink still on the bath (${fewer.inks} inks, set shown as "${fewer.set}")`);

    await page.click('#top button[aria-label="The pattern book"]');
    await page.locator('#drawer .recipe', { hasText: 'Spanish wave' }).locator('text=On the bath now').click();
    check(await W(page, () => /"lay":/.test(window.endpaper.saved())), 'desktop: the Spanish wave put on the bath is saved as a sheet to be rocked');

    // The Spanish wave, watched being made, is handed over with the sheet still to be rocked.
    await page.click('#top button[aria-label="The pattern book"]');
    await page.locator('#drawer .recipe', { hasText: 'Spanish wave' }).locator('text=Watch it made').click();
    for (let i = 0; i < 40 && (await state(page)).show; i++) await run(page, 2);
    const handed = await W(page, () => ({ show: window.endpaper.state().show, lay: !!window.endpaper.bench.piece.lay, pressed: document.querySelector('#dock button[aria-label="Rock the sheet as it is laid"]').getAttribute('aria-pressed') }));
    check(!handed.show && handed.lay && handed.pressed === 'true', 'desktop: the Spanish wave, watched being made, is handed over to be laid rocked');
    await page.click('#top button[aria-label="The pattern book"]');
    await page.locator('#drawer .recipe').nth(recipes - 1).locator('text=On the bath now').click();

    // The exact pass replaces the folded labels when the bath is left alone.
    await page.waitForFunction(() => { window.endpaper.run(0.1); return window.endpaper.state().settled; }, null, { timeout: 60000 })
      .then(() => check(true, 'desktop: the bath settles to its exact picture'), () => check(false, 'desktop: the bath settles to its exact picture'));

    // The paper.
    const bathPic = await picture(page);
    await page.click('#dock .primary');
    await run(page, 1);
    check((await state(page)).mode === 'laying', 'desktop: the sheet is laid');
    await run(page, 3.4);
    check((await state(page)).mode === 'print', 'desktop: the sheet is lifted and the print shown');
    await page.waitForFunction(() => { window.endpaper.run(0.05); return !window.endpaper.bench.needsFrame; }, null, { timeout: 60000 }).catch(() => {});
    const printPic = await picture(page);
    check(printPic.colours > 20 && Math.abs(printPic.mean - bathPic.mean) < 200, `desktop: the print is drawn (${printPic.colours} colours)`);

    // A saved picture is the print, and the print is the mirror image of the bath.
    const png = Buffer.from(await W(page, async () => {
      const blob = await window.endpaper.picture({ longSide: 480, grain: 0, samples: 1 });
      return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }));
    const img = decodePng(png);
    const mirror = await W(page, ({ w, h }) => {
      const b = window.endpaper.bench;
      const sheet = b.piece.sheet;
      const labels = b.renderer.traceLabels([0, 0, sheet.w, sheet.h], w, h, false);
      return { labels: Array.from(labels), inks: b.piece.palette.inks.map((k) => k.rgb), paper: b.piece.palette.paper };
    }, { w: img.width, h: img.height });
    // Ink lies on the paper at between 93% and 98% cover (each drop its own); the pixel must
    // fall between those two mixtures of ink and paper, made in linear light.
    const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const srgb = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
    let match = 0;
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const l = mirror.labels[y * img.width + (img.width - 1 - x)];
        const o = (y * img.width + x) * img.channels;
        let ok = true;
        for (let c = 0; c < 3; c++) {
          const paper = lin(mirror.paper[c]);
          const ink = l === 255 ? paper : lin(mirror.inks[l][c]);
          const a = srgb(paper + (ink - paper) * 0.93);
          const b = srgb(paper + (ink - paper) * 0.98);
          if (img.pixels[o + c] < Math.min(a, b) - 3 || img.pixels[o + c] > Math.max(a, b) + 3) ok = false;
        }
        if (ok) match++;
      }
    }
    const frac = match / (img.width * img.height);
    check(png.subarray(1, 4).toString('latin1') === 'PNG' && img.width === 480 && frac > 0.995, `desktop: a saved picture decodes to the mirror image of the bath (${img.width} x ${img.height}, ${(frac * 100).toFixed(1)}% of pixels match)`);

    await page.click('#printbar >> text=Save the picture');
    await page.click('#drawer .choice button >> nth=2');
    const [pic] = await Promise.all([page.waitForEvent('download', { timeout: 180000 }), page.click('#drawer >> text=Save the PNG')]);
    const picBuf = await readFile(await pic.path());
    check(pic.suggestedFilename() === 'endpaper-3508x2481.png' || /^endpaper-3508x248\d\.png$/.test(pic.suggestedFilename()), `desktop: Save the picture downloads an A4 print (${pic.suggestedFilename()}, ${(picBuf.length / 1048576).toFixed(1)} MB)`);
    check(picBuf.readUInt32BE(16) === 3508 && picBuf.includes(Buffer.from('pHYs')), 'desktop: the A4 picture is 3508 px wide and carries its print resolution');
    await page.click('#drawer header button');

    // Make it real.
    await page.click('#printbar >> text=Make it real');
    const kinds = ['outline', 'hatch', 'layers', 'inlay', 'relief'];
    for (let i = 0; i < kinds.length; i++) {
      await page.click(`#drawer .choice button >> nth=${i}`);
      await page.click('#drawer .field .pill.dark >> nth=0');
      const okBtn = await page.waitForSelector('#drawer button:has-text("Download"):visible', { timeout: 180000 }).catch(() => null);
      if (!okBtn) { check(false, `desktop: make ${kinds[i]}: ${ascii(await page.locator('#drawer .report').first().textContent())}`); continue; }
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#drawer button:has-text("Download")')]);
      const buf = await readFile(await dl.path());
      const report = ascii(await page.locator('#drawer .report').nth(1).textContent());
      if (i < 3) {
        const text = buf.toString('utf8');
        const paths = (text.match(/<path /g) ?? []).length;
        check(text.startsWith('<?xml') || text.startsWith('<svg'), `desktop: make ${kinds[i]}: an SVG with ${paths} paths (${(buf.length / 1024).toFixed(0)} kB)`);
        check(paths > 10 && /width="[\d.]+mm"/.test(text) && !/NaN|Infinity/.test(text), `desktop: make ${kinds[i]}: sized in millimetres, no bad numbers`);
      } else {
        const files = readZip(buf);
        const stls = files.filter((f) => f.name.endsWith('.stl'));
        const closed = stls.map((f) => stlClosed(f.data));
        check(files.every((f) => f.ok) && files.some((f) => f.name === 'README.txt'), `desktop: make ${kinds[i]}: a zip of ${files.length} files, every checksum good`);
        check(stls.length >= 1 && closed.every((c) => c.sized && c.sound), `desktop: make ${kinds[i]}: ${stls.length} STL, ${closed.reduce((a, c) => a + c.triangles, 0)} triangles; read back with coincident points joined, every edge is shared by exactly two faces`);
        check(/closed solid: yes/i.test(report) && !/touches itself|left out|left flat/.test(report), `desktop: make ${kinds[i]}: the page reports the solids closed, touching themselves nowhere`);
      }
    }
    await page.click('#drawer .choice button >> nth=0');
    await page.click('#drawer .field .pill.dark >> nth=0');
    await page.click('#drawer .choice button >> nth=3');
    await page.waitForTimeout(1500);
    const stale = await W(page, () => ({ download: [...document.querySelectorAll('#drawer button')].some((b) => b.textContent === 'Download' && !b.hidden), status: document.querySelector('#drawer .report').textContent }));
    check(!stale.download && stale.status === '', 'desktop: changing what to make drops the file that was being prepared');
    await page.click('#drawer header button');

    // Keep it, then put it back on the bath.
    const kept = await state(page);
    await page.click('#printbar >> text=Keep it');
    await page.waitForSelector('#drawer .kept img', { timeout: 30000 });
    check(await page.locator('#drawer .kept img').count() === 1, 'desktop: Keep it keeps the paper');
    await page.click('#drawer header button');
    await page.click('#printbar >> text=New sheet');
    await run(page, 0.2);
    check((await state(page)).gestures === 0 && (await state(page)).mode === 'bath', 'desktop: New sheet returns to a clean bath');
    await page.click('#top button[aria-label="Papers you have kept"]');
    await page.click('#drawer .kept img');
    await run(page, 0.2);
    const back = await state(page);
    check(back.gestures === kept.gestures && back.ops === kept.ops, `desktop: a kept paper goes back on the bath as it was (${back.gestures} gestures)`);
    await page.click('#top button[aria-label="Papers you have kept"]');
    await page.click('#drawer .kept figcaption button');
    check(await page.locator('#drawer .kept img').count() === 1, 'desktop: one press does not remove a kept paper');
    await page.click('#drawer .kept figcaption button');
    await page.waitForFunction(() => !document.querySelector('#drawer .kept img'), null, { timeout: 10000 }).catch(() => {});
    check(await page.locator('#drawer .kept img').count() === 0, 'desktop: a kept paper can be removed');
    await page.click('#drawer header button');

    // The show.
    await page.click('#top .nav >> nth=1');
    await run(page, 6);
    let sh = await state(page);
    check(sh.show && sh.ops > 5, `desktop: the show throws colour by itself (${ascii(sh.recipe)}, ${sh.ops} operations)`);
    for (let i = 0; i < 40 && (await state(page)).mode !== 'print'; i++) await run(page, 3);
    sh = await state(page);
    check(sh.mode === 'print' && sh.show, 'desktop: the show lays the paper and lifts the print');
    // Stopped while the print is up, the print's own buttons must come back.
    check(await page.locator('#top .nav >> nth=1').getAttribute('aria-label') === 'Stop the show', 'desktop: while the show runs its button says Stop');
    await page.click('#top .nav >> nth=1');
    await page.waitForTimeout(500);
    const bar = await W(page, () => ({ off: document.getElementById('printbar').classList.contains('off'), mode: window.endpaper.state().mode, show: window.endpaper.state().show }));
    check(!bar.off && bar.mode === 'print' && !bar.show, 'desktop: stopping the show on a print leaves the print and its buttons');
    await page.click('#top .nav >> nth=1');
    for (let i = 0; i < 40 && (await state(page)).mode !== 'print'; i++) await run(page, 3);
    for (let i = 0; i < 10 && (await state(page)).mode !== 'bath'; i++) await run(page, 2);
    await run(page, 5);
    p = await at(page, 0.5, 0.5);
    await page.mouse.click(p.x, p.y);
    await run(page, 0.5);
    sh = await state(page);
    check(!sh.show && sh.mode === 'bath' && sh.ops > 0, 'desktop: a touch on the bath stops the show and leaves the bath to the visitor');
    await run(page, 3);
    check(await W(page, () => window.endpaper.faithful()), 'desktop: a bath taken over from the show saves as it stands');

    // Sound and the about page.
    await page.click('#top button[aria-label="Sounds of the bath"]');
    await page.click('#top button[aria-label="Music that follows the work"]');
    await page.waitForFunction(() => window.endpaper.audio().running, null, { timeout: 15000 }).then(
      () => check(true, 'desktop: sounds and music turn on'), () => check(false, 'desktop: sounds and music turn on'));
    await tool(page, 'Drop');
    p = await at(page, 0.3, 0.3);
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(600);
    await page.click('#top button[aria-label="About Endpaper"]');
    const about = await page.locator('#drawer .body').textContent();
    check(/Marbled paper is made on water/.test(about), 'desktop: the about page opens');
    const link = await page.locator('#drawer a[href="../"]').count();
    check(link === 1, 'desktop: the about page links back to the series with a relative address');
    await page.keyboard.press('Escape');
    check(errors.length === 0, `desktop: no page errors${errors.length ? `: ${ascii(errors.slice(0, 3).join(' | '))}` : ''}`);
    await ctx.close();
  }

  // ------------------------------------------------------------------ phone
  {
    const { ctx, page, errors } = await open(gpu, { viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await page.goto(`${base}?show=0`);
    await ready(page);
    const layout = await W(page, () => {
      const b = window.endpaper.bench;
      const dock = document.getElementById('dock').getBoundingClientRect();
      const dpr = document.getElementById('bath').width / innerWidth;
      const trayBottom = (b.view.y + (b.piece.sheet.h + 0.12) * b.view.scale) / dpr;
      const over = [...document.querySelectorAll('#dock button, #dock select, #top button')].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1);
      }).length;
      return { sheet: b.piece.sheet, scroll: document.documentElement.scrollWidth - innerWidth, trayBottom, dockTop: dock.top, over, sheetPx: b.view.scale * b.piece.sheet.w / dpr };
    });
    check(layout.sheet.h > layout.sheet.w, 'phone: the sheet stands upright');
    check(layout.scroll <= 0 && layout.over === 0, `phone: every control is on screen (${layout.over} outside)`);
    check(layout.trayBottom <= layout.dockTop + 2 && layout.sheetPx > 180, `phone: the tray sits above the dock (sheet ${Math.round(layout.sheetPx)} px wide)`);
    const p = await at(page, 0.5, 0.6);
    await page.touchscreen.tap(p.x, p.y);
    await run(page, 0.6);
    check((await state(page)).gestures === 1, 'phone: a tap lets a drop fall');
    await page.tap('#top button[aria-label="The pattern book"]');
    await page.waitForSelector('#drawer.open .recipe');
    await page.locator('#drawer .recipe').nth(3).locator('text=On the bath now').tap();
    const st = await state(page);
    check(st.gestures > 5, `phone: a paper from the book goes on the bath (${st.ops} operations)`);
    await page.tap('#dock .primary');
    await run(page, 4.5);
    check((await state(page)).mode === 'print', 'phone: the paper is laid and the print shown');
    await page.waitForTimeout(600);
    const bar = await W(page, () => [...document.querySelectorAll('#printbar button')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
    }).length);
    check(bar === 0, 'phone: every button under the print is on screen');
    const size = await W(page, async () => (await window.endpaper.picture({ longSide: 1600, grain: 1 })).size);
    check(size > 100000, `phone: a picture is traced and encoded (${(size / 1048576).toFixed(1)} MB)`);
    check(errors.length === 0, `phone: no page errors${errors.length ? `: ${ascii(errors.slice(0, 3).join(' | '))}` : ''}`);
    await ctx.close();
  }

  // ------------------------------------------------------------------ widths
  {
    const { ctx, page, errors } = await open(gpu, { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.goto(`${base}?make=getgel`);
    await ready(page);
    const outside = [];
    for (const [w, h] of [[320, 568], [360, 640], [768, 1024], [800, 600], [822, 1180], [844, 390], [1000, 700], [1280, 680]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(150);
      const r = await W(page, () => {
        const b = window.endpaper.bench;
        const dpr = document.getElementById('bath').width / innerWidth;
        const lost = [...document.querySelectorAll('#top button, #dock button, #dock select')].filter((e) => {
          const q = e.getBoundingClientRect();
          // The dock on a phone turned sideways scrolls; everything else must be in view.
          const scrolls = getComputedStyle(document.getElementById('dock')).overflowX === 'auto' && e.closest('#dock');
          return q.width > 0 && !scrolls && (q.left < -1 || q.right > innerWidth + 1 || q.top < -1 || q.bottom > innerHeight + 1);
        }).length;
        return { lost, sheet: Math.round(Math.min(b.piece.sheet.w, b.piece.sheet.h) * b.view.scale / dpr) };
      });
      if (r.lost || r.sheet < 100) outside.push(`${w}x${h}: ${r.lost} controls out of view, sheet ${r.sheet} px`);
    }
    check(outside.length === 0, `widths: every control in view from 320 to 1280 px wide${outside.length ? ` (${outside.join('; ')})` : ''}`);
    check(errors.length === 0, `widths: no page errors${errors.length ? `: ${ascii(errors.slice(0, 3).join(' | '))}` : ''}`);
    await ctx.close();
  }
} finally {
  await gpu.close();
}

// ------------------------------------------------------------------ software renderer
{
  const soft = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const { ctx, page, errors } = await open(soft, { viewport: { width: 900, height: 640 } });
    await page.goto(`${base}?make=stone`);
    await ready(page, 180000);
    const boot = await W(page, () => ({ error: window.endpaper.error ?? null }));
    const pic = await picture(page);
    check(!boot.error && pic.colours > 20, `software renderer: boots and draws a paper (${pic.colours} colours)`);
    const a = await W(page, () => window.endpaper.agree(48));
    check(a.differ <= a.points * 0.02, `software renderer: shader and reference agree (${a.differ} of ${a.points} points differ)`);
    check(errors.length === 0, `software renderer: no page errors${errors.length ? `: ${ascii(errors.slice(0, 3).join(' | '))}` : ''}`);
    await ctx.close();
  } finally {
    await soft.close();
  }
}

server.close();
console.log(failed ? 'smoke: FAIL' : 'smoke: PASS');
process.exit(failed ? 1 : 0);

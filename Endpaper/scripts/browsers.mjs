// PURPOSE: Boot Endpaper in Playwright's Firefox and WebKit builds (the latter a stand-in for
//          Safari) and check that it starts, draws the bath, puts a paper from the pattern book
//          on it with the shader agreeing with the reference, lays the paper, traces and encodes
//          a picture, prepares a plotter file in the worker, and raises no page errors.
// USAGE:   node scripts/browsers.mjs [--base http://127.0.0.1:5221]   (a running server)
//          Needs `npx playwright install firefox webkit` once.
// OUTPUT:  one ASCII line per check and "browsers: PASS" or "browsers: FAIL"; exit 0 / 1.
// VERSION HISTORY:
//   1.0  2026-11-28  Initial release.
import { firefox, webkit } from 'playwright';

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : def; };
const base = arg('base', 'http://127.0.0.1:5221');
const ascii = (s) => String(s).replace(/[^\x20-\x7e]/g, '?');
let failed = false;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) failed = true; };

for (const [name, type] of [['firefox', firefox], ['webkit', webkit]]) {
  let browser;
  try {
    browser = await type.launch({ headless: true });
  } catch (e) {
    check(false, `${name}: could not launch (${ascii(e.message).slice(0, 120)})`);
    continue;
  }
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    await page.goto(`${base}/?make=nonpareil&seed=3`);
    await page.waitForFunction(() => window.endpaper && (window.endpaper.ready || window.endpaper.error), null, { timeout: 120000 });
    const boot = await page.evaluate(() => ({ error: window.endpaper.error ?? null, state: window.endpaper.error ? null : window.endpaper.state() }));
    check(!boot.error && boot.state.ops > 100, `${name}: boots with a paper on the bath${boot.error ? ` (${ascii(boot.error)})` : ` (${boot.state.ops} operations)`}`);
    if (boot.error) continue;
    const pic = await page.evaluate(() => {
      window.endpaper.run(0.1);
      const c = document.createElement('canvas');
      c.width = 160; c.height = 100;
      const g = c.getContext('2d');
      g.drawImage(document.getElementById('bath'), 0, 0, 160, 100);
      const d = g.getImageData(0, 0, 160, 100).data;
      const seen = new Set();
      for (let i = 0; i < d.length; i += 4) seen.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4));
      return seen.size;
    });
    check(pic > 30, `${name}: the bath is drawn (${pic} colours)`);
    const a = await page.evaluate(() => window.endpaper.agree(64));
    check(a.differ <= a.points * 0.02, `${name}: shader and reference agree (${a.differ} of ${a.points} points differ)`);
    await page.click('#dock .primary');
    await page.evaluate(() => window.endpaper.run(4.5));
    check((await page.evaluate(() => window.endpaper.state().mode)) === 'print', `${name}: the paper is laid and the print shown`);
    const size = await page.evaluate(async () => {
      const blob = await window.endpaper.picture({ longSide: 1200, grain: 1 });
      const head = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
      return { size: blob.size, png: head[1] === 80 && head[2] === 78 && head[3] === 71 };
    });
    check(size.png && size.size > 100000, `${name}: a picture is traced and encoded as PNG (${(size.size / 1048576).toFixed(1)} MB)`);
    await page.click('#printbar >> text=Make it real');
    await page.click('#drawer .field .pill.dark >> nth=0');
    const made = await page.waitForSelector('#drawer button:has-text("Download"):visible', { timeout: 180000 }).then(() => true, () => false);
    const report = made ? await page.locator('#drawer .report').nth(1).textContent() : await page.locator('#drawer .report').first().textContent();
    check(made && /strokes of the pen/.test(report), `${name}: the worker prepares a plotter file (${ascii(report.split('\n').slice(1, 3).join('; '))})`);
    check(errors.length === 0, `${name}: no page errors${errors.length ? `: ${ascii(errors.slice(0, 3).join(' | '))}` : ''}`);
  } catch (e) {
    check(false, `${name}: ${ascii(e.message).slice(0, 200)}`);
  } finally {
    await browser.close();
  }
}
console.log(failed ? 'browsers: FAIL' : 'browsers: PASS');
process.exit(failed ? 1 : 0);

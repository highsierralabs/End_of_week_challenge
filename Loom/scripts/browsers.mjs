// PURPOSE: Boot Loom in Playwright's Firefox and WebKit builds (the latter a stand-in for Safari)
//          and check that it starts, draws a picture, weaves a pick with the animation, loads a
//          historical draft, drapes a scarf off the loom, and passes its validation page, with no
//          page errors.
// USAGE:   node scripts/browsers.mjs [--base http://127.0.0.1:5211]   (a running server)
//          Needs `npx playwright install firefox webkit` once.
// OUTPUT:  one ASCII line per check and "browsers: PASS" or "browsers: FAIL"; exit 0 / 1.
// VERSION HISTORY:
//   1.0  2026-11-28  Initial release.
import { firefox, webkit } from 'playwright';

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : def; };
const base = arg('base', 'http://127.0.0.1:5211');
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
    await page.goto(`${base}/`);
    await page.waitForFunction(() => window.loom && (window.loom.ready || window.loom.error), null, { timeout: 120000 });
    const boot = await page.evaluate(() => ({ error: window.loom.error ?? null, gl: !!window.loom.stage }));
    const pic = await page.evaluate(() => {
      const { stage } = window.loom;
      stage.frame(0);
      const c = document.createElement('canvas');
      c.width = 160; c.height = 100;
      const g = c.getContext('2d');
      g.drawImage(stage.canvas, 0, 0, 160, 100);
      const d = g.getImageData(0, 0, 160, 100).data;
      let sum = 0, sq = 0;
      for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += v; sq += v * v; }
      const n = d.length / 4;
      return { mean: sum / n, spread: Math.sqrt(sq / n - (sum / n) ** 2) };
    });
    check(!boot.error && boot.gl && pic.spread > 8, `${name}: boots and draws (spread ${pic.spread.toFixed(0)})${boot.error ? ` ${ascii(boot.error)}` : ''}`);
    await page.click('.transport .weave');
    await page.waitForFunction(() => window.loom.model.cloth.length === 1 && !window.loom.loom.busy, null, { timeout: 20000 }).catch(() => {});
    check((await page.evaluate(() => window.loom.model.cloth.length)) === 1, `${name}: weaves a pick`);
    await page.click('.book .card[data-id="whigrose"]');
    const w = await page.evaluate(() => { for (let i = 0; i < 200; i++) window.loom.model.weave(); return { name: window.loom.model.draft.name, n: window.loom.model.cloth.length }; });
    check(/Whig Rose/.test(w.name) && w.n === 200, `${name}: a historical draft loads and weaves (${ascii(w.name)})`);
    await page.evaluate(() => { window.loom.offLoom.show('scarf'); window.loom.offLoom.settleNow(6); });
    await page.waitForTimeout(600);
    const scarf = await page.evaluate(() => { const p = window.loom.offLoom.cloth.pos; let ok = true; for (const x of p) if (!Number.isFinite(x)) { ok = false; break; } return ok; });
    check(scarf, `${name}: a scarf drapes off the loom`);
    check(errors.length === 0, `${name}: no page errors${errors.length ? `: ${ascii(errors.slice(0, 3).join(' | '))}` : ''}`);
    const v = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    const verr = [];
    v.on('pageerror', (e) => verr.push(e.message));
    await v.goto(`${base}/validation.html`);
    await v.waitForFunction(() => window.loomValidation && window.loomValidation.done, null, { timeout: 240000 });
    const res = await v.evaluate(() => ({ n: window.loomValidation.rows.length, bad: window.loomValidation.rows.filter((r) => !r.ok).map((r) => r.name) }));
    check(res.bad.length === 0 && verr.length === 0, `${name}: validation ${res.n - res.bad.length} of ${res.n} agree${res.bad.length ? `; differing ${ascii(res.bad.join('; '))}` : ''}`);
  } catch (e) {
    check(false, `${name}: ${ascii(e.message).slice(0, 200)}`);
  }
  await browser.close();
}
console.log(failed ? 'browsers: FAIL' : 'browsers: PASS');
process.exit(failed ? 1 : 0);

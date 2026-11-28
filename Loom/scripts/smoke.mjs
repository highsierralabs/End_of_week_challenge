// PURPOSE: Smoke-test the production build of Loom the way a visitor meets it: served from a
//          subfolder (/loom/), in GPU Chromium, on a desktop and a phone viewport. Checks the
//          boot, that a picture is drawn, weaving a pick (button, space, a treadle key, a treadle
//          clicked in the scene), unweaving, running and pausing, weaving a repeat, every view,
//          hovering a part, every draft in the pattern book, editing the draft (threading, tie-up,
//          treadling, the pan), the yarns and sett, the three pieces off the loom and the yarn
//          close-up, every tour stop, a WIF file saved and opened again, the about page and its
//          link, the validation page (every check), and that no page errors were raised. Then
//          boots on the software renderer as a stand-in for a slow device.
// USAGE:   npm run build && node scripts/smoke.mjs
// OUTPUT:  one ASCII line per check and "smoke: PASS" or "smoke: FAIL"; exit 0 / 1.
// VERSION HISTORY:
//   1.0  2026-11-28  Initial release.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const root = join(import.meta.dirname, '..');
const dist = join(root, process.env.LOOM_DIST ?? 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith('/loom/')) { res.writeHead(404); res.end(); return; }
  let rel = normalize(path.slice('/loom/'.length));
  if (rel === '.' || rel.endsWith('/') || rel === '') rel = join(rel, 'index.html');
  if (rel.startsWith('..')) { res.writeHead(403); res.end(); return; }
  try {
    const body = await readFile(join(dist, rel));
    res.writeHead(200, { 'content-type': TYPES[extname(rel)] ?? 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(5212, '127.0.0.1', r));
const base = 'http://127.0.0.1:5212/loom/';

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
const ready = (page, timeout = 90000) => page.waitForFunction(() => window.loom && (window.loom.ready || window.loom.error), null, { timeout });
const W = (page, fn, arg) => page.evaluate(fn, arg);
const picture = (page) => W(page, () => {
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
const settle = (page, ms = 400) => page.waitForTimeout(ms);
const woven = (page) => W(page, () => window.loom.model.cloth.length);
const idle = (page) => page.waitForFunction(() => !window.loom.loom.busy, null, { timeout: 20000 });

const gpu = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
try {
  // ------------------------------------------------------------------ desktop
  {
    const { ctx, page, errors } = await open(gpu, { viewport: { width: 1440, height: 900 } });
    const t0 = Date.now();
    await page.goto(base);
    await ready(page);
    const boot = await W(page, () => ({ error: window.loom.error ?? null, draft: window.loom.model.draft.name, parts: window.loom.loom?.pickables.length }));
    check(!boot.error && boot.parts > 40, `desktop: boots in ${Date.now() - t0} ms on "${ascii(boot.draft)}" with ${boot.parts} parts${boot.error ? ` (${ascii(boot.error)})` : ''}`);
    const pic = await picture(page);
    check(pic.mean > 20 && pic.spread > 12, `desktop: a picture is drawn (mean ${pic.mean.toFixed(1)}, spread ${pic.spread.toFixed(1)})`);

    // Weaving.
    await page.click('.transport .weave');
    const sawShed = await page.waitForFunction(() => window.loom.loom.shed > 0.9, null, { timeout: 5000 }).then(() => true, () => false);
    await idle(page);
    check(sawShed && (await woven(page)) === 1, 'desktop: Weave a pick opens the shed and packs one pick into the cloth');
    await page.keyboard.press('Space');
    await idle(page);
    check((await woven(page)) === 2, 'desktop: the space bar weaves the next pick');
    await page.keyboard.press('Backspace');
    check((await woven(page)) === 1, 'desktop: backspace unweaves it');
    await page.keyboard.press('3');
    await idle(page);
    const own = await W(page, () => { const c = window.loom.model.cloth; return { n: c.length, from: c[c.length - 1].from, mask: c[c.length - 1].mask, tie: window.loom.model.draft.tieup[2] }; });
    const status = await page.textContent('.transport .status');
    check(own.n === 2 && own.from === -1 && own.mask === own.tie.reduce((m, s) => m | (1 << s), 0) && /off the draft/.test(status ?? ''), `desktop: key 3 presses treadle 3 and weaves its own pick (${ascii(status)})`);
    // A treadle clicked in the scene.
    await W(page, () => window.loom.stage.setView('under', 0));
    await settle(page, 300);
    const tp = await W(page, () => {
      const { loom, stage } = window.loom;
      const r = stage.canvas.getBoundingClientRect();
      for (let y = 0.3; y < 0.98; y += 0.02) for (let x = 0.05; x < 0.95; x += 0.02) {
        const hit = stage.pick(r.left + r.width * x, r.top + r.height * y, loom.pickables);
        const part = hit?.object.userData.part;
        if (part && part.kind === 'treadle') return { x: r.left + r.width * x, y: r.top + r.height * y, i: part.index };
      }
      return null;
    });
    check(!!tp, 'desktop: a treadle can be found under the pointer');
    if (tp) {
      await page.mouse.move(tp.x, tp.y);
      await settle(page, 200);
      const tip = await page.textContent('.tooltip.on').catch(() => null);
      check(/Treadle \d+: tied to/.test(tip ?? ''), `desktop: hovering a treadle says what it is tied to (${ascii(tip).slice(0, 60)})`);
      const before = await woven(page);
      await page.mouse.click(tp.x, tp.y);
      await idle(page);
      check((await woven(page)) === before + 1, `desktop: clicking treadle ${tp.i + 1} in the scene weaves a pick with it`);
    }
    // Run and pause.
    await page.click('.transport .run');
    await settle(page, 2600);
    await page.click('.transport .run');
    await idle(page);
    const ran = await woven(page);
    check(ran >= 4, `desktop: Run weaves on its own (${ran} picks) and Pause stops it`);
    await page.click('.transport .repeat');
    const rep = await W(page, () => ({ next: window.loom.model.next, n: window.loom.model.cloth.length }));
    check(rep.next === 0 && rep.n > ran, `desktop: Weave a repeat finishes the treadling (${rep.n} picks)`);
    const fell = await W(page, () => window.loom.loom.fellZ);
    check(fell < -0.07 && fell > -0.34, `desktop: the fell has moved back from the breast beam (${fell.toFixed(3)} m)`);

    // Views.
    for (const [label, id] of [['Fell', 'fell'], ['Side', 'side'], ['Treadles', 'under'], ['Cloth', 'top'], ['Weaver', 'weaver']]) {
      await page.click(`.views button[data-view="${id}"]`);
      await settle(page, 1400);
      const v = await W(page, () => window.loom.stage.view);
      const p = await picture(page);
      check(v === id && p.spread > 8, `desktop: view "${label}" (spread ${p.spread.toFixed(0)})`);
    }

    // The pattern book: every draft loads.
    const cards = await page.locator('.book .card').count();
    const lib = await W(page, () => document.querySelectorAll('.book .card').length);
    let loaded = 0;
    const ids = await W(page, () => [...document.querySelectorAll('.book .card')].map((c) => c.dataset.id));
    for (const id of ids) {
      await page.click(`.book .card[data-id="${id}"]`);
      await settle(page, 120);
      const st = await W(page, () => ({ id: window.loom.model.entryId, verdict: document.querySelector('.verdict b')?.textContent ?? '' }));
      if (st.id === id && st.verdict) loaded++;
    }
    check(cards >= 25 && loaded === lib, `desktop: all ${lib} drafts in the pattern book load (${loaded})`);
    await page.click('.book .card[data-id="dw-two"]');
    check(/Two layers/.test(await page.textContent('.verdict')), 'desktop: the verdict finds the two layers of a double cloth');
    await page.click('.book .card[data-id="honeysuckle"]');
    check(/Atwater/.test(await page.textContent('.book .card.on')), 'desktop: a historical draft names its book');

    // Draft editing.
    await page.click('.drawer .tabs button[data-tab="draft"]');
    await settle(page, 300);
    const panVisible = await page.locator('.pan').isVisible();
    check(panVisible, 'desktop: a wide draft shows only the ends that fit, with a pan');
    const cell = await W(page, () => {
      const v = window.loom.app.draftView;
      const r = v.canvas.getBoundingClientRect();
      // Find canvas points for regions by scanning.
      const found = {};
      for (let y = 2; y < Math.min(r.height, 400); y += 2) for (let x = 2; x < r.width; x += 2) {
        const h = v.hit({ clientX: r.left + x, clientY: r.top + y });
        if (h && !found[h.region]) found[h.region] = { x: r.left + x, y: r.top + y, h };
      }
      return found;
    });
    if (cell.threading) {
      const before = await W(page, (e) => window.loom.model.draft.threading[e], cell.threading.h.col);
      await page.mouse.click(cell.threading.x, cell.threading.y);
      const after = await W(page, (e) => window.loom.model.draft.threading[e], cell.threading.h.col);
      check(after !== before, `desktop: clicking the threading moves end ${cell.threading.h.col + 1} (${before + 1} -> ${after + 1})`);
    } else check(false, 'desktop: the threading can be clicked');
    if (cell.tieup) {
      const b = await W(page, (t) => JSON.stringify(window.loom.model.draft.tieup[t]), cell.tieup.h.col);
      await page.mouse.click(cell.tieup.x, cell.tieup.y);
      const a = await W(page, (t) => JSON.stringify(window.loom.model.draft.tieup[t]), cell.tieup.h.col);
      check(a !== b, `desktop: clicking the tie-up ties or unties a shaft (${b} -> ${a})`);
    } else check(false, 'desktop: the tie-up can be clicked');
    if (cell.treadling) {
      await page.mouse.click(cell.treadling.x, cell.treadling.y);
      const tr = await W(page, (p) => window.loom.model.draft.treadling[p], cell.treadling.h.row);
      check(tr.length === 1 && tr[0] === cell.treadling.h.col, `desktop: clicking the treadling sets pick ${cell.treadling.h.row + 1} to treadle ${cell.treadling.h.col + 1}`);
    } else check(false, 'desktop: the treadling can be clicked');

    // Yarns and sett.
    await page.click('.drawer .tabs button[data-tab="yarns"]');
    await settle(page, 300);
    await page.locator('.yarn input[type="color"]').first().evaluate((el) => { el.value = '#336699'; el.dispatchEvent(new Event('change', { bubbles: true })); });
    await settle(page, 300);
    check((await W(page, () => window.loom.model.draft.yarns[0].color)) === '#336699', 'desktop: a yarn colour can be changed');
    await page.locator('.slider input').first().evaluate((el) => { el.value = '14'; el.dispatchEvent(new Event('change', { bubbles: true })); });
    await settle(page, 300);
    check((await W(page, () => window.loom.model.draft.epc)) === 14, 'desktop: the sett can be changed');

    // Off the loom.
    for (const [label, kind] of [['Scarf', 'scarf'], ['Table runner', 'runner'], ['Cushion', 'cushion']]) {
      await page.click(`.offrow button:has-text("${label}")`);
      const settled = await page.waitForFunction(() => window.loom.offLoom.settled, null, { timeout: 30000 }).then(() => true, () => false);
      await settle(page, 1300);
      const st = await W(page, () => {
        const o = window.loom.offLoom;
        let finite = true, lo = Infinity;
        for (let i = 0; i < o.cloth.pos.length; i += 3) { if (!Number.isFinite(o.cloth.pos[i + 1])) finite = false; lo = Math.min(lo, o.cloth.pos[i + 1]); }
        return { piece: o.piece, finite, lo, loom: window.loom.loom.group.visible };
      });
      const p = await picture(page);
      check(settled && st.piece === kind && st.finite && st.lo > -0.01 && !st.loom && p.spread > 8, `desktop: ${label.toLowerCase()} off the loom settles (lowest point ${st.lo.toFixed(3)} m, spread ${p.spread.toFixed(0)})`);
    }
    await page.click('.offrow button:has-text("Close up")');
    await settle(page, 1500);
    const macro = await W(page, () => ({ on: window.loom.offLoom.macroGroup.visible, n: window.loom.offLoom.macroGroup.children[0]?.children.length ?? 0 }));
    check(macro.on && macro.n >= 20, `desktop: the close-up builds ${macro.n} yarns`);
    await page.click('.offrow button:has-text("Back to the loom")');
    await settle(page, 300);
    check(await W(page, () => window.loom.loom.group.visible), 'desktop: back to the loom');

    // Tour.
    await page.click('.drawer .tabs button[data-tab="tour"]');
    const stops = await W(page, () => window.loom.tour.length);
    let toured = 0;
    for (let i = 0; i < stops; i++) {
      await W(page, (k) => window.loom.tour.go(k), i);
      await settle(page, 350);
      const t = await W(page, () => ({ title: document.querySelector('.tour h2')?.textContent, body: document.querySelector('.tour .stopbody')?.textContent.length ?? 0 }));
      if (t.title && t.body > 150) toured++;
    }
    check(toured === stops && stops >= 12, `desktop: all ${stops} tour stops show`);
    await W(page, () => window.loom.tour.go(11));
    await page.click('.tour button:has-text("Untie shaft 4")');
    await settle(page, 200);
    check(/will not hold/.test(await page.textContent('.verdict')), 'desktop: untying shaft 4 makes the verdict say the cloth will not hold');

    // WIF out and back in.
    await W(page, () => window.loom.tour.go(0));
    await page.click('.drawer .tabs button[data-tab="book"]');
    await page.click('.book .card[data-id="whigrose"]');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('button:has-text("Save this draft as WIF")')]);
    const path = await dl.path();
    const text = await readFile(path, 'utf8');
    const th0 = await W(page, () => window.loom.model.draft.threading.join());
    await page.click('.book .card[data-id="plain"]');
    await page.locator('input[type="file"]').setInputFiles(path);
    await page.waitForFunction((t) => window.loom.model.draft.threading.join() === t, th0, { timeout: 10000 }).catch(() => {});
    const back = await W(page, () => ({ th: window.loom.model.draft.threading.join(), name: window.loom.model.draft.name }));
    check(/^\[WIF\]/.test(text) && back.th === th0, `desktop: a WIF file saves (${(text.length / 1024).toFixed(1)} kB) and opens again as the same draft (${ascii(back.name)})`);

    // About.
    await page.click('.drawer .tabs button[data-tab="about"]');
    check((await page.locator('.panel a[href="./validation.html"]').count()) === 1, 'desktop: About links to the validation page');
    check(errors.length === 0, `desktop: no page errors${errors.length ? `: ${ascii(errors.slice(0, 3).join(' | '))}` : ''}`);
    await ctx.close();
  }

  // ------------------------------------------------------------------ validation
  {
    const { ctx, page, errors } = await open(gpu, { viewport: { width: 1280, height: 800 } });
    await page.goto(`${base}validation.html`);
    await page.waitForFunction(() => window.loomValidation && window.loomValidation.done, null, { timeout: 180000 });
    const v = await W(page, () => ({ n: window.loomValidation.rows.length, failed: window.loomValidation.rows.filter((r) => !r.ok).map((r) => r.name), error: window.loomValidation.error ?? null }));
    check(v.n >= 25 && v.failed.length === 0 && !v.error, `validation: ${v.n - v.failed.length} of ${v.n} checks agree${v.failed.length ? `; differing: ${ascii(v.failed.join('; '))}` : ''}${v.error ? `; error ${ascii(v.error)}` : ''}`);
    check(errors.length === 0, `validation: no page errors${errors.length ? `: ${ascii(errors.slice(0, 3).join(' | '))}` : ''}`);
    await ctx.close();
  }

  // ------------------------------------------------------------------ phone
  {
    const { ctx, page, errors } = await open(gpu, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await page.goto(base);
    await ready(page);
    const boot = await W(page, () => ({ error: window.loom.error ?? null, quality: window.loom.stage?.options.quality }));
    const pic = await picture(page);
    check(!boot.error && boot.quality === 'low' && pic.spread > 8, `phone: boots at ${boot.quality} quality and draws (spread ${pic.spread.toFixed(0)})`);
    const fits = await W(page, () => document.documentElement.scrollWidth <= window.innerWidth + 1 && [...document.querySelectorAll('.transport button, .drawer .bar')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.right <= window.innerWidth + 1; }));
    check(fits, 'phone: the controls fit the width');
    await page.tap('.drawer .tabs button[data-tab="tour"]');
    await settle(page, 300);
    check((await page.locator('.tour h2').count()) === 1, 'phone: the tabs work by touch');
    await page.tap('.transport .weave');
    await page.waitForFunction(() => window.loom.model.cloth.length > 0, null, { timeout: 10000 }).catch(() => {});
    check((await woven(page)) >= 1, 'phone: weaving works by touch');
    await page.tap('.drawer .collapse');
    await settle(page, 400);
    check(await W(page, () => document.querySelector('.drawer').classList.contains('closed')), 'phone: the sheet closes');
    check(errors.length === 0, `phone: no page errors${errors.length ? `: ${ascii(errors.slice(0, 3).join(' | '))}` : ''}`);
    await ctx.close();
  }
} finally {
  await gpu.close();
}

// ------------------------------------------------------------------ software renderer
{
  const soft = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const { ctx, page, errors } = await open(soft, { viewport: { width: 1024, height: 700 } });
    await page.goto(`${base}?q=low`);
    await ready(page, 180000);
    const boot = await W(page, () => ({ error: window.loom.error ?? null }));
    const pic = await picture(page);
    check(!boot.error && pic.spread > 8, `software renderer: boots and draws (spread ${pic.spread.toFixed(0)})`);
    check(errors.length === 0, `software renderer: no page errors${errors.length ? `: ${ascii(errors.slice(0, 3).join(' | '))}` : ''}`);
    await ctx.close();
  } finally {
    await soft.close();
  }
}

server.close();
console.log(failed ? 'smoke: FAIL' : 'smoke: PASS');
process.exit(failed ? 1 : 0);

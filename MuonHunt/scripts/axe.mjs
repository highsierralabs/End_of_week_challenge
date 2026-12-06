// PURPOSE: The accessibility audit of the production build (plan T05, section "Accessibility"). It runs
//          axe-core (the dev dependency, never shipped) on every screen and state a visitor reaches, in
//          GPU Chromium, at 1920x1080, 1366x768 and 390x844 by touch: the title, the campaign (both
//          chapters), How it works, level 1 empty, with a hint, placed, aimed, counting, counted (the
//          radiograph and the time machine), the readout, the 3D picture and its controls, the marker, the
//          "nothing there" question, the result card (wrong, then right), the stone open, the large
//          radiographs, a question level, two telescopes, a live meter, the tour (preparing, a card, the
//          radiograph stop, the last stop), the lab (editor, share link, the challenge maker), a friend's
//          challenge, the page with no WebGL 2, validation.html and sky.html with their tables open.
//          Because axe cannot see through the 3D canvas, it also measures the real contrast of every
//          line of text on the screen: the text is hidden, the page is screenshotted, and each line's
//          colors are compared with the worst pixel behind it (4.5:1, 3:1 for large text). Then it checks
//          what axe cannot: Tab order and a visible focus ring (3:1), no keyboard trap, Escape, the page
//          title and language, reduced motion, more contrast, forced colors and a window zoomed to 200%.
// USAGE:   npm run build && node scripts/axe.mjs [--dir dist] [--port 0] [--only title,lab] [--viewports 390x844]
//                                                [--no-contrast] [--no-keys] [--json shots/ax/report.json]
//          --only keeps the sessions whose name contains one of the words (title, campaign, level, levels,
//          tour, lab, challenge, nogl, pages, keys, modes, zoom, contrast).
// OUTPUT:  one ASCII line per run ("axe 1920x1080 lab-editor: 0 violations ..."), then each distinct
//          violation once (rule, impact, selector, summary, where), the contrast numbers, the other
//          checks ("ok  " or "FAIL"), and "axe: PASS" or "axe: FAIL"; exit 0 / 1. PASS needs no serious or
//          critical violation, every measured line of text at its ratio, and every other check ok. Moderate
//          and minor violations are listed and do not fail the run (each is fixed or justified in the plan).
// VERSION HISTORY:
//   1.0  2026-12-06  Initial release.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startServer } from './serve.mjs';
import { ascii, boot, countUntilSignal, idle, launchGpu, openApp, press, settled } from './drive.mjs';

const root = join(import.meta.dirname, '..');
const AXE_PATH = join(root, 'node_modules', 'axe-core', 'axe.min.js');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);
const only = (option('only', '') ?? '').split(',').filter(Boolean);
const wantContrast = !flag('no-contrast');
const wantKeys = !flag('no-keys');
const jsonOut = option('json', '');
const SHOTS = join(root, 'shots', 'ax');
mkdirSync(SHOTS, { recursive: true });

const ALL_VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080, touch: false },
  { name: '1366x768', width: 1366, height: 768, touch: false },
  { name: '390x844', width: 390, height: 844, touch: true },
];
const asked = (option('viewports', '') ?? '').split(',').filter(Boolean);
const VIEWPORTS = asked.length ? ALL_VIEWPORTS.filter((v) => asked.includes(v.name)) : ALL_VIEWPORTS;

// ------------------------------------------------------------------------------------------------
// what the run collects

const runs = [];            // { key, violations, incomplete }
const distinct = new Map(); // rule|target -> { rule, impact, target, help, summary, where: Set }
const contrastRuns = [];    // { key, measured, failures, minNormal, minLarge }
const checks = [];          // { ok, text }
const problemsSeen = [];

const check = (ok, text) => {
  checks.push({ ok, text });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${ascii(text)}`);
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// ------------------------------------------------------------------------------------------------
// axe

async function runAxe(page) {
  const has = await page.evaluate(() => typeof window.axe !== 'undefined');
  if (!has) await page.addScriptTag({ path: AXE_PATH });
  return page.evaluate(async (tags) => {
    window.__axBusy = true;
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations', 'incomplete'] }).finally(() => { window.__axBusy = false; });
    const slim = (list) => list.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.map((n) => ({
        target: n.target.map(String).join(' '),
        html: n.html.slice(0, 140),
        impact: n.impact || v.impact,
        summary: (n.failureSummary || '').split('\n').filter(Boolean).slice(0, 3).join(' | '),
      })),
    }));
    return { violations: slim(r.violations), incomplete: slim(r.incomplete) };
  }, TAGS);
}

const IMPACTS = ['critical', 'serious', 'moderate', 'minor'];

function record(key, result) {
  const count = Object.fromEntries(IMPACTS.map((i) => [i, 0]));
  let nodes = 0;
  for (const v of result.violations) {
    for (const n of v.nodes) {
      count[n.impact] = (count[n.impact] ?? 0) + 1;
      nodes++;
      const id = `${v.id}|${n.target}`;
      const found = distinct.get(id) ?? { rule: v.id, impact: n.impact, target: n.target, help: v.help, summary: n.summary, html: n.html, where: new Set() };
      found.where.add(key);
      distinct.set(id, found);
    }
  }
  const contrastReview = result.incomplete.filter((v) => v.id === 'color-contrast').reduce((s, v) => s + v.nodes.length, 0);
  runs.push({ key, nodes, count, rules: result.violations.length, contrastReview });
  console.log(`axe ${ascii(key)}: ${nodes} violations (critical ${count.critical}, serious ${count.serious}, moderate ${count.moderate}, minor ${count.minor}; ${result.violations.length} rules; color-contrast needs review ${contrastReview})`);
}

// ------------------------------------------------------------------------------------------------
// contrast measured from pixels

/** Runs in the page: every visible line of text, with its colors, size and line boxes. */
export function collectText() {
  const parse = (s) => {
    const m = String(s).match(/-?[\d.]+/g);
    if (!m || m.length < 3) return [0, 0, 0, 0];
    const n = m.map(Number);
    return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
  };
  const items = [];
  const skipped = { disabled: 0, tiny: 0 };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const text = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const el = node.parentElement;
    if (!el || el.closest('script, style, noscript, canvas')) continue;
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    // text that belongs to a control that cannot be used right now is exempt (WCAG 1.4.3)
    if (el.closest(':disabled, [aria-disabled="true"]')) { skipped.disabled++; continue; }
    // under a dialog the screen behind it is inert and dimmed: it is not read there
    if (el.closest('[inert]')) { skipped.disabled++; continue; }
    let opacity = 1;
    const clips = [];
    for (let p = el; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      opacity *= Number(cs.opacity);
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') clips.push(p.getBoundingClientRect());
    }
    const range = document.createRange();
    range.selectNodeContents(node);
    // a line box can be taller than the control around it (a "?" in a 20 px circle): the border is not behind the letters
    const own = el.getBoundingClientRect();
    const ecs = getComputedStyle(el);
    const inset = el instanceof SVGElement ? null : {
      l: own.left + parseFloat(ecs.borderLeftWidth), t: own.top + parseFloat(ecs.borderTopWidth),
      r: own.right - parseFloat(ecs.borderRightWidth), b: own.bottom - parseFloat(ecs.borderBottomWidth),
    };
    const rects = [];
    for (const r of range.getClientRects()) {
      let x0 = Math.max(0, r.left), y0 = Math.max(0, r.top), x1 = Math.min(innerWidth, r.right), y1 = Math.min(innerHeight, r.bottom);
      for (const c of clips) { x0 = Math.max(x0, c.left); y0 = Math.max(y0, c.top); x1 = Math.min(x1, c.right); y1 = Math.min(y1, c.bottom); }
      if (inset && ecs.display !== 'inline') { x0 = Math.max(x0, inset.l); y0 = Math.max(y0, inset.t); x1 = Math.min(x1, inset.r); y1 = Math.min(y1, inset.b); }
      if (x1 - x0 < 3 || y1 - y0 < 4) continue;
      // a line box is taller than the letters in it (room for ascenders and descenders): measure the body of the line
      const trim = (y1 - y0) > 12 ? (y1 - y0) * 0.12 : 0;
      rects.push({ x: x0, y: y0 + trim, w: x1 - x0, h: y1 - y0 - 2 * trim });
    }
    if (!rects.length) { skipped.tiny++; continue; }
    const cs = getComputedStyle(el);
    const color = parse(cs.webkitTextFillColor || cs.color);
    let colors = null;
    let gradient = null;
    if (color[3] === 0 && /text/.test(cs.webkitBackgroundClip || cs.backgroundClip || '')) {
      // a gradient clipped to the letters (top to bottom): each row of the letters has its own color
      const stops = [...cs.backgroundImage.matchAll(/(rgba?\([^)]+\))(?:\s+([\d.]+)%)?/g)].map((m) => ({ c: parse(m[1]), t: m[2] === undefined ? null : Number(m[2]) / 100 }));
      if (stops.length) {
        if (stops[0].t === null) stops[0].t = 0;
        if (stops[stops.length - 1].t === null) stops[stops.length - 1].t = 1;
        for (let i = 1; i < stops.length - 1; i++) if (stops[i].t === null) stops[i].t = (stops[i - 1].t + stops[stops.length - 1].t) / 2;
        gradient = stops;
        colors = [stops[0].c];
      }
      el.setAttribute('data-ax-hide', '1');
    }
    const px = parseFloat(cs.fontSize);
    const weight = parseInt(cs.fontWeight, 10) || 400;
    const large = px >= 24 || (px >= 18.66 && weight >= 700);
    const mix = (c) => [c[0], c[1], c[2], c[3] * opacity];
    items.push({
      text: text.slice(0, 48),
      sel: `${el.tagName.toLowerCase()}${el.classList.length ? `.${el.classList[0]}` : ''}`,
      colors: (colors && colors.length ? colors : [color]).map(mix),
      gradient: gradient ? gradient.map((g) => ({ t: g.t, c: mix(g.c) })) : null,
      svg: el instanceof SVGElement,
      px, weight, large, rects,
    });
  }
  // the hint inside an empty field is text too (4.5:1)
  for (const input of document.querySelectorAll('input[placeholder], textarea[placeholder]')) {
    if (input.value || (typeof input.checkVisibility === 'function' && !input.checkVisibility())) continue;
    const r = input.getBoundingClientRect();
    const ph = getComputedStyle(input, '::placeholder');
    const cs = getComputedStyle(input);
    const padL = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    const rect = { x: r.left + padL, y: r.top + r.height / 2 - 8, w: Math.min(r.width - padL * 2, 140), h: 16 };
    // only the part of it that is on the screen and not scrolled out of its box
    let x1 = Math.min(innerWidth, rect.x + rect.w), y1 = Math.min(innerHeight, rect.y + rect.h);
    let x0 = Math.max(0, rect.x), y0 = Math.max(0, rect.y);
    for (let p = input.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const pcs = getComputedStyle(p);
      if (pcs.overflowX === 'visible' && pcs.overflowY === 'visible') continue;
      const c = p.getBoundingClientRect();
      x0 = Math.max(x0, c.left); y0 = Math.max(y0, c.top); x1 = Math.min(x1, c.right); y1 = Math.min(y1, c.bottom);
    }
    if (x1 - x0 < 4 || y1 - y0 < 6) continue;
    rect.x = x0; rect.y = y0; rect.w = x1 - x0; rect.h = y1 - y0;
    items.push({ text: `placeholder: ${input.getAttribute('placeholder')}`.slice(0, 48), sel: 'input::placeholder', colors: [parse(ph.color)], px: parseFloat(cs.fontSize), weight: 400, large: false, rects: [rect] });
  }
  return { items, skipped };
}

/** Installed before the page runs: notes the fill color of every piece of text drawn on a canvas (the charts). */
function noteCanvasInk() {
  const original = CanvasRenderingContext2D.prototype.fillText;
  window.__axInk = {};
  CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
    try {
      // axe-core draws a letter of its own on a canvas to tell icon fonts from text: that is not the page's lettering
      if (window.__axBusy) return original.call(this, text, ...rest);
      const key = String(this.fillStyle);
      const px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? '12');
      const item = window.__axInk[key] || (window.__axInk[key] = { count: 0, minPx: 99, sample: String(text).slice(0, 24) });
      item.count++;
      item.minPx = Math.min(item.minPx, px);
    } catch {
      // drawing goes on
    }
    return original.call(this, text, ...rest);
  };
}

/** Runs in the page: the worst contrast of each ink (a fill style used for canvas text) against the page behind the charts. */
async function analyseInk({ url, boxes, inks, scale }) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const parse = (s) => {
    const m = /^#([0-9a-f]{6})$/i.exec(s);
    if (m) { const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1]; }
    const q = String(s).match(/-?[\d.]+/g);
    return q && q.length >= 3 ? [Number(q[0]), Number(q[1]), Number(q[2]), q.length > 3 ? Number(q[3]) : 1] : [0, 0, 0, 0];
  };
  const out = [];
  for (const ink of inks) {
    const c = parse(ink.style);
    let worst = Infinity;
    for (const b of boxes) {
      const x = Math.max(0, Math.floor(b.x * scale)), y = Math.max(0, Math.floor(b.y * scale));
      const w = Math.min(canvas.width - x, Math.ceil(b.w * scale)), h = Math.min(canvas.height - y, Math.ceil(b.h * scale));
      if (w <= 0 || h <= 0) continue;
      const d = ctx.getImageData(x, y, w, h).data;
      for (let i = 0; i < d.length; i += 4 * 7) {
        const bl = lum(d[i], d[i + 1], d[i + 2]);
        const fl = lum(c[3] * c[0] + (1 - c[3]) * d[i], c[3] * c[1] + (1 - c[3]) * d[i + 1], c[3] * c[2] + (1 - c[3]) * d[i + 2]);
        worst = Math.min(worst, (Math.max(fl, bl) + 0.05) / (Math.min(fl, bl) + 0.05));
      }
    }
    out.push({ ...ink, ratio: worst });
  }
  return out;
}

/** The charts' lettering is drawn on canvases, which no tool reads: the inks used are noted as they are drawn, and each is
 *  measured against the page behind the charts (the charts' own marks are not part of that background). */
async function measureInk(page, vp, key) {
  const inks = await page.evaluate(() => Object.entries(window.__axInk || {}).map(([style, v]) => ({ style, ...v })));
  if (!inks.length) return;
  const boxes = await page.evaluate(() => [...document.querySelectorAll('canvas.plot')].map((c) => {
    const r = c.getBoundingClientRect();
    return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height };
  }));
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.id = 'ax-hide-canvas';
    style.textContent = 'canvas.plot { visibility: hidden !important; }';
    document.head.appendChild(style);
  });
  // one tall screenshot of the page behind the charts (the page's own words are in it, but they are not under the charts)
  const shot = await page.screenshot({ type: 'png', fullPage: true });
  await page.evaluate(() => document.getElementById('ax-hide-canvas')?.remove());
  const results = await page.evaluate(analyseInk, { url: `data:image/png;base64,${shot.toString('base64')}`, boxes, inks, scale: vp.scale ?? 1 });
  for (const r of results) {
    const need = r.minPx >= 24 ? 3 : 4.5;
    const ok = r.ratio >= need;
    check(ok, `${key}: chart lettering in ${r.style} ("${r.sample}", from ${r.minPx} px, ${r.count} labels) is ${r.ratio.toFixed(2)}:1 against the page behind the charts (need ${need})`);
  }
}

/** Runs in the page: the worst contrast of each item against the pixels of the screenshot. */
export async function analyse({ url, items, scale }) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const table = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    table[i] = v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }
  const lum = (r, g, b) => 0.2126 * table[r | 0] + 0.7152 * table[g | 0] + 0.0722 * table[b | 0];
  const out = [];
  const paint = (it, f) => {
    // the color of a row of gradient-filled letters, f from 0 (top) to 1 (bottom)
    const g = it.gradient;
    if (f <= g[0].t) return g[0].c;
    for (let k = 1; k < g.length; k++) {
      if (f <= g[k].t) {
        const u = (f - g[k - 1].t) / Math.max(1e-6, g[k].t - g[k - 1].t);
        return g[k - 1].c.map((v, j) => v + (g[k].c[j] - v) * u);
      }
    }
    return g[g.length - 1].c;
  };
  for (const it of items) {
    let worst = Infinity;
    let at = null;
    const all = [];
    for (const rc of it.rects) {
      // whole pixels inside the line's box (a box that starts at 307.6 does not take the border row 307 that belongs to the control above)
      const x = Math.max(0, Math.ceil(rc.x * scale));
      const y = Math.max(0, Math.ceil(rc.y * scale));
      const w = Math.min(canvas.width, Math.floor((rc.x + rc.w) * scale)) - x;
      const h = Math.min(canvas.height, Math.floor((rc.y + rc.h) * scale)) - y;
      if (w <= 0 || h <= 0) continue;
      const d = ctx.getImageData(x, y, w, h).data;
      for (let i = 0; i < d.length; i += 4) {
        const bl = lum(d[i], d[i + 1], d[i + 2]);
        const row = Math.floor(i / 4 / w) / Math.max(1, h - 1);
        for (const c of it.gradient ? [paint(it, row)] : it.colors) {
          const a = c[3];
          const fl = lum(a * c[0] + (1 - a) * d[i], a * c[1] + (1 - a) * d[i + 1], a * c[2] + (1 - a) * d[i + 2]);
          const ratio = (Math.max(fl, bl) + 0.05) / (Math.min(fl, bl) + 0.05);
          if (it.svg) all.push([ratio, d[i], d[i + 1], d[i + 2]]);
          if (ratio < worst) { worst = ratio; at = [d[i], d[i + 1], d[i + 2]]; }
        }
      }
    }
    if (it.svg && all.length) {
      // drawing behind small SVG lettering: a stray pixel of a line next to the letters does not count
      all.sort((p, q) => p[0] - q[0]);
      const k = all[Math.min(all.length - 1, Math.floor(all.length * 0.03))];
      worst = k[0];
      at = [k[1], k[2], k[3]];
    }
    out.push({ ratio: worst, bg: at });
  }
  return out;
}

/** every element and pseudo-element, with the weight of four ids: it beats the page's own `color: ... !important` rules (.link, .back) */
const HIDE = 'html :not(#a):not(#b):not(#c):not(#d), html :not(#a):not(#b):not(#c):not(#d)::before, html :not(#a):not(#b):not(#c):not(#d)::after';

async function measureContrast(page, vp, key, minimums = { normal: 4.5, large: 3 }, push = true) {
  const { items, skipped } = await page.evaluate(collectText);
  await page.evaluate((hide) => {
    const style = document.createElement('style');
    style.id = 'ax-hide-text';
    style.textContent = `${hide} { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; outline: none !important; } svg text { fill: transparent !important; } [data-ax-hide] { background-image: none !important; filter: none !important; }`;
    document.head.appendChild(style);
  }, HIDE);
  await sleep(60);
  const shot = await page.screenshot({ type: 'png' });
  await page.evaluate(() => document.getElementById('ax-hide-text')?.remove());
  const results = await page.evaluate(analyse, { url: `data:image/png;base64,${shot.toString('base64')}`, items, scale: vp.scale ?? 1 });
  let minNormal = Infinity;
  let minLarge = Infinity;
  const failures = [];
  results.forEach((r, i) => {
    const it = items[i];
    if (!Number.isFinite(r.ratio)) return;
    const need = it.large ? minimums.large : minimums.normal;
    if (it.large) minLarge = Math.min(minLarge, r.ratio);
    else minNormal = Math.min(minNormal, r.ratio);
    if (r.ratio < need) failures.push({ text: it.text, sel: it.sel, px: it.px, weight: it.weight, large: it.large, ratio: r.ratio, need, bg: r.bg, fg: it.colors[0].map((n) => Math.round(n * 100) / 100) });
  });
  const run = { key, measured: results.length, failures, minNormal, minLarge, skipped };
  if (push) contrastRuns.push(run);
  const fmt = (n) => (Number.isFinite(n) ? n.toFixed(2) : 'none');
  console.log(`contrast ${ascii(key)}: ${run.measured} lines, worst body ${fmt(minNormal)}:1, worst large ${fmt(minLarge)}:1, ${failures.length} below the line`);
  return run;
}

// ------------------------------------------------------------------------------------------------
// the session: a page, a viewport, a way to audit

function makeEnv(browser, base, vp, extra = {}, init = undefined) {
  return openApp(browser, base, { viewport: { width: vp.width, height: vp.height }, touch: vp.touch, scale: vp.scale ?? 1, init }).then(async (app) => {
    if (Object.keys(extra).length) await app.page.emulateMedia(extra);
    const env = { ...app, base, vp, browser };
    env.audit = async (name, opts = {}) => {
      const { settle = 700, contrast = wantContrast, scroll = false, axe = true } = opts;
      await sleep(settle);
      const key = `${vp.name} ${name}`;
      if (axe) record(key, await runAxe(app.page));
      if (contrast && scroll) {
        // a long page: measure it a screen at a time
        const total = await app.page.evaluate(() => document.documentElement.scrollHeight);
        for (let y = 0, n = 0; y < total && n < 40; y += Math.round(vp.height * 0.85), n++) {
          await app.page.evaluate((top) => window.scrollTo(0, top), y);
          await sleep(120);
          await measureContrast(app.page, vp, `${key} @${y}`);
        }
        await app.page.evaluate(() => window.scrollTo(0, 0));
      } else if (contrast) await measureContrast(app.page, vp, key);
      if (contrast && opts.ink) await measureInk(app.page, vp, key);
      if (jsonOut || flag('shots')) await app.page.screenshot({ path: join(SHOTS, `${vp.name}-${name}.png`) });
    };
    return env;
  });
}

const compact = (env) => env.vp.width < 1120 || env.vp.height < 500;

/** On the phone's sheet: open the named tab (Book, Telescopes, Picture, Dig). A no-op on a desktop. */
async function tab(env, name) {
  if (!compact(env)) return;
  const t = env.page.getByRole('tab', { name, exact: false });
  if (await t.count()) await t.first().click();
  await sleep(250);
}

async function startLevel(env, id) {
  await env.page.evaluate((i) => window.__muonhunt.store.actions.startLevel(i), id);
  await env.page.waitForFunction((i) => window.__muonhunt.store.level.value?.id === i, id);
  await idle(env.page);
  await sleep(900);
}

async function place(env, count = 1) {
  const pads = await env.page.evaluate(() => {
    const s = window.__muonhunt.store;
    return (s.level.value.pads.length ? s.level.value.pads : s.site.value.pads.map((p) => p.id)).slice(0, 4);
  });
  for (let i = 0; i < count; i++) {
    await env.page.evaluate((id) => window.__muonhunt.store.actions.addDetector(id), pads[i]);
    await idle(env.page);
  }
  await sleep(500);
}

const expose = async (env, days) => {
  await env.page.evaluate((d) => window.__muonhunt.store.actions.expose(d), days);
  await settled(env.page);
};

async function claimAt(env, center, radiusM = 2) {
  await tab(env, 'Dig');
  await press(env.page, 'Mark a find');
  await env.page.waitForFunction(() => !!window.__muonhunt.store.claim.value, null, { timeout: 4000 });
  await env.page.evaluate(({ c, r }) => window.__muonhunt.store.actions.updateClaim({ center: c, radiusM: r }), { c: center, r: radiusM });
  await idle(env.page);
}

async function dig(env) {
  await env.page.getByRole('button', { name: /Dig here/ }).click();
  await env.page.waitForFunction(() => window.__muonhunt.store.result.value !== null, null, { timeout: 20000 });
}

const roomCenter = (page) =>
  page.evaluate(() => {
    const s = window.__muonhunt.store.level.value.secrets[0].shape;
    return [...(s.center ?? s.base ?? s.a)];
  });

// ------------------------------------------------------------------------------------------------
// sessions

async function sessionTitle(env) {
  const { page } = env;
  await boot(page, env.base);
  await sleep(3000);
  await env.audit('title', { settle: 200 });
  // the scene keeps turning behind the words: measure again as it goes
  await env.audit('title-8s-later', { settle: 8000, axe: false });
  await env.audit('title-16s-later', { settle: 8000, axe: false });
  await press(page, 'Lab');
  await env.audit('title-lab-sites');
  await press(page, 'Back');
  await press(page, 'How it works');
  await page.waitForSelector('.modal.how');
  await env.audit('how-it-works-dialog');
  await page.keyboard.press('Escape');
}

async function sessionCampaign(env) {
  const { page } = env;
  await boot(page, env.base);
  await sleep(1500);
  await press(page, 'Campaign');
  await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'campaign');
  await env.audit('campaign', { settle: 1000 });
  await page.evaluate(() => { const el = document.querySelector('.expeditions'); if (el) el.scrollTop = el.scrollHeight; });
  await env.audit('campaign-chapter-2', { settle: 400 });
  await page.evaluate(() => { const el = document.querySelector('.expeditions'); if (el) el.scrollTop = 0; });
}

async function sessionLevel(env) {
  const { page } = env;
  await boot(page, env.base);
  await sleep(1500);
  await press(page, 'Campaign');
  await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'campaign');
  const first = await page.evaluate(() => window.__muonhunt.store.levels[0]);
  await page.getByRole('button', { name: new RegExp(first.title) }).first().click();
  await page.waitForFunction((id) => window.__muonhunt.store.level.value?.id === id, first.id);
  await sleep(2500);
  await env.audit('level-empty');
  await page.evaluate(() => window.__muonhunt.store.actions.revealHint());
  await env.audit('level-hint', { settle: 400 });
  await place(env);
  await tab(env, 'Telescopes');
  const aim = page.getByRole('button', { name: /^Aim/ });
  if (await aim.count()) await aim.first().click();
  await env.audit('level-placed-aim');
  if (await aim.count()) await aim.first().click();
  await tab(env, 'Picture');
  await env.audit('level-placed-picture');
  // counting: Run, look while it runs, Stop
  await page.evaluate(() => window.__muonhunt.store.actions.expose(30));
  await sleep(500);
  await env.audit('level-counting', { settle: 100 });
  await settled(page);
  await expose(env, 2);
  await expose(env, 3);
  await countUntilSignal(page, { weeks: 1, limitDays: 60 });
  await tab(env, 'Picture');
  await sleep(500);
  const hasTime = await page.evaluate(() => !!document.querySelector('.timemachine'));
  check(hasTime, `${env.vp.name}: the time machine is on the screen once two or more days have been counted`);
  await env.audit('level-counted');
  // the readout of one square, from the keyboard
  const frame = page.locator('.radio-frame').first();
  await frame.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await env.audit('level-readout', { settle: 300 });
  // "What do counted and expected mean?"
  const help = page.getByRole('button', { name: 'What do counted and expected mean?' });
  if (await help.count()) { await help.first().click(); await env.audit('level-overall-note', { settle: 300 }); await help.first().click(); }
  await page.keyboard.press('Escape');
  // the 3D picture and its controls
  await tab(env, 'Picture');
  await press(page, 'Build 3D picture');
  await page.waitForFunction(() => !!window.__muonhunt.store.recon.value, null, { timeout: 30000 });
  await idle(page);
  await env.audit('picture3d', { settle: 900 });
  const adjust = page.getByRole('button', { name: /Adjust the 3D picture/ });
  if (await adjust.isVisible().catch(() => false)) await adjust.click();
  await page.evaluate(() => window.__muonhunt.store.actions.setView({ reconSlice: 0.5 }));
  await env.audit('picture3d-controls', { settle: 500 });
  // the marker, and the "nothing there" question
  await tab(env, 'Dig');
  await env.audit('claim-idle', { settle: 400 });
  await press(page, 'Nothing there');
  await env.audit('claim-nothing-sure', { settle: 400 });
  await press(page, 'Back');
  const room = await roomCenter(page);
  const corner = await page.evaluate(() => { const b = window.__muonhunt.store.site.value.analysis; return [b.min[0] + 3, b.min[1] + 3, b.min[2] + 3]; });
  await claimAt(env, corner, 3);
  await env.audit('claim-marker', { settle: 800 });
  // a wrong dig: the stone opening, then the card
  await dig(env);
  await env.audit('result-opening', { settle: 250 });
  await sleep(2600);
  await env.audit('result-wrong', { settle: 400 });
  await press(page, 'Look around');
  await env.audit('after-dig', { settle: 800 });
  // the large radiographs, over the opened stone
  if (!compact(env)) {
    await press(page, 'Show the pictures large');
    await page.waitForSelector('.modal.expanded');
    await env.audit('expanded-radiographs', { settle: 600 });
    await page.keyboard.press('Escape');
  } else {
    await tab(env, 'Picture');
    await press(page, 'Show the pictures large');
    await page.waitForSelector('.modal.expanded');
    await env.audit('expanded-radiographs', { settle: 600 });
    await page.keyboard.press('Escape');
  }
  // try again, and get it right
  await tab(env, 'Dig');
  await press(page, 'Try again');
  await idle(page);
  await place(env);
  await expose(env, 7);
  await countUntilSignal(page, { weeks: 1, limitDays: 60 });
  await claimAt(env, room, 2);
  await dig(env);
  await sleep(2800);
  await env.audit('result-right', { settle: 300 });
  await press(page, 'Look around');
  // the campaign with stars
  await page.evaluate(() => window.__muonhunt.store.actions.openCampaign());
  await env.audit('campaign-with-stars', { settle: 1000 });
  noteProblems(env, 'level');
}

async function sessionLevels(env) {
  const { page } = env;
  await boot(page, env.base);
  await sleep(1500);
  // a question level (the answer is picked, not marked)
  await startLevel(env, 'big-void');
  await place(env);
  await expose(env, 7);
  await tab(env, 'Dig');
  await env.audit('choose-question', { settle: 500 });
  await page.locator('.choice').first().click();
  await env.audit('choose-picked', { settle: 300 });
  // two telescopes, with tabs for their pictures
  await startLevel(env, 'how-far-up');
  await place(env, 2);
  await expose(env, 14);
  await tab(env, 'Picture');
  await env.audit('two-telescopes-picture', { settle: 600 });
  await tab(env, 'Telescopes');
  await env.audit('two-telescopes-tray', { settle: 400 });
  // a level with sizes to choose (the segmented control)
  await startLevel(env, 'narrow-passage');
  await tab(env, 'Telescopes');
  await env.audit('level-sizes-tray', { settle: 500 });
  // the barometer switch and a live meter
  await startLevel(env, 'rumor');
  await place(env, 2);
  await expose(env, 14);
  await tab(env, 'Picture');
  await env.audit('barometer-level-picture', { settle: 500 });
  await claimAt(env, await page.evaluate(() => { const b = window.__muonhunt.store.site.value.analysis; return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]; }), 3);
  await env.audit('claim-live-meter', { settle: 700 });
  // the daily hunt
  await page.evaluate(() => window.__muonhunt.store.actions.startDaily());
  await page.waitForFunction(() => window.__muonhunt.store.level.value?.id?.startsWith('daily-'));
  await sleep(1500);
  await env.audit('daily-level', { settle: 500 });
  noteProblems(env, 'levels');
}

async function sessionTour(env) {
  const { page } = env;
  await boot(page, env.base);
  await sleep(2000);
  await press(page, 'Tour');
  const preparing = await page.waitForSelector('.tour-preparing', { timeout: 4000 }).then(() => true, () => false);
  if (preparing) await env.audit('tour-preparing', { settle: 650 });
  else check(false, `${env.vp.name}: the tour's "Preparing" state could not be caught`);
  await page.waitForSelector('.tour-card', { timeout: 20000 });
  const pause = page.getByRole('button', { name: 'Pause' });
  if (await pause.count()) await pause.first().click();
  await env.audit('tour-card', { settle: 900 });
  for (let i = 0; i < 12; i++) {
    const spot = await page.evaluate(() => document.querySelector('.app')?.getAttribute('data-tour'));
    if (spot === 'radiograph') break;
    await page.locator('.tour-actions .btn.primary').click();
    await sleep(500);
  }
  await env.audit('tour-radiograph-stop', { settle: 1500 });
  await page.keyboard.press('End');
  await env.audit('tour-last-stop', { settle: 1200 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.tour'), null, { timeout: 8000 }).catch(() => {});
  noteProblems(env, 'tour');
}

async function sessionLab(env) {
  const { page } = env;
  await boot(page, env.base);
  await sleep(1500);
  await press(page, 'Lab');
  const name = await page.evaluate(() => window.__muonhunt.store.sites.block.name);
  await page.getByRole('button', { name }).first().click();
  await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'lab');
  await idle(page);
  await sleep(1500);
  await env.audit('lab-empty');
  await press(page, 'Surprise me');
  await idle(page);
  await env.audit('lab-hidden-note', { settle: 500 });
  await press(page, 'Give up and reveal');
  await idle(page);
  await press(page, 'Room');
  await press(page, 'Dense block');
  await idle(page);
  await env.audit('lab-editor-body', { settle: 600 });
  const share = page.getByRole('button', { name: 'Make a share link' });
  await share.scrollIntoViewIfNeeded();
  await share.click();
  await page.getByLabel('Share link').waitFor();
  await env.audit('lab-share-link', { settle: 400 });
  const maker = page.locator('.challenge-maker');
  await maker.scrollIntoViewIfNeeded();
  await page.getByLabel(/^Name/).fill('An audit puzzle');
  await env.audit('lab-challenge-maker', { settle: 400 });
  await page.getByRole('button', { name: 'Make the challenge link' }).click();
  await page.getByLabel('Challenge link').waitFor();
  await env.audit('lab-challenge-link', { settle: 400 });
  // the telescopes tab of the lab
  if (compact(env)) await tab(env, 'Telescopes');
  else await press(page, 'Telescopes');
  await sleep(300);
  await env.audit('lab-telescopes', { settle: 400 });
  noteProblems(env, 'lab');
}

async function sessionChallenge(env, link) {
  const { page } = env;
  await page.goto(link, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__muonhunt?.store, null, { timeout: 30000 });
  await page.evaluate(() => window.__muonhunt.ready);
  await idle(page);
  await sleep(2000);
  await env.audit('challenge-level');
  await place(env);
  await expose(env, 7);
  await claimAt(env, [-9, 5, 9], 2);
  await dig(env);
  await sleep(2800);
  await env.audit('challenge-result-missed', { settle: 300 });
  noteProblems(env, 'challenge');
}

async function sessionNoWebGl(base, vp) {
  const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--disable-gpu', '--disable-3d-apis'] });
  try {
    const env = await makeEnv(browser, base, vp);
    await env.page.goto(base, { waitUntil: 'load' });
    const shown = await env.page.waitForSelector('#nogl', { timeout: 10000 }).then(() => true, () => false);
    check(shown, `${vp.name}: with WebGL switched off the page says so in plain words (#nogl)`);
    if (shown) {
      await env.audit('no-webgl', { settle: 300 });
      await env.page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
      await env.audit('no-webgl-details', { settle: 200 });
    }
    await env.context.close();
  } finally {
    await browser.close();
  }
}

async function waitDone(page, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const state = await page.evaluate(() => ({
      tally: document.getElementById('tally')?.textContent ?? '',
      statuses: [...document.querySelectorAll('.status')].map((s) => s.textContent),
      crystal: document.getElementById('crystal-live')?.textContent ?? '',
    }));
    const done = !/Computing/.test(state.tally) && state.statuses.every((s) => /Done|stopped/.test(s)) && !/Running the Monte Carlo/.test(state.crystal);
    if (done) return true;
    await sleep(500);
  }
  return false;
}

async function sessionPages(env, wait) {
  const { page } = env;
  for (const [file, name] of [['validation.html', 'validation'], ['sky.html', 'sky']]) {
    await page.goto(`${env.base}${file}`, { waitUntil: 'load' });
    await page.waitForSelector('main#main');
    const finished = await waitDone(page, wait);
    if (!finished) console.log(`note: ${name} was still running its live checks at ${wait / 1000} s`);
    await env.audit(name, { settle: 500, scroll: true, ink: true });
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    await env.audit(`${name}-tables-open`, { settle: 300, scroll: true });
  }
  noteProblems(env, 'pages');
}

function noteProblems(env, name) {
  for (const p of env.problems) problemsSeen.push(`${env.vp.name} ${name}: ${p}`);
}

// ------------------------------------------------------------------------------------------------
// what axe cannot see: the keyboard, the media features, the zoom

/** Runs in the page: what has focus. */
function describeFocus() {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { tag: 'body', key: 'body' };
  if (!el.dataset.axId) el.dataset.axId = String(++window.__axCounter || (window.__axCounter = 1));
  const r = el.getBoundingClientRect();
  const label = el.getAttribute('aria-label')
    || (el.getAttribute('aria-labelledby') ? el.getAttribute('aria-labelledby').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : '')
    || el.labels?.[0]?.textContent
    || el.textContent
    || el.getAttribute('title')
    || el.getAttribute('alt')
    || el.value
    || '';
  return {
    tag: el.tagName.toLowerCase(),
    key: el.dataset.axId,
    role: el.getAttribute('role'),
    name: String(label).replace(/\s+/g, ' ').trim().slice(0, 50),
    cls: String(el.className || '').split(' ')[0],
    rect: { x: r.left, y: r.top, w: r.width, h: r.height },
    inView: r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.left < innerWidth && r.top < innerHeight,
    inModal: !!el.closest('[role="dialog"], [role="alertdialog"]'),
  };
}

/** Runs in the page: the pixels a focus ring changed (the same with the ring on twice, different with it off), and how
 *  much each stands out from what it covers. The ratio reported is the 20th percentile, so a ring that crosses a
 *  neighbor's letters for a few pixels is not read as a faint one. */
async function ringContrast({ a, b, a2 }) {
  const load = async (url) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, c.width, c.height).data;
  };
  const [A, B, A2] = [await load(a), await load(b), await load(a2)];
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (r, g, bl) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(bl);
  const ratios = [];
  for (let i = 0; i < A.length; i += 4) {
    const stable = Math.abs(A[i] - A2[i]) + Math.abs(A[i + 1] - A2[i + 1]) + Math.abs(A[i + 2] - A2[i + 2]);
    const moved = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]);
    // a ring seen through a 93% panel changes a pixel by about 45 in all: that is the page's, not the ring's. The ring itself changes it by 200 or more
    if (stable > 12 || moved < 100) continue;
    const fl = lum(A[i], A[i + 1], A[i + 2]);
    const bl = lum(B[i], B[i + 1], B[i + 2]);
    ratios.push((Math.max(fl, bl) + 0.05) / (Math.min(fl, bl) + 0.05));
  }
  ratios.sort((p, q) => p - q);
  return { pixels: ratios.length, ratio: ratios.length ? ratios[Math.floor(ratios.length * 0.2)] : null, lowest: ratios.length ? ratios[0] : null };
}

export async function focusRing(page, vp, rect) {
  const pad = 8;
  const x = Math.max(0, Math.floor(rect.x - pad));
  const y = Math.max(0, Math.floor(rect.y - pad));
  const w = Math.min(vp.width - x, Math.ceil(rect.w + pad * 2));
  const h = Math.min(vp.height - y, Math.ceil(rect.h + pad * 2));
  if (w < 4 || h < 4) return { pixels: 0, ratio: null };
  const clip = { x, y, width: w, height: h };
  const png = async () => `data:image/png;base64,${(await page.screenshot({ type: 'png', clip })).toString('base64')}`;
  const a = await png();
  await page.evaluate((hide) => {
    const style = document.createElement('style');
    style.id = 'ax-no-outline';
    style.textContent = `${hide} { outline: none !important; }`;
    document.head.appendChild(style);
  }, HIDE);
  const b = await png();
  await page.evaluate(() => document.getElementById('ax-no-outline')?.remove());
  const a2 = await png();
  return page.evaluate(ringContrast, { a, b, a2 });
}

/** Press Tab through the screen; returns the stops, whether it came back to the start, and the rings. */
async function tabWalk(env, label, { max = 70, rings = true, dialog = false } = {}) {
  const { page, vp } = env;
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  const stops = [];
  let wrapped = false;
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    await sleep(40);
    const info = await page.evaluate(describeFocus);
    if (info.tag === 'body') { wrapped = true; break; }
    if (stops.length && info.key === stops[0].key) { wrapped = true; break; }
    if (stops.some((s) => s.key === info.key)) { break; }
    if (rings && info.inView) info.ring = await focusRing(page, vp, info.rect);
    stops.push(info);
  }
  const unnamed = stops.filter((s) => !s.name && s.tag !== 'canvas');
  const offscreen = stops.filter((s) => !s.inView);
  const dim = stops.filter((s) => s.ring && s.ring.pixels > 0 && s.ring.ratio < 3);
  const noRing = stops.filter((s) => s.ring && s.ring.pixels === 0);
  const trapped = !wrapped && !dialog;
  check(stops.length > 0 && !trapped, `${vp.name} ${label}: Tab visits ${stops.length} controls and ${wrapped ? 'leaves the page again' : dialog ? 'stays in the dialog' : 'does not leave (a trap?)'}`);
  check(unnamed.length === 0, `${vp.name} ${label}: every control Tab reaches has a name${unnamed.length ? ` (${unnamed.map((s) => `${s.tag}.${s.cls}`).slice(0, 4).join(', ')})` : ''}`);
  check(offscreen.length === 0, `${vp.name} ${label}: every control Tab reaches is on the screen${offscreen.length ? ` (${offscreen.map((s) => `${s.tag}.${s.cls} ${s.name}`).slice(0, 4).join(', ')})` : ''}`);
  if (rings) {
    const lowest = Math.min(...stops.filter((s) => s.ring?.ratio).map((s) => s.ring.ratio));
    const ringOf = (list) => list.map((s) => `${s.tag}.${s.cls} ${s.name.slice(0, 14)} ${s.ring.ratio?.toFixed(1)}`).slice(0, 4).join(', ');
    check(dim.length === 0 && noRing.length === 0, `${vp.name} ${label}: each focused control shows a ring at 3:1 or more (lowest ${Number.isFinite(lowest) ? lowest.toFixed(1) : 'n/a'}:1${dim.length ? `; too faint: ${ringOf(dim)}` : ''}${noRing.length ? `; no ring seen: ${noRing.map((s) => `${s.tag}.${s.cls} ${s.name}`).slice(0, 5).join(', ')}` : ''})`);
  }
  await page.evaluate(() => { document.activeElement?.blur?.(); });
  return stops;
}

async function sessionKeys(env) {
  const { page, vp } = env;
  await boot(page, env.base);
  await sleep(2500);
  const lang = await page.evaluate(() => document.documentElement.lang);
  check(lang === 'en', `${vp.name}: the page language is set (${lang})`);
  const titles = {};
  titles.title = await page.title();
  await tabWalk(env, 'title screen');
  // How it works: Tab stays inside, Escape closes, focus goes back to the button
  await press(page, 'How it works');
  await page.waitForSelector('.modal.how');
  await sleep(300);
  await tabWalk(env, 'How it works dialog', { dialog: true, max: 12 });
  await page.keyboard.press('Escape');
  await sleep(300);
  check(!(await page.locator('.modal.how').count()), `${vp.name}: Escape closes How it works`);
  const back = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
  check(/How it works/.test(back), `${vp.name}: focus goes back to the "How it works" button (${back.slice(0, 30)})`);
  await press(page, 'Campaign');
  await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'campaign');
  await sleep(1200);
  titles.campaign = await page.title();
  await tabWalk(env, 'campaign');
  const first = await page.evaluate(() => window.__muonhunt.store.levels[0].id);
  await startLevel(env, first);
  titles.level = await page.title();
  await place(env);
  await expose(env, 3);
  await expose(env, 4);
  await tabWalk(env, 'level (counted)', { max: 90 });
  // the marker: Escape cancels it
  await tab(env, 'Dig');
  await press(page, 'Mark a find');
  await page.waitForFunction(() => !!window.__muonhunt.store.claim.value);
  await sleep(300);
  await tabWalk(env, 'level (marker)', { max: 90 });
  await page.keyboard.press('Escape');
  await sleep(300);
  check(await page.evaluate(() => window.__muonhunt.store.claim.value === null), `${vp.name}: Escape cancels the marker`);
  // the large radiographs dialog
  await tab(env, 'Picture');
  await press(page, 'Show the pictures large');
  await page.waitForSelector('.modal.expanded');
  await sleep(400);
  await tabWalk(env, 'large radiographs dialog', { dialog: true, max: 20 });
  await page.keyboard.press('Escape');
  await sleep(300);
  check(!(await page.locator('.modal.expanded').count()), `${vp.name}: Escape closes the large radiographs`);
  // the lab
  await page.evaluate(() => window.__muonhunt.store.actions.openLab('block'));
  await sleep(1200);
  titles.lab = await page.title();
  await tabWalk(env, 'lab', { max: 90 });
  // the tour: Tab stays on its card, Escape leaves
  await page.evaluate(() => window.__muonhunt.store.actions.openTitle());
  await sleep(800);
  await press(page, 'Tour');
  await page.waitForSelector('.tour-card', { timeout: 20000 });
  await sleep(900);
  await tabWalk(env, 'tour card', { dialog: true, max: 20 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.tour'), null, { timeout: 8000 }).catch(() => {});
  check(!(await page.locator('.tour').count()), `${vp.name}: Escape leaves the tour`);
  const unique = new Set(Object.values(titles));
  check(unique.size === Object.keys(titles).length, `${vp.name}: the page title changes with the screen (${Object.values(titles).map((t) => `"${t}"`).join(', ')})`);
  noteProblems(env, 'keys');
}

/** Runs in the page: the animations that are running, and the panels' backing. */
function motionState() {
  const running = document.getAnimations().filter((a) => a.playState === 'running' && !(a.effect?.target instanceof HTMLCanvasElement));
  const panel = document.querySelector('.panel');
  return {
    animations: running.map((a) => `${a.animationName || a.transitionProperty || 'anim'} on ${a.effect?.target?.tagName?.toLowerCase()}.${String(a.effect?.target?.className || '').split(' ')[0]}`).slice(0, 5),
    count: running.length,
    panel: panel ? getComputedStyle(panel).backgroundColor : '',
    border: panel ? getComputedStyle(panel).borderTopColor : '',
    borderWidth: panel ? getComputedStyle(panel).borderTopWidth : '',
  };
}

async function sessionModes(browser, base, vp) {
  // reduced motion: nothing keeps moving
  {
    const env = await makeEnv(browser, base, vp, { reducedMotion: 'reduce' });
    const { page } = env;
    await boot(page, base);
    await sleep(1500);
    const title = await page.evaluate(motionState);
    check(title.count === 0, `${vp.name} reduced motion: nothing on the title is animating (${title.count}${title.count ? `: ${title.animations.join(', ')}` : ''})`);
    await startLevel(env, await page.evaluate(() => window.__muonhunt.store.levels[0].id));
    await place(env);
    await expose(env, 7);
    await sleep(600);
    const level = await page.evaluate(motionState);
    check(level.count === 0, `${vp.name} reduced motion: nothing on the level screen is animating (${level.count}${level.count ? `: ${level.animations.join(', ')}` : ''})`);
    await countUntilSignal(page, { weeks: 1, limitDays: 60 });
    const room = await roomCenter(page);
    await claimAt(env, room, 2);
    await dig(env);
    await sleep(500);
    const card = await page.evaluate(() => !!document.querySelector('.result'));
    check(card, `${vp.name} reduced motion: the result card is there at once, without waiting for the stone`);
    await page.evaluate(() => window.__muonhunt.store.actions.openTitle());
    await press(page, 'Tour');
    await page.waitForSelector('.tour-card', { timeout: 20000 });
    const manual = await page.evaluate(() => !document.querySelector('.tour-actions .btn:not(.primary):not([disabled])')?.textContent?.match(/Pause|Play/));
    check(manual, `${vp.name} reduced motion: the tour does not play by itself (no Pause button)`);
    await page.keyboard.press('Escape');
    await env.context.close();
  }
  // more contrast, and forced colors: the panels are solid, the borders show, and nothing is lost
  for (const mode of ['more', 'forced']) {
    const extra = mode === 'more' ? { contrast: 'more' } : { forcedColors: 'active' };
    const env = await makeEnv(browser, base, vp, extra);
    const { page } = env;
    await boot(page, base);
    await sleep(2500);
    await startLevel(env, await page.evaluate(() => window.__muonhunt.store.levels[0].id));
    await place(env);
    await expose(env, 7);
    await expose(env, 3);
    await tab(env, 'Picture');
    await sleep(600);
    const state = await page.evaluate(motionState);
    const m = /rgba?\(([^)]+)\)/.exec(state.panel);
    const alpha = m ? (m[1].split(',').length > 3 ? Number(m[1].split(',')[3]) : 1) : 1;
    if (mode === 'more') check(alpha === 1, `${vp.name} more contrast: panels are solid (background ${state.panel})`);
    if (mode === 'more') {
      await env.audit('level-more-contrast', { contrast: false, settle: 300 });
      const more = await measureContrast(page, vp, `${vp.name} level-more-contrast (7:1)`, { normal: 7, large: 4.5 }, false);
      check(more.failures.length === 0, `${vp.name} more contrast: body text reaches 7:1 and large text 4.5:1 (worst ${more.minNormal.toFixed(2)}:1 and ${Number.isFinite(more.minLarge) ? more.minLarge.toFixed(2) : 'n/a'}:1${more.failures.length ? `; below: ${more.failures.slice(0, 3).map((f) => `"${f.text}"`).join(', ')}` : ''})`);
    } else {
      // axe does not model forced colors (it reads the author's colors, not the system's): the screenshots are for the eye, and
      // what a chosen button looks like is read from the page
      await sleep(300);
      const pressed = await page.evaluate(() => {
        const on = document.querySelector('.segmented button[aria-pressed="true"], .tab-row button[aria-selected="true"]');
        const off = document.querySelector('.segmented button[aria-pressed="false"], .tab-row button[aria-selected="false"]');
        if (!on || !off) return null;
        return [getComputedStyle(on).backgroundColor, getComputedStyle(off).backgroundColor];
      });
      check(!!pressed && pressed[0] !== pressed[1], `${vp.name} forced colors: a chosen button looks different from the others (${pressed ? pressed.join(' vs ') : 'none found'})`);
    }
    await page.screenshot({ path: join(SHOTS, `${vp.name}-${mode}.png`) });
    await page.evaluate(() => window.__muonhunt.store.actions.openTitle());
    await sleep(1200);
    await page.screenshot({ path: join(SHOTS, `${vp.name}-${mode}-title.png`) });
    await env.context.close();
  }
}

/** Runs in the page: elements that stick out sideways, and the document's width. */
function overflowing() {
  const width = window.innerWidth;
  const out = [];
  const clipped = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (p.id === 'ui' || p.classList.contains('app') || p.classList.contains('hud') || p === document.body) break;
      const o = getComputedStyle(p).overflowX;
      if (o === 'hidden' || o === 'auto' || o === 'scroll' || o === 'clip') return true;
    }
    return false;
  };
  for (const el of document.querySelectorAll('#ui *')) {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (getComputedStyle(el).visibility === 'hidden') continue;
    if ((r.right > width + 1 || r.left < -1) && !clipped(el)) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
  }
  // text that is cut off by a box that cannot scroll (an ellipsis is a choice; a hard clip is not)
  const cut = [];
  for (const el of document.querySelectorAll('#ui button, #ui h1, #ui h2, #ui p, #ui label')) {
    if (el.closest('.sr-only')) continue;
    const cs = getComputedStyle(el);
    if (el.clientWidth && el.scrollWidth > el.clientWidth + 2 && cs.overflowX === 'hidden' && cs.textOverflow !== 'ellipsis') cut.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
  }
  return { scrollWidth: document.documentElement.scrollWidth, innerWidth: width, sticking: [...new Set(out)].slice(0, 6), cut: [...new Set(cut)].slice(0, 6) };
}

async function sessionZoom(browser, base) {
  // 200% on a 1280 x 800 window is 640 x 400 CSS pixels at twice the density
  const vp = { name: '1280x800@200%', width: 640, height: 400, touch: false, scale: 2 };
  const env = await makeEnv(browser, base, vp);
  const { page } = env;
  const look = async (label) => {
    const o = await page.evaluate(overflowing);
    check(o.scrollWidth <= o.innerWidth + 1 && o.sticking.length === 0 && o.cut.length === 0,
      `${vp.name} ${label}: no sideways scrolling and nothing cut off (page ${o.scrollWidth} of ${o.innerWidth}${o.sticking.length ? `, sticking out: ${o.sticking.join(', ')}` : ''}${o.cut.length ? `, cut: ${o.cut.join(', ')}` : ''})`);
    await page.screenshot({ path: join(SHOTS, `zoom-${label.replace(/\W+/g, '-')}.png`) });
  };
  await boot(page, base);
  await sleep(2500);
  await look('title');
  await press(page, 'How it works');
  await page.waitForSelector('.modal.how');
  await sleep(500);
  await look('how it works');
  await page.keyboard.press('Escape');
  await press(page, 'Campaign');
  await sleep(1200);
  await look('campaign');
  const first = await page.evaluate(() => window.__muonhunt.store.levels[0].id);
  await startLevel(env, first);
  await look('level');
  await place(env);
  await expose(env, 7);
  await expose(env, 3);
  await look('level counted');
  await tab(env, 'Picture');
  await look('level counted picture');
  await page.evaluate(() => window.__muonhunt.store.actions.openLab('block'));
  await sleep(1200);
  await look('lab');
  for (const file of ['validation.html', 'sky.html']) {
    await page.goto(`${base}${file}`, { waitUntil: 'load' });
    await sleep(2500);
    const o = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
    check(o.scrollWidth <= o.innerWidth + 1, `${vp.name} ${file}: no sideways scrolling (page ${o.scrollWidth} of ${o.innerWidth})`);
    await page.screenshot({ path: join(SHOTS, `zoom-${file}.png`) });
  }
  await env.context.close();
}

// ------------------------------------------------------------------------------------------------

async function main() {
  const dir = resolve(root, option('dir', 'dist'));
  const server = await startServer(Number(option('port', 0)), dir);
  const base = server.url;
  console.log(`axe: auditing ${base} (axe-core ${JSON.parse(readFileSync(join(root, 'node_modules', 'axe-core', 'package.json'), 'utf8')).version}, tags ${TAGS.join(' ')})`);
  let browser = null;
  const want = (name) => !only.length || only.some((o) => name.includes(o));
  const step = async (name, fn) => {
    if (!want(name)) return;
    try {
      await fn();
    } catch (error) {
      check(false, `${name}: stopped by an exception: ${ascii(error?.message ?? error).slice(0, 300)}`);
    }
  };
  try {
    browser = await launchGpu();
    for (const vp of VIEWPORTS) {
      for (const [name, fn] of [
        ['title', sessionTitle], ['campaign', sessionCampaign], ['level', sessionLevel], ['levels', sessionLevels], ['tour', sessionTour],
      ]) {
        await step(name, async () => {
          const env = await makeEnv(browser, base, vp);
          try {
            await fn(env);
          } finally {
            await env.context.close();
          }
        });
      }
      await step('lab', async () => {
        const env = await makeEnv(browser, base, vp);
        try {
          await sessionLab(env);
        } finally {
          await env.context.close();
        }
      });
      await step('challenge', async () => {
        // the link is made in a lab of its own, then opened the way a friend would, in a fresh page
        const maker = await makeEnv(browser, base, vp);
        let link = '';
        try {
          await boot(maker.page, base);
          link = await maker.page.evaluate(() => {
            const s = window.__muonhunt.store;
            s.actions.openLab('block');
            s.actions.labSet({
              revealed: true,
              secrets: [{ id: 'x', material: 'air', shape: { kind: 'box', center: [4, 18, -3], size: [3, 2.5, 3] } }],
            });
            return s.challengeLink('An audit puzzle');
          });
        } finally {
          await maker.context.close();
        }
        const env = await makeEnv(browser, base, vp);
        try {
          await sessionChallenge(env, link);
        } finally {
          await env.context.close();
        }
      });
      await step('nogl', () => sessionNoWebGl(base, vp));
      await step('pages', async () => {
        const env = await makeEnv(browser, base, vp, {}, noteCanvasInk);
        try {
          await sessionPages(env, vp === VIEWPORTS[0] ? 60000 : 12000);
        } finally {
          await env.context.close();
        }
      });
      if (wantKeys) {
        await step('keys', async () => {
          if (vp.width === 1366) return;
          const env = await makeEnv(browser, base, vp);
          try {
            await sessionKeys(env);
          } finally {
            await env.context.close();
          }
        });
        await step('modes', async () => {
          if (vp.width === 1366) return;
          await sessionModes(browser, base, vp);
        });
      }
    }
    if (wantKeys) await step('zoom', () => sessionZoom(browser, base));
    check(server.outside.length === 0, `no request left the folder (${server.outside.slice(0, 3).join(', ')})`);
  } finally {
    await browser?.close();
    await server.close();
  }

  // ---- the report
  console.log('');
  const sorted = [...distinct.values()].sort((a, b) => IMPACTS.indexOf(a.impact) - IMPACTS.indexOf(b.impact) || a.rule.localeCompare(b.rule));
  console.log(`axe: ${sorted.length} distinct violations over ${runs.length} runs`);
  for (const v of sorted) {
    const where = [...v.where];
    console.log(`  [${v.impact}] ${v.rule} ${ascii(v.target).slice(0, 110)}`);
    console.log(`      ${ascii(v.help)}; ${ascii(v.summary).slice(0, 200)}`);
    console.log(`      seen in ${where.length} runs, e.g. ${ascii(where[0])}`);
  }
  const bad = sorted.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const total = Object.fromEntries(IMPACTS.map((i) => [i, runs.reduce((s, r) => s + r.count[i], 0)]));
  console.log(`axe totals over all runs: critical ${total.critical}, serious ${total.serious}, moderate ${total.moderate}, minor ${total.minor}`);

  if (contrastRuns.length) {
    const lines = contrastRuns.flatMap((r) => r.failures.map((f) => ({ ...f, key: r.key })));
    const seen = new Set();
    console.log('');
    console.log(`contrast: ${contrastRuns.length} screens, ${contrastRuns.reduce((s, r) => s + r.measured, 0)} lines of text measured against the pixels behind them`);
    const normal = Math.min(...contrastRuns.map((r) => r.minNormal));
    const large = Math.min(...contrastRuns.map((r) => r.minLarge));
    console.log(`contrast: worst body text ${Number.isFinite(normal) ? normal.toFixed(2) : 'none'}:1 (need 4.5), worst large text ${Number.isFinite(large) ? large.toFixed(2) : 'none'}:1 (need 3)`);
    for (const f of lines) {
      const id = `${f.sel}|${f.text}`;
      if (seen.has(id)) continue;
      seen.add(id);
      console.log(`  ${f.ratio.toFixed(2)}:1 < ${f.need} "${ascii(f.text)}" (${f.sel}, ${f.px.toFixed(0)} px${f.large ? ', large' : ''}) text ${f.fg.slice(0, 4).join(',')} on ${f.bg ? f.bg.join(',') : '?'} in ${ascii(f.key)}`);
    }
    check(lines.length === 0, `contrast: every line of text measured is at 4.5:1 (3:1 for large text) or better${lines.length ? ` (${seen.size} below)` : ''}`);
  }
  if (problemsSeen.length) {
    const unique = [...new Set(problemsSeen.map((p) => p.replace(/^\S+ /, '')))];
    console.log(`note: ${unique.length} page problems seen while auditing (first: ${ascii(unique[0]).slice(0, 160)})`);
  }
  check(bad.length === 0, `axe: no serious or critical violation (${bad.length})`);
  const failed = checks.filter((c) => !c.ok);
  if (jsonOut) {
    writeFileSync(jsonOut, JSON.stringify({ runs, violations: sorted.map((v) => ({ ...v, where: [...v.where] })), contrast: contrastRuns, checks }, null, 1));
  }
  console.log('');
  console.log(`axe: ${failed.length === 0 ? 'PASS' : 'FAIL'} (${runs.length} runs, ${checks.length} checks, ${failed.length} failed)`);
  process.exit(failed.length === 0 ? 0 : 1);
}

// as a command; imported (by a scratch script that wants the measuring functions) it only offers them
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.log(`axe: FAIL: ${ascii(error?.stack ?? error)}`);
    process.exit(1);
  });
}

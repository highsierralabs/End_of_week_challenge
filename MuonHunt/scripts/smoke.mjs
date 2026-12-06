// PURPOSE: Smoke-test the production build of Muon Hunt the way a visitor meets it: a copy of
//          dist/ served from a subfolder (/muon-hunt/) as GitHub Pages would, in headless Chromium
//          on the GPU. Desktop (1920 x 1080): boot with no page error, console error or request
//          outside the folder; the renderer is the GPU; the title; the first level played by
//          clicking (campaign, level 1, a pad in the 3D view, counting, the Excess picture in the
//          right place, the 3D picture, the marker, dig) to a right answer with at least two
//          stars and the stone opened; frames advancing at a sane rate; a share link round trip in
//          the lab; the validation and Sky pages. Then: no WebGL 2 (the plain page), a blocked
//          worker (the same-thread engine), and a phone (390 x 844) by touch with nothing
//          overflowing sideways.
// USAGE:   npm run build && npm run smoke
// OUTPUT:  one ASCII line per check ("ok  " or "FAIL") and "smoke: PASS" or "smoke: FAIL";
//          exit 0 / 1. No assertion on wall-clock time is tight: frame time and total time have
//          wide margins.
// VERSION HISTORY:
//   1.0  2026-12-05  Initial release.
import { startServer } from './serve.mjs';
import {
  ascii, boot, canvasSpread, countUntilSignal, dist, idle, keepsake, launchGpu, levelIsFresh, openApp, peakOffAxisDeg,
  pointToLine, press, project, reconStats, roomOfLevel, settled, state,
} from './drive.mjs';

const T0 = Date.now();
const secs = () => ((Date.now() - T0) / 1000).toFixed(1);
let failed = false;
const check = (ok, msg) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${ascii(msg)}`);
  if (!ok) failed = true;
};
const note = (msg) => console.log(`     ${ascii(msg)}`);

/** the limits: wide on purpose, so a busy machine does not fail the run */
const LIMITS = { totalSeconds: 180, minFps: 15, benchmarkMs: 60, bootMs: 20000, offAxisDeg: 8, streakM: 3, spotM: 4, visibleVoxels: 10, minStars: 2 };

const SOFTWARE = /swiftshader|llvmpipe|software|basic render|microsoft basic|softpipe/i;

async function run(name, fn) {
  try {
    await fn();
  } catch (error) {
    check(false, `${name}: stopped by an exception: ${ascii(error?.message ?? error).slice(0, 240)}`);
  }
}

const noProblems = (name, problems) =>
  check(problems.length === 0, `${name}: no page error, console error, failed request or request outside /muon-hunt/${problems.length ? ` (${problems.slice(0, 3).join(' | ')})` : ''}`);

/** wait until a world point stops moving on screen (the camera has finished its glide) */
async function steady(page, point, timeout = 8000) {
  const t0 = Date.now();
  let last = await project(page, point);
  let still = 0;
  while (Date.now() - t0 < timeout) {
    await page.waitForTimeout(120);
    const now = await project(page, point);
    still = Math.hypot(now.x - last.x, now.y - last.y) < 0.6 ? still + 1 : 0;
    last = now;
    if (still >= 3) break;
  }
  return last;
}

/** elements that stick out of the window sideways without a scrolling or clipping box around them */
const overflowing = (page) =>
  page.evaluate(() => {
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
    return { scrollWidth: document.documentElement.scrollWidth, innerWidth: width, sticking: [...new Set(out)].slice(0, 6) };
  });

async function fps(page, ms = 1500) {
  const a = await page.evaluate(() => window.__muonhunt.scene.stats().frames);
  await page.waitForTimeout(ms);
  const b = await page.evaluate(() => window.__muonhunt.scene.stats().frames);
  return ((b - a) * 1000) / ms;
}

// -------------------------------------------------------------------------------------------------

async function desktop(base, browser) {
  const { context, page, problems, warnings } = await openApp(browser, base, { viewport: { width: 1920, height: 1080 } });
  try {
    const bootMs = await boot(page, base);
    const hook = await page.evaluate(() => ({
      failed: window.__muonhunt.failed, renderer: window.__muonhunt.renderer, quality: window.__muonhunt.quality,
      engine: window.__muonhunt.engine?.kind, levels: window.__muonhunt.store.levels.length,
    }));
    check(!hook.failed && bootMs < LIMITS.bootMs, `desktop: boots in ${bootMs} ms (limit ${LIMITS.bootMs}), quality ${hook.quality}, ${hook.levels} levels${hook.failed ? `, failed: ${hook.failed}` : ''}`);
    note(`renderer: ${hook.renderer}`);
    check(!!hook.renderer && !SOFTWARE.test(hook.renderer), 'desktop: the renderer is the GPU, not a software renderer');
    check(hook.engine === 'worker', `desktop: the engine runs in a worker (${hook.engine})`);

    // the title
    await page.waitForTimeout(1200);
    const title = await page.evaluate(() => ({
      h1: document.querySelector('h1')?.textContent ?? '',
      buttons: [...document.querySelectorAll('.menu button')].map((b) => b.textContent.trim().split(/\s+/)[0]),
      splash: !!document.getElementById('boot'),
      screen: window.__muonhunt.store.screen.value,
    }));
    check(title.h1 === 'Muon Hunt' && title.screen === 'title' && !title.splash, `desktop: the title shows ("${title.h1}", menu: ${title.buttons.join(', ')})`);
    const titleShot = await page.screenshot({ type: 'png' });
    check(titleShot.length > 200000, `desktop: the title is a full picture, not a blank page (${(titleShot.length / 1024).toFixed(0)} KB PNG)`);
    const rate = await fps(page);
    check(rate >= LIMITS.minFps, `desktop: the scene draws on the title at ${rate.toFixed(0)} frames a second (at least ${LIMITS.minFps})`);

    // campaign -> level 1 by clicking
    await press(page, 'Campaign');
    await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'campaign');
    const level1 = await page.evaluate(() => ({ title: window.__muonhunt.store.levels[0].title, id: window.__muonhunt.store.levels[0].id }));
    await page.getByRole('button', { name: new RegExp(level1.title) }).first().click();
    await page.waitForFunction((id) => window.__muonhunt.store.level.value?.id === id, level1.id);
    await idle(page);
    let s = await state(page);
    check(s.screen === 'level' && s.level === level1.id, `desktop: campaign opens level 1 "${level1.title}"`);
    const pad = await page.evaluate(() => {
      const st = window.__muonhunt.store;
      const id = st.level.value.pads[0] ?? st.site.value.pads[0].id;
      return st.site.value.pads.find((p) => p.id === id);
    });

    // a telescope on the first allowed pad, by clicking its ring in the 3D view
    const at = await steady(page, pad.position);
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(250);
    await page.mouse.click(at.x, at.y);
    const placed = await page.waitForFunction(() => window.__muonhunt.store.placements.value.length === 1, null, { timeout: 4000 }).then(() => true, () => false);
    await idle(page);
    const onPad = await page.evaluate((id) => window.__muonhunt.store.placements.value[0]?.padId === id, pad.id);
    check(placed && onPad, `desktop: a click on the pad ring "${pad.label}" in the 3D view places a telescope on it`);
    if (!placed) await page.evaluate((id) => window.__muonhunt.store.actions.addDetector(id), pad.id);

    // count a week with the button, watching the scene
    const f0 = await page.evaluate(() => window.__muonhunt.scene.stats().frames);
    await press(page, '1 week');
    const counting = await page.waitForFunction(() => window.__muonhunt.store.running.value, null, { timeout: 4000 }).then(() => true, () => false);
    const ticksBefore = (await page.evaluate(() => window.__muonhunt.wiring())).ticks;
    await settled(page);
    const f1 = await page.evaluate(() => window.__muonhunt.scene.stats().frames);
    s = await state(page);
    check(counting && s.day === 7 && s.muons > 100000, `desktop: the 1 week button counts: day ${s.day}, ${s.muons} muons`);
    check(f1 - f0 >= 20, `desktop: the scene drew ${f1 - f0} frames while counting`);
    const wired = await page.evaluate(() => window.__muonhunt.wiring());
    check(wired.ticks >= ticksBefore && wired.sounds.includes('place') && wired.sounds.includes('click'), `desktop: sound requests follow the actions (${wired.sounds.join(', ')}; ${wired.ticks} muon ticks)`);

    // read the picture: count on until a signal shows, then check it points at the room
    s = await countUntilSignal(page, { weeks: 1, limitDays: 90 });
    const room = await roomOfLevel(page);
    const peaks = await page.evaluate(() => window.__muonhunt.store.exposure.value.peaks);
    const strongest = [...peaks].sort((a, b) => b.sigma - a.sigma)[0];
    const off = strongest ? peakOffAxisDeg(strongest, room.center) : 999;
    check(!!strongest && strongest.sign > 0 && off <= LIMITS.offAxisDeg, `desktop: the Excess picture's strongest region (${strongest ? `+${strongest.sigma.toFixed(1)} sigma` : 'none'}) is ${off.toFixed(1)} degrees from the room (limit ${LIMITS.offAxisDeg}) after ${s.day} days`);
    await page.waitForTimeout(400);
    const pix = await canvasSpread(page, '.radio-panel canvas.pixels');
    check(pix.width > 100 && pix.spread > 8 && pix.colors >= 8, `desktop: the radiograph is not blank (${pix.width} px wide, spread ${pix.spread.toFixed(1)}, ${pix.colors}+ colors)`);
    const readout = await page.evaluate(() => document.querySelector('.radio-panel .readout')?.textContent ?? '');
    check(/emptier/.test(readout), `desktop: the readout says it in words ("${readout.replace(/\s+/g, ' ').slice(0, 70)}")`);

    // the 3D picture, by its button
    await press(page, 'Build 3D picture');
    await page.waitForFunction(() => !!window.__muonhunt.store.recon.value, null, { timeout: 20000 }).catch(() => {});
    await idle(page);
    const recon = await reconStats(page);
    check(!!recon && recon.finite && recon.max > 0 && recon.visible >= LIMITS.visibleVoxels, `desktop: the 3D picture builds from the counts (${recon ? `${recon.dims.join('x')} voxels, ${recon.visible} bright enough to show, largest difference ${recon.max.toFixed(2)} g/cm^3` : 'none'})`);
    // one telescope gives a direction, not a distance: a streak along the line of sight, and no spot
    const origin = strongest?.origin ?? (await page.evaluate(() => window.__muonhunt.store.placements.value[0].position));
    const offLine = recon?.strongest ? pointToLine(recon.strongest, origin, room.center) : null;
    check(offLine !== null && recon.sign > 0 && offLine <= LIMITS.streakM, `desktop: with one telescope the 3D picture is a streak along the line of sight: its strongest voxel is ${offLine === null ? 'missing' : `${offLine.toFixed(1)} m`} from the line from the telescope through the room (limit ${LIMITS.streakM} m)`);
    check(recon?.voidPeak === null, `desktop: and it offers no spot from a single view (${recon?.voidPeak ? 'it offered one' : 'none offered'})`);
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'shots/smoke-recon.png' });

    // the marker: grab it in the 3D view, then place it on the room, and dig
    await press(page, 'Mark a find');
    await page.waitForFunction(() => !!window.__muonhunt.store.claim.value, null, { timeout: 4000 });
    const start = await page.evaluate(() => [...window.__muonhunt.store.claim.value.center]);
    const grab = await steady(page, start);
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x + 70, grab.y + 10, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const dragged = await page.evaluate((a) => window.__muonhunt.store.claim.value.center.some((v, i) => Math.abs(v - a[i]) > 0.3), start);
    check(dragged, 'desktop: dragging the marker in the 3D view moves the claim');
    await page.evaluate((c) => window.__muonhunt.store.actions.updateClaim({ center: c, radiusM: 2 }), room.center);
    await idle(page);
    const hyp = await page.evaluate(() => window.__muonhunt.store.hypothesis.value?.sigma ?? null);
    check(hyp !== null && hyp > 4, `desktop: the confidence meter reads ${hyp === null ? 'nothing' : `${hyp.toFixed(1)} sigma`} with the marker on the room`);
    await page.getByRole('button', { name: /Dig here/ }).click();
    await page.waitForFunction(() => window.__muonhunt.store.result.value !== null, null, { timeout: 15000 });
    s = await state(page);
    check(s.result?.correct === true && s.result.stars >= LIMITS.minStars, `desktop: the dig is right with ${s.result?.stars} stars (at least ${LIMITS.minStars}), ${s.result?.distanceM?.toFixed?.(1)} m from the middle`);
    await page.waitForFunction(() => window.__muonhunt.wiring().revealsDone >= 1, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(1800);
    const done = await page.evaluate(() => ({ w: window.__muonhunt.wiring(), revealed: window.__muonhunt.store.revealed.value !== null }));
    check(done.revealed && done.w.reveals >= 1 && done.w.revealsDone >= 1, `desktop: the stone opened (reveal ran ${done.w.reveals}, finished ${done.w.revealsDone})`);
    check(['dig', 'find'].every((x) => done.w.sounds.includes(x)) && done.w.sounds.includes('star'), `desktop: the dig sounds were asked for (${done.w.sounds.join(', ')})`);
    await page.screenshot({ path: 'shots/smoke-result.png' });
    const cardText = await page.evaluate(() => document.querySelector('.result')?.textContent ?? '');
    check(/Spot on|Found it/.test(cardText), `desktop: the result card is up ("${cardText.replace(/\s+/g, ' ').slice(0, 50)}")`);

    // frame time: the smoothed gap and a GPU-synchronised measurement, both with a wide margin
    const frame = await page.evaluate(() => {
      const scene = window.__muonhunt.scene;
      const bench = scene.dev?.benchmark?.(40) ?? null;
      return { frameMs: scene.stats().frameMs, bench };
    });
    check(frame.bench !== null && frame.bench.meanMs < LIMITS.benchmarkMs, `desktop: a frame costs ${frame.bench?.meanMs.toFixed(1)} ms on average at ${frame.bench?.width}x${frame.bench?.height} (limit ${LIMITS.benchmarkMs}); smoothed gap ${frame.frameMs.toFixed(1)} ms`);
    const after = await state(page);
    check(after.screen === 'level', 'desktop: still on the level after the dig');

    // back out by the buttons
    await page.getByRole('button', { name: /Next expedition/ }).click();
    await page.waitForFunction((id) => window.__muonhunt.store.level.value?.id !== id, level1.id, { timeout: 5000 });
    await idle(page);
    const next = await page.evaluate(() => ({ order: window.__muonhunt.store.level.value?.order, placed: window.__muonhunt.store.placements.value.length }));
    check(next.order === 2 && next.placed === 0, `desktop: Next expedition opens level ${next.order} with nothing placed`);

    check(warnings.length < 20, `desktop: ${warnings.length} console warnings${warnings.length ? ` (first: ${warnings[0].slice(0, 80)})` : ''}`);
    noProblems('desktop', problems);
  } finally {
    await context.close();
  }
}

async function lab(base, browser) {
  const a = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
  let link = '';
  let linkB = '';
  const room = { id: 'smoke-room', material: 'air', label: 'room', shape: { kind: 'box', center: [4, 18, -3], size: [3, 2.5, 3] } };
  try {
    await boot(a.page, base);
    await press(a.page, 'Lab');
    const blockName = await a.page.evaluate(() => window.__muonhunt.store.sites.block.name);
    await a.page.getByRole('button', { name: blockName }).first().click();
    await a.page.waitForFunction(() => window.__muonhunt.store.screen.value === 'lab', null, { timeout: 5000 });
    await idle(a.page);
    const made = await a.page.evaluate(async (r) => {
      const st = window.__muonhunt.store;
      st.actions.labSet({ secrets: [r], revealed: false });
      st.actions.addDetector(st.site.value.pads[0].id);
      await st.idle();
      const link = st.actions.shareLink();
      const first = { site: st.site.value.id, secrets: st.lab.value.secrets, placements: st.placements.value };
      st.actions.openLab('vault');
      await st.idle();
      return { link, first, other: st.actions.shareLink() };
    }, room);
    link = made.link;
    linkB = made.other;
    check(/#lab=[A-Za-z0-9_-]+$/.test(link) && link.startsWith(base), `lab: the share link is an address inside /muon-hunt/ (${link.length} characters)`);
    check(made.first.secrets.length === 1 && made.first.placements.length === 1, 'lab: the lab held one room and one telescope when the link was made');

    // open it in a fresh browser context, as a friend would
    const b = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
    try {
      await b.page.goto(link, { waitUntil: 'load' });
      await b.page.waitForFunction(() => window.__muonhunt?.store, null, { timeout: 30000 });
      await b.page.evaluate(() => window.__muonhunt.ready);
      await idle(b.page);
      const got = await b.page.evaluate(() => {
        const st = window.__muonhunt.store;
        return { screen: st.screen.value, site: st.site.value?.id, secrets: st.lab.value.secrets, revealed: st.revealed.value, placements: st.placements.value, shown: window.__muonhunt.wiring().reveals };
      });
      const same = got.screen === 'lab' && got.site === made.first.site && JSON.stringify(got.secrets) === JSON.stringify(made.first.secrets)
        && JSON.stringify(got.placements) === JSON.stringify(made.first.placements);
      check(same, `lab: the link restores the lab (screen ${got.screen}, site ${got.site}, ${got.secrets.length} room, ${got.placements.length} telescope)`);
      check(got.revealed === null, 'lab: the friend\'s room arrives hidden');
      // the same page follows a changed hash
      await b.page.evaluate((hash) => { location.hash = hash; }, new URL(linkB).hash);
      const followed = await b.page.waitForFunction(() => window.__muonhunt.store.site.value?.id === 'vault', null, { timeout: 5000 }).then(() => true, () => false);
      check(followed, 'lab: a changed address hash opens that lab in the same page');
      await b.page.evaluate(() => { location.hash = '#nonsense'; });
      await b.page.waitForTimeout(300);
      const still = await b.page.evaluate(() => window.__muonhunt.store.site.value?.id);
      check(still === 'vault', 'lab: a hash that is not a lab link changes nothing');
      noProblems('lab', [...a.problems, ...b.problems]);
    } finally {
      await b.context.close();
    }
  } finally {
    await a.context.close();
  }
}

async function twoViews(base, browser) {
  const { context, page, problems } = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
  try {
    await boot(page, base);
    const level = await page.evaluate(async () => {
      const st = window.__muonhunt.store;
      const lv = st.levels[2];
      st.actions.startLevel(lv.id);
      await st.idle();
      const pads = lv.pads.slice(0, 2);
      for (const pad of pads) st.actions.addDetector(pad);
      await st.idle();
      return { id: lv.id, title: lv.title, pads, placed: st.placements.value.map((p) => p.padId) };
    });
    check(level.placed.length === 2 && level.pads.length === 2, `two views: level 3 "${level.title}" has two telescopes, on ${level.placed.join(' and ')}`);
    const chamber = await roomOfLevel(page);
    // a fortnight at a time, until the picture offers a spot (par for this level is a few weeks)
    let spot = null;
    let days = 0;
    for (let step = 0; step < 7 && !spot; step++) {
      await page.evaluate((n) => window.__muonhunt.store.actions.expose(n), 14);
      await settled(page);
      await page.evaluate(() => window.__muonhunt.store.actions.reconstruct());
      await idle(page);
      days = (await state(page)).day;
      spot = (await reconStats(page))?.voidPeak ?? null;
    }
    const off = spot ? dist(spot.center, chamber.center) : null;
    check(off !== null && off <= LIMITS.spotM, `two views: after ${days} days the 3D picture offers a spot ${off === null ? '(none offered)' : `${off.toFixed(1)} m from the chamber`} (limit ${LIMITS.spotM} m)`);
    noProblems('two views', problems);
  } finally {
    await context.close();
  }
}

/** "n of N" in the tour card's eyebrow, or null when there is no card */
const tourStop = (page) =>
  page.evaluate(() => {
    const m = /(\d+) of (\d+)/.exec(document.querySelector('.tour-head .eyebrow')?.textContent ?? '');
    return m ? { at: Number(m[1]), of: Number(m[2]) } : null;
  });
const tourGone = (page) => page.waitForFunction(() => !document.querySelector('.tour'), null, { timeout: 10000 }).then(() => true, () => false);

async function tour(base, browser) {
  const { context, page, problems } = await openApp(browser, base, { viewport: { width: 1920, height: 1080 } });
  try {
    await boot(page, base);
    await page.waitForTimeout(500);
    const kept = await keepsake(page);
    const startTour = async () => {
      await page.getByRole('button', { name: /^Tour/ }).first().click();
      return page.waitForFunction(() => /1 of 11/.test(document.querySelector('.tour-head .eyebrow')?.textContent ?? ''), null, { timeout: 8000 }).then(() => true, () => false);
    };
    const fresh = async (label) => {
      const f = await levelIsFresh(page);
      const clean = f.screen === 'level' && f.level === f.first && f.placements === 0 && f.muons === 0 && f.day === 0 && !f.running
        && !f.claim && !f.result && !f.revealed && !f.recon && f.hints === 0 && f.mode === 'sigma' && !f.showRecon;
      check(clean, `tour: ${label} leaves a fresh level 1 (screen ${f.screen}, ${f.level}, ${f.placements} telescopes, ${f.muons} muons, claim ${f.claim}, result ${f.result}, stone open ${f.revealed})`);
      check((await keepsake(page)) === kept, `tour: ${label} leaves the saved progress and storage as they were`);
    };

    // 1. Escape from a middle stop
    check(await startTour(), 'tour: the Tour button on the title opens "1 of 11"');
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(450);
    }
    await page.waitForTimeout(2200);
    const mid = await tourStop(page);
    const during = await levelIsFresh(page);
    check(mid?.at === 6 && during.placements >= 1, `tour: the arrow key steps to stop ${mid?.at} of ${mid?.of}, where the real game has ${during.placements} telescope and ${during.muons} muons`);
    await page.keyboard.press('Escape');
    check(await tourGone(page), 'tour: Escape closes it');
    await idle(page);
    await page.waitForTimeout(400);
    await fresh('Escape at a middle stop');

    // 2. the whole tour with Next, and its last button
    await page.evaluate(() => window.__muonhunt.store.actions.openTitle());
    await page.waitForTimeout(900);
    check(await startTour(), 'tour: it starts again from the title');
    let last = null;
    for (let i = 0; i < 10; i++) {
      await page.locator('.tour-actions .btn.primary').click();
      await page.waitForTimeout(800);
      last = await tourStop(page);
    }
    const button = (await page.locator('.tour-actions .btn.primary').textContent())?.trim();
    check(last?.at === 11 && /Play level 1/.test(button ?? ''), `tour: ten presses of Next reach stop ${last?.at} of ${last?.of}, whose button says "${button}"`);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: 'shots/smoke-tour-last.png' });
    await page.locator('.tour-actions .btn.primary').click();
    check(await tourGone(page), 'tour: the last button closes it');
    await idle(page);
    await page.waitForTimeout(500);
    await fresh('finishing it');
    noProblems('tour', problems);
  } finally {
    await context.close();
  }
}

async function sound(base, browser) {
  // the browser's own autoplay rule is left on: sound may start only inside a gesture
  const { context, page, problems } = await openApp(browser, base, {
    viewport: { width: 1280, height: 800 },
    init: () => {
      window.__contexts = [];
      const Original = window.AudioContext;
      window.AudioContext = class extends Original {
        constructor(...args) {
          super(...args);
          window.__contexts.push(this);
        }
      };
    },
  });
  const states = () => page.evaluate(() => window.__contexts.map((c) => c.state));
  try {
    await boot(page, base);
    await page.waitForTimeout(600);
    check((await states()).length === 0, 'sound: no audio context exists before the first gesture');
    await page.getByRole('button', { name: 'Campaign' }).first().click();
    const running = await page.waitForFunction(() => window.__contexts.length === 1 && window.__contexts[0].state === 'running', null, { timeout: 4000 }).then(() => true, () => false);
    check(running, `sound: the first click starts one audio context and it runs (${(await states()).join(', ')})`);
    await page.getByRole('button', { name: 'Mute sound' }).first().click();
    const quiet = await page.waitForFunction(() => window.__contexts[0].state === 'suspended', null, { timeout: 4000 }).then(() => true, () => false);
    const saved = await page.evaluate(() => window.__muonhunt.store.view.value.muted);
    check(quiet && saved, 'sound: one click on the sound button mutes it (the context is suspended)');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__muonhunt, null, { timeout: 30000 });
    await page.evaluate(() => window.__muonhunt.ready);
    const kept = await page.evaluate(() => ({ muted: window.__muonhunt.store.view.value.muted, label: document.querySelector('.icon-btn[aria-label*="sound" i]')?.getAttribute('aria-label') }));
    check(kept.muted && /turn sound on/i.test(kept.label ?? ''), `sound: the mute is remembered after a reload (button says "${kept.label}")`);
    await page.getByRole('button', { name: 'Campaign' }).first().click();
    await page.waitForTimeout(500);
    const after = await states();
    check(after.every((s) => s !== 'running'), `sound: and it stays quiet after the next click (${after.join(', ') || 'no context'})`);
    noProblems('sound', problems);
  } finally {
    await context.close();
  }
}

async function pages(base, browser) {
  for (const name of ['validation.html', 'sky.html']) {
    const answer = await fetch(base + name).then((r) => r.status, () => 0);
    if (answer !== 200) {
      note(`skip: ${name} is not in the build (HTTP ${answer}); plan T08 has not built it yet`);
      continue;
    }
    const { context, page, problems } = await openApp(browser, base, { viewport: { width: 1280, height: 900 } });
    try {
      await page.goto(base + name, { waitUntil: 'load' });
      await page.waitForTimeout(3000);
      const info = await page.evaluate(() => ({ h1: document.querySelector('h1')?.textContent ?? '', text: document.body.innerText.length, back: document.querySelector('a[href="./"]')?.href ?? null }));
      check(info.h1.length > 0 && info.text > 300, `pages: ${name} loads ("${info.h1.slice(0, 40)}", ${info.text} characters of text)`);
      check(info.back === base, `pages: ${name} links back to the game (${info.back})`);
      noProblems(`pages: ${name}`, problems);
    } finally {
      await context.close();
    }
  }
}

async function noWebGL(base, browser) {
  const { context, page, problems } = await openApp(browser, base, {
    viewport: { width: 1280, height: 800 },
    init: () => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return /webgl/.test(String(type)) ? null : original.call(this, type, ...rest);
      };
    },
  });
  try {
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForSelector('#nogl', { timeout: 10000 });
    const info = await page.evaluate(() => ({
      h1: document.querySelector('#nogl h1')?.textContent,
      text: document.querySelector('#nogl')?.textContent ?? '',
      links: [...document.querySelectorAll('#nogl a')].map((a) => a.href),
      failed: window.__muonhunt?.failed ?? null,
      splash: !!document.getElementById('boot'),
    }));
    check(info.h1 === 'Muon Hunt' && /WebGL 2/.test(info.text) && /hardware acceleration/.test(info.text), 'no WebGL 2: a plain page says so and what to do');
    check(info.links.includes(`${base}sky.html`) && info.links.includes(`${base}validation.html`), 'no WebGL 2: it links to the validation and Sky pages');
    check(info.failed === 'no WebGL 2' && !info.splash, 'no WebGL 2: the hook says why and the loading splash is gone');
    noProblems('no WebGL 2', problems);
  } finally {
    await context.close();
  }
}

async function blockedWorker(base, browser) {
  const { context, page, problems } = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
  try {
    await context.route(/\/assets\/worker-[^/]*\.js$/, (route) => route.abort());
    await boot(page, base);
    const result = await page.evaluate(async () => {
      const st = window.__muonhunt.store;
      st.actions.startLevel(st.levels[0].id);
      await st.idle();
      st.actions.addDetector(st.level.value.pads[0]);
      await st.idle();
      st.actions.expose(2);
      for (let i = 0; i < 400 && st.running.value; i++) await new Promise((r) => setTimeout(r, 50));
      await st.idle();
      return { kind: window.__muonhunt.engine.kind, day: st.exposure.value?.day ?? 0, muons: st.exposure.value?.muons ?? 0, toast: st.toast?.value?.text ?? null, notice: !!document.querySelector('.app-notice') };
    });
    check(result.kind === 'local' && result.day === 2 && result.muons > 0, `worker blocked: the same-thread engine counts (engine ${result.kind}, day ${result.day}, ${result.muons} muons)`);
    check(result.toast === null && !result.notice, 'worker blocked: nothing alarming is said');
    const stray = problems.filter((p) => !/worker/i.test(p) && !/ERR_FAILED/.test(p));
    check(stray.length === 0, `worker blocked: no other error${stray.length ? ` (${stray.slice(0, 2).join(' | ')})` : ''}`);
  } finally {
    await context.close();
  }
}

async function phone(base, browser) {
  const { context, page, problems } = await openApp(browser, base, { viewport: { width: 390, height: 844 }, touch: true, scale: 2 });
  try {
    await boot(page, base);
    const quality = await page.evaluate(() => window.__muonhunt.quality);
    check(quality === 'low', `phone: the scene uses the low quality setting (${quality})`);
    await page.waitForTimeout(1200);
    const checks = [];
    const look = async (where) => {
      const o = await overflowing(page);
      checks.push([where, o]);
      check(o.scrollWidth <= o.innerWidth && o.sticking.length === 0, `phone: nothing overflows sideways on ${where} (page ${o.scrollWidth} of ${o.innerWidth} px${o.sticking.length ? `; sticking out: ${o.sticking.join(', ')}` : ''})`);
    };
    await look('the title');
    await page.getByRole('button', { name: /Campaign/ }).tap();
    await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'campaign');
    await page.waitForTimeout(500);
    await look('the campaign list');
    const level1 = await page.evaluate(() => window.__muonhunt.store.levels[0]);
    await page.getByRole('button', { name: new RegExp(level1.title) }).first().tap();
    await page.waitForFunction((id) => window.__muonhunt.store.level.value?.id === id, level1.id);
    await idle(page);
    const pad = await page.evaluate(() => {
      const st = window.__muonhunt.store;
      const id = st.level.value.pads[0] ?? st.site.value.pads[0].id;
      return st.site.value.pads.find((p) => p.id === id);
    });
    const at = await steady(page, pad.position);
    await look('level 1 (book tab)');
    await page.touchscreen.tap(at.x, at.y);
    const placed = await page.waitForFunction(() => window.__muonhunt.store.placements.value.length === 1, null, { timeout: 4000 }).then(() => true, () => false);
    check(placed, 'phone: a tap on the pad ring in the 3D view places a telescope');
    if (!placed) await page.evaluate((id) => window.__muonhunt.store.actions.addDetector(id), pad.id);
    await page.getByRole('button', { name: '1 week' }).tap();
    await settled(page);
    const s = await state(page);
    check(s.day === 7 && s.muons > 100000, `phone: the 1 week button counts by touch (day ${s.day}, ${s.muons} muons)`);
    await page.waitForTimeout(500);
    await look('the picture tab');
    await page.getByRole('tab', { name: /Dig/ }).tap();
    await page.getByRole('button', { name: /Mark a find/ }).tap();
    await page.waitForFunction(() => !!window.__muonhunt.store.claim.value, null, { timeout: 4000 });
    await page.waitForTimeout(400);
    await look('the marker controls');
    const small = await page.evaluate(() => [...document.querySelectorAll('#ui button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.height < 30 || r.width < 30); }).map((b) => (b.getAttribute('aria-label') ?? b.textContent).trim().slice(0, 20)));
    check(small.length === 0, `phone: buttons are at least 30 px each way${small.length ? ` (small: ${small.slice(0, 4).join(', ')})` : ''}`);
    await page.screenshot({ path: 'shots/smoke-phone.png' });
    noProblems('phone', problems);
  } finally {
    await context.close();
  }
}

// -------------------------------------------------------------------------------------------------

let server = null;
let browser = null;
const watchdog = setTimeout(async () => {
  console.log('FAIL the run took too long and was stopped');
  failed = true;
  await browser?.close().catch(() => {});
}, (LIMITS.totalSeconds + 60) * 1000);

try {
  server = await startServer(0);
  const base = server.url;
  note(`serving a copy of dist/ at ${base}`);
  browser = await launchGpu();
  await run('desktop', () => desktop(base, browser));
  await run('two views', () => twoViews(base, browser));
  await run('tour', () => tour(base, browser));
  await run('lab', () => lab(base, browser));
  await run('sound', () => sound(base, browser));
  await run('pages', () => pages(base, browser));
  await run('no WebGL 2', () => noWebGL(base, browser));
  await run('worker blocked', () => blockedWorker(base, browser));
  await run('phone', () => phone(base, browser));
  // whatever any page asked for outside the folder (a browser's own /favicon.ico, say) reached the server
  check(server.outside.length === 0, `the server saw no request outside /muon-hunt/ in the whole run (${server.outside.slice(0, 4).join(', ') || 'none'})`);
  const total = (Date.now() - T0) / 1000;
  check(total < LIMITS.totalSeconds, `the whole run took ${total.toFixed(0)} s (limit ${LIMITS.totalSeconds} s)`);
} catch (error) {
  check(false, `smoke could not run: ${ascii(error?.message ?? error)}`);
} finally {
  clearTimeout(watchdog);
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
}
console.log(failed ? `smoke: FAIL (${secs()} s)` : `smoke: PASS (${secs()} s)`);
process.exit(failed ? 1 : 0);

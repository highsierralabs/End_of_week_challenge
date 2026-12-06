// PURPOSE: Smoke-test the production build of Muon Hunt the way a visitor meets it: a copy of
//          dist/ served from a subfolder (/muon-hunt/) as GitHub Pages would, in headless Chromium
//          on the GPU. Desktop (1920 x 1080): boot with no page error, console error or request
//          outside the folder; the renderer is the GPU; the title; the first level played by
//          clicking (campaign, level 1, a pad in the 3D view, counting, the Excess picture in the
//          right place, the 3D picture, the marker, dig) to a right answer with at least two
//          stars and the stone opened; frames advancing at a sane rate; a share link round trip in
//          the lab; a challenge link made, opened, missed, solved and tampered with; the cold start (the first page of a fresh browser, with its marks printed); the
//          history (each screen has an address, Back walks level to campaign to title, a reload
//          stays put, leaving the lab clears its hash, a link that will not open says so); the
//          daily hunt on the visitor's local date; the camera back at its opening view after Try
//          again; the 3D view not a Tab stop under a dialog; the guided tour; the validation and
//          Sky pages. Then: no WebGL 2 and a scene that will not start (the plain page), a blocked
//          worker (the same-thread engine), and a phone (390 x 844) by touch with nothing
//          overflowing sideways.
// USAGE:   npm run build && npm run smoke            (npm run smoke -- --only=camera,routes: just those sections)
// OUTPUT:  one ASCII line per check ("ok  " or "FAIL") and "smoke: PASS" or "smoke: FAIL";
//          exit 0 / 1. No assertion on wall-clock time is tight: frame time and total time have
//          wide margins.
// VERSION HISTORY:
//   1.0  2026-12-05  Initial release.
//   1.1  2026-12-05  The level 1 picture as a streak, level 3 two views, the tour.
//   1.2  2026-12-05  Routes, deep links, share-link addresses, local daily date, camera and focus,
//                    scene start failure, cold start marks and budget; --only.
//   1.3  2026-12-05  The challenge link (plan T11): made in the lab, opened in a fresh context,
//                    missed, tried again and solved from the secret in the link, nothing saved,
//                    tampered links turned away.
//   1.4  2026-12-06  Review 5 of the resume feature: a record past the old 400 days and a checkpoint past the
//                    replay budget, an engine replaced under a run, a shared lab's edits, Clear the counts as
//                    the page goes, the history over a half-finished Back, focus after a control is taken away;
//                    the tour's own run is not kept in the resume slot.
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
const LIMITS = { totalSeconds: 180, minFps: 15, benchmarkMs: 60, coldStartMs: 3000, overlayAfterReadyMs: 1500, siteEntryMs: 300, offAxisDeg: 8, streakM: 3, spotM: 4, visibleVoxels: 10, minStars: 2 };

const SOFTWARE = /swiftshader|llvmpipe|software|basic render|microsoft basic|softpipe/i;

// `--only camera,routes` runs just those sections (while working on one); a full run is the default
const only = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7).split(',').filter(Boolean);

async function run(name, fn) {
  if (only.length && !only.some((o) => name.includes(o))) return;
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
    // the first page of a fresh browser: a cold start (empty cache, empty shader cache)
    const bootMs = await boot(page, base);
    const hook = await page.evaluate(() => ({
      failed: window.__muonhunt.failed, renderer: window.__muonhunt.renderer, quality: window.__muonhunt.quality,
      engine: window.__muonhunt.engine?.kind, levels: window.__muonhunt.store.levels.length,
    }));
    check(!hook.failed && bootMs < LIMITS.coldStartMs, `desktop: a cold start is ready in ${bootMs} ms (limit ${LIMITS.coldStartMs}), quality ${hook.quality}, ${hook.levels} levels${hook.failed ? `, failed: ${hook.failed}` : ''}`);
    const timings = await page.evaluate(() => window.__muonhunt.timings());
    note(`cold start, ms from the start of the page: ${Object.entries(timings.marks).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    const overlayGone = await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: LIMITS.overlayAfterReadyMs }).then(() => true, () => false);
    check(overlayGone, `desktop: the loading screen is gone within ${LIMITS.overlayAfterReadyMs} ms of the first frame`);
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
    // the level says whether the meter follows the marker ('live') or waits for the dig ('after')
    const meter = await page.evaluate(() => ({ kind: window.__muonhunt.store.level.value.meter, sigma: window.__muonhunt.store.hypothesis.value?.sigma ?? null, said: document.querySelector('.gauge')?.textContent ?? '' }));
    if (meter.kind === 'live') check(meter.sigma !== null && meter.sigma > 4, `desktop: the confidence meter reads ${meter.sigma === null ? 'nothing' : `${meter.sigma.toFixed(1)} sigma`} with the marker on the room`);
    else check(meter.sigma === null && /only after you dig/.test(meter.said), `desktop: this level keeps its confidence for after the dig, and the meter says so ("${meter.said.replace(/\s+/g, ' ').slice(0, 60)}")`);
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

/** the challenge in a link, the whole way: a maker builds it in the lab by the page's own buttons, a
 *  friend opens it in a fresh browser context, misses, tries again and solves it (the test reads the
 *  secret from the decoded link, which a visitor could do too: the answer travels in the link), and
 *  none of it is saved; a link that was tampered with is turned away with the line of words */
async function challenge(base, browser) {
  const a = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
  let link = '';
  try {
    await boot(a.page, base);
    await press(a.page, 'Lab');
    const blockName = await a.page.evaluate(() => window.__muonhunt.store.sites.block.name);
    await a.page.getByRole('button', { name: blockName }).first().click();
    await a.page.waitForFunction(() => window.__muonhunt.store.screen.value === 'lab', null, { timeout: 5000 });
    await idle(a.page);
    // a room to find, and a dense block as a decoy
    await a.page.evaluate(() => {
      const st = window.__muonhunt.store;
      st.actions.labSet({
        revealed: true,
        secrets: [
          { id: 'x', material: 'air', shape: { kind: 'box', center: [4, 18, -3], size: [3, 2.5, 3] } },
          { id: 'y', material: 'ore', shape: { kind: 'ellipsoid', center: [-7, 14, 4], radii: [2, 2, 2] } },
        ],
      });
    });
    await idle(a.page);
    const maker = await a.page.evaluate(() => document.querySelector('.challenge-maker')?.textContent ?? '');
    check(/Challenge a friend/.test(maker) && /What your friend sees/.test(maker), 'challenge: the lab offers "Challenge a friend", with a preview of what the friend will see');
    check(/Someone hid a room and a dense block/.test(maker) && !/4 m east|18 m up/.test(maker), 'challenge: the preview says what was hidden by kind, not where');
    await a.page.getByLabel(/^Name/).fill('Smoke test puzzle');
    await a.page.getByRole('button', { name: 'Make the challenge link' }).click();
    const box = a.page.getByLabel('Challenge link');
    await box.waitFor({ timeout: 4000 });
    link = await box.inputValue();
    const tail = link.slice(link.indexOf('#'));
    check(link.startsWith(base) && /^#challenge=[A-Za-z0-9_-]+$/.test(tail) && link.length < 2000, `challenge: the link is an address inside /muon-hunt/, ${link.length} characters (under 2000)`);
    noProblems('challenge (maker)', a.problems);
  } finally {
    await a.context.close();
  }

  // what the link says, as a visitor could read it: the first body's middle
  const payload = JSON.parse(Buffer.from(link.slice(link.indexOf('#challenge=') + 11), 'base64url').toString('utf8'));
  const middle = [payload.k[0][2], payload.k[0][3], payload.k[0][4]];
  check(payload.v === 1 && payload.s === 'block' && payload.t === 'Smoke test puzzle' && payload.k.length === 2, `challenge: the link holds version ${payload.v}, site ${payload.s}, ${payload.k.length} bodies, and its name`);

  const b = await openApp(browser, base, { viewport: { width: 1920, height: 1080 } });
  try {
    await b.page.goto(link, { waitUntil: 'load' });
    await b.page.waitForFunction(() => window.__muonhunt?.store, null, { timeout: 30000 });
    await b.page.evaluate(() => window.__muonhunt.ready);
    await idle(b.page);
    const open = await b.page.evaluate(() => {
      const st = window.__muonhunt.store;
      return {
        screen: st.screen.value, id: st.level.value?.id ?? '', title: st.level.value?.title, par: st.level.value?.parDetectorDays,
        revealed: st.revealed.value, hash: location.hash, text: document.body.innerText,
        toggles: [...document.querySelectorAll('[role="switch"], input[type="checkbox"]')].map((n) => (n.getAttribute('aria-label') ?? n.parentElement?.textContent ?? '').trim()),
      };
    });
    check(open.screen === 'level' && open.id.startsWith('challenge-') && open.title === 'Smoke test puzzle' && open.par === 0, `challenge: the link opens a level named "${open.title}" with no par`);
    check(open.hash === link.slice(link.indexOf('#')) && open.revealed === null, 'challenge: the address stays the link, and nothing is revealed');
    check(/Someone hid a room and a dense block/.test(open.text) && !open.toggles.some((t) => /hidden|reveal/i.test(t)), `challenge: the friend reads what was hidden and has no reveal switch (${open.toggles.length} switches)`);
    await b.page.screenshot({ path: 'shots/smoke-challenge.png' });

    // a telescope, a little counting, and a wrong claim
    const pad = await b.page.evaluate(() => window.__muonhunt.store.site.value.pads[0].id);
    await b.page.evaluate((id) => window.__muonhunt.store.actions.addDetector(id), pad);
    await idle(b.page);
    await b.page.evaluate(() => window.__muonhunt.store.actions.expose(7));
    await settled(b.page);
    await press(b.page, 'Mark a find');
    await b.page.waitForFunction(() => !!window.__muonhunt.store.claim.value, null, { timeout: 4000 });
    await b.page.evaluate(() => window.__muonhunt.store.actions.updateClaim({ center: [-9, 5, 9], radiusM: 2 }));
    await idle(b.page);
    await b.page.getByRole('button', { name: /Dig here/ }).click();
    await b.page.waitForFunction(() => window.__muonhunt.store.result.value !== null, null, { timeout: 15000 });
    const miss = await b.page.evaluate(() => ({ r: window.__muonhunt.store.result.value, save: localStorage.getItem('muon-hunt:v1') }));
    check(miss.r.correct === false && miss.r.stars === 0 && miss.r.distanceM > 5, `challenge: a marker far from it is judged a miss (${miss.r.distanceM?.toFixed(1)} m)`);
    await b.page.waitForTimeout(2600);
    const missCard = await b.page.evaluate(() => document.querySelector('.result h2')?.textContent ?? '');
    check(missCard === 'Missed', `challenge: the card says "${missCard}"`);

    // try again (same sky), then the middle of the room
    await press(b.page, 'Try again');
    await idle(b.page);
    const fresh = await state(b.page);
    check(fresh.result === null && fresh.placed === 0 && fresh.day === 0 && fresh.screen === 'level', 'challenge: Try again starts over on the same level with nothing placed');
    await b.page.evaluate((id) => window.__muonhunt.store.actions.addDetector(id), pad);
    await idle(b.page);
    await b.page.evaluate(() => window.__muonhunt.store.actions.expose(7));
    await settled(b.page);
    await press(b.page, 'Mark a find');
    await b.page.waitForFunction(() => !!window.__muonhunt.store.claim.value, null, { timeout: 4000 });
    await b.page.evaluate((c) => window.__muonhunt.store.actions.updateClaim({ center: c, radiusM: 2 }), middle);
    await idle(b.page);
    await b.page.getByRole('button', { name: /Dig here/ }).click();
    await b.page.waitForFunction(() => window.__muonhunt.store.result.value !== null, null, { timeout: 15000 });
    await b.page.waitForTimeout(2600);
    const hit = await b.page.evaluate(() => ({
      r: window.__muonhunt.store.result.value, card: document.querySelector('.result')?.textContent ?? '', heading: document.querySelector('.result h2')?.textContent ?? '',
      stars: document.querySelectorAll('.result .stars').length, save: localStorage.getItem('muon-hunt:v1'), progress: window.__muonhunt.store.progress.value.stars,
      buttons: [...document.querySelectorAll('.result button')].map((n) => n.textContent.trim()),
    }));
    check(hit.r.correct === true && hit.heading === 'Challenge solved' && /Marker to middle/.test(hit.card) && /Detector-days/.test(hit.card), `challenge: the middle of it is "${hit.heading}" with its distance and detector-days (${hit.r.detectorDays})`);
    check(hit.stars === 0 && hit.buttons.some((t) => /Make your own/.test(t)) && hit.buttons.some((t) => /Try again/.test(t)), `challenge: no stars on the card, and it offers ${hit.buttons.join(' / ')}`);
    check(Object.keys(hit.progress).length === 0 && (hit.save === null || Object.keys(JSON.parse(hit.save).stars ?? {}).length === 0), 'challenge: nothing was saved: no stars, no progress');
    await b.page.screenshot({ path: 'shots/smoke-challenge-result.png' });

    // Back goes to the title; Make your own goes to the lab on the same site
    await press(b.page, 'Make your own');
    await b.page.waitForFunction(() => window.__muonhunt.store.screen.value === 'lab', null, { timeout: 5000 });
    const lab = await b.page.evaluate(() => ({ site: window.__muonhunt.store.site.value.id, secrets: window.__muonhunt.store.lab.value.secrets.length, hash: location.hash }));
    check(lab.site === 'block' && lab.secrets === 0 && /^#lab\/block$/.test(lab.hash), `challenge: "Make your own" opens an empty lab on the same site (${lab.hash})`);
    await b.page.goBack();
    await b.page.waitForFunction(() => window.__muonhunt.store.screen.value === 'title', null, { timeout: 5000 }).catch(() => {});
    const back = await b.page.evaluate(() => ({ screen: window.__muonhunt.store.screen.value, hash: location.hash }));
    check(back.screen === 'title' && back.hash === '', `challenge: Back from there is the title (${back.screen}, hash "${back.hash}")`);
    noProblems('challenge (friend)', b.problems);
  } finally {
    await b.context.close();
  }

  // links that were tampered with: the title, the line of words, a clean address, and no blank page
  const tampered = [
    ['a changed character', link.slice(0, link.indexOf('#challenge=') + 13) + 'K' + link.slice(link.indexOf('#challenge=') + 14)],
    ['a cut-off link', link.slice(0, link.length - 40)],
    ['another version', `${link.slice(0, link.indexOf('#challenge='))}#challenge=${Buffer.from(JSON.stringify({ ...payload, v: 2 })).toString('base64url')}`],
    ['no bodies', `${link.slice(0, link.indexOf('#challenge='))}#challenge=${Buffer.from(JSON.stringify({ ...payload, k: [] })).toString('base64url')}`],
    ['a huge number', `${link.slice(0, link.indexOf('#challenge='))}#challenge=${Buffer.from('{"v":1,"s":"block","k":[[1,0,1e999,9,0,2,2,2]]}').toString('base64url')}`],
    ['far too long', `${link.slice(0, link.indexOf('#challenge='))}#challenge=${'A'.repeat(6000)}`],
  ];
  for (const [what, bad] of tampered) {
    const c = await openApp(browser, base, { viewport: { width: 1280, height: 800 } });
    try {
      await c.page.goto(bad, { waitUntil: 'load' });
      await c.page.waitForFunction(() => window.__muonhunt?.store, null, { timeout: 30000 });
      await c.page.evaluate(() => window.__muonhunt.ready);
      await idle(c.page);
      await c.page.waitForTimeout(400);
      const got = await c.page.evaluate(() => ({
        screen: window.__muonhunt.store.screen.value,
        hash: location.hash,
        toast: [...document.querySelectorAll('.toast, .app-toast')].map((n) => n.textContent.trim()).join(' | '),
        blank: document.body.innerText.trim().length < 20,
      }));
      check(got.screen === 'title' && got.hash === '' && /That link could not be opened/.test(got.toast) && !got.blank, `challenge: ${what} lands on the title with "${got.toast.slice(0, 40)}" and a clean address`);
      noProblems(`challenge (${what})`, c.problems);
    } finally {
      await c.context.close();
    }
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
    // leaving with Escape puts the visitor back where the tour found them (the title); its last button
    // opens level 1. Either way the level the tour ran on is left as new.
    const fresh = async (label, screen) => {
      const f = await levelIsFresh(page);
      const where = screen === 'level' ? f.screen === 'level' && f.level === f.first : f.screen === 'title' && f.level === null;
      const clean = where && f.placements === 0 && f.muons === 0 && f.day === 0 && !f.running
        && !f.claim && !f.result && !f.revealed && !f.recon && f.hints === 0 && (screen === 'title' || f.mode === 'sigma') && !f.showRecon;
      check(clean, `tour: ${label} leaves ${screen === 'level' ? 'a fresh level 1' : 'the title, with nothing left over'} (screen ${f.screen}, ${f.level}, ${f.placements} telescopes, ${f.muons} muons, claim ${f.claim}, result ${f.result}, stone open ${f.revealed})`);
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
    check((await page.evaluate(() => sessionStorage.getItem('muon-hunt:run'))) === null, 'tour: its own telescopes and counts are not kept in the resume slot, so a Forward or a reload cannot bring them back');
    await page.keyboard.press('Escape');
    check(await tourGone(page), 'tour: Escape closes it');
    await idle(page);
    await page.waitForTimeout(400);
    await fresh('Escape at a middle stop', 'title');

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
    await fresh('finishing it', 'level');
    noProblems('tour', problems);
  } finally {
    await context.close();
  }
}

/** where the page is: its address, the history, and what the store shows */
const whereIs = (page) =>
  page.evaluate(() => {
    const s = window.__muonhunt.store;
    return { len: history.length, hash: location.hash, screen: s.screen.value, level: s.level.value?.id ?? null, site: s.site.value?.id ?? null };
  });
const screenIs = (page, screen) =>
  page.waitForFunction((want) => window.__muonhunt.store.screen.value === want, screen, { timeout: 6000 }).then(() => true, () => false);

async function routes(base, browser) {
  const { context, page, problems } = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
  try {
    await boot(page, base);
    const start = await whereIs(page);
    check(start.screen === 'title' && start.hash === '', 'routes: the title has no hash');
    const level1 = await page.evaluate(() => window.__muonhunt.store.levels[0]);

    // forward through the screens by clicking: each one is a history entry with its own hash
    await press(page, 'Campaign');
    await screenIs(page, 'campaign');
    const campaign = await whereIs(page);
    await page.getByRole('button', { name: new RegExp(level1.title) }).first().click();
    await screenIs(page, 'level');
    await idle(page);
    const level = await whereIs(page);
    check(campaign.hash === '#campaign' && level.hash === `#level=${level1.id}` && level.len === start.len + 2, `routes: the campaign is #campaign and level 1 is #level=${level1.id}, one history entry each (${start.len} to ${level.len})`);

    // the way a level is left by the visitor's own button, and by the browser's Back
    await page.getByRole('button', { name: /Expeditions/ }).first().click();
    await screenIs(page, 'campaign');
    const up = await whereIs(page);
    check(up.hash === '#campaign' && up.len === level.len, `routes: the Expeditions button goes up a step without adding an entry (${level.len} to ${up.len})`);
    await page.goBack();
    await screenIs(page, 'title');
    const home = await whereIs(page);
    check(home.hash === '' && home.screen === 'title', 'routes: Back from the campaign is the title, with no hash');
    await page.goForward();
    await screenIs(page, 'campaign');
    await page.goForward();
    await screenIs(page, 'level');
    await idle(page);
    const again = await page.evaluate(() => ({ placed: window.__muonhunt.store.placements.value.length, level: window.__muonhunt.store.level.value?.id }));
    check(again.level === level1.id && again.placed === 0, 'routes: Forward twice opens level 1 again, fresh');

    // Back from a level is the campaign, then the title
    await page.goBack();
    const fromLevel = (await screenIs(page, 'campaign')) ? await whereIs(page) : null;
    check(fromLevel?.hash === '#campaign', 'routes: Back from a level goes to the campaign');
    await page.goBack();
    check(await screenIs(page, 'title'), 'routes: and Back from there goes to the title');

    // a level opened from the title by the daily button still sits above the campaign
    await page.getByRole('button', { name: /Daily hunt/ }).first().click();
    await screenIs(page, 'level');
    const daily = await whereIs(page);
    await page.goBack();
    const dailyBack = (await screenIs(page, 'campaign')) ? await whereIs(page) : null;
    check(daily.hash === '#daily' && dailyBack?.hash === '#campaign', `routes: the daily hunt is #daily and Back from it is the campaign (${daily.hash}, then ${dailyBack?.hash})`);
    noProblems('routes', problems);
  } finally {
    await context.close();
  }
}

async function deepLinks(base, browser) {
  const { context, page, problems } = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
  try {
    const level1 = await (async () => {
      await boot(page, base);
      return page.evaluate(() => window.__muonhunt.store.levels[0].id);
    })();
    // a page opened at a level's address, as after a reload or from a bookmark
    await page.goto(`${base}#level=${level1}`, { waitUntil: 'load' });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__muonhunt?.store, null, { timeout: 30000 });
    await page.evaluate(() => window.__muonhunt.ready);
    const there = await whereIs(page);
    check(there.screen === 'level' && there.level === level1, `routes: a reload at #level=${level1} stays on that level`);
    await page.goBack();
    const up = (await screenIs(page, 'campaign')) ? await whereIs(page) : null;
    await page.goBack();
    const top = (await screenIs(page, 'title')) ? await whereIs(page) : null;
    check(up?.hash === '#campaign' && top?.hash === '', 'routes: and from there Back goes to the campaign and then the title');
    noProblems('deep links', problems);
  } finally {
    await context.close();
  }
}

async function labAddresses(base, browser) {
  const a = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
  try {
    await boot(a.page, base);
    // a lab from the title: its own address, cleared on leaving
    await press(a.page, 'Lab');
    const blockName = await a.page.evaluate(() => window.__muonhunt.store.sites.block.name);
    await a.page.getByRole('button', { name: blockName }).first().click();
    await screenIs(a.page, 'lab');
    const inLab = await whereIs(a.page);
    await a.page.getByRole('button', { name: /^\s*Title/ }).first().click();
    await screenIs(a.page, 'title');
    const out = await whereIs(a.page);
    check(inLab.hash === '#lab/block' && out.hash === '', `routes: the lab is #lab/block and leaving it clears the hash (${inLab.hash} then "${out.hash}")`);
    await a.page.reload({ waitUntil: 'load' });
    await a.page.waitForFunction(() => window.__muonhunt?.store, null, { timeout: 30000 });
    await a.page.evaluate(() => window.__muonhunt.ready);
    check((await whereIs(a.page)).screen === 'title', 'routes: a reload after leaving the lab is the title, not the lab');

    // a share link: the lab opens with its hash, leaving clears it, Back never strands the lab
    const link = await a.page.evaluate(async () => {
      const st = window.__muonhunt.store;
      st.actions.openLab('block');
      await st.idle();
      st.actions.labSet({ secrets: [{ id: 'r', material: 'air', label: 'room', shape: { kind: 'box', center: [4, 18, -3], size: [3, 2.5, 3] } }], revealed: false });
      st.actions.addDetector(st.site.value.pads[0].id);
      await st.idle();
      return st.actions.shareLink();
    });
    const b = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
    try {
      await b.page.goto(link, { waitUntil: 'load' });
      await b.page.waitForFunction(() => window.__muonhunt?.store, null, { timeout: 30000 });
      await b.page.evaluate(() => window.__muonhunt.ready);
      await idle(b.page);
      const opened = await whereIs(b.page);
      check(opened.screen === 'lab' && opened.hash.startsWith('#lab='), 'routes: a share link opens its lab and keeps its address');
      await b.page.goBack();
      const back = (await screenIs(b.page, 'title')) ? await whereIs(b.page) : null;
      check(back?.hash === '' && back.screen === 'title', `routes: Back from a shared lab is the title with the hash cleared ("${back?.hash}")`);
      await b.page.goForward();
      await screenIs(b.page, 'lab');
      await b.page.getByRole('button', { name: /^\s*Title/ }).first().click();
      await screenIs(b.page, 'title');
      await b.page.reload({ waitUntil: 'load' });
      await b.page.waitForFunction(() => window.__muonhunt?.store, null, { timeout: 30000 });
      await b.page.evaluate(() => window.__muonhunt.ready);
      const reloaded = await whereIs(b.page);
      check(reloaded.screen === 'title' && reloaded.hash === '', 'routes: a shared lab left by its Title button does not come back on reload');
      noProblems('lab addresses', [...a.problems, ...b.problems]);

      // links that will not open: the title, a line of words, a clean address
      for (const [what, hash] of [['a made-up link', '#lab=garbage'], ['a truncated link', link.slice(link.indexOf('#'), -14)], ['a bare #lab=', '#lab='], ['a bare #challenge=', '#challenge=']]) {
        const c = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
        try {
          await c.page.goto(`${base}${hash}`, { waitUntil: 'load' });
          await c.page.waitForFunction(() => window.__muonhunt?.store, null, { timeout: 30000 });
          await c.page.evaluate(() => window.__muonhunt.ready);
          await c.page.waitForTimeout(400);
          const bad = await c.page.evaluate(() => ({
            screen: window.__muonhunt.store.screen.value,
            hash: location.hash,
            toast: [...document.querySelectorAll('.toast, .app-toast')].map((n) => n.textContent.trim()).join(' | '),
          }));
          check(bad.screen === 'title' && bad.hash === '' && /That link could not be opened/.test(bad.toast), `routes: ${what} lands on the title with "${bad.toast.slice(0, 40)}" and a clean address`);
          noProblems(`bad link (${what})`, c.problems);
        } finally {
          await c.context.close();
        }
      }
    } finally {
      await b.context.close();
    }
  } finally {
    await a.context.close();
  }
}

async function dailyDate(base, browser) {
  // 20:44 on 5 December in Los Angeles is already 6 December in UTC
  const { context, page, problems } = await openApp(browser, base, {
    viewport: { width: 1600, height: 900 }, timezoneId: 'America/Los_Angeles', fixedTime: new Date('2026-12-06T04:44:00Z'),
  });
  try {
    await boot(page, base);
    const today = await page.evaluate(() => window.__muonhunt.store.today());
    check(today === '2026-12-05', `daily: the date is the visitor's own, 2026-12-05, not the UTC date 2026-12-06 (${today})`);
    await page.getByRole('button', { name: /Daily hunt/ }).first().click();
    await screenIs(page, 'level');
    await page.waitForTimeout(500);
    const hunt = await page.evaluate(() => ({ id: window.__muonhunt.store.level.value.id, h1: document.querySelector('.level-head h1, .phone-title h1')?.textContent ?? '', eyebrow: document.querySelector('.level-head .eyebrow')?.textContent ?? '', text: document.body.innerText }));
    check(hunt.id === 'daily-2026-12-05' && /5 Dec/.test(hunt.h1) && !/2026-12-0[56]/.test(hunt.text), `daily: the hunt is daily-2026-12-05 and says "${hunt.eyebrow} / ${hunt.h1}", with no ISO date on screen`);
    noProblems('daily', problems);
  } finally {
    await context.close();
  }
}

async function cameraAndFocus(base, browser) {
  const { context, page, problems } = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
  try {
    await boot(page, base);
    await page.evaluate(async () => {
      const st = window.__muonhunt.store;
      st.actions.startLevel(st.levels[0].id);
      await st.idle();
      st.actions.addDetector(st.level.value.pads[0]);
      await st.idle();
      st.actions.expose(1);
      await new Promise((resolve) => { const t = setInterval(() => { if (!st.running.value) { clearInterval(t); resolve(); } }, 50); });
      await st.idle();
    });
    // a point well off the middle of the view (the telescope stands nearly on the camera's axis, so
    // zooming and turning would hardly move it): ten metres east and up from the orbit target
    const pad = await page.evaluate(() => {
      const t = window.__muonhunt.store.site.value.view.target;
      return [t[0] + 10, t[1] + 10, t[2]];
    });
    const home = await steady(page, pad);
    // turn and zoom the camera by hand, then start the level over
    const box = await page.locator('#stage').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, -1200);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2 + 40, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(900);
    const moved = await project(page, pad);
    const away = Math.hypot(moved.x - home.x, moved.y - home.y);
    check(away > 60, `camera: zooming and turning by hand moves the view (${away.toFixed(0)} px)`);
    await page.evaluate(() => window.__muonhunt.store.actions.retry());
    const back = await steady(page, pad, 10000);
    const off = Math.hypot(back.x - home.x, back.y - home.y);
    check(off < 4, `camera: Try again returns the camera to the site's opening view (${off.toFixed(1)} px from where it began)`);

    // the 3D view is a Tab stop in play mode, and not while a dialog covers it
    const stop = () => page.evaluate(() => document.getElementById('stage').tabIndex);
    const open = await stop();
    await page.getByRole('button', { name: 'How it works' }).first().click();
    await page.waitForTimeout(400);
    const covered = await stop();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    const closed = await stop();
    check(open === 0 && covered === -1 && closed === 0, `focus: the 3D view is a Tab stop in play (${open}), not while How it works is open (${covered}), and again after (${closed})`);
    noProblems('camera and focus', problems);
  } finally {
    await context.close();
  }
}

async function sceneFails(base, browser) {
  // WebGL 2 is there for a probe canvas but not for the stage: the scene itself cannot start
  const { context, page, problems } = await openApp(browser, base, {
    viewport: { width: 1280, height: 800 },
    init: () => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        return this.id === 'stage' && /webgl/.test(String(type)) ? null : original.call(this, type, ...rest);
      };
    },
  });
  try {
    await page.goto(base, { waitUntil: 'load' });
    await page.waitForSelector('#nogl', { timeout: 10000 });
    const info = await page.evaluate(() => ({
      text: document.querySelector('#nogl')?.textContent ?? '',
      menu: !!document.querySelector('.menu, .title-screen'),
      links: [...document.querySelectorAll('#nogl a')].map((a) => a.href),
      detail: (() => { const d = document.querySelector('#nogl details'); return d ? { open: d.open, text: d.textContent } : null; })(),
      failed: window.__muonhunt?.failed ?? null,
      splash: !!document.getElementById('boot'),
    }));
    check(/3D view needs WebGL 2/.test(info.text) && /hardware acceleration/.test(info.text), 'scene fails: the page says in plain words what the scene said, and what to do');
    check(!info.menu && !info.splash && info.links.length === 2, 'scene fails: no menu over a black window, and the loading screen is gone');
    check(info.detail !== null && info.detail.open === false && info.detail.text.length > 20, 'scene fails: the technical detail is there, collapsed');
    check(!!info.failed, `scene fails: the hook says why (${String(info.failed).slice(0, 60)})`);
    // the browser's own note about the context it was refused is expected; nothing else is
    const stray = problems.filter((p) => !/WebGL|webgl|context/i.test(p));
    check(stray.length === 0, `scene fails: no other error${stray.length ? ` (${stray.slice(0, 2).join(' | ')})` : ''}`);
  } finally {
    await context.close();
  }
}

async function siteChanges(base, browser) {
  const { context, page, problems } = await openApp(browser, base, { viewport: { width: 1600, height: 900 } });
  try {
    await boot(page, base);
    // the scene prepares the other sites in the background once the first picture is up
    await page.waitForTimeout(3000);
    const times = await page.evaluate(async () => {
      const st = window.__muonhunt.store;
      const out = [];
      for (const id of ['block', 'pyramid', 'cone', 'mine', 'vault']) {
        const level = st.levels.find((l) => l.siteId === id);
        const t0 = performance.now();
        if (level) st.actions.startLevel(level.id);
        out.push({ site: id, level: level?.id ?? null, ms: performance.now() - t0 });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
      return out;
    });
    const slow = times.filter((t) => t.level && t.ms > LIMITS.siteEntryMs);
    note(`entering a level, main thread, ms: ${times.map((t) => `${t.site} ${t.ms.toFixed(0)}`).join(', ')}`);
    check(times.every((t) => t.level) && slow.length === 0, `sites: entering each of the five sites holds the page under ${LIMITS.siteEntryMs} ms${slow.length ? ` (slow: ${slow.map((t) => `${t.site} ${t.ms.toFixed(0)}`).join(', ')})` : ''}`);
    noProblems('sites', problems);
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
      // every sound source that is started, so "nothing sounds before a gesture" can be read off
      window.__starts = 0;
      const start = AudioScheduledSourceNode.prototype.start;
      AudioScheduledSourceNode.prototype.start = function (...args) {
        window.__starts++;
        return start.apply(this, args);
      };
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
    // a context is made a moment AFTER the first gesture, never before it (a real Chrome logs an autoplay
    // warning for one made earlier), and nothing may be started in it before then
    const before = await states();
    const early = await page.evaluate(() => window.__starts);
    check(before.length === 0 && early === 0, `sound: before the first gesture there is no audio context and nothing has been started (${before.join(', ') || 'no context yet'}, ${early} sources)`);
    await page.getByRole('button', { name: 'Campaign' }).first().click();
    const running = await page.waitForFunction(() => window.__contexts.length === 1 && window.__contexts[0].state === 'running', null, { timeout: 4000 }).then(() => true, () => false);
    check(running, `sound: the first click starts one audio context and it runs (${(await states()).join(', ')})`);
    await page.getByRole('button', { name: 'Sound', exact: true }).first().click();
    const quiet = await page.waitForFunction(() => window.__contexts[0].state === 'suspended', null, { timeout: 4000 }).then(() => true, () => false);
    const saved = await page.evaluate(() => window.__muonhunt.store.view.value.muted);
    check(quiet && saved, 'sound: one click on the sound button mutes it (the context is suspended)');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__muonhunt, null, { timeout: 30000 });
    await page.evaluate(() => window.__muonhunt.ready);
    const kept = await page.evaluate(() => ({ muted: window.__muonhunt.store.view.value.muted, pressed: document.querySelector('.icon-btn[aria-label="Sound"]')?.getAttribute('aria-pressed') ?? null }));
    check(kept.muted && kept.pressed === 'false', `sound: the mute is remembered after a reload (the Sound button reads pressed=${kept.pressed})`);
    // the reload keeps the screen (the campaign): the next click is the way back to the title
    await page.getByRole('button', { name: /^\s*Title/ }).first().click();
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

/** Independent review 5 (the resume feature, the history and the keyboard), in the real browser: a long run's
 *  record kept, a checkpoint of one too long to rebuild, an engine replaced under a run, a shared lab's edits
 *  and counts, Clear the counts as the page goes, the history when a level is opened over a half-finished
 *  Back, and where focus lands when the control that had it is taken away. */
async function review5(base, browser) {
  const view = { width: 1600, height: 900 };
  const snap = (page) =>
    page.evaluate(() => {
      const s = window.__muonhunt.store;
      const e = s.exposure.value;
      return {
        screen: s.screen.value, level: s.level.value?.id ?? null, placed: s.placements.value.length, day: e?.day ?? 0, muons: e?.muons ?? 0,
        detectorDays: e?.detectorDays ?? 0, toast: s.toast.value?.text ?? null, hash: location.hash,
        weather: s.screen.value === 'lab' ? s.lab.value.weather : null, rooms: s.screen.value === 'lab' ? s.lab.value.secrets.length : null,
        counts: (e?.images ?? []).map((i) => Array.from(i.counts)),
      };
    });
  const record = (page) => page.evaluate(() => JSON.parse(sessionStorage.getItem('muon-hunt:run') ?? 'null'));
  const reload = async (page) => {
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__muonhunt, null, { timeout: 60000 });
    await page.evaluate(() => window.__muonhunt.ready);
    await idle(page);
  };

  // 1. records written by hand, put in the tab before the app starts (the old page's pagehide would write over one set inside it)
  {
    const one = await openApp(browser, base, { viewport: view });
    let crafted;
    try {
      await boot(one.page, `${base}#level=how-far-up`);
      crafted = await one.page.evaluate(async () => {
        const st = window.__muonhunt.store;
        st.actions.addDetector('queen');
        st.actions.addDetector('gallery');
        await st.idle();
        return { v: 1, key: 'level:how-far-up', placements: st.placements.value.map((p) => ({ ...p, since: 0 })), days: 1500, barometer: true, hints: 0, spent: 3000, claim: null };
      });
    } finally {
      await one.context.close();
    }
    const withRecord = async (rec) => {
      const t = await openApp(browser, base, { viewport: view, init: `if (!sessionStorage.getItem('muon-hunt:run')) sessionStorage.setItem('muon-hunt:run', ${JSON.stringify(JSON.stringify(rec))});` });
      try {
        const t0 = Date.now();
        await boot(t.page, `${base}#level=how-far-up`);
        await idle(t.page);
        return { ...(await snap(t.page)), ms: Date.now() - t0, problems: t.problems };
      } finally {
        await t.context.close();
      }
    };
    const long = await withRecord(crafted);
    check(long.day === 1500 && long.detectorDays === 3000 && long.ms < 10000, `review 5: a record of 1500 days (past the old limit of 400) is rebuilt: day ${long.day}, ${long.detectorDays} detector-days, in ${long.ms} ms with the page`);
    const cut = await withRecord({ ...crafted, days: 0, lapsed: 2500, spent: 5000 });
    check(cut.day === 0 && cut.detectorDays === 5000 && cut.placed === 2 && /too many to rebuild/.test(cut.toast ?? '') && /5,000 detector-days/.test(cut.toast ?? ''),
      `review 5: a checkpoint of a run too long to rebuild keeps the telescopes and every detector-day, and says so (day ${cut.day}, ${cut.detectorDays} detector-days, ${cut.placed} telescopes)`);
    noProblems('review 5 long runs', [...long.problems, ...cut.problems]);
  }

  // 2. a worker that dies under a run: the replacement's counts are what a reload rebuilds
  {
    const init = () => {
      const W = window.Worker;
      window.__workers = [];
      window.Worker = class extends W {
        constructor(...args) {
          super(...args);
          window.__workers.push(this);
        }
      };
    };
    const { context, page, problems } = await openApp(browser, base, { viewport: view, init });
    try {
      await boot(page, `${base}#level=how-far-up`);
      await page.evaluate(async () => {
        const st = window.__muonhunt.store;
        st.actions.addDetector('queen');
        await st.idle();
        st.actions.expose(3);
      });
      await settled(page);
      await page.evaluate(async () => {
        const st = window.__muonhunt.store;
        st.actions.addDetector('gallery'); // begins on day 3
        await st.idle();
        window.__workers.at(-1).dispatchEvent(new ErrorEvent('error', { message: 'smoke: the worker dies' }));
        st.actions.expose(3);
      });
      await settled(page);
      const live = await snap(page);
      const engine = await page.evaluate(() => ({ kind: window.__muonhunt.engine.kind, generation: window.__muonhunt.engine.generation }));
      await page.waitForTimeout(700);
      const rec = await record(page);
      await reload(page);
      const back = await snap(page);
      check(engine.kind === 'local' && engine.generation === 1 && live.day === 3 && live.detectorDays === 9, `review 5: the worker was replaced under a run (engine ${engine.kind}, generation ${engine.generation}); day ${live.day}, ${live.detectorDays} detector-days (the 3 before, and 3 days of 2 telescopes)`);
      check(rec?.placements.every((p) => p.since === 0) && back.muons === live.muons && JSON.stringify(back.counts) === JSON.stringify(live.counts) && back.detectorDays === 9, `review 5: after a reload every count is the same to the muon (${back.muons}), both telescopes from day 0`);
      noProblems('review 5 replaced engine', problems.filter((p) => !/smoke: the worker dies|worker/i.test(p)));
    } finally {
      await context.close();
    }
  }

  // 3. a shared lab, edited, counted, reloaded; and the lab of the page typed over it
  {
    const maker = await openApp(browser, base, { viewport: view });
    let link = '';
    try {
      await boot(maker.page, base);
      link = await maker.page.evaluate(async () => {
        const st = window.__muonhunt.store;
        st.actions.openLab('block');
        await st.idle();
        st.actions.labSurprise();
        await st.idle();
        return st.actions.shareLink();
      });
    } finally {
      await maker.context.close();
    }
    const { context, page, problems } = await openApp(browser, base, { viewport: view });
    try {
      await boot(page, link);
      await page.evaluate(async () => {
        const st = window.__muonhunt.store;
        st.actions.labSet({ weather: true });
        await st.idle();
        st.actions.labSet({ secrets: [], revealed: true });
        await st.idle();
        st.actions.addDetector(st.site.value.pads[0].id);
        await st.idle();
        st.actions.expose(2);
      });
      await settled(page);
      await page.waitForTimeout(700);
      const edited = await snap(page);
      await reload(page);
      const back = await snap(page);
      check(back.hash === edited.hash && back.weather === true && back.rooms === 0 && back.day === 2 && back.placed === 1 && back.detectorDays === edited.detectorDays,
        `review 5: a shared lab that was edited comes back as it was after a reload, though its address holds the original (weather ${back.weather}, ${back.rooms} rooms, day ${back.day}, ${back.placed} telescope)`);
      await page.evaluate(() => { location.hash = '#lab/block'; });
      await page.waitForFunction(() => window.__muonhunt.store.screen.value === 'lab' && location.hash === '#lab/block', null, { timeout: 5000 });
      await idle(page);
      await page.waitForTimeout(400);
      const plain = await snap(page);
      check(plain.hash === '#lab/block' && plain.rooms === 0 && plain.placed === 0, `review 5: #lab/block over a shared lab is the page's own lab, and the address stays "${plain.hash}"`);
      noProblems('review 5 shared lab', problems);
    } finally {
      await context.close();
    }
  }

  // 4. Clear the counts, and the page goes in the same moment
  {
    const { context, page } = await openApp(browser, base, { viewport: view });
    try {
      await boot(page, `${base}#level=how-far-up`);
      await page.evaluate(async () => {
        const st = window.__muonhunt.store;
        st.actions.addDetector('queen');
        st.actions.addDetector('gallery');
        await st.idle();
        st.actions.expose(4);
      });
      await settled(page);
      await page.waitForTimeout(700);
      const rec = await page.evaluate(() => {
        window.__muonhunt.store.actions.resetCounts();
        window.dispatchEvent(new Event('pagehide'));
        return JSON.parse(sessionStorage.getItem('muon-hunt:run'));
      });
      await idle(page);
      await reload(page);
      const back = await snap(page);
      check(rec.days === 0 && rec.spent === 8 && back.day === 0 && back.detectorDays === 8 && back.placed === 2, `review 5: Clear the counts then the page goes: the counts stay cleared, the 8 detector-days stay spent (record days ${rec.days}, spent ${rec.spent})`);
    } finally {
      await context.close();
    }
  }

  // 5. the history: a level opened over a Back the browser has not finished; Next expedition from a typed level
  {
    const { context, page, problems } = await openApp(browser, base, { viewport: view });
    try {
      await boot(page, base);
      const ids = await page.evaluate(() => window.__muonhunt.store.levels.slice(0, 2).map((l) => l.id));
      const before = await page.evaluate(async (levels) => {
        const a = window.__muonhunt.store.actions;
        a.openCampaign();
        a.startLevel(levels[0]);
        await window.__muonhunt.store.idle();
        return history.length;
      }, ids);
      await page.evaluate((levels) => {
        const a = window.__muonhunt.store.actions;
        a.openCampaign();
        a.startLevel(levels[1]);
      }, ids);
      await page.waitForTimeout(600);
      const after = await page.evaluate(() => ({ len: history.length, hash: location.hash, level: window.__muonhunt.store.level.value?.id }));
      await page.goBack();
      await page.waitForTimeout(300);
      const up = await whereIs(page);
      await page.goBack();
      await page.waitForTimeout(300);
      const top = await whereIs(page);
      check(after.level === ids[1] && after.hash === `#level=${ids[1]}` && after.len === before && up.screen === 'campaign' && top.screen === 'title',
        `review 5: Expeditions and at once another level: the new level stays (${after.hash}), history ${before} -> ${after.len}, Back is the campaign and then the title`);
      await page.evaluate(async () => {
        window.__muonhunt.store.actions.openLab('block');
        await window.__muonhunt.store.idle();
      });
      await page.waitForTimeout(300);
      await page.evaluate((id) => { location.hash = `#level=${id}`; }, ids[0]);
      await page.waitForFunction((id) => window.__muonhunt.store.level.value?.id === id, ids[0], { timeout: 5000 });
      await idle(page);
      const len = await page.evaluate(() => history.length);
      await page.evaluate(() => window.__muonhunt.store.actions.nextLevel());
      await page.waitForTimeout(500);
      const next = await page.evaluate(() => ({ len: history.length, level: window.__muonhunt.store.level.value?.id, trail: history.state?.trail }));
      await page.goBack();
      await page.waitForTimeout(300);
      await page.goBack();
      await page.waitForTimeout(300);
      const lab = await whereIs(page);
      check(next.level === ids[1] && next.len === len && JSON.stringify(next.trail) === JSON.stringify(['', '#lab/block', '#campaign', `#level=${ids[1]}`]) && lab.screen === 'lab',
        `review 5: Next expedition from a level typed in over the lab takes its place (history ${len} -> ${next.len}), and Back twice is the lab (${lab.screen})`);
      noProblems('review 5 history', problems);
    } finally {
      await context.close();
    }
  }

  // 6. focus where the control that had it is taken away, the radiograph heading, the live region
  {
    const { context, page, problems } = await openApp(browser, base, { viewport: view });
    try {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await boot(page, `${base}#level=test-block`);
      const active = () => page.evaluate(() => {
        const el = document.activeElement;
        return { tag: el?.tagName ?? null, text: (el?.textContent ?? '').trim().slice(0, 30), id: el?.id ?? '', label: el?.getAttribute?.('aria-label') ?? '' };
      });
      await page.getByRole('button', { name: 'Jump to the radiograph' }).focus();
      await page.keyboard.press('Enter');
      let a = await active();
      check(a.tag === 'H2' && a.id === 'radiograph-heading', `review 5: "Jump to the radiograph" with no telescope placed lands on the radiograph's heading (${a.tag}#${a.id}), not the switch below it`);
      await page.evaluate(async () => {
        const st = window.__muonhunt.store;
        st.actions.addDetector(st.level.value.pads[0]);
        await st.idle();
        st.actions.expose(2);
      });
      await settled(page);
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: /Clear the counts/ }).click();
      await page.waitForTimeout(400);
      a = await active();
      check(a.tag === 'BUTTON' && a.text === '1 day', `review 5: Clear the counts leaves focus on the "${a.text}" button`);
      const changes = async () => {
        await page.evaluate(async () => {
          const st = window.__muonhunt.store;
          st.actions.removeDetector('A');
          await st.idle();
          st.actions.addDetector(st.level.value.pads[0]);
          await st.idle();
        });
        await page.waitForTimeout(300);
        return page.evaluate(() => window.__mutations);
      };
      await page.evaluate(() => {
        window.__mutations = 0;
        new MutationObserver(() => { window.__mutations++; }).observe(document.querySelector('[role=status].sr-only'), { subtree: true, childList: true, characterData: true });
      });
      const one = await changes();
      const two = await changes();
      check(one > 0 && two > one, `review 5: placing A on the same pad a second and a third time is a new announcement each time (${one}, then ${two} changes in the live region)`);
      await page.evaluate(async () => {
        const st = window.__muonhunt.store;
        st.actions.expose(2);
      });
      await settled(page);
      await page.evaluate(() => {
        const st = window.__muonhunt.store;
        const box = st.site.value.analysis;
        st.actions.submit({ kind: 'sphere', center: [box.min[0] + 1, box.min[1] + 1, box.min[2] + 1], radiusM: 1, sign: 'dense' });
      });
      await page.waitForFunction(() => window.__muonhunt.store.result.value !== null, null, { timeout: 10000 });
      await page.waitForTimeout(600);
      await page.getByRole('button', { name: 'Try again', exact: true }).first().click();
      await page.waitForTimeout(500);
      a = await active();
      check(a.tag === 'H1', `review 5: Try again on the same level leaves focus on the screen's heading (${a.tag} "${a.text}")`);
      await page.evaluate(async () => {
        const st = window.__muonhunt.store;
        st.actions.addDetector(st.level.value.pads[0]);
        await st.idle();
        st.actions.expose(2);
      });
      await settled(page);
      await page.getByRole('button', { name: 'How it works' }).first().click();
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: 'Take the guided tour' }).click();
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: 'Stay here' }).click();
      await page.waitForTimeout(400);
      a = await active();
      check(a.label === 'How it works', `review 5: "Stay here" gives focus back to the control that opened the help panel ("${a.label}")`);
      // and Escape, which asks the same thing
      await page.getByRole('button', { name: 'How it works' }).first().click();
      await page.waitForTimeout(300);
      await page.getByRole('button', { name: 'Take the guided tour' }).click();
      await page.waitForTimeout(300);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      a = await active();
      check(a.label === 'How it works', `review 5: Escape on the tour's question does the same ("${a.label}")`);
      noProblems('review 5 focus', problems);
    } finally {
      await context.close();
    }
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
  // MUONHUNT_DIST: test another build than dist/ (while dist/ is being rebuilt by someone else)
  server = await startServer(0, process.env.MUONHUNT_DIST || undefined);
  const base = server.url;
  note(`serving a copy of dist/ at ${base}`);
  browser = await launchGpu();
  await run('desktop', () => desktop(base, browser));
  await run('two views', () => twoViews(base, browser));
  await run('tour', () => tour(base, browser));
  await run('routes', () => routes(base, browser));
  await run('deep links', () => deepLinks(base, browser));
  await run('lab addresses', () => labAddresses(base, browser));
  await run('daily', () => dailyDate(base, browser));
  await run('camera and focus', () => cameraAndFocus(base, browser));
  await run('site changes', () => siteChanges(base, browser));
  await run('lab', () => lab(base, browser));
  await run('challenge', () => challenge(base, browser));
  await run('review 5', () => review5(base, browser));
  await run('sound', () => sound(base, browser));
  await run('pages', () => pages(base, browser));
  await run('no WebGL 2', () => noWebGL(base, browser));
  await run('scene fails', () => sceneFails(base, browser));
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

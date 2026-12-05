// PURPOSE: Smoke check (build-out, plan T19): the ship's clock. Opens "The innermost orbit: two
//          clocks" (a ship on a circular orbit at 2.37 M about a hole of spin 0.9), opens the
//          Ship panel, lets the scene run, and compares the rate the panel shows for the ship's
//          clock against the far clock with the textbook value. Then "The fall into a small
//          black hole": through the horizon to the end of the ride, with no bad texel.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only ship`.
//          Skipped while the page has no 'ship' or 'probe' feature.
// OUTPUT:  the panel's ratio and the expected one; whether the ship's clock moved.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//   1.1  2026-12-04  The fall through a horizon, merged from plan T19's draft.
//
// The one thing to know before changing anything: the expected rate is worked out here. For a
// circular prograde equatorial orbit of a Kerr hole, u^t = (r^1.5 + a) / (r^0.75 sqrt(r^1.5 -
// 3 r^0.5 + 2 a)) in units of M (Bardeen, Press and Teukolsky 1972, ApJ 178, 347, eq. 2.12), and
// the ship's clock runs at 1 / u^t of the far clock's rate: 0.3826 at r = 2.37, a = 0.9, the
// radius and spin the scenario's text gives. The panel shows a tenth of a percent; 0.005 is allowed.
//
// The hook has no probe for the ship, so the check reads what the visitor reads: the heads-up
// strip (`.tp-hud`) and the ship panel (`.tp`). Those class names are plan T19's (src/ui/probe);
// a change there is a change here.
import { nudgeWarp, openFromCatalog, setRunning, showPanel, sleep, until } from '../harness.mjs';

/** How long the fall may take to reach the horizon, and then the end of the ride, wall milliseconds. */
const FALL_WAIT_MS = 30_000;
const R_M = 2.37;

const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => '')).replace(/\n+/g, ' | ');

/** Bad texels and the mean 8-bit level of a small frame. */
function meanFrame(page) {
  return page.evaluate(async () => {
    const c = await window.ergosphere.capture(320, 200);
    let sum = 0;
    for (let i = 0; i < c.data.length; i += 4) sum += c.data[i] + c.data[i + 1] + c.data[i + 2];
    return { bad: c.badTexels, mean: sum / (c.data.length / 4) / 3 };
  });
}
const SPIN = 0.9;
const TOLERANCE = 0.005;

function circularRate(r, a) {
  const ut = (r ** 1.5 + a) / (r ** 0.75 * Math.sqrt(r ** 1.5 - 3 * Math.sqrt(r) + 2 * a));
  return 1 / ut;
}

/** "38.3 percent", "38%" or "0.383" as a fraction. */
function fractionOf(text) {
  const m = /(-?\d+(?:\.\d+)?)/.exec(text.replace(/,/g, ''));
  if (!m) return NaN;
  const x = Number(m[1]);
  return /%|percent/.test(text) ? x / 100 : x;
}

export const check = {
  id: 'ship',
  where: ['desktop'],
  needs: ['ship', 'probe'],
  async run(t) {
    const { page, hook } = t;
    await hook.load('ship-clock-orbit');
    await showPanel(page, 'Ship');
    await setRunning(page, true);
    const clock = page.locator('.tp-clock__value').first();
    const ratio = page.locator('.tp-ratio__value').first();
    await ratio.waitFor({ state: 'visible' });
    const c0 = (await clock.textContent())?.trim() ?? '';
    await sleep(1500);
    const c1 = (await clock.textContent())?.trim() ?? '';
    const shown = (await ratio.textContent())?.trim() ?? '';
    const got = fractionOf(shown);
    const want = circularRate(R_M, SPIN);
    t.check(c0 !== c1 && c1 !== '', `the ship's clock runs ("${c0}" then "${c1}")`);
    t.check(Math.abs(got - want) <= TOLERANCE, `the ship's clock runs at "${shown}" of the far clock's rate (Bardeen, Press and Teukolsky: ${want.toFixed(4)} at ${R_M} M, spin ${SPIN})`);
    const ship = (await hook.scene()).bodies.find((b) => b.kind === 'probe');
    t.check(Boolean(ship) && [...ship.pos, ...ship.vel].every(Number.isFinite), `the ship is in the scene with finite numbers (${ship ? ship.name : 'none'})`);

    // The fall through a horizon (from plan T19's draft): the far clock stops being comparable,
    // a countdown appears, no frame has a bad texel, and the ride ends. Time is sped up three
    // presses on the time bar so that the 30-second ride takes a few.
    const id = await openFromCatalog(page, 'The fall into a small black hole');
    await showPanel(page, 'Ship');
    t.check(id === 'ship-fall-small', `the catalog opened the small-hole fall (${id})`);
    await nudgeWarp(page, 3);
    await setRunning(page, true);
    let f = await meanFrame(page);
    t.check(f.bad === 0 && f.mean > 0.5, `the fall, outside the horizon: ${f.bad} bad texels, mean level ${f.mean.toFixed(1)}`);
    const t0 = Date.now();
    await until(() => text(page, '.tp-hud'), (h) => /No longer comparable/.test(h), FALL_WAIT_MS, 'crossing the horizon');
    await setRunning(page, false);
    t.check((await page.locator('.tp-countdown__value').count()) > 0, `inside the horizon after ${((Date.now() - t0) / 1000).toFixed(1)} s: the far clock is "No longer comparable" and a countdown of the ship's own time is shown`);
    f = await meanFrame(page);
    t.check(f.bad === 0 && f.mean > 0.5, `the fall, inside the horizon: ${f.bad} bad texels, mean level ${f.mean.toFixed(1)}`);
    await setRunning(page, true);
    await until(() => text(page, '.tp'), (s) => /The ride is over/.test(s), FALL_WAIT_MS, 'the end of the ride');
    f = await meanFrame(page);
    t.check(f.bad === 0, `the ride ends ("The ride is over") with ${f.bad} bad texels`);
  },
};

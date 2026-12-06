// PURPOSE: Smoke check (build-out, plan T20): throwing a body. Opens "Build your own" (one hole),
//          picks the Throw tool on the toolbar, presses on the picture beside the hole, drags and
//          lets go, as a visitor would with a mouse. A body must be added and move; one Undo must
//          take it away again.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only throw`.
//          Skipped while the page has no 'throw' feature.
// OUTPUT:  the bodies before and after, and how far the thrown body moved.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//   1.1  2026-12-06  Waits until the tool is in hand before the drag (T17 Rev 5).
//
// The one thing to know before changing anything: the press is made beside the hole, not on it
// (a press on a body may pick it), and the drag is about 120 CSS pixels, the length plan T20 maps
// to the local circular speed, so the throw gives an orbit rather than a plunge or an escape.
import { ACTION_TIMEOUT_MS, clearPicture, setRunning, sleep } from '../harness.mjs';

export const check = {
  id: 'throw',
  where: ['desktop'],
  needs: ['throw'],
  async run(t) {
    const { page, hook } = t;
    await hook.load('build-your-own');
    const n0 = (await hook.scene()).bodies.length;
    // An earlier check may have left a panel over the picture (the merger opens Waves along the
    // bottom) or the camera on the ship's rig.
    await clearPicture(page);
    const orbit = page.getByRole('button', { name: 'Orbit', exact: true }).first();
    if (await orbit.count() && (await orbit.isEnabled())) await orbit.click();
    await page.getByRole('button', { name: 'Throw', exact: true }).first().click();
    // The tool's code loads on its first use (T14 Rev 5) and is in hand only once its button
    // stays down. A drag begun before that throws nothing, which failed this check about every
    // other run.
    await page.waitForFunction(
      () => [...document.querySelectorAll('button[aria-pressed="true"]')].some((b) => b.textContent.trim() === 'Throw'),
      null, { timeout: ACTION_TIMEOUT_MS },
    );
    const box = await page.evaluate(() => {
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
      const r = c.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    });
    const x = box.x + box.width / 2 + Math.min(220, box.width / 5);
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(x, y - 15 * i);
    await page.mouse.up();
    await hook.settle();
    const s1 = await hook.scene();
    const thrown = s1.bodies.find((b) => b.kind !== 'blackhole');
    if (!thrown) t.note(`window kept at ${await t.screenshot('throw')}`);
    t.check(s1.bodies.length === n0 + 1 && Boolean(thrown), `a drag with the Throw tool adds a body (${n0} then ${s1.bodies.length}${thrown ? `: ${thrown.name}, ${thrown.kind}` : ''})`);
    if (!thrown) return;

    await setRunning(page, true);
    await sleep(800);
    await hook.settle();
    const later = (await hook.scene()).bodies.find((b) => b.id === thrown.id);
    const step = later ? Math.hypot(later.pos[0] - thrown.pos[0], later.pos[1] - thrown.pos[1], later.pos[2] - thrown.pos[2]) : NaN;
    t.check(Number.isFinite(step) && step > 0, `the thrown body moves (${step.toExponential(2)} sim lengths in 0.8 s)`);

    // Back to the select tool, so that the click on Undo is not taken for a throw.
    const select = page.getByRole('button', { name: 'Select and move', exact: true }).first();
    if (await select.count()) await select.click();
    await page.getByRole('button', { name: /^Undo\b/ }).first().click();
    await hook.settle();
    const n2 = (await hook.scene()).bodies.length;
    t.check(n2 === n0, `one Undo takes the throw back (${n2} bodies)`);
  },
};

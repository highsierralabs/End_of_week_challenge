// PURPOSE: Smoke check at phone size, by touch (architecture.md section 10): open a hole from the
//          catalog with a tap, orbit the camera with a one-finger drag, zoom with a pinch, open a
//          panel as a sheet, and find every control there named.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only touch`.
// OUTPUT:  how far the drag turned the camera and how much the pinch changed its distance.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//   1.1  2026-12-05  The on-screen controls (plan T31), now mounted by the shell: in Fly a thumb
//                    on the stick moves the camera; aboard a ship a pad locks the engine and the
//                    worker's engine state changes.
//
// The one thing to know before changing anything: the fingers go through the browser's own touch
// pipeline (the DevTools protocol's Input.dispatchTouchEvent), so the page sees real pointer
// events of type 'touch', not events a script made up; the press is in the middle of the
// picture's free area, below the top bar and above the time bar.
import { closePanel, clearPicture, fingers, openFromCatalog, showPanel, sleep, unnamedControls, until } from '../harness.mjs';

/** The middle of an element's box, in CSS pixels. */
async function centreOf(locator) {
  const box = await locator.boundingBox();
  return box ? [box.x + box.width / 2, box.y + box.height / 2, box.height] : null;
}

const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const tap = (l) => l.tap();

function angleBetween(q0, q1) {
  const d = Math.abs(q0[0] * q1[0] + q0[1] * q1[1] + q0[2] * q1[2] + q0[3] * q1[3]);
  return 2 * Math.acos(Math.min(1, d));
}

export const check = {
  id: 'touch',
  where: ['phone'],
  needs: ['catalog', 'orbit'],
  async run(t) {
    const { page, ctx, hook } = t;
    const id = await openFromCatalog(page, 'Sagittarius A*', tap);
    t.check(id === 'known-sgr-a-star', `a tap in the catalog opens Sagittarius A* (${id})`);
    await closePanel(page, 'Catalog', tap);
    await sleep(300);

    const size = page.viewportSize();
    const cx = size.width / 2;
    const cy = size.height / 2;
    const touch = await fingers(ctx, page);

    const p0 = await hook.probe('pose');
    await touch.down([[cx, cy]]);
    for (let i = 1; i <= 10; i++) { await touch.move([[cx + 12 * i, cy + 4 * i]]); await sleep(16); }
    await touch.up();
    await sleep(300);
    const p1 = await hook.probe('pose');
    const turned = (angleBetween(p0.orientation, p1.orientation) * 180) / Math.PI;
    t.check(turned > 2, `a one-finger drag orbits the camera (${turned.toFixed(1)} degrees)`);

    await touch.down([[cx - 40, cy], [cx + 40, cy]]);
    for (let i = 1; i <= 10; i++) { await touch.move([[cx - 40 - 10 * i, cy], [cx + 40 + 10 * i, cy]]); await sleep(16); }
    await touch.up();
    await sleep(600);
    const p2 = await hook.probe('pose');
    const zoom = p1.distance / p2.distance;
    t.check(zoom > 1.2, `a pinch outwards zooms in (distance ${(1 / zoom).toFixed(2)} of what it was)`);

    await showPanel(page, 'Editor', tap);
    const layout = await hook.probe('layout');
    t.check(layout.narrow === true && layout.sheet !== null, `a panel opens as a sheet (${JSON.stringify(layout)})`);
    const missing = await unnamedControls(page);
    t.check(missing.length === 0, `every control in the sheet has a name${missing.length ? ` (${missing.length} without: ${missing.slice(0, 3).join(' | ')})` : ''}`);
    await closePanel(page, 'Editor', tap);

    // Fly: the stick appears, and a thumb pushing it up flies the camera forward.
    await clearPicture(page);
    await page.getByRole('radio', { name: 'Fly', exact: true }).first().tap();
    const stick = page.getByRole('group', { name: /^Move stick/ }).first();
    const shown = await stick.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
    if (t.check(shown, 'choosing Fly shows the on-screen stick')) {
      const okay = page.getByRole('button', { name: 'Got it', exact: true });
      if (await okay.count()) await okay.first().tap();
      const at = await centreOf(stick);
      const cam0 = await hook.probe('pose');
      await touch.down([[at[0], at[1]]]);
      for (let i = 1; i <= 6; i++) { await touch.move([[at[0], at[1] - (at[2] / 2) * (i / 6)]]); await sleep(30); }
      await sleep(800);
      await touch.up();
      await sleep(300);
      const cam1 = await hook.probe('pose');
      const moved = dist3(cam0.offset, cam1.offset) + Math.abs(cam1.distance - cam0.distance);
      t.check(cam1.rig === 'fly' && moved > 0, `a thumb on the stick flies the camera (rig ${cam1.rig}, moved ${moved.toPrecision(3)} in sim lengths)`);
    }

    // The ship: aboard, a pad locks the engine, and the worker's engine says so.
    if ((await hook.features()).includes('ship')) {
      await hook.load('ship-low-orbit');
      await clearPicture(page);
      await page.getByRole('radio', { name: 'Ship', exact: true }).first().tap();
      const okay = page.getByRole('button', { name: 'Got it', exact: true });
      if (await okay.count().catch(() => 0)) await okay.first().tap().catch(() => {});
      const pad = page.getByRole('button', { name: /^Prograde: push along the motion/ }).first();
      const padShown = await pad.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
      if (t.check(padShown, 'aboard the ship the engine pads show')) {
        const engine = async () => (await hook.probe('extra', 'probe'))?.ship?.engine ?? 'none';
        const e0 = await engine();
        await pad.tap();
        const e1 = await until(engine, (e) => e === 'thrust', 5000, 'the engine to fire').catch(() => 'not thrust');
        t.check(e0 !== 'thrust' && e1 === 'thrust', `the Prograde pad fires the ship's engine (worker's engine: ${e0}, then ${e1})`);
        await page.getByRole('button', { name: 'Engines off', exact: true }).first().tap();
        const e2 = await until(engine, (e) => e === 'off', 5000, 'the engine to stop').catch(() => 'still on');
        t.check(e2 === 'off', `Engines off stops it (${e2})`);
      }
      await page.getByRole('radio', { name: 'Orbit', exact: true }).first().tap();
    }
  },
};

// PURPOSE: Smoke check at phone size, by touch (architecture.md section 10): open a hole from the
//          catalog with a tap, orbit the camera with a one-finger drag, zoom with a pinch, open a
//          panel as a sheet, and find every control there named.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only touch`.
// OUTPUT:  how far the drag turned the camera and how much the pinch changed its distance.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: the fingers go through the browser's own touch
// pipeline (the DevTools protocol's Input.dispatchTouchEvent), so the page sees real pointer
// events of type 'touch', not events a script made up; the press is in the middle of the
// picture's free area, below the top bar and above the time bar.
import { closePanel, fingers, openFromCatalog, showPanel, sleep, unnamedControls } from '../harness.mjs';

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
  },
};

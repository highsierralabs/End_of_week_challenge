// PURPOSE: Smoke check: a share link round trip. Opens the solar system, lets it run a moment
//          (so that the scene is not the stock one), pauses, presses "Copy a link to this
//          scene", reads the link from the clipboard, opens it in a second page, and compares
//          the scene there, reset to the moment it was loaded, with the first page's.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only share`.
// OUTPUT:  the link's length and the largest difference found.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//   1.1  2026-12-05  The whole scene is compared, normalized, not only the bodies, the name and
//                    the time: before the link is made the camera, the wave observer, the view
//                    settings and a planet's radius are set to values no stock scene has.
//
// The one thing to know before changing anything: the second page runs as soon as it boots, so
// it is paused and reset ("Reset to the scene as it was loaded") before its scene is read; what
// is compared is then exactly what the link carried. Positions and velocities are compared to a
// part in a billion of the scene's size and speed, not bit for bit, so that a link format that
// rounds the last digits is still a pass.
import { setRunning, sleep } from '../harness.mjs';

const TOLERANCE = 1e-9;

/** The scene as plain data with its bodies in id order, so that two equal scenes compare equal. */
function normalized(scene) {
  return { ...scene, bodies: [...scene.bodies].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) };
}

/**
 * Every value of `a` and `b` compared, as a walk over both: the same keys, the same strings and
 * booleans, numbers to TOLERANCE of their size or, for a key in `scales` (positions, velocities),
 * of the scene's. Returns how many differ and the first one's path.
 */
function differences(a, b, scales) {
  let count = 0;
  let compared = 0;
  let first = '';
  const differ = (path, what) => { count++; if (!first) first = `${path}: ${what}`; };
  const walk = (x, y, path, scale) => {
    if (typeof x === 'number' && typeof y === 'number') {
      compared++;
      const floor = scale ?? 1e-300;
      if (Math.abs(x - y) > TOLERANCE * Math.max(Math.abs(x), Math.abs(y), floor)) differ(path, `${x} against ${y}`);
      return;
    }
    if (x === null || y === null || typeof x !== 'object' || typeof y !== 'object') {
      compared++;
      if (x !== y) differ(path, `${JSON.stringify(x)} against ${JSON.stringify(y)}`);
      return;
    }
    if (Array.isArray(x) !== Array.isArray(y)) { differ(path, 'a list against a record'); return; }
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    for (const k of keys) {
      if (!(k in x) || !(k in y)) { differ(`${path}.${k}`, k in x ? 'missing from the linked page' : 'only on the linked page'); continue; }
      walk(x[k], y[k], `${path}.${k}`, scales[k] ?? scale);
    }
  };
  walk(a, b, 'scene', undefined);
  return { count, compared, first };
}

export const check = {
  id: 'share',
  where: ['desktop'],
  needs: [],
  async run(t) {
    const { page, hook } = t;
    await hook.load('solar-system');
    await sleep(1000);
    await setRunning(page, false);
    await hook.settle();
    // Settings no stock scene has, so that a link that dropped any of them would show.
    const first = await hook.scene();
    const planet = first.bodies.find((b) => b.kind === 'planet' && typeof b.radius === 'number') ?? first.bodies.find((b) => typeof b.radius === 'number');
    if (planet) {
      await page.evaluate(([id, radius]) => window.ergosphere.send({ type: 'editBody', id, patch: { radius } }), [planet.id, planet.radius * 1.7]);
    }
    const sun = first.bodies.reduce((a, b) => (b.mass > a.mass ? b : a));
    await hook.probe('lookAt', { target: sun.id, distance: 3.3e11, azimuth: 1.1, elevation: 0.42, fovY: 0.83 });
    await hook.probe('view', { bloom: !first.view.bloom, exposure: 1.37, overlays: { grid: !first.view.overlays.grid, labels: !first.view.overlays.labels } });
    await hook.probe('observer', { distance: 1.234e19, inclination: 0.61, azimuth: 2.2 });
    await hook.settle();
    const here = await hook.scene();

    await page.getByRole('button', { name: 'Copy a link to this scene', exact: true }).first().click();
    const link = await page.evaluate(async () => {
      for (let i = 0; i < 50; i++) {
        const text = await navigator.clipboard.readText().catch(() => '');
        if (text.startsWith('http')) return text;
        await new Promise((r) => setTimeout(r, 100));
      }
      return '';
    });
    if (!t.check(link.startsWith(t.base), `the link is copied and points into the folder (${link.length} characters)`)) return;

    const other = await t.openOther(link);
    try {
      const status = await other.hook.status();
      if (!t.check(status.ready, `the link opens in a new page (ready in ${other.bootMs} ms${status.error ? `; ${status.error}` : ''})`)) return;
      await setRunning(other.page, false);
      await other.page.getByRole('button', { name: 'Reset to the scene as it was loaded', exact: true }).first().click();
      await setRunning(other.page, false);
      await other.hook.settle();
      const there = await other.hook.scene();

      const size = Math.max(...here.bodies.map((b) => Math.hypot(...b.pos)));
      const speed = Math.max(...here.bodies.map((b) => Math.hypot(...b.vel)));
      const found = differences(normalized(here), normalized(there), { pos: size, vel: speed, offset: size, orientation: 1, chi: 1, inclination: 1, azimuth: 1 });
      t.check(found.count === 0, `the linked page has the same scene, compared whole: bodies, time, name, camera, observer, view settings (${here.bodies.length} bodies, ${found.compared} values; ${found.count === 0 ? 'none differs' : `${found.count} differ, first ${found.first}`})`);
      if (planet) {
        const r = there.bodies.find((b) => b.id === planet.id)?.radius;
        t.note(`share: ${planet.name}'s radius set to ${(planet.radius * 1.7).toPrecision(4)}, linked page has ${r}`);
      }
      t.check(other.errors.length === 0 && other.outside.length === 0, `the linked page is clean (${other.errors.length} errors, ${other.outside.length} outside requests${other.errors.length ? `: ${other.errors[0]}` : ''})`);
    } finally {
      await other.page.close();
    }
  },
};

// PURPOSE: Smoke check: a share link round trip. Opens the solar system, lets it run a moment
//          (so that the scene is not the stock one), pauses, presses "Copy a link to this
//          scene", reads the link from the clipboard, opens it in a second page, and compares
//          the scene there, reset to the moment it was loaded, with the first page's.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only share`.
// OUTPUT:  the link's length and the largest difference found.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: the second page runs as soon as it boots, so
// it is paused and reset ("Reset to the scene as it was loaded") before its scene is read; what
// is compared is then exactly what the link carried. Positions and velocities are compared to a
// part in a billion of the scene's size and speed, not bit for bit, so that a link format that
// rounds the last digits is still a pass.
import { setRunning, sleep } from '../harness.mjs';

const TOLERANCE = 1e-9;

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
      let worst = 0;
      let problem = '';
      if (there.bodies.length !== here.bodies.length) problem = `${there.bodies.length} bodies against ${here.bodies.length}`;
      for (const b of here.bodies) {
        const c = there.bodies.find((x) => x.id === b.id);
        if (!c) { problem ||= `${b.name} is missing`; continue; }
        if (c.kind !== b.kind || c.name !== b.name || Math.abs(c.mass - b.mass) > TOLERANCE * b.mass) problem ||= `${b.name} differs in kind, name or mass`;
        for (let i = 0; i < 3; i++) {
          worst = Math.max(worst, Math.abs(c.pos[i] - b.pos[i]) / size, Math.abs(c.vel[i] - b.vel[i]) / speed);
        }
      }
      if (there.name !== here.name) problem ||= `the name is "${there.name}", not "${here.name}"`;
      if (Math.abs(there.t - here.t) > TOLERANCE * Math.max(1, Math.abs(here.t))) problem ||= `the time is ${there.t}, not ${here.t}`;
      t.check(problem === '' && worst <= TOLERANCE, `the linked page has the same scene (${here.bodies.length} bodies, largest difference ${worst.toExponential(1)} of the scene's size and speed${problem ? `; ${problem}` : ''})`);
      t.check(other.errors.length === 0 && other.outside.length === 0, `the linked page is clean (${other.errors.length} errors, ${other.outside.length} outside requests${other.errors.length ? `: ${other.errors[0]}` : ''})`);
    } finally {
      await other.page.close();
    }
  },
};

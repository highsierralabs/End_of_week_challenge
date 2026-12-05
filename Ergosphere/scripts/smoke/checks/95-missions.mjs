// PURPOSE: Smoke check (build-out, plan T30): one mission played through the interface to its
//          result card, the way plan T30's hand-over describes: show the Missions panel, choose
//          "Swallowed whole", set its lever with the keyboard to the recorded solution (a hole of
//          about 1.6e8 solar masses), press Start, and wait for "Mission complete".
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only missions`.
// OUTPUT:  the lever's value, the wall time to the result, and the card's title.
// VERSION HISTORY:
//   1.0  2026-12-05  Initial release (plan T17 Rev 2).
//
// The one thing to know before changing anything: the mission is chosen because its warp makes
// the fall last about 20 wall seconds, short enough for the gate. The lever is a log slider set by
// arrow keys, waiting for `aria-valuenow` to change between presses, which also proves a key press
// always moves a slider (plan T12 Rev 3). The card's class name `.ms-card__title` is plan T30's.
import { clearPicture, showPanel, sleep, until } from '../harness.mjs';

const TARGET = 1.6e8;
const LOW = 1.3e8;
const HIGH = 1.9e8;
/** How long the mission may take to its card, wall milliseconds. */
const RESULT_MS = 90_000;

export const check = {
  id: 'missions',
  where: ['desktop'],
  needs: ['missions', 'tde'],
  async run(t) {
    const { page, errors } = t;
    await clearPicture(page);
    await showPanel(page, 'Missions');
    const back = page.getByRole('button', { name: 'All missions', exact: true });
    if (await back.count()) await back.first().click();
    await page.getByRole('button', { name: /^Swallowed whole/ }).first().click();

    const slider = page.getByRole('slider', { name: 'Mass of the hole', exact: true }).first();
    await slider.focus();
    const value = async () => Number(await slider.getAttribute('aria-valuenow'));
    let v = await value();
    let presses = 0;
    let stuck = 0;
    while ((v < LOW || v > HIGH) && presses < 200) {
      await slider.press(v < TARGET ? 'ArrowRight' : 'ArrowLeft');
      presses++;
      const next = await until(value, (x) => x !== v, 2000, 'the slider to move').catch(() => v);
      if (next === v) stuck++;
      v = next;
    }
    t.check(v >= LOW && v <= HIGH && stuck === 0, `the lever is set with the keyboard, every press moving it (${v.toPrecision(3)} solar masses after ${presses} presses, ${stuck} that did not move it)`);

    const errorsBefore = errors.length;
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const t0 = Date.now();
    const title = await until(
      () => page.locator('.ms-card__title').first().innerText().catch(() => ''),
      (s) => s.length > 0,
      RESULT_MS,
      'the mission\'s result card',
      250,
    ).catch(() => '');
    t.check(/Mission complete/i.test(title), `"Swallowed whole" played to its result card ("${title || 'none'}" after ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    t.check(errors.length === errorsBefore, `the mission raised no page error (${errors.slice(errorsBefore, errorsBefore + 2).join(' | ') || 'none'})`);
    await sleep(200);
    await clearPicture(page);
  },
};

// PURPOSE: Smoke check (build-out, plan T29): the guided tour. Opens the Tour panel, starts the
//          tour, goes on to its second stop, and checks what plan T29 asks after a stop is
//          entered: no page error, a picture that is not black, and the stop's scene loaded.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only tour`.
// OUTPUT:  the stops entered, with their scene and the picture's brightness.
// VERSION HISTORY:
//   1.0  2026-12-05  Initial release (plan T17 Rev 2): one stop beyond the first, as the brief
//                    of the integration unit asked; T29's own script walks every stop.
//
// The one thing to know before changing anything: the tour's card is read by the class names
// plan T29 gives it (`.eg-tour__title`, `.eg-tour__count`, the primary button of `.eg-tour` for
// "next"). A stop may move the camera for a few seconds; the picture is read after that.
import { captureFrame, brightness } from '../image.mjs';
import { clearPicture, showPanel, sleep, until } from '../harness.mjs';

/** Wall seconds a stop's camera move may take before its picture is read. */
const SETTLE_MS = 6000;

const card = (page) => page.evaluate(() => ({
  title: document.querySelector('.eg-tour__title')?.textContent ?? null,
  count: document.querySelector('.eg-tour__count')?.textContent ?? null,
}));

export const check = {
  id: 'tour',
  where: ['desktop'],
  needs: ['tour'],
  async run(t) {
    const { page, hook, errors } = t;
    await clearPicture(page);
    await showPanel(page, 'Tour');
    // The panel opens on its first card, or on a start button before it.
    const start = page.getByRole('button', { name: /^(Start the tour|Start|Begin)/ });
    if (await start.count()) await start.first().click();
    const first = await until(() => card(page), (c) => c.title !== null, 10_000, 'the tour\'s first stop');
    const errorsBefore = errors.length;
    await page.click('.eg-tour .ek-btn--primary');
    const second = await until(() => card(page), (c) => c.title !== null && c.title !== first.title, 10_000, 'the tour\'s second stop');
    await sleep(SETTLE_MS);
    const state = await hook.state();
    const scene = await hook.scene();
    const frame = await captureFrame(page, 320, 200);
    const light = brightness(frame);
    t.check(errors.length === errorsBefore, `entering a stop raises no page error (${errors.slice(errorsBefore, errorsBefore + 2).join(' | ') || 'none'})`);
    t.check(frame.badTexels === 0 && light.max > 40, `the stop's picture is not black ("${second.title}", ${second.count}: brightest ${light.max} of 255, ${frame.badTexels} bad texels)`);
    t.check(scene.bodies.length > 0, `the stop's scene is loaded ("${scene.name}", ${scene.bodies.length} bodies, scenario ${state.scenario ?? 'the tour\'s own'})`);
    t.note(`tour: from "${first.title}" (${first.count}) to "${second.title}" (${second.count})`);
    await clearPicture(page);
  },
};

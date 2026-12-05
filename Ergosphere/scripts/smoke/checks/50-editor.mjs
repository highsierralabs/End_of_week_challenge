// PURPOSE: Smoke check: an edit through the editor reaches the simulation, and undo takes it
//          back. Opens the solar system, pauses, opens Mars in the editor's inspector, types a
//          mass with a unit ("2 Earth masses") and presses Enter; the exported scene must show
//          that mass. Then the toolbar's Undo must restore the old one exactly.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only editor`.
// OUTPUT:  the masses before, after the edit and after undo, in solar masses.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: the expected mass is worked out here from
// published constants, not read from the app's unit table: the Earth's GM 3.986004418e14 m^3/s^2
// (IERS Conventions 2010, table 1.1) over the Sun's 1.3271244e20 (IAU 2015 Resolution B3). The
// app may use the Earth and Moon system or other digits, so the comparison allows 1e-4.
import { inspectBody, setRunning, typeInto } from '../harness.mjs';

const EARTH_IN_SUNS = 3.986004418e14 / 1.3271244e20;
const TYPED = '2 Earth masses';
const TOLERANCE = 1e-4;

export const check = {
  id: 'editor',
  where: ['desktop'],
  needs: ['editor'],
  async run(t) {
    const { page, hook } = t;
    await hook.load('solar-system');
    await setRunning(page, false);
    const massOf = async () => (await hook.scene()).bodies.find((b) => b.name === 'Mars')?.mass;
    const m0 = await massOf();
    if (!t.check(typeof m0 === 'number', `the solar system has Mars (mass ${m0})`)) return;

    await inspectBody(page, 'Mars');
    await typeInto(page, page.getByRole('spinbutton', { name: 'Mass', exact: true }).first(), TYPED);
    const m1 = await massOf();
    const want = 2 * EARTH_IN_SUNS;
    t.check(Math.abs(m1 - want) / want < TOLERANCE, `typing "${TYPED}" into Mars's mass gives ${m1.toExponential(6)} solar masses (expected ${want.toExponential(6)})`);

    // The toolbar's Undo; its name says what it undoes ("Undo ..."), so it is matched by its start.
    await page.getByRole('button', { name: /^Undo\b/ }).first().click();
    await hook.settle();
    const m2 = await massOf();
    t.check(m2 === m0, `Undo restores Mars's mass exactly (${m2?.toExponential(6)} against ${m0.toExponential(6)})`);
  },
};

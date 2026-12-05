// PURPOSE: Smoke check (build-out, plan T25): two black holes become one. Opens GW150914, speeds
//          time up on the time bar, waits until the scene holds one hole instead of two, and
//          reads the remnant's mass and spin.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only merger`.
//          Skipped while the page has no 'merger' or 'gw' feature.
// OUTPUT:  wall time to the merger, the remnant's mass, spin and the mass that left as waves.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: the bounds are the published ones, widened.
// LIGO and Virgo (Abbott et al. 2016, PRL 116, 061102, table I) give for GW150914 a final mass
// of 62 +4/-4 solar masses, a final spin of 0.67 +0.05/-0.07 and 3.0 +/- 0.5 solar masses
// radiated, from initial masses of 36 and 29; this scene starts from 36 and 31 (its caption says
// so), so its remnant is about 2 solar masses heavier. The check allows 58 to 68 for the mass,
// 0.55 to 0.78 for the spin and 2 to 4.5 for what was radiated: a model that loses the spin or
// forgets to radiate fails, a few percent of model difference does not.
import { nudgeWarp, until } from '../harness.mjs';

const MAX_WAIT_MS = 45_000;

export const check = {
  id: 'merger',
  where: ['desktop'],
  needs: ['merger', 'gw'],
  async run(t) {
    const { page, hook } = t;
    await hook.load('gw150914');
    const start = await hook.scene();
    const holes0 = start.bodies.filter((b) => b.kind === 'blackhole');
    if (!t.check(holes0.length === 2, `GW150914 opens with two holes (${holes0.map((h) => h.mass.toFixed(1)).join(' and ')} solar masses)`)) return;
    const total0 = holes0.reduce((s, h) => s + h.mass, 0);

    const warp = await nudgeWarp(page, 3);
    const t0 = Date.now();
    await until(() => hook.state(), (s) => s.bodies === 1, MAX_WAIT_MS, 'the merger');
    const wallS = (Date.now() - t0) / 1000;
    await hook.settle();
    const end = await hook.scene();
    const holes1 = end.bodies.filter((b) => b.kind === 'blackhole');
    const remnant = holes1[0];
    t.check(holes1.length === 1, `the two holes became one in ${wallS.toFixed(1)} s of wall time (warp ${warp})`);
    if (!remnant) return;
    const spin = Math.hypot(...remnant.chi);
    const radiated = total0 - remnant.mass;
    const ok = remnant.mass >= 58 && remnant.mass <= 68 && spin >= 0.55 && spin <= 0.78 && radiated >= 2 && radiated <= 4.5;
    t.check(ok, `the remnant: ${remnant.mass.toFixed(2)} solar masses, spin ${spin.toFixed(3)}, ${radiated.toFixed(2)} solar masses radiated (LIGO: 62, 0.67, 3.0 from 36 and 29)`);
  },
};

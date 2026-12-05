// PURPOSE: Smoke check (build-out, plans T22 and T23): the fluid. Present only once the page has
//          both the tidal-disruption system ('tde') and the GPU fluid ('sph'); until then it is
//          skipped and says so.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only fluid`.
// OUTPUT:  the fluid's self-test result and whether its parts are running.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release: the minimum that needs no scenario (the scenario check is
//                    T22's and T23's to hand over; see plans/T17, "Build-out checks").
//
// The one thing to know before changing anything: this is deliberately small. When T22 and T23
// hand over their checks (a star torn into a stream within two minutes at the scenario's warp,
// the panel's bars adding up), they go in this file as a revision of plan T17.

export const check = {
  id: 'fluid',
  where: ['desktop'],
  needs: ['tde', 'sph'],
  async run(t) {
    const { hook } = t;
    const results = await hook.selfTest();
    const sph = results.filter((r) => /^sph/i.test(String(r.name)));
    t.check(sph.length > 0 && sph.every((r) => r.pass), `the fluid's kernel self-test passes (${sph.map((r) => `${r.name}: ${Number(r.worstError).toExponential(1)}`).join('; ') || 'none'})`);
    const state = await hook.state();
    t.check(!state.disabled.some((d) => /sph|tde|fluid|gas/i.test(d)), `no part of the fluid was switched off (${state.disabled.join(', ') || 'none'})`);
    t.note('fluid: the disruption scenario check is still to be handed over by T22 and T23');
  },
};

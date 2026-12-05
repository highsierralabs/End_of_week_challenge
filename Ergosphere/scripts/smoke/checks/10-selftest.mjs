// PURPOSE: Smoke check: the shader self-tests. Each renders a table of values with a GLSL
//          function and compares it with what the Float64 TypeScript twin gives
//          (architecture.md section 10). A function that drifted on this GPU fails here before
//          it shows as a wrong picture.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only selftest`.
// OUTPUT:  one line per self-test with its worst error and its tolerance.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//   1.1  2026-12-04  The disk and SPH self-tests are offered now: required.
//
// The one thing to know before changing anything: REQUIRED names the subjects that must be among
// the results, by the start of a result's name. A subject is added here when the page's
// `selfTest` offers it, so that it cannot silently drop out again. On 2026-12-04 the page
// offers the pipeline, the post chain, the Kerr functions, the disk and blackbody (plan T03)
// and the SPH kernel (plan T21).

/** A result whose name starts with one of these (ignoring case) must be present. */
const REQUIRED = ['kerr', 'disk', 'sph', 'scenedepth', 'hdrsafe', 'tonemap'];
/** Subjects that should be there and are not yet offered by the page: noted, and required as soon as they appear. */
const EXPECTED_LATER = [];

export const check = {
  id: 'selftest',
  where: ['desktop'],
  needs: [],
  async run(t) {
    const results = await t.hook.selfTest();
    t.check(Array.isArray(results) && results.length > 0, `the page ran its shader self-tests (${Array.isArray(results) ? results.length : 0})`);
    const named = (subject) => results.filter((r) => String(r.name).toLowerCase().startsWith(subject));
    for (const r of results) {
      const sane = Number.isFinite(r.worstError) && r.cases > 0 && r.worstError <= r.tolerance;
      t.check(r.pass === true && sane, `self-test "${r.name}": worst error ${Number(r.worstError).toExponential(2)} against ${Number(r.tolerance).toExponential(1)} allowed, ${r.cases} cases`);
    }
    for (const subject of REQUIRED) t.check(named(subject).length > 0, `the ${subject} self-test is among them`);
    for (const subject of EXPECTED_LATER) {
      if (named(subject).length === 0) t.note(`${subject} self-test: not offered by the page (reported to the orchestrator; required here once it is)`);
    }
  },
};

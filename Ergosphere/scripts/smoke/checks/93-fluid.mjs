// PURPOSE: Smoke check (build-out, plans T22 and T23): the fluid. The fluid's GPU self-test, then
//          a star torn apart by a hole of a million solar masses ('tde-star-torn-apart'): the
//          worker turns the star into gas, the GPU steps the gas, the gas layer draws the stream,
//          and the fluid's books of mass add up.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only fluid`.
// OUTPUT:  the self-test rows; how long the star took to become gas; particles, substeps and the
//          gas layer's GPU time; the mass books.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release: the minimum that needs no scenario (the scenario check is
//                    T22's and T23's to hand over; see plans/T17, "Build-out checks").
//   1.1  2026-12-05  Needs the real feature ids ('tde', the system, and 'gas', the layer: the
//                    'sph' it needed was never registered, so the check always skipped). Loads the
//                    disruption scene of plan T22's write-up and checks the gas itself.
//
// The one thing to know before changing anything: the gas sets the pace of time while it exists,
// so the scene's clock runs slower than its warp asks, and the disruption comes after the star's
// fall from 3.3 tidal radii. The waits below are generous for that; what is asserted is what the
// physics fixes (a disruption, live gas, mass conserved to the fluid's own books), not a time.
import { captureFrame } from '../image.mjs';
import { sleep, until } from '../harness.mjs';

/** How long the star may take to become gas, milliseconds of wall time. */
const DISRUPT_MS = 60_000;
/** Rest mass the fluid may lose to numbers that stopped being finite, as a fraction of the star's. */
const MAX_LOST = 1e-3;

export const check = {
  id: 'fluid',
  where: ['desktop'],
  needs: ['tde', 'gas'],
  async run(t) {
    const { page, hook } = t;
    const results = await hook.selfTest();
    const rows = results.filter((r) => /^(sph|fluid)/i.test(String(r.name)));
    const fluidRows = rows.filter((r) => /^fluid/i.test(String(r.name)));
    t.check(fluidRows.length > 0 && rows.every((r) => r.pass), `the fluid's self-tests pass (${rows.map((r) => `${r.name}: ${Number(r.worstError).toExponential(1)} of ${Number(r.tolerance).toExponential(1)}`).join('; ') || 'none'})`);

    await hook.load('tde-star-torn-apart');
    const star = (await hook.scene()).bodies.find((b) => b.kind === 'star');
    const t0 = Date.now();
    const fluid = await until(() => hook.probe('fluid'), (f) => f.particles > 0, DISRUPT_MS, 'gas from the star').catch(() => null);
    const tde = await hook.probe('extra', 'tde');
    const enc = tde?.encounters?.[0] ?? null;
    t.check(fluid !== null && enc !== null && enc.fate === 'disrupted', `the star is torn apart and becomes gas (${fluid ? `${fluid.particles} particles after ${((Date.now() - t0) / 1000).toFixed(1)} s` : 'no gas'}; encounter ${enc ? `${enc.fate}, ${enc.state}, beta ${Number(enc.beta).toFixed(2)}` : 'none'}; fluid ${tde?.fluid})`);
    if (!fluid) return;

    // The GPU steps the gas: its substeps go on rising frame after frame.
    const a = await hook.probe('fluid');
    await hook.frames(30);
    await sleep(500);
    const b = await hook.probe('fluid');
    t.check(b.substeps > a.substeps && b.particles > 0, `the GPU steps the gas (${b.substeps - a.substeps} substeps in 30 frames, ${b.particles} particles live, gas time ${Number(b.time).toPrecision(4)}, sets the pace: ${b.pacing})`);

    // The stream is drawn: the gas layer is on and costs GPU time where the GPU can be timed.
    const stats = await hook.probe('stats');
    const gas = stats.layers.find((l) => l.id === 'gas');
    t.check(gas && gas.enabled && (gas.gpuMs === null || gas.gpuMs > 0), `the gas layer draws the stream (${gas ? `on, ${gas.gpuMs === null ? 'GPU not timed' : `${Number(gas.gpuMs).toFixed(2)} ms`}` : 'no gas layer'})`);
    const frame = await captureFrame(page, 320, 200);
    t.check(frame.badTexels === 0, `the picture with the gas has no bad texels (${frame.badTexels})`);

    // The books: what was swallowed and what was lost are each no more than the star had.
    const m = star?.mass ?? 1;
    const books = await hook.probe('fluid');
    t.check(books.accreted >= 0 && books.accreted <= m * (1 + 1e-6) && books.lostMass >= 0 && books.lostMass <= MAX_LOST * m, `the gas's mass adds up (star ${m} solar masses; swallowed ${Number(books.accreted).toExponential(2)}, lost to bad numbers ${Number(books.lostMass).toExponential(2)}, allowed ${MAX_LOST} of the star)`);
    t.note(`fluid: density ${Number(books.densityMs).toFixed(2)} ms and forces ${Number(books.forceMs).toFixed(2)} ms a pass, ${books.tiles} bands, ${books.readbacks} readbacks (${books.droppedReadbacks} dropped)`);
  },
};

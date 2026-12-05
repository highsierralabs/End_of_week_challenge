// PURPOSE: Smoke check: the simulation runs and keeps its books. Opens "An intruder in the solar
//          system" from the catalog, speeds time up on the time bar, lets it run a few seconds,
//          pauses, and compares before and after: total energy conserved, every planet moved,
//          the planets' orbits measured, the warp reached reported, no body at NaN.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only dynamics`.
// OUTPUT:  the simulated time, the warp asked for and reached, the energy drift and the largest
//          change of a planet's semi-major axis.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: the energy is the worker's own diagnostic
// (SimSnapshot.diag.energy: Newtonian, with the 1PN terms where they are active), read before
// and after, so the check measures the integrator's drift over the run, not a formula of its
// own. The semi-major axes are worked out here from the exported scene, about the Sun, with
// G = c = 1 (a = 1 / (2/r - v^2/mu), the vis-viva equation): independent of the app's code.
import { openFromCatalog, nudgeWarp, setRunning, sleep } from '../harness.mjs';

/** Wall time the scene runs, milliseconds. */
const RUN_MS = 6000;
/** Allowed relative change of the total energy over the run. */
const ENERGY_TOLERANCE = 1e-8;
/** Seconds in a Julian year, for the printout. */
const YEAR_S = 365.25 * 86400;
/** Seconds per sim time unit: G M_sun / c^3 with the IAU 2015 nominal solar mass parameter. */
const SIM_TIME_S = 1.3271244e20 / 299792458 ** 3;

const finite = (b) => [...b.pos, ...b.vel, b.mass].every(Number.isFinite);

function semiMajorAxes(scene) {
  const sun = scene.bodies.filter((b) => b.kind === 'star').sort((a, b) => b.mass - a.mass)[0];
  const out = new Map();
  if (!sun) return out;
  for (const b of scene.bodies) {
    if (b.kind !== 'planet') continue;
    const r = Math.hypot(b.pos[0] - sun.pos[0], b.pos[1] - sun.pos[1], b.pos[2] - sun.pos[2]);
    const v2 = (b.vel[0] - sun.vel[0]) ** 2 + (b.vel[1] - sun.vel[1]) ** 2 + (b.vel[2] - sun.vel[2]) ** 2;
    out.set(b.id, { name: b.name, a: 1 / (2 / r - v2 / (sun.mass + b.mass)), pos: b.pos });
  }
  return out;
}

export const check = {
  id: 'dynamics',
  where: ['desktop'],
  needs: ['catalog'],
  async run(t) {
    const { page, hook } = t;
    const id = await openFromCatalog(page, 'An intruder in the solar system');
    await setRunning(page, false);
    await hook.settle();
    const before = await hook.scene();
    const e0 = (await hook.probe('diag')).energy;
    const t0 = (await hook.probe('time')).t;
    const a0 = semiMajorAxes(before);
    t.check(id === 'intruder' && a0.size >= 4, `the catalog opened the intruder scene (${id}, ${before.bodies.length} bodies, ${a0.size} planets)`);

    const warp = await nudgeWarp(page, 2);
    await setRunning(page, true);
    await sleep(RUN_MS);
    const achieved = (await hook.probe('time')).achieved;
    await setRunning(page, false);
    await hook.settle();
    const after = await hook.scene();
    const e1 = (await hook.probe('diag')).energy;
    const t1 = (await hook.probe('time')).t;
    const a1 = semiMajorAxes(after);

    const years = ((t1 - t0) * SIM_TIME_S) / YEAR_S;
    t.check(t1 > t0 && achieved > 0, `time ran: ${years.toFixed(2)} years in ${RUN_MS / 1000} s (warp asked ${warp.toExponential(1)}, reached ${achieved.toExponential(2)})`);
    const drift = Math.abs((e1 - e0) / e0);
    t.check(Number.isFinite(drift) && drift <= ENERGY_TOLERANCE, `total energy conserved: relative change ${drift.toExponential(2)} (at most ${ENERGY_TOLERANCE.toExponential(0)})`);
    t.check(after.bodies.every(finite), `no body has a position, velocity or mass that is not a number (${after.bodies.length} bodies)`);

    let moved = 0;
    let biggest = { name: '', change: 0 };
    for (const [pid, p0] of a0) {
      const p1 = a1.get(pid);
      if (!p1) continue;
      const step = Math.hypot(p1.pos[0] - p0.pos[0], p1.pos[1] - p0.pos[1], p1.pos[2] - p0.pos[2]);
      if (step > 1e-6 * Math.abs(p0.a)) moved++;
      const change = Math.abs((p1.a - p0.a) / p0.a);
      if (change > biggest.change) biggest = { name: p0.name, change };
    }
    t.check(moved === a0.size, `every planet moved (${moved} of ${a0.size})`);
    t.check(biggest.change > 0, `the planets' orbits changed: largest semi-major axis change ${(100 * biggest.change).toFixed(4)} percent (${biggest.name})`);
  },
};

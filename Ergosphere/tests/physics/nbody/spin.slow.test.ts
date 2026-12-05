// Long spin runs (plan T07 Rev 6): the hang-up over a longer inspiral, and a misaligned pair of
// 30 and 20 solar masses spiralling in from 20 M with its spins turning, the scene the
// orchestrator may want as a scenario. Prints what it measured.
import { describe, expect, it } from 'vitest';
import { createIntegrator, spinRates, standardForces } from '../../../src/physics/nbody';
import { cross, dot, norm, relative, spinOf, spinningPair, tilted, timeToContact, unit } from './spinpair';

describe('spins over a whole inspiral', () => {
  it('shows the hang-up from 20 M as well', () => {
    // Campanelli, Lousto and Zlochower 2006 (arXiv:gr-qc/0604012): aligned spins merge later,
    // anti-aligned sooner, than no spins (see spin.test.ts for their numbers).
    const omega = Math.pow(20, -1.5);
    const up = timeToContact(omega, 0.757);
    const none = timeToContact(omega, 0);
    const down = timeToContact(omega, -0.757);
    console.log(`From M Omega = ${omega.toFixed(4)} (about 19 M) to contact: aligned ${up.time.toFixed(0)} M (${up.orbits.toFixed(2)} orbits, ${up.steps} steps), none ${none.time.toFixed(0)} M (${none.orbits.toFixed(2)}), anti-aligned ${down.time.toFixed(0)} M (${down.orbits.toFixed(2)})`);
    expect(up.time).toBeGreaterThan(none.time);
    expect(none.time).toBeGreaterThan(down.time);
    expect(up.orbits - none.orbits).toBeGreaterThan(1);
    expect(none.orbits - down.orbits).toBeGreaterThan(1);
  }, 120000);

  it('turns the orbit of a misaligned 30 and 20 solar-mass pair round the total angular momentum all the way in', () => {
    // Kidder 1995 (arXiv:gr-qc/9506022) section IV: with radiation the orbit's axis keeps
    // turning round J while J shrinks along it; the turning speeds up as the pair closes.
    const world = spinningPair(0.6, 0.4, tilted(0.9, Math.PI / 3, 0), tilted(0.8, Math.PI / 2, Math.PI / 2), 20);
    const integ = createIntegrator(world, standardForces(), { extra: spinRates(world) });
    const l0 = unit(relative(world).ln);
    const ref = unit(cross(l0, [1, 0, 0]));
    let t = 0;
    let r = 20;
    let turns = 0;
    let last = 0;
    let first = true;
    let maxTilt = 0;
    for (let k = 0; k < 1e6 && r > 6; k++) {
      t += 0.02 * Math.pow(r, 1.5);
      integ.step(t);
      const rel = relative(world);
      r = rel.r;
      const lhat = unit(rel.ln);
      maxTilt = Math.max(maxTilt, Math.acos(Math.min(1, dot(lhat, l0))));
      // Azimuth of the orbit's axis about its first direction.
      const a = Math.atan2(dot(lhat, cross(l0, ref)), dot(lhat, ref));
      if (!first) {
        let d = a - last;
        if (d < -Math.PI) d += 2 * Math.PI;
        if (d > Math.PI) d -= 2 * Math.PI;
        turns += d;
      }
      first = false;
      last = a;
    }
    const s1 = spinOf(world, 0);
    const chi1 = [s1[0] / 0.36, s1[1] / 0.36, s1[2] / 0.36];
    console.log(`30 + 20 from 20 M to 6 M in ${world.t.toFixed(0)} M (${integ.steps} steps): the orbit's axis tilted up to ${(maxTilt * 180 / Math.PI).toFixed(1)} deg and went round ${(turns / (2 * Math.PI)).toFixed(2)} times; spin 1 now (${chi1.map((x) => x.toFixed(3)).join(', ')}), length ${norm(chi1).toFixed(6)}`);
    expect(maxTilt).toBeGreaterThan(0.05);
    expect(Math.abs(norm(chi1) - 0.9)).toBeLessThan(1e-9);
  }, 120000);
});

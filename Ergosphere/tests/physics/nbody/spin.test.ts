// The spin terms of law 3 and the spin precession (plan T07 Rev 6, backlog B1), against Kidder
// 1995 (Phys. Rev. D 52, 821; arXiv:gr-qc/9506022): the total angular momentum, orbit plus
// spins (his equation 2.8), is conserved to the order of the terms; one spin and the orbit turn
// about it at the rate of his equation 2.14; the orbital plane turns about the total; a spin's
// length never changes; and spins along the orbit's axis delay the merger, spins against it
// hasten it (the "hang-up" of Campanelli, Lousto and Zlochower 2006).
import { describe, expect, it } from 'vitest';
import { createIntegrator, diagnosticsInto, DIAG_ANG_MOM, DIAG_SIZE, newton, pnPairs, simplePrecessionRate, spinRates, spinRatesInto, type Force } from '../../../src/physics/nbody';
import { makeWorld } from './world';
import { add3, azimuthAbout, cross, dot, norm, relative, slope, spinOf, spinningPair, sub, tilted, timeToContact, unit, unwrap, type V } from './spinpair';

/** Law 3 without radiation: the terms that conserve energy and angular momentum. */
const conservative = (spins = true): Force[] => [newton(), pnPairs({ radiation: false, spins })];

function totalJ(world: Parameters<typeof diagnosticsInto>[0]): V {
  const d = new Float64Array(DIAG_SIZE);
  diagnosticsInto(world, d);
  return [d[DIAG_ANG_MOM]!, d[DIAG_ANG_MOM + 1]!, d[DIAG_ANG_MOM + 2]!];
}

describe('spin precession equations', () => {
  it('give de Sitter\'s geodetic rate for a light spinning body, at right angles to the spin', () => {
    // Kidder's 2.4a with S2 = 0: Omega_1 = (2 + 3 m2 / (2 m1)) L_N / r^3, L_N = mu x x v. For
    // m1 << m2 this is (3/2) m2 (x x v) / r^3, the geodetic (de Sitter) precession of a
    // gyroscope in orbit; the number asserted is 2.4a's own.
    const world = makeWorld([
      { kind: 'blackhole', mass: 1e-6, pos: [100, 0, 0], vel: [0, 0.1, 0], chi: [0.5, 0, 0] },
      { kind: 'blackhole', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] },
    ]);
    const out = new Float64Array(6);
    spinRatesInto(world, out, () => 1);
    // x x v = 10 z, so Omega = 1.5e-5 z (and chi' = Omega x chi = 0.75e-5 y), to a part in 1e6.
    expect(out[1]! / (1.5e-5 * 0.5)).toBeCloseTo(1, 5);
    expect(out[0]).toBe(0);
    expect(out[2]).toBe(0);
    // The heavy body has no spin: nothing turns it.
    expect([out[3], out[4], out[5]]).toEqual([0, 0, 0]);
  });
});

describe('a misaligned pair of 30 and 20 solar masses, without radiation', () => {
  it('keeps the total angular momentum, orbit plus spins, to the order of the terms', () => {
    // Kidder's 2.8 and 2.9: J = L + S1 + S2. The spin-orbit force (2.2c) and the precession
    // (2.4) are leading order; what is left out is their next order, a relative correction of
    // order m / r (the next-to-leading spin-orbit terms). So the change of J, as a fraction of
    // the angular momentum the spins hand to the orbit, must be first order in m / r: halve
    // when r doubles. With the spin-orbit force left out it would be of order one. Each run
    // lasts the time a spin takes to turn by about one radian.
    const ratios: number[] = [];
    for (const r0 of [30, 60, 120]) {
      const world = spinningPair(0.6, 0.4, tilted(0.9, 1, 0), tilted(0.8, 0.7, 2), r0);
      const integ = createIntegrator(world, conservative(), { extra: spinRates(world) });
      const j0 = totalJ(world);
      const s10 = spinOf(world, 0);
      const s20 = spinOf(world, 1);
      const length1 = norm(s10);
      const time = Math.pow(r0, 3) / ((2 + (1.5 * 0.4) / 0.6) * 0.24 * Math.sqrt(r0));
      let dj = 0;
      let ds = 0;
      for (let k = 1; k <= 200; k++) {
        integ.step((k * time) / 200);
        dj = Math.max(dj, norm(sub(totalJ(world), j0)));
        ds = Math.max(ds, norm(sub(spinOf(world, 0), s10)), norm(sub(spinOf(world, 1), s20)));
        // Each term of 2.4 is Omega x S: the spin's length does not change.
        expect(Math.abs(norm(spinOf(world, 0)) / length1 - 1)).toBeLessThan(1e-10);
      }
      const ratio = dj / ds;
      ratios.push(ratio);
      console.log(`r = ${r0} M: spins moved by ${ds.toFixed(3)} m^2, the total by ${dj.toExponential(2)}, a fraction ${ratio.toExponential(3)} = ${(ratio * r0).toFixed(2)} m / r`);
      expect(ds).toBeGreaterThan(0.15);
      // Measured 3.0 to 3.2 m / r (2026-12-05). The left-out order is the size of L_PN (2.9b),
      // (3 + eta) m / r = 3.24 m / r of L_N, turning with the orbit with nothing to balance it.
      expect(ratio * r0).toBeLessThan(4.5);
    }
    expect(ratios[0]! / ratios[1]!).toBeCloseTo(2, 0);
    expect(Math.abs(ratios[1]! / ratios[2]! - 2)).toBeLessThan(0.15);
    // Without the spin-orbit force the orbit does not take up what the spins give.
    const world = spinningPair(0.6, 0.4, tilted(0.9, 1, 0), tilted(0.8, 0.7, 2), 30);
    const integ = createIntegrator(world, conservative(false), { extra: spinRates(world) });
    const j0 = totalJ(world);
    const s10 = spinOf(world, 0);
    integ.step(Math.pow(30, 3) / (3 * 0.24 * Math.sqrt(30)));
    expect(norm(sub(totalJ(world), j0)) / norm(sub(spinOf(world, 0), s10))).toBeGreaterThan(0.5);
  });
});

describe('simple precession: one spinning body', () => {
  it('turns the spin and the orbit about the total angular momentum at Kidder\'s rate (equation 2.14)', () => {
    // omega_p = |J| (1 + 3 m / m_s) / (2 r^3), with J = L_N + S to lowest order (2.11 to 2.14).
    // The spin's rate follows from 2.4 by itself; the orbit's rate is the test of the spin-orbit
    // force 2.2c. The orbit's axis stays at a fixed angle to J, apart from a small wobble once
    // per orbit (Kidder, after 2.14 and his figure 5).
    const cases: [number, number, number][] = [[0.5, 0.5, 100], [0.5, 0.5, 200], [0.8, 0.2, 100]];
    const orbitErrors: number[] = [];
    for (const [m1, m2, r0] of cases) {
      const world = spinningPair(m1, m2, tilted(0.9, Math.PI / 4, 0), [0, 0, 0], r0);
      const integ = createIntegrator(world, conservative(), { extra: spinRates(world) });
      const j0 = add3(relative(world).ln, spinOf(world, 0));
      const jhat = unit(j0);
      const ref = unit(cross(jhat, [0, 1, 0]));
      const expected = simplePrecessionRate(m1 + m2, m1, norm(j0), r0);
      const quarter = (0.5 * Math.PI) / expected;
      const ts: number[] = [];
      const spinAngles: number[] = [];
      const orbitAngles: number[] = [];
      let tiltMin = Infinity;
      let tiltMax = 0;
      for (let k = 0; k <= 200; k++) {
        integ.step((k * quarter) / 200);
        const ln = relative(world).ln;
        ts.push(world.t);
        spinAngles.push(azimuthAbout(spinOf(world, 0), jhat, ref));
        orbitAngles.push(azimuthAbout(ln, jhat, ref));
        const tilt = Math.acos(dot(unit(ln), jhat));
        tiltMin = Math.min(tiltMin, tilt);
        tiltMax = Math.max(tiltMax, tilt);
      }
      const spinRate = slope(ts, unwrap(spinAngles)) / expected;
      const orbitRate = slope(ts, unwrap(orbitAngles)) / expected;
      orbitErrors.push(orbitRate - 1);
      console.log(`m1 ${m1} (spinning), m2 ${m2}, r ${r0} M: spin turns at ${spinRate.toFixed(5)}, orbit at ${orbitRate.toFixed(5)} of Kidder's rate; orbit's tilt to J ${tiltMin.toFixed(4)} to ${tiltMax.toFixed(4)} rad`);
      expect(Math.abs(spinRate - 1)).toBeLessThan(1e-3);
      // The formula is leading order: the orbit's rate may differ at order m / r.
      expect(Math.abs(orbitRate - 1)).toBeLessThan(0.5 / r0);
      expect(tiltMin).toBeGreaterThan(0.005);
      expect((tiltMax - tiltMin) / tiltMin).toBeLessThan(0.03);
    }
    // And that difference is first order in m / r: it halves from 100 M to 200 M.
    expect(orbitErrors[0]! / orbitErrors[1]!).toBeCloseTo(2, 0);
  });
});

describe('spins along the orbit hold the pair apart longer: the hang-up', () => {
  it('aligned spins merge later than none, and none later than anti-aligned', () => {
    // Campanelli, Lousto and Zlochower 2006, Phys. Rev. D 74, 041501 (arXiv:gr-qc/0604012):
    // equal masses, spins 0.757 along or against the orbit, the same starting orbital frequency
    // M Omega = 0.05. The common horizon formed at 224.5 M (aligned), 161 M (none) and 105.5 M
    // (anti-aligned), after about 3 and 0.9 orbits for the two spinning cases (their table II and
    // section IV). "It is the spin-orbit interaction (attractive/repulsive for --/++
    // configurations respectively) responsible for the longer the stability of the aligned spin
    // binary" (their section V). Law 3 is a series that fails in those last orbits: here the
    // pairs start further out, at M Omega = 12^-1.5 (about 11 M), and the time is to contact.
    const up = timeToContact(Math.pow(12, -1.5), 0.757);
    const none = timeToContact(Math.pow(12, -1.5), 0);
    const down = timeToContact(Math.pow(12, -1.5), -0.757);
    console.log(`From M Omega = 0.024 to contact: aligned ${up.time.toFixed(0)} M (${up.orbits.toFixed(2)} orbits), none ${none.time.toFixed(0)} M (${none.orbits.toFixed(2)}), anti-aligned ${down.time.toFixed(0)} M (${down.orbits.toFixed(2)}). Campanelli et al. from M Omega = 0.05: 224.5, 161, 105.5 M.`);
    expect(up.time).toBeGreaterThan(none.time);
    expect(none.time).toBeGreaterThan(down.time);
    expect(up.orbits).toBeGreaterThan(none.orbits + 0.5);
    expect(none.orbits).toBeGreaterThan(down.orbits + 0.5);
    // The ratios are of the size the numerical-relativity runs show (224.5 / 161 = 1.39 and
    // 161 / 105.5 = 1.53), though from another starting point: a check of size, not a fit.
    expect(up.time / none.time).toBeGreaterThan(1.1);
    expect(up.time / none.time).toBeLessThan(2);
    expect(none.time / down.time).toBeGreaterThan(1.1);
    expect(none.time / down.time).toBeLessThan(2);
  });
});

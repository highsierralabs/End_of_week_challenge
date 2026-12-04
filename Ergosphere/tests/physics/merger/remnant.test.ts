// The remnant fits against the values their papers and the event catalogues publish (plan T24,
// Checks): final spin, radiated energy, the two detected mergers of plan T09's table, and the
// kick.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { SPIN_MAX } from '../../../src/contracts/physics';
import { C_M_S } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { circularOrbit, iscoRadius, kerrHole } from '../../../src/physics/kerr';
import { EQUAL_MASS_FINAL_SPIN, finalSpin, iscoAngularMomentum, iscoEnergy, radiatedFraction, recoil, remnant } from '../../../src/physics/merger';

const Z: Vec3 = [0, 0, 1];
const NONE: Vec3 = [0, 0, 0];
const KM_S = C_M_S / 1000;
/** A circular Newtonian orbit in the xy plane, hole 1 on the +x side of hole 2, turning about +z. */
const orbit = (total: number, r = 10 * total): { pos: Vec3; vel: Vec3 } => ({ pos: [r, 0, 0], vel: [0, Math.sqrt(total / r), 0] });

describe('final spin (Hofmann, Barausse and Rezzolla 2016)', () => {
  it('gives 0.686 for equal masses without spin', () => {
    // Their equation 11: "a_fin = 0.68646 +- 0.00004 measured by the NR simulations of Scheel
    // et al. (2009)", which the fit is built to reproduce. Plan T24 asks for 0.686 within 0.002.
    const a = finalSpin(1, 1, NONE, NONE, Z);
    expect(a).toBeCloseTo(0.68646, 10);
    expect(a).toBeCloseTo(EQUAL_MASS_FINAL_SPIN, 14);
    expect(Math.abs(a - 0.686)).toBeLessThan(0.002);
    expect(finalSpin(30, 30, NONE, NONE, [1, 0, 0])).toBeCloseTo(0.68646, 10);
  });

  it('has the test-particle limit of the paper', () => {
    // Their equation 10: without spin, a_fin = 2 sqrt(3) nu - 3.87 nu^2 + O(nu^3) is expected,
    // and "the fitted value is k00 about -3.82". The slope at small nu must be 2 sqrt(3).
    const q = 1e-4;
    const nu = q / (1 + q) ** 2;
    const a = finalSpin(1, q, NONE, NONE, Z);
    expect(a / nu).toBeCloseTo(2 * Math.sqrt(3), 2);
    expect((a - 2 * Math.sqrt(3) * nu) / (nu * nu)).toBeCloseTo(-3.82, 1);
    // Their equation 1: a light body adds nu (L_ISCO - 2 a E_ISCO) to a spinning hole.
    const a1 = 0.6;
    const spun = finalSpin(1, q, [0, 0, a1], NONE, Z);
    expect((spun - a1) / nu).toBeCloseTo(iscoAngularMomentum(a1) - 2 * a1 * iscoEnergy(a1), 2);
  });

  it('uses the same innermost stable orbit as the Kerr module', () => {
    // The papers' closed forms at the orbit (their equations 2 and 3) against plan T02's
    // general circular-orbit energy and angular momentum at the same radius.
    for (const a of [-0.9, -0.3, 0, 0.5, 0.95]) {
      const hole = kerrHole(1, Math.abs(a));
      const sense = a >= 0 ? 1 : -1;
      const orb = circularOrbit(iscoRadius(hole, sense), hole, sense);
      expect(iscoEnergy(a)).toBeCloseTo(orb.energy, 6);
      expect(iscoAngularMomentum(a)).toBeCloseTo(Math.abs(orb.lz), 5);
    }
    // No spin: E = sqrt(8/9), L = 2 sqrt(3) (r = 6).
    expect(iscoEnergy(0)).toBeCloseTo(Math.sqrt(8 / 9), 12);
    expect(iscoAngularMomentum(0)).toBeCloseTo(2 * Math.sqrt(3), 12);
  });

  it('rises with aligned spins, falls with opposed ones, and does not care which hole is called 1', () => {
    const up = finalSpin(1, 1, [0, 0, 0.8], [0, 0, 0.8], Z);
    const down = finalSpin(1, 1, [0, 0, -0.8], [0, 0, -0.8], Z);
    expect(up).toBeGreaterThan(0.85);
    expect(up).toBeLessThan(1);
    expect(down).toBeLessThan(0.5);
    expect(finalSpin(3, 1, [0.1, 0.2, 0.3], [0.5, -0.1, 0.2], Z)).toBeCloseTo(finalSpin(1, 3, [0.5, -0.1, 0.2], [0.1, 0.2, 0.3], Z), 12);
  });
});

describe('radiated energy (Barausse, Morozova and Rezzolla 2012)', () => {
  it('is 4.8 percent of the total mass for equal masses without spin', () => {
    // Their equation 12: p0 = 0.04827 +- 0.00039, the equal-mass non-spinning value of their
    // equation 18. Plan T24 asks for 4.8 percent within 0.3 points.
    const f = radiatedFraction(1, 1, NONE, NONE, Z);
    expect(f).toBeCloseTo(0.04827, 10);
    expect(Math.abs(100 * f - 4.8)).toBeLessThan(0.3);
  });

  it('is 9.95 percent at most, for two aligned maximal spins', () => {
    // Their section 2: "the maximum value for the radiated energy predicted by our fit, i.e.,
    // 9.95% of the total mass of the binary at infinite separation when a1 = a2 = 1".
    expect(100 * radiatedFraction(1, 1, [0, 0, 1], [0, 0, 1], Z)).toBeCloseTo(9.95, 1);
  });

  it('has the test-particle limit: the binding energy at the last stable orbit', () => {
    // Their equation 1: E_rad / M = [1 - E_ISCO(a)] nu; without spin 1 - sqrt(8/9) = 0.0572.
    const q = 1e-5;
    const nu = q / (1 + q) ** 2;
    expect(radiatedFraction(1, q, NONE, NONE, Z) / nu).toBeCloseTo(1 - Math.sqrt(8 / 9), 4);
    expect(radiatedFraction(1, q, [0, 0, 0.9], NONE, Z) / nu).toBeCloseTo(1 - iscoEnergy(0.9), 4);
  });
});

describe('the remnant of a detected merger', () => {
  it('GW150914: about 63 solar masses spinning at 0.68', () => {
    // Plan T09's record (GWTC-1, Abbott et al. 2019, table III): 35.6 and 30.6 solar masses,
    // effective spin -0.01, remnant 63.1 (+3.4, -3.0) and 0.69 (+0.05, -0.04), radiated 3.1
    // (+0.4, -0.4). The discovery paper gave 62 +- 4 and 0.67 (+0.05, -0.07). The two spins were
    // not measured singly; with the effective spin consistent with zero they are taken as zero.
    const event = KNOWN_HOLES.find((h) => h.id === 'gw150914')!.merger!;
    const m1 = event.primary.mass.value;
    const m2 = event.secondary.mass.value;
    const rem = remnant(m1, m2, NONE, NONE, orbit(m1 + m2));
    console.log(`GW150914: remnant ${rem.mass.toFixed(2)} Msun, spin ${rem.spin.toFixed(4)}, radiated ${rem.radiated.toFixed(2)} Msun, kick ${(rem.kickSpeed * KM_S).toFixed(1)} km/s`);
    expect(rem.mass).toBeGreaterThan(event.remnant.mass.value - event.remnant.mass.minus!);
    expect(rem.mass).toBeLessThan(event.remnant.mass.value + event.remnant.mass.plus!);
    expect(rem.spin).toBeGreaterThan(event.remnant.spin.value - event.remnant.spin.minus!);
    expect(rem.spin).toBeLessThan(event.remnant.spin.value + event.remnant.spin.plus!);
    expect(Math.abs(rem.radiated - event.radiatedEnergy!.value)).toBeLessThan(event.radiatedEnergy!.minus!);
    // The discovery paper's rounder numbers.
    expect(Math.abs(rem.mass - 62)).toBeLessThan(4);
    expect(rem.spin).toBeGreaterThan(0.67 - 0.07);
    expect(rem.spin).toBeLessThan(0.67 + 0.05);
    // What the notes say.
    expect(rem.mass).toBeCloseTo(63, 0);
    expect(rem.spin).toBeCloseTo(0.68, 2);
    expect(rem.outsideCalibration).toBe(false);
    expect(rem.modelled).toBe(true);
    // The spin is along the orbit's axis.
    expect(rem.chi[2]).toBeCloseTo(rem.spin, 12);
  });

  it('GW190521: about 142 solar masses spinning at about 0.72', () => {
    // Plan T09's record (Abbott et al. 2020, table I): 85 and 66 solar masses with spins 0.69
    // and 0.73 of unmeasured direction, effective spin 0.08, remnant 142 (+28, -16) and 0.72
    // (+0.09, -0.12). An effective spin near zero with large spins means they lie near the
    // orbital plane: both are tilted by the one angle that gives the effective spin, and the
    // angle between them in the plane, which nobody measured, is tried at four values.
    const event = KNOWN_HOLES.find((h) => h.id === 'gw190521')!.merger!;
    const m1 = event.primary.mass.value;
    const m2 = event.secondary.mass.value;
    const a1 = event.primary.spin!.value;
    const a2 = event.secondary.spin!.value;
    const cosTilt = (event.effectiveSpin.value * (m1 + m2)) / (m1 * a1 + m2 * a2);
    const sinTilt = Math.sqrt(1 - cosTilt * cosTilt);
    for (const between of [0, Math.PI / 2, Math.PI, 1.5 * Math.PI]) {
      const chi1: Vec3 = [a1 * sinTilt, 0, a1 * cosTilt];
      const chi2: Vec3 = [a2 * sinTilt * Math.cos(between), a2 * sinTilt * Math.sin(between), a2 * cosTilt];
      const rem = remnant(m1, m2, chi1, chi2, orbit(m1 + m2));
      console.log(`GW190521, spins ${((between * 180) / Math.PI).toFixed(0)} deg apart in the plane: remnant ${rem.mass.toFixed(1)} Msun, spin ${rem.spin.toFixed(3)}, kick ${(rem.kickSpeed * KM_S).toFixed(0)} km/s`);
      expect(rem.mass).toBeGreaterThan(event.remnant.mass.value - event.remnant.mass.minus!);
      expect(rem.mass).toBeLessThan(event.remnant.mass.value + event.remnant.mass.plus!);
      expect(rem.spin).toBeGreaterThan(event.remnant.spin.value - event.remnant.spin.minus!);
      expect(rem.spin).toBeLessThan(event.remnant.spin.value + event.remnant.spin.plus!);
    }
  });
});

describe('recoil (Gerosa and Kesden 2016, equations 44 to 47)', () => {
  const kick = (q: number, chi1: Vec3, chi2: Vec3): ReturnType<typeof recoil> => recoil(1, q, chi1, chi2, Z, [1, 0, 0]);

  it('without spin peaks at about 175 km/s near mass ratio 0.36', () => {
    // Gonzalez et al. 2007, abstract and results: "a maximum kick of 175.2 +- 11 km/s is
    // achieved for eta = 0.195 +- 0.005", "(q = 0.36 +- 0.03)".
    let best = 0;
    let bestQ = 0;
    for (let q = 0.1; q <= 1; q += 0.001) {
      const v = kick(q, NONE, NONE).speed * KM_S;
      if (v > best) {
        best = v;
        bestQ = q;
      }
    }
    console.log(`largest kick without spin: ${best.toFixed(1)} km/s at mass ratio ${bestQ.toFixed(3)}`);
    expect(best).toBeCloseTo(175.2, 0);
    expect(Math.abs(bestQ - 0.36)).toBeLessThan(0.03);
    const eta = bestQ / (1 + bestQ) ** 2;
    expect(Math.abs(eta - 0.195)).toBeLessThan(0.005);
  });

  it('is zero for equal masses without spin, and for equal aligned spins', () => {
    expect(kick(1, NONE, NONE).speed).toBe(0);
    expect(kick(1, [0, 0, 0.9], [0, 0, 0.9]).speed).toBeCloseTo(0, 15);
    // The whole remnant: zero kick for the plan's first check.
    expect(remnant(20, 20, NONE, NONE, orbit(40)).kickSpeed).toBe(0);
  });

  it('is thousands of km/s for equal masses with opposite spins in the orbital plane', () => {
    // Gerosa and Kesden 2016, after equation 47: V11 = 3677.76 km/s multiplies the in-plane
    // part of Delta, which is 1 for maximal opposite spins; "a maximum kick velocity of about
    // 0.017c, about 5000 km/s" needs partly aligned spins as well. Campanelli et al. 2007 found
    // 1830 km/s at spins 0.5 in a simulation and scaled it "to nearly 4000 km/s for maximally
    // spinning holes".
    const s = SPIN_MAX;
    const along = kick(1, [s, 0, 0], [-s, 0, 0]);
    console.log(`superkick at the best phase: ${(along.speed * KM_S).toFixed(0)} km/s along the axis`);
    expect(along.speed * KM_S).toBeCloseTo(3677.76 * s, 6);
    expect(Math.abs(along.kick[2]) * KM_S).toBeCloseTo(3677.76 * s, 6);
    // A quarter of an orbit later the same pair gets nothing: the phase decides.
    const across = kick(1, [0, s, 0], [0, -s, 0]);
    expect(across.speed * KM_S).toBeLessThan(1e-9);
    expect(across.speedPeak * KM_S).toBeCloseTo(3677.76 * s, 6);
    // Half the spin, half the kick: Campanelli et al.'s simulated 1830 km/s at spins 0.5.
    expect(kick(1, [0.5, 0, 0], [-0.5, 0, 0]).speed * KM_S).toBeCloseTo(1839, 0);
    // The largest the formula gives anywhere: spins tilted towards the axis ("hang-up").
    let most = 0;
    for (let tilt = 0; tilt <= Math.PI / 2; tilt += 0.01) {
      const v = kick(1, [Math.sin(tilt), 0, Math.cos(tilt)], [-Math.sin(tilt), 0, Math.cos(tilt)]).speed;
      most = Math.max(most, v);
    }
    console.log(`largest kick of the formula: ${(most * KM_S).toFixed(0)} km/s = ${most.toFixed(4)} c`);
    expect(most).toBeGreaterThan(0.016);
    expect(most).toBeLessThan(0.018);
  });

  it('opposes the mass kick when the heavier hole spins the way of the orbit', () => {
    // Equation 44 with zeta = 145 degrees: the in-plane spin term is more than a right angle
    // from the mass term, so a positive Delta_parallel lowers the kick and a negative one
    // raises it.
    const plain = kick(0.5, NONE, NONE).speed;
    expect(kick(0.5, [0, 0, 0.3], NONE).speed).toBeLessThan(plain);
    expect(kick(0.5, [0, 0, -0.3], NONE).speed).toBeGreaterThan(plain);
    // And the answer does not depend on which hole is called 1.
    const a = recoil(1, 0.5, [0.2, 0.1, -0.3], [0, 0.4, 0.1], Z, [1, 0, 0]);
    const b = recoil(0.5, 1, [0, 0.4, 0.1], [0.2, 0.1, -0.3], Z, [-1, 0, 0]);
    expect(b.speed).toBeCloseTo(a.speed, 14);
    expect(b.kick[0]).toBeCloseTo(a.kick[0], 14);
    expect(b.kick[2]).toBeCloseTo(a.kick[2], 14);
  });
});

describe('remnant: ranges and odd inputs', () => {
  it('flags what is outside the fits and never returns a NaN', () => {
    expect(remnant(10, 1, NONE, NONE, orbit(11)).outsideCalibration).toBe(true);
    expect(remnant(10, 5, [0, 0, 0.99], NONE, orbit(15)).outsideCalibration).toBe(true);
    // Head-on: no orbital angular momentum.
    const headOn = remnant(10, 10, NONE, NONE, { pos: [30, 0, 0], vel: [-0.1, 0, 0] });
    expect(headOn.outsideCalibration).toBe(true);
    for (const q of [1, 2, 3, 10, 30, 100, 1e4]) {
      for (const s of [0, 0.5, SPIN_MAX]) {
        for (const dir of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [0.6, 0, 0.8]] as Vec3[]) {
          const chi: Vec3 = [dir[0] * s, dir[1] * s, dir[2] * s];
          const rem = remnant(q, 1, chi, [-chi[1], chi[0], -chi[2]], orbit(q + 1));
          const all = [rem.mass, rem.spin, rem.radiated, rem.kickSpeed, ...rem.chi, ...rem.kick];
          expect(all.every(Number.isFinite)).toBe(true);
          expect(rem.spin).toBeLessThanOrEqual(SPIN_MAX);
          expect(rem.mass).toBeLessThan(q + 1);
          expect(rem.mass).toBeGreaterThan(0.85 * (q + 1));
          expect(rem.mass + rem.radiated).toBeCloseTo(q + 1, 10);
        }
      }
    }
    const nothing = remnant(5, 0, [0, 0, 0.3], NONE, orbit(5));
    expect(nothing.modelled).toBe(false);
    expect(nothing.mass).toBe(5);
    expect(nothing.chi).toEqual([0, 0, 0.3]);
    expect(Number.isFinite(remnant(NaN, 1, NONE, NONE, orbit(1)).mass)).toBe(true);
  });
});

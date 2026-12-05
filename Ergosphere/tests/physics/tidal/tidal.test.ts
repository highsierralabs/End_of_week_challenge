// Tidal radius, Hills mass (plain and relativistic), mass loss and fates, against the numbers
// the cited papers print.
import { describe, expect, it } from 'vitest';
import { SPIN_MAX } from '../../../src/contracts/physics';
import { fromSim, toSim } from '../../../src/contracts/units';
import { KNOWN_HOLES, STAR_TYPES, inSimUnits } from '../../../src/data/index';
import { circularOrbit, horizonRadius, kerrHole, marginallyBoundRadius } from '../../../src/physics/kerr/index';
import {
  BETA_THRESHOLDS,
  FATES,
  betaThresholds,
  fate,
  hillsMass,
  hillsMassRelativistic,
  massLossFraction,
  penetrationFactor,
  tidalRadius,
  type TidalStar,
} from '../../../src/physics/tidal/index';

const RSUN = toSim(1, 'rsun');
const starOf = (id: string): TidalStar => {
  const t = STAR_TYPES.find((s) => s.id === id)!;
  return { mass: inSimUnits(t.mass), radius: inSimUnits(t.radius), polytrope: t.polytrope };
};

describe('the tidal radius', () => {
  it('of the Sun at Sagittarius A* is about three quarters of an astronomical unit', () => {
    // By hand, with the mass of plan T09's table (GRAVITY Collaboration 2022: 4.297e6 solar
    // masses): r_t = R_sun (4.297e6)^(1/3) = 162.58 R_sun = 162.58 x 6.957e8 m = 1.1311e11 m
    // = 0.7561 au (1 au = 1.495978707e11 m).
    const hole = KNOWN_HOLES.find((h) => h.id === 'sgr-a-star')!;
    const mass = inSimUnits(hole.mass);
    expect(mass).toBe(4.297e6);
    const rt = tidalRadius(mass, 1, RSUN);
    expect(fromSim(rt, 'au')).toBeCloseTo(0.7561, 3);
    expect(rt / RSUN).toBeCloseTo(162.58, 1);
    // About 9 times the horizon's radius, 2M.
    expect(rt / (2 * mass)).toBeCloseTo(8.9, 1);
  });

  it('scales as the star\'s radius and the cube root of the mass ratio, and is zero without a tide', () => {
    expect(tidalRadius(8e6, 1, 3)).toBeCloseTo(600, 9);
    expect(tidalRadius(1e6, 8, 3)).toBeCloseTo(150, 9);
    expect(tidalRadius(0, 1, 1)).toBe(0);
    expect(tidalRadius(1e6, 0, 1)).toBe(0);
    expect(tidalRadius(1e6, 1, Number.NaN)).toBe(0);
    expect(penetrationFactor(100, 50)).toBe(2);
    expect(penetrationFactor(100, 0)).toBe(Infinity);
    expect(penetrationFactor(0, 50)).toBe(0);
  });
});

describe('the Hills mass', () => {
  it('for the Sun is 1.1e8 solar masses', () => {
    // Kesden 2012 (arXiv:1109.6329), eq. 1: M_max = (c^3 / sqrt(m*)) (R* / 2G)^(3/2)
    // = 1.1e8 M_sun (m*/M_sun)^(-1/2) (R*/R_sun)^(3/2).
    const m = hillsMass(1, RSUN);
    expect(m / 1e8).toBeCloseTo(1.14, 2);
    expect(Math.abs(m / 1.1e8 - 1)).toBeLessThan(0.05);
    // The tidal radius is the horizon radius at that mass: the definition.
    expect(tidalRadius(m, 1, RSUN) / (2 * m)).toBeCloseTo(1, 12);
    // The scaling of the same equation.
    expect(hillsMass(4, RSUN) / m).toBeCloseTo(0.5, 12);
    expect(hillsMass(1, 4 * RSUN) / m).toBeCloseTo(8, 12);
    expect(hillsMass(0, RSUN)).toBe(0);
  });

  it('for a white dwarf is near 2e5 solar masses, less for a heavy one', () => {
    // A white dwarf of 0.6 solar masses and 0.012 solar radii, a common size (chosen for this
    // test, not from a table): (0.012 x 471,142 / 2)^(3/2) / sqrt(0.6) = 1.94e5.
    expect(hillsMass(0.6, 0.012 * RSUN) / 1e5).toBeCloseTo(1.94, 1);
    // Sirius B from plan T09's table (Bond et al. 2017: 1.018 solar masses, 0.008098 solar radii).
    const sirius = starOf('white-dwarf');
    expect(hillsMass(sirius.mass, sirius.radius) / 1e4).toBeCloseTo(8.3, 1);
  });

  it('grows with spin as the horizon shrinks', () => {
    const still = hillsMass(1, RSUN, 0);
    // Horizon M (1 + sqrt(1 - chi^2)): half the radius at full spin, so 2^(3/2) times the mass.
    expect(hillsMass(1, RSUN, 1) / still).toBeCloseTo(Math.pow(2, 1.5), 12);
    expect(hillsMass(1, RSUN, 0.5) / still).toBeCloseTo(Math.pow(2 / (1 + Math.sqrt(0.75)), 1.5), 12);
    expect(hillsMass(1, RSUN, -0.5)).toBe(hillsMass(1, RSUN, 0.5));
    for (const chi of [0, 0.3, 0.9, SPIN_MAX]) {
      const m = hillsMass(1, RSUN, chi);
      expect(tidalRadius(m, 1, RSUN) / horizonRadius(kerrHole(m, chi))).toBeCloseTo(1, 12);
    }
  });
});

describe('the relativistic Hills mass', () => {
  const scale = Math.sqrt(RSUN ** 3);

  it('is Mummery\'s closed forms without spin and at full spin', () => {
    // Mummery 2024 (arXiv:2312.00557), eq. 70: sqrt(5 R*^3 c^6 / (64 G^3 m*)) at spin 0;
    // eq. 69: sqrt(5 R*^3 c^6 / (G^3 m*)) at spin 1 in the equatorial plane; a factor 8 apart.
    expect(hillsMassRelativistic(1, RSUN, 0) / scale).toBeCloseTo(Math.sqrt(5 / 64), 12);
    expect(hillsMassRelativistic(1, RSUN, 1) / scale).toBeCloseTo(Math.sqrt(5), 12);
    // eq. 64 at an intermediate spin: 1 / (1 + sqrt(1 - chi))^3.
    expect(hillsMassRelativistic(1, RSUN, 0.75) / scale).toBeCloseTo(Math.sqrt(5) / 1.5 ** 3, 12);
    // For the Sun: 9.0e7 and 7.2e8 solar masses.
    expect(hillsMassRelativistic(1, RSUN, 0) / 1e7).toBeCloseTo(9.04, 2);
    expect(hillsMassRelativistic(1, RSUN, 1) / 1e8).toBeCloseTo(7.23, 2);
    expect(hillsMassRelativistic(1, RSUN, SPIN_MAX) / 1e8).toBeCloseTo(6.34, 2);
  });

  it('agrees with the numbers Kesden quotes', () => {
    // Kesden 2012, abstract: spin raises the limit for solarlike stars "to about 7e8" solar
    // masses. Section II: a white dwarf of about one solar mass and 0.01 solar radii "could be
    // tidally disrupted by a maximally spinning" hole "as massive as 1e6" solar masses.
    expect(Math.abs(hillsMassRelativistic(1, RSUN, 1) / 7e8 - 1)).toBeLessThan(0.05);
    const dwarf = hillsMassRelativistic(1, 0.01 * RSUN, 1);
    expect(dwarf).toBeGreaterThan(5e5);
    expect(dwarf).toBeLessThan(1.5e6);
  });

  it('is where the tidal stretch on the marginally bound orbit equals the star\'s surface gravity', () => {
    // Rebuilt from the Kerr module: the stretch eigenvalue of the tidal tensor on an equatorial
    // orbit is (2 M / r^3) (1 + 3 K / (2 r^2)), K = (L_z - a E)^2 (Kesden 2012, eq. 9 and the
    // sentence after it), on the orbit of energy 1 at the marginally bound radius.
    const star = { mass: 0.7, radius: 0.9 * RSUN };
    for (const [chi, sense] of [[0, 1], [0.5, 1], [0.9, 1], [0.6, -1]] as const) {
      const mass = hillsMassRelativistic(star.mass, star.radius, chi, sense);
      const hole = kerrHole(mass, chi);
      const r = marginallyBoundRadius(hole, sense);
      const orbit = circularOrbit(r, hole, sense);
      expect(orbit.energy).toBeCloseTo(1, 9);
      const k = (orbit.lz - hole.a * orbit.energy) ** 2;
      const stretch = ((2 * mass) / r ** 3) * (1 + (3 * k) / (2 * r * r));
      expect((stretch * star.radius) / (star.mass / star.radius ** 2)).toBeCloseTo(1, 8);
    }
    // Against the spin it is smaller than with it.
    expect(hillsMassRelativistic(1, RSUN, 0.9, -1)).toBeLessThan(hillsMassRelativistic(1, RSUN, 0));
    expect(hillsMassRelativistic(1, RSUN, -0.9, 1)).toBe(hillsMassRelativistic(1, RSUN, 0.9, -1));
  });
});

describe('mass loss in a pass', () => {
  it('uses the thresholds of Guillochon and Ramirez-Ruiz', () => {
    // Guillochon and Ramirez-Ruiz 2013 (arXiv:1206.2350): section 3.1, stars are destroyed for
    // beta >= 0.9 (gamma = 5/3) and beta >= 1.85 (gamma = 4/3); section 2.1, their grids start
    // at 0.5 and 0.6 and no mass is lost below.
    expect(BETA_THRESHOLDS['1.5']).toEqual({ onset: 0.5, full: 0.9 });
    expect(BETA_THRESHOLDS['3']).toEqual({ onset: 0.6, full: 1.85 });
    expect(betaThresholds(3).full).toBe(1.85);
    expect(betaThresholds(1.5).full).toBe(0.9);
  });

  it('follows their fits between the thresholds', () => {
    // Their eqs. A3, A9 and A10. Worked by hand at one point each:
    //   C_4/3(1) = exp[(12.996 - 31.149 + 12.865) / (1 - 5.3232 + 6.4262)] = exp(-5.288 / 2.103) = 0.0809
    //   C_5/3(0.7) = exp[(3.1647 - 4.46439 + 1.558053) / (1 - 2.38959 + 1.206184)] = exp(0.258363 / -0.183406) = 0.2445
    expect(massLossFraction(1, 3)).toBeCloseTo(0.0809, 3);
    expect(massLossFraction(0.7, 1.5)).toBeCloseTo(0.2445, 3);
    // Nothing below the onset, everything from the full-disruption value, and the fits join
    // those ends: under a thousandth at the onset, within five percent of all of it at the top.
    for (const n of [1.5, 3] as const) {
      const { onset, full } = betaThresholds(n);
      expect(massLossFraction(onset - 0.01, n)).toBe(0);
      expect(massLossFraction(onset, n)).toBeLessThan(1e-3);
      expect(massLossFraction(full - 1e-6, n)).toBeGreaterThan(0.95);
      expect(massLossFraction(full, n)).toBe(1);
      expect(massLossFraction(5, n)).toBe(1);
      let last = 0;
      for (let b = onset; b < full; b += 0.01) {
        const f = massLossFraction(b, n);
        expect(f).toBeGreaterThanOrEqual(last);
        expect(f).toBeLessThanOrEqual(1);
        last = f;
      }
    }
    expect(massLossFraction(Number.NaN, 3)).toBe(0);
  });
});

describe('the fate of a star', () => {
  const sun = starOf('g-dwarf');
  const redDwarf = starOf('m-dwarf');
  const million = kerrHole(1e6, 0);

  it('is one of four words', () => {
    expect(FATES).toEqual(['untouched', 'partial', 'disrupted', 'swallowed-whole']);
  });

  it('over a table of encounters', () => {
    const rt = tidalRadius(million.mass, sun.mass, sun.radius);
    // A grazing pass: nothing happens.
    expect(fate(sun, million, rt / 0.3)).toBe('untouched');
    expect(fate(sun, million, rt / 0.59)).toBe('untouched');
    // The Sun-like star of plan T09's table is an n = 3 polytrope. At beta = 1 such a star
    // loses about 8 percent of its mass and its core survives; it is destroyed from 1.85
    // (Guillochon and Ramirez-Ruiz 2013, section 3.1 and eq. A10).
    expect(sun.polytrope).toBe(3);
    expect(fate(sun, million, rt)).toBe('partial');
    expect(fate(sun, million, rt / 1.84)).toBe('partial');
    expect(fate(sun, million, rt / 1.85)).toBe('disrupted');
    expect(fate(sun, million, rt / 3)).toBe('disrupted');
    // A star of the same size stirred all the way through (n = 1.5) is destroyed at beta = 1.
    expect(fate({ ...sun, polytrope: 1.5 }, million, rt)).toBe('disrupted');
    const rtDwarf = tidalRadius(million.mass, redDwarf.mass, redDwarf.radius);
    expect(redDwarf.polytrope).toBe(1.5);
    expect(fate(redDwarf, million, rtDwarf)).toBe('disrupted');
    expect(fate(redDwarf, million, rtDwarf / 0.7)).toBe('partial');
    expect(fate(redDwarf, million, rtDwarf / 0.49)).toBe('untouched');
    // An orbit that plunges into a hole of a million solar masses: the tidal radius (47 M) is
    // far outside the horizon, so the star is torn on the way in.
    expect(fate(sun, million, 3 * million.mass)).toBe('disrupted');
    expect(fate(sun, million, 0)).toBe('disrupted');
  });

  it('is swallowed whole by a hole of a billion solar masses', () => {
    const billion = kerrHole(1e9, 0);
    // The tidal radius, 0.47 M, is inside the horizon at 2 M (Hills 1975).
    expect(tidalRadius(billion.mass, sun.mass, sun.radius)).toBeLessThan(horizonRadius(billion));
    expect(fate(sun, billion, 0)).toBe('swallowed-whole');
    expect(fate(sun, billion, 3.9 * billion.mass)).toBe('swallowed-whole');
    // A pass that stays outside the marginally bound orbit at 4 M feels nothing.
    expect(fate(sun, billion, 6 * billion.mass)).toBe('untouched');
  });

  it('depends on spin and on the direction of the orbit near the limit', () => {
    // 2e8 solar masses is above the Hills mass without spin (1.1e8) and below it at spin 0.998.
    const mass = 2e8;
    expect(hillsMass(sun.mass, sun.radius, 0)).toBeLessThan(mass);
    expect(hillsMass(sun.mass, sun.radius, SPIN_MAX)).toBeGreaterThan(mass);
    expect(fate(sun, kerrHole(mass, 0), 2 * mass)).toBe('swallowed-whole');
    expect(fate(sun, kerrHole(mass, SPIN_MAX), 1.05 * mass, 1)).toBe('disrupted');
    // With the spin a star can pass at 2 M and fly on; against it, that orbit plunges.
    const fast = kerrHole(1e6, SPIN_MAX);
    const rt = tidalRadius(1e6, sun.mass, sun.radius);
    expect(marginallyBoundRadius(fast, 1)).toBeLessThan(2e6);
    expect(marginallyBoundRadius(fast, -1)).toBeGreaterThan(5e6);
    expect(fate(sun, fast, 5e6, 1)).toBe('disrupted');
    expect(rt / 5e6).toBeGreaterThan(1.85);
    expect(fate({ ...sun, radius: sun.radius / 10 }, fast, 5e6, 1)).toBe('partial');
    expect(fate({ ...sun, radius: sun.radius / 10 }, fast, 5e6, -1)).toBe('disrupted');
  });

  it('follows the integrated orbit when told whether it plunges (Rev 2, review finding 4)', () => {
    // A unit hole and a body at x = 8 M moving at (-0.6547, 0.5770, 0) c: the geodesic integration
    // (plan T22's geodesicPeriapsis) turns round at 3.5 M, inside the marginally bound 4 M, because
    // the orbit is unbound. A star whose tidal radius is 1 M passes it at beta = 0.29: untouched.
    const unit = kerrHole(1, 0);
    const small: TidalStar = { mass: 1, radius: 1, polytrope: 1.5 };
    expect(tidalRadius(1, 1, 1)).toBe(1);
    // Without the flag the radius test alone calls it a plunge (the old answer).
    expect(fate(small, unit, 3.500004)).toBe('swallowed-whole');
    expect(fate(small, unit, 3.500004, 1, false)).toBe('untouched');
    expect(fate(small, unit, 3.500004, 1, true)).toBe('swallowed-whole');
    // A periapsis of 0 is a plunge whatever the flag says.
    expect(fate(small, unit, 0, 1, false)).toBe('swallowed-whole');
  });

  it('is untouched when there is no star or no hole to speak of', () => {
    expect(fate({ mass: 0, radius: 1, polytrope: 3 }, million, 10)).toBe('untouched');
    expect(fate(sun, kerrHole(0, 0), 10)).toBe('untouched');
    expect(fate(sun, million, Infinity)).toBe('untouched');
  });
});

describe('when the tidal picture applies at all (Rev 4, visitor QA)', () => {
  it('needs the hole at least TIDAL_MASS_RATIO_MIN times heavier than the star', async () => {
    const { TIDAL_MASS_RATIO_MIN, tidalApplies, tidalRadius } = await import('../../../src/physics/tidal/index');
    expect(TIDAL_MASS_RATIO_MIN).toBe(10);
    expect(tidalApplies(1e6, 1)).toBe(true);
    expect(tidalApplies(10, 1)).toBe(true);
    expect(tidalApplies(10, 1.01)).toBe(false);
    expect(tidalApplies(10, 20)).toBe(false);
    expect(tidalApplies(0, 1)).toBe(false);
    // At the limit the tidal radius is only 10^(1/3) = 2.15 stellar radii: the star is not small against it.
    expect(tidalRadius(10, 1, 1)).toBeCloseTo(Math.cbrt(10), 12);
  });
});
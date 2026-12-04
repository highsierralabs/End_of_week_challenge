// Peters' formulas for an orbit that radiates gravitational waves: the rates, the merger time
// and the published numbers they must reproduce (plan T07, Checks, "Orbits").
import { describe, expect, it } from 'vitest';
import { DAY_S, SIM_LENGTH_M, SIM_TIME_S } from '../../../src/contracts/units';
import {
  gwFrequencyCircular, mergerTime, mergerTimeCircular, orbitalPeriod, periapsisAdvancePerOrbit, periodDecayRate, petersBeta, petersDaDt, petersDeDt,
  petersEnhancement, petersSemiMajorAxis, petersShape, semiMajorAxisForPeriod, separationForGwFrequency, separationForMergerIn,
} from '../../../src/physics/orbits';

describe('the rates', () => {
  it('give the Hulse-Taylor pulsar the published period decay', () => {
    // Weisberg and Huang 2016 (arXiv:1606.02744): equation 22 with their measured period
    // (table 2: 0.322997448918 d), eccentricity (0.6171340) and masses (abstract: 1.438 and
    // 1.390 suns) gives (-2.40263 +/- 0.00005) x 10^-12. The masses are quoted to four digits,
    // so the formula can be checked here to a few parts in ten thousand.
    const period = (0.322997448918 * DAY_S) / SIM_TIME_S;
    const pDot = periodDecayRate(period, 0.6171340, 1.438, 1.390);
    expect(Math.abs(pDot / -2.40263e-12 - 1)).toBeLessThan(5e-4);
    // The same number from da/dt and Kepler's third law: dP/P = (3/2) da/a.
    const a = semiMajorAxisForPeriod(period, 2.828);
    expect((1.5 * period * petersDaDt(a, 0.6171340, 1.438, 1.390)) / a).toBeCloseTo(pDot, 22);
    // And its eccentricity changes at the rate the same paper prints (equation 19):
    // (de/dt) / e = -2.9e-17 per second.
    const perSecond = petersDeDt(a, 0.6171340, 1.438, 1.390) / 0.6171340 / SIM_TIME_S;
    expect(perSecond / -2.9e-17).toBeCloseTo(1, 1);
  });

  it('have the eccentricity factor of Peters and Mathews', () => {
    // (1 + 73/24 e^2 + 37/96 e^4) / (1 - e^2)^(7/2): 1 for a circle, 11.86 at the Hulse-Taylor
    // eccentricity.
    expect(petersEnhancement(0)).toBe(1);
    expect(petersEnhancement(0.6171340)).toBeCloseTo(11.857, 2);
  });

  it('trace the path a(e) that the closed form describes', () => {
    // The closed form a = c0 g(e) must satisfy da/de = (da/dt) / (de/dt) everywhere: its
    // logarithmic slope, by a centred difference, against the ratio of the two rates.
    for (const e of [0.01, 0.2, 0.5, 0.8, 0.95]) {
      const h = 1e-6;
      const slope = (Math.log(petersShape(e + h)) - Math.log(petersShape(e - h))) / (2 * h);
      const a = 7;
      expect(slope / (petersDaDt(a, e, 1, 2) / petersDeDt(a, e, 1, 2) / a)).toBeCloseTo(1, 7);
    }
    expect(petersSemiMajorAxis(0.3, 10, 0.3)).toBeCloseTo(10, 13);
    expect(petersSemiMajorAxis(0.1, 10, 0.6)).toBeLessThan(10);
  });
});

describe('time to merge', () => {
  it('is a0^4 / (4 beta) for a circle, and scales as the fourth power of the size', () => {
    expect(mergerTimeCircular(10, 1, 1)).toBeCloseTo(1e4 / (4 * 25.6), 10);
    expect(petersBeta(2, 3)).toBeCloseTo(12.8 * 6 * 5, 12);
    expect(mergerTime(20, 0.4, 1, 2) / mergerTime(10, 0.4, 1, 2)).toBeCloseTo(16, 10);
    // An orbit that is almost a circle takes almost the circular time.
    expect(mergerTime(10, 1e-6, 1, 1) / mergerTimeCircular(10, 1, 1)).toBeCloseTo(1, 9);
    expect(mergerTime(10, 0, 1, 1)).toBe(mergerTimeCircular(10, 1, 1));
  });

  it('agrees with integrating the two rates step by step', () => {
    // The merger-time integral against a direct fourth-order Runge-Kutta integration of
    // da/dt and de/dt down to a thousandth of the starting size. By then the orbit is a circle
    // to a part in a hundred, and the little time left is the circular formula's.
    for (const e0 of [0.1, 0.6171340, 0.9, 0.99]) {
      const m1 = 1.4;
      const m2 = 1.3;
      let a = 1000;
      let e = e0;
      let t = 0;
      const rhs = (aa: number, ee: number): [number, number] => [petersDaDt(aa, ee, m1, m2), petersDeDt(aa, ee, m1, m2)];
      while (a > 1) {
        const [k1a, k1e] = rhs(a, e);
        // A step that shrinks the orbit by half a percent.
        const dt = (0.005 * a) / Math.abs(k1a);
        const [k2a, k2e] = rhs(a + 0.5 * dt * k1a, e + 0.5 * dt * k1e);
        const [k3a, k3e] = rhs(a + 0.5 * dt * k2a, e + 0.5 * dt * k2e);
        const [k4a, k4e] = rhs(a + dt * k3a, e + dt * k3e);
        a += (dt * (k1a + 2 * k2a + 2 * k3a + k4a)) / 6;
        e += (dt * (k1e + 2 * k2e + 2 * k3e + k4e)) / 6;
        t += dt;
      }
      expect(e).toBeLessThan(0.02);
      expect(mergerTime(1000, e0, m1, m2) / (t + mergerTimeCircular(a, m1, m2))).toBeCloseTo(1, 6);
    }
    // An eccentric orbit merges much sooner than a circular one of the same size.
    expect(mergerTime(1000, 0.9, 1, 1)).toBeLessThan(0.01 * mergerTimeCircular(1000, 1, 1));
  });

  it('gives the Hulse-Taylor pulsar about 300 million years', () => {
    // The well-known figure for PSR B1913+16; here it is a consequence of the formulas above
    // and the pulsar's measured orbit, not an independent check (the paper does not print it).
    const period = (0.322997448918 * DAY_S) / SIM_TIME_S;
    const a = semiMajorAxisForPeriod(period, 2.828);
    const years = (mergerTime(a, 0.6171340, 1.438, 1.390) * SIM_TIME_S) / (365.25 * DAY_S);
    expect(years).toBeGreaterThan(2.9e8);
    expect(years).toBeLessThan(3.1e8);
  });

  it('is about 0.2 s for GW150914 from the frequency at which it entered the detectors\' band', () => {
    // Abbott et al. 2016, Phys. Rev. Lett. 116, 061102 (arXiv:1602.03837): "Over 0.2 s, the
    // signal increases in frequency and amplitude in about 8 cycles from 35 to 150 Hz, where the
    // amplitude reaches a maximum", from black holes of 36 and 29 solar masses at redshift 0.09
    // (so 1.09 times heavier as the detector sees them), and "equal Newtonian point masses
    // orbiting at this frequency [75 Hz] would be only about 350 km apart" for a total mass of
    // 70 suns. (Plan T07 says "from 350 km is about 0.2 s"; the paper's 0.2 s runs from 35 Hz,
    // where the holes are about 1,000 km apart. From 350 km Peters' time is 4 milliseconds.)
    const z = 1.09;
    const m1 = 36 * z;
    const m2 = 29 * z;
    const hz = (f: number): number => f * SIM_TIME_S;
    const km = (r: number): number => (r * SIM_LENGTH_M) / 1e3;
    const from35 = separationForGwFrequency(hz(35), m1 + m2);
    const from150 = separationForGwFrequency(hz(150), m1 + m2);
    expect(gwFrequencyCircular(from35, m1 + m2)).toBeCloseTo(hz(35), 12);
    const seconds = (mergerTimeCircular(from35, m1, m2) - mergerTimeCircular(from150, m1, m2)) * SIM_TIME_S;
    // The lowest-order formula gives 0.16 s for the paper's "over 0.2 s".
    expect(seconds).toBeGreaterThan(0.14);
    expect(seconds).toBeLessThan(0.22);
    // The paper's 350 km: two equal masses totalling 70 suns with an orbital frequency of 75 Hz.
    expect(km(separationForGwFrequency(hz(150), 70))).toBeCloseTo(350, -1);
    // From there the formula leaves a few milliseconds, about one last orbit.
    const last = mergerTimeCircular(separationForGwFrequency(hz(150), 70), 35, 35) * SIM_TIME_S;
    expect(last).toBeGreaterThan(0.002);
    expect(last).toBeLessThan(0.006);
    // And the inverse: the separation that merges in a given time.
    expect(separationForMergerIn(mergerTimeCircular(from35, m1, m2), m1, m2) / from35).toBeCloseTo(1, 12);
    expect(mergerTime(separationForMergerIn(5e4, 3, 2, 0.7), 0.7, 3, 2) / 5e4).toBeCloseTo(1, 10);
  });
});

describe('periapsis advance', () => {
  it('is 6 pi M / (a (1 - e^2)) per orbit: 4.2 degrees a year for the Hulse-Taylor pulsar', () => {
    // Weisberg and Huang 2016, table 2: mean rate of periastron advance 4.226585 degrees per
    // year (their equation 16 is the same formula written with the period).
    const period = (0.322997448918 * DAY_S) / SIM_TIME_S;
    const a = semiMajorAxisForPeriod(period, 2.828);
    const perOrbit = periapsisAdvancePerOrbit(a, 0.6171340, 2.828);
    const degreesPerYear = ((perOrbit * 180) / Math.PI) * ((365.25 * DAY_S) / SIM_TIME_S / orbitalPeriod(a, 2.828));
    expect(degreesPerYear / 4.226585).toBeCloseTo(1, 3);
  });
});

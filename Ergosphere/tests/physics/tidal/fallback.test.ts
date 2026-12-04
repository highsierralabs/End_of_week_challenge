// The debris predictions against the formulas of the cited papers and their worked numbers,
// and the measured fallback rate against the law it should reproduce.
import { describe, expect, it } from 'vitest';
import { fromSim, toSim } from '../../../src/contracts/units';
import { eddingtonAccretionRate } from '../../../src/physics/disk/index';
import {
  energySpread,
  fallbackFromParticles,
  fallbackRate,
  fallbackSlope,
  mostBoundReturnTime,
  peakFallbackEddington,
  peakFallbackRate,
  returnTime,
  tidalRadius,
} from '../../../src/physics/tidal/index';

const RSUN = toSim(1, 'rsun');
const HOLE = 1e6;

describe('the spread of orbital energy', () => {
  it('is the hole\'s potential difference across the star at the tidal radius', () => {
    // Stone, Sari and Loeb 2013 (arXiv:1210.3374), eq. 3 with k = 1: G M R* / r_t^2, which with
    // r_t = R* (M / m*)^(1/3) is (G m* / R*) (M / m*)^(1/3).
    const de = energySpread(HOLE, 1, RSUN);
    const rt = tidalRadius(HOLE, 1, RSUN);
    expect(de).toBeCloseTo((HOLE * RSUN) / (rt * rt), 18);
    expect(de / ((1 / RSUN) * 100)).toBeCloseTo(1, 12);
    expect(energySpread(0, 1, RSUN)).toBe(0);
  });
});

describe('the return of the debris', () => {
  it('begins about 41 days after the Sun is disrupted by a hole of a million solar masses', () => {
    // From the formula: t_min = (pi / sqrt 2) sqrt(R*^3 / (G m*)) sqrt(M / m*). For the Sun,
    // sqrt(R^3 / GM) = sqrt((6.957e8 m)^3 / 1.3271244e20 m^3 s^-2) = 1592.9 s, so
    // t_min = 2.22144 x 1592.9 s x 1000 = 3.5385e6 s = 40.95 days. (The plan's figure, 41 days,
    // is the cross-check.)
    const t = mostBoundReturnTime(HOLE, 1, RSUN);
    expect(fromSim(t, 'd')).toBeCloseTo(40.95, 1);
    expect(Math.abs(fromSim(t, 'd') - 41)).toBeLessThan(0.1);
    // It grows as the square root of the hole's mass.
    expect(mostBoundReturnTime(4 * HOLE, 1, RSUN) / t).toBeCloseTo(2, 12);
  });

  it('follows Kepler\'s third law', () => {
    // Lodato, King and Pringle 2009 (arXiv:0810.1288), eq. 1: E = -(1/2) (2 pi G M / T)^(2/3).
    for (const period of [1e9, 3e11]) {
      const binding = 0.5 * Math.pow((2 * Math.PI * HOLE) / period, 2 / 3);
      expect(returnTime(HOLE, binding) / period).toBeCloseTo(1, 12);
    }
    // The same as a circular orbit of radius a = G M / (2 |E|): T = 2 pi sqrt(a^3 / G M).
    const a = 5e8;
    expect(returnTime(HOLE, HOLE / (2 * a))).toBeCloseTo(2 * Math.PI * Math.sqrt(a ** 3 / HOLE), 3);
    expect(returnTime(HOLE, 0)).toBe(Infinity);
    expect(returnTime(HOLE, -1)).toBe(Infinity);
  });

  it('falls off as t^(-5/3) and brings back half the star', () => {
    // Lodato, King and Pringle 2009, eq. 2, with a flat dM/dE = m* / (2 Delta E).
    const tMin = mostBoundReturnTime(HOLE, 1, RSUN);
    const peak = peakFallbackRate(HOLE, 1, RSUN);
    expect(peak).toBeCloseTo(1 / (3 * tMin), 18);
    expect(fallbackRate(tMin, HOLE, 1, RSUN)).toBe(peak);
    expect(fallbackRate(0.99 * tMin, HOLE, 1, RSUN)).toBe(0);
    expect(fallbackRate(8 * tMin, HOLE, 1, RSUN) / peak).toBeCloseTo(1 / 32, 12);
    expect(Math.log(fallbackRate(100 * tMin, HOLE, 1, RSUN) / fallbackRate(10 * tMin, HOLE, 1, RSUN)) / Math.log(10)).toBeCloseTo(-5 / 3, 12);
    // The integral from t_min onward: (m / (3 t_min)) t_min (3/2) = m / 2.
    let sum = 0;
    const steps = 200000;
    for (let i = 0; i < steps; i++) {
      // Substituting t = t_min / s^(3/2) turns the tail into a finite range in s.
      const s = (i + 0.5) / steps;
      const t = tMin / Math.pow(s, 1.5);
      sum += fallbackRate(t, HOLE, 1, RSUN) * ((1.5 * tMin) / Math.pow(s, 2.5)) * (1 / steps);
    }
    expect(sum).toBeCloseTo(0.5, 6);
    // In familiar units: about 3 solar masses a year at the peak.
    expect(peak * toSim(1, 'yr')).toBeCloseTo(2.97, 2);
  });

  it('peaks far above the Eddington rate for a hole of a million solar masses', () => {
    // The disk module's Eddington rate without spin (efficiency 0.0572) is about 0.039 solar
    // masses a year for 1e6 solar masses; 2.97 / 0.0388 = 77.
    const ratio = peakFallbackEddington(HOLE, 1, RSUN);
    expect(ratio).toBeCloseTo(peakFallbackRate(HOLE, 1, RSUN) / eddingtonAccretionRate(HOLE, 0), 9);
    expect(ratio).toBeGreaterThan(75);
    expect(ratio).toBeLessThan(78);
    // Peak rate goes as M^(-1/2), the Eddington rate as M: the ratio as M^(-3/2).
    expect(peakFallbackEddington(100 * HOLE, 1, RSUN) / ratio).toBeCloseTo(1e-3, 9);
    expect(peakFallbackEddington(0, 1, RSUN)).toBe(0);
  });
});

describe('the fallback measured from particles', () => {
  const de = energySpread(HOLE, 1, RSUN);
  const tMin = mostBoundReturnTime(HOLE, 1, RSUN);
  const count = 200000;
  const energies = new Float64Array(count);
  const masses = new Float64Array(count).fill(1 / count);
  // A flat distribution of energy between -Delta E and +Delta E: the frozen-in picture.
  for (let i = 0; i < count; i++) energies[i] = de * ((2 * (i + 0.5)) / count - 1);

  it('has the slope -5/3 for a flat distribution of energies', () => {
    const curve = fallbackFromParticles(energies, masses, HOLE, { bins: 40, tMin, tMax: 1000 * tMin });
    expect(curve.boundMass).toBeCloseTo(0.5, 9);
    expect(curve.unboundMass).toBeCloseTo(0.5, 9);
    // Rees 1988 as corrected by Phinney 1989: dM/dt proportional to t^(-5/3).
    expect(Math.abs(fallbackSlope(curve, 2 * tMin, 300 * tMin) + 5 / 3)).toBeLessThan(0.02);
    expect(Math.abs(fallbackSlope(curve, tMin, 20 * tMin) + 5 / 3)).toBeLessThan(0.02);
    // And the analytic rate itself, bin by bin, where a bin holds many particles.
    for (let k = 0; k < 20; k++) {
      // The mean of the law over a bin, from its integral.
      const a = curve.edges[k]!;
      const b = curve.edges[k + 1]!;
      const mean = (0.5 * Math.pow(tMin, 2 / 3) * (Math.pow(a, -2 / 3) - Math.pow(b, -2 / 3))) / (b - a);
      expect(curve.rate[k]! / mean).toBeCloseTo(1, 2);
    }
  });

  it('finds its own range and ignores what is not bound', () => {
    const curve = fallbackFromParticles(energies, masses, HOLE);
    expect(curve.t.length).toBe(32);
    expect(curve.edges[0]! / tMin).toBeCloseTo(1, 4);
    expect(curve.edges[32]! / curve.edges[0]!).toBeCloseTo(1000, 9);
    const none = fallbackFromParticles([1e-6, 2e-6, Number.NaN], [1, 1, 1], HOLE);
    expect(none.boundMass).toBe(0);
    expect(none.unboundMass).toBe(2);
    expect(Array.from(none.rate).every((r) => r === 0)).toBe(true);
    expect(fallbackSlope(none, 0, Infinity)).toBe(0);
    expect(Number.isFinite(fallbackSlope(curve, 1e30, 2e30))).toBe(true);
  });
});

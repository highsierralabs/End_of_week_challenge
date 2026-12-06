import { describe, expect, it } from 'vitest';
import { STANDARD_ROCK_RANGE } from '../../src/data/range-table';
import {
  MAX_TABLE_OPACITY, MIN_DETECTABLE_OPACITY, altitudeLengthM, createFluxTable, createRng, hashSeed, horizontalFlux,
  integralIntensity, kineticForRange, kineticOf, minMomentum, momentumOf, normal, poisson, pressureAnomalies, rangeOf,
  spectrum, typicalPressureHpa, verticalSpectrum, weatherDays, weatherFactor,
} from '../../src/physics';

describe('the sky', () => {
  it('vertical intensity above 1 GeV/c is the textbook 70 m^-2 s^-1 sr^-1', () => {
    const value = integralIntensity(1, 1);
    console.log(`vertical intensity above 1 GeV/c: ${value.toFixed(2)} m^-2 s^-1 sr^-1`);
    expect(Math.abs(value / 70.2 - 1)).toBeLessThan(0.02);
  });

  it('flux through a horizontal square metre at sea level', () => {
    const value = horizontalFlux(0);
    console.log(`flux through a horizontal m^2 above 1 GeV/c: ${value.toFixed(1)} m^-2 s^-1`);
    expect(value).toBeGreaterThan(100);
    expect(value).toBeLessThan(200);
  });

  it('agrees with the Hebbeker-Timmermans vertical spectrum within 30%', () => {
    for (const [p, fit] of [[10, 1.19], [100, 2.59e-3], [1000, 1.52e-6]] as const) {
      const ratio = verticalSpectrum(p) / fit;
      console.log(`Reyna / Hebbeker-Timmermans at ${p} GeV/c: ${ratio.toFixed(3)}`);
      expect(Math.abs(ratio - 1)).toBeLessThan(0.3);
    }
  });

  it('zenith dependence is I = cos^3 Iv(p cos)', () => {
    expect(spectrum(20, 0.5)).toBeCloseTo(0.125 * verticalSpectrum(10), 10);
    expect(spectrum(20, 0)).toBe(0);
    expect(spectrum(20, -0.3)).toBe(0);
  });

  it('rises with altitude by exp(h / L(p))', () => {
    expect(altitudeLengthM(0)).toBe(4900);
    expect(altitudeLengthM(10)).toBe(12400);
    const ratio = integralIntensity(1, 1, 1500) / integralIntensity(1, 1, 0);
    console.log(`vertical intensity at 1500 m over sea level: ${ratio.toFixed(3)}`);
    expect(ratio).toBeGreaterThan(Math.exp(1500 / altitudeLengthM(100)));
    expect(ratio).toBeLessThan(Math.exp(1500 / altitudeLengthM(1)));
  });
});

describe('range in rock', () => {
  it('is exact at every node of the table', () => {
    for (const [t, r] of STANDARD_ROCK_RANGE) {
      expect(rangeOf(t) / r).toBeCloseTo(1, 10);
      expect(kineticForRange(r) / t).toBeCloseTo(1, 10);
    }
  });

  it('interpolates in log-log between nodes', () => {
    expect(rangeOf(Math.sqrt(10 * 12))).toBeCloseTo(Math.sqrt(4920 * 5828), 6);
  });

  it('gives the least momentum, never below the threshold', () => {
    expect(minMomentum(0)).toBe(1);
    expect(minMomentum(100)).toBe(1);
    expect(MIN_DETECTABLE_OPACITY).toBeGreaterThan(441.8);
    expect(MIN_DETECTABLE_OPACITY).toBeLessThan(553.4);
    expect(minMomentum(40840)).toBeCloseTo(momentumOf(100), 8);
    expect(momentumOf(kineticOf(3))).toBeCloseTo(3, 12);
  });
});

describe('the flux table', () => {
  const start = performance.now();
  const table = createFluxTable(0);
  const buildMs = performance.now() - start;

  it('builds fast', () => {
    const again = performance.now();
    createFluxTable(1700);
    const ms = performance.now() - again;
    console.log(`flux table build: first ${buildMs.toFixed(0)} ms, again ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(500); // the aim is about 150 ms; the margin is for a loaded CI machine
  });

  it('matches the direct integral between its nodes', () => {
    for (const c of [0.037, 0.11, 0.333, 0.62, 0.873, 0.999]) {
      for (const x of [100, 777, 3210, 12345, 88888, 3e5]) {
        const exact = integralIntensity(minMomentum(x), c);
        expect(Math.abs(table.flux(c, x) / exact - 1)).toBeLessThan(0.01);
      }
    }
    const high = createFluxTable(2000);
    expect(Math.abs(high.flux(0.7, 5000) / integralIntensity(minMomentum(5000), 0.7, 2000) - 1)).toBeLessThan(0.01);
  });

  it('falls with opacity and is flat below the threshold', () => {
    for (const c of [0.05, 0.4, 1]) {
      let last = table.flux(c, MIN_DETECTABLE_OPACITY);
      expect(table.flux(c, 0)).toBe(last);
      for (let x = 600; x < MAX_TABLE_OPACITY; x *= 1.17) {
        const f = table.flux(c, x);
        expect(f).toBeLessThan(last);
        expect(f).toBeGreaterThan(0);
        last = f;
      }
    }
  });

  it('is zero at and below the horizon', () => {
    expect(table.flux(0.02, 1000)).toBe(0);
    expect(table.flux(0, 0)).toBe(0);
    expect(table.flux(-0.5, 0)).toBe(0);
    expect(table.dLnFluxDh(-0.5, 0)).toBe(0);
    expect(table.opacityFor(0, 1)).toBeNaN();
  });

  it('opacityFor inverts flux within 1%', () => {
    for (const c of [0.021, 0.1, 0.45, 0.81, 1]) {
      for (let x = 600; x < MAX_TABLE_OPACITY; x *= 1.31) {
        expect(Math.abs(table.opacityFor(c, table.flux(c, x)) / x - 1)).toBeLessThan(0.01);
      }
    }
    expect(table.opacityFor(0.8, 1e9)).toBe(MIN_DETECTABLE_OPACITY);
    expect(table.opacityFor(0.8, 0)).toBe(MAX_TABLE_OPACITY);
  });

  it('knows how the flux changes with altitude', () => {
    const lower = createFluxTable(-50);
    const upper = createFluxTable(50);
    for (const [c, x] of [[1, 0], [0.5, 3000], [0.8, 50000]] as const) {
      const numeric = Math.log(upper.flux(c, x) / lower.flux(c, x)) / 100;
      expect(table.dLnFluxDh(c, x) / numeric).toBeCloseTo(1, 3);
    }
    expect(table.dLnFluxDh(1, 0)).toBeGreaterThan(table.dLnFluxDh(1, 50000));
  });
});

describe('weather', () => {
  it('replays the record as anomalies about its mean', () => {
    const anomalies = pressureAnomalies();
    expect(anomalies).toHaveLength(weatherDays().length);
    expect(anomalies.length).toBeGreaterThan(180);
    expect(anomalies.reduce((s, a) => s + a, 0) / anomalies.length).toBeCloseTo(0, 9);
    expect(Math.max(...anomalies.map(Math.abs))).toBeLessThan(20);
  });

  it('more pressure, fewer muons, about 0.1% per hPa', () => {
    expect(typicalPressureHpa(0)).toBeCloseTo(1013.25, 6);
    const table = createFluxTable(0);
    const factor = weatherFactor(table.dLnFluxDh(1, 0), 1, 0);
    const percent = (1 - factor) * 100;
    console.log(`barometric coefficient, vertical, unshielded: -${percent.toFixed(3)} % per hPa`);
    expect(percent).toBeGreaterThan(0.05);
    expect(percent).toBeLessThan(0.2);
    expect(weatherFactor(table.dLnFluxDh(1, 0), -10, 0)).toBeGreaterThan(1);
    expect(weatherFactor(table.dLnFluxDh(1, 0), 0, 0)).toBe(1);
  });
});

describe('random numbers', () => {
  it('the same seed gives the same sequence, another seed another', () => {
    const a = createRng(1234);
    const b = createRng(1234);
    const c = createRng(1235);
    const first = Array.from({ length: 20 }, () => a());
    expect(Array.from({ length: 20 }, () => b())).toEqual(first);
    expect(Array.from({ length: 20 }, () => c())).not.toEqual(first);
    for (const x of first) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(hashSeed('ab', 'c')).not.toBe(hashSeed('a', 'bc'));
    expect(createRng(0.5)()).not.toBe(createRng(0.25)());
  });

  it('is uniform and the normal numbers are normal', () => {
    const rng = createRng(99);
    const n = 200_000;
    let sum = 0;
    let s2 = 0;
    for (let i = 0; i < n; i++) sum += rng();
    expect(sum / n).toBeCloseTo(0.5, 2);
    for (let i = 0; i < n; i++) s2 += normal(rng) ** 2;
    expect(s2 / n).toBeCloseTo(1, 1);
  });

  it('Poisson numbers have the right mean and variance from tiny to huge means', () => {
    for (const [mean, seed] of [[0.03, 1], [0.7, 2], [4, 3], [9.9, 4], [10, 5], [37, 6], [800, 7], [1e5, 8], [1e9, 9]] as const) {
      const rng = createRng(seed);
      const n = 200_000;
      let sum = 0;
      let sq = 0;
      for (let i = 0; i < n; i++) {
        const k = poisson(mean, rng);
        sum += k - mean;
        sq += (k - mean) ** 2;
      }
      const m = sum / n;
      expect(Math.abs(m)).toBeLessThan(5 * Math.sqrt(mean / n));
      const variance = sq / n - m * m;
      // the sample variance of a Poisson has relative error sqrt((2 + 1/mean) / n)
      expect(Math.abs(variance / mean - 1)).toBeLessThan(5 * Math.sqrt((2 + 1 / mean) / n));
    }
    expect(poisson(0, createRng(1))).toBe(0);
    expect(poisson(-3, createRng(1))).toBe(0);
  });

  it('Poisson probabilities near the switch of method', () => {
    for (const mean of [9.999, 10.001]) {
      const rng = createRng(42);
      const n = 400_000;
      const histogram = new Array<number>(40).fill(0);
      for (let i = 0; i < n; i++) histogram[Math.min(39, poisson(mean, rng))]! += 1;
      let p = Math.exp(-mean);
      for (let k = 0; k < 25; k++) {
        expect(Math.abs(histogram[k]! - n * p)).toBeLessThan(5 * Math.sqrt(n * p) + 3);
        p *= mean / (k + 1);
      }
    }
  });
});

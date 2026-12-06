// Cases found by an independent review of src/physics.
import { describe, expect, it } from 'vitest';
import {
  MAX_TABLE_OPACITY, MIN_DETECTABLE_OPACITY, createFluxTable, createRng, integralIntensity, poisson,
} from '../../src/physics';

describe('poisson at the edges', () => {
  it('a draw as near to 1 as a uniform number gets does not run to the cap', () => {
    const top = 1 - 2 ** -53;
    for (const mean of [0.01, 0.1, 1, 5, 9.99]) {
      const k = poisson(mean, () => top);
      // the number with a tail probability below 1.1e-16
      expect(k).toBeLessThan(mean + 40);
      expect(k).toBeGreaterThan(mean);
    }
    expect(poisson(0.1, () => top)).toBeLessThan(15);
    expect(poisson(0.1, () => 0)).toBe(0);
  });

  it('is a normal number of the right mean and spread from a mean of 1e9 up, without loss', () => {
    for (const mean of [1e9, 1e12, 1e15]) {
      const rng = createRng(11);
      const n = 100_000;
      let sum = 0;
      let sq = 0;
      for (let i = 0; i < n; i++) {
        const d = poisson(mean, rng) - mean;
        sum += d;
        sq += d * d;
      }
      expect(Number.isInteger(poisson(mean, rng))).toBe(true);
      expect(Math.abs(sum / n)).toBeLessThan(5 * Math.sqrt(mean / n));
      expect(Math.abs(sq / n / mean - 1)).toBeLessThan(5 * Math.sqrt(2 / n));
    }
  });

  it('is exact just below that, with the right variance', () => {
    const rng = createRng(3);
    const mean = 9.9e8;
    const n = 200_000;
    let sq = 0;
    for (let i = 0; i < n; i++) sq += (poisson(mean, rng) - mean) ** 2;
    expect(Math.abs(sq / n / mean - 1)).toBeLessThan(5 * Math.sqrt(2 / n));
  });
});

describe('the sky above the cutoff, and the slope of the table', () => {
  it('has no intensity above the momentum the integral stops at', () => {
    expect(integralIntensity(2e6, 1)).toBe(0);
    expect(integralIntensity(1e6, 1)).toBe(0);
    expect(integralIntensity(1e5, 1)).toBeGreaterThan(0);
  });

  it('gives the slope of ln F in opacity, zero where the count does not depend on it', () => {
    const table = createFluxTable(0);
    for (const c of [0.2, 0.6, 1]) {
      for (const x of [700, 3000, 20_000, 200_000]) {
        const h = x * 0.002;
        const numeric = (Math.log(table.flux(c, x + h)) - Math.log(table.flux(c, x - h))) / (2 * h);
        expect(table.dLnFluxDOpacity(c, x) / numeric).toBeCloseTo(1, 2);
        expect(table.dLnFluxDOpacity(c, x)).toBeLessThan(0);
      }
    }
    expect(table.dLnFluxDOpacity(0.7, 0)).toBe(0);
    expect(table.dLnFluxDOpacity(0.7, MIN_DETECTABLE_OPACITY)).toBe(0);
    expect(table.dLnFluxDOpacity(0.7, 300)).toBe(0);
    expect(table.dLnFluxDOpacity(0.7, 2 * MAX_TABLE_OPACITY)).toBe(0);
    expect(table.dLnFluxDOpacity(0.01, 5000)).toBe(0);
  });

  it('holds the flux at the table ends, as it says', () => {
    const table = createFluxTable(0);
    expect(table.flux(0.5, 2 * MAX_TABLE_OPACITY)).toBe(table.flux(0.5, MAX_TABLE_OPACITY));
    expect(table.flux(0.5, 100)).toBe(table.flux(0.5, MIN_DETECTABLE_OPACITY));
    // the horizon cutoff is a choice: the spectrum itself is not zero there
    expect(table.flux(0.02, 0)).toBe(0);
    expect(table.flux(0.0201, 0)).toBeGreaterThan(0);
  });
});

// What the Validation page says about the game's "sigma" (plan T08): it is a likelihood (deviance)
// score, equal to the Gaussian number of sigma for large counts and not a calibrated significance.
// The numbers quoted on the page are computed here from the formulas the game uses.
import { describe, expect, it } from 'vitest';
import { signedDeviance } from '../../src/analysis';
import { poissonLogRatio } from '../../src/analysis/hypothesis';

/** P(N >= k) for a Poisson mean m. */
function poissonTail(k: number, m: number): number {
  let sum = 0;
  let term = Math.exp(-m);
  for (let i = 0; i < k; i++) {
    sum += term;
    term *= m / (i + 1);
  }
  return 1 - sum;
}

/** The standard normal upper tail quantile, by bisection on the complementary error function. */
function normalQuantile(upperTail: number): number {
  const erfc = (x: number): number => {
    // Abramowitz and Stegun 7.1.26: absolute error under 1.5e-7
    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
    return x >= 0 ? y : 2 - y;
  };
  let lo = 0;
  let hi = 10;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (0.5 * erfc(mid / Math.SQRT2) > upperTail) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

describe('the scores called sigma', () => {
  it('equal the Gaussian number of sigma for large counts', () => {
    const mu = 10000;
    const n = 10300;
    expect(signedDeviance(n, mu)).toBeCloseTo((n - mu) / Math.sqrt(mu), 1);
    expect(signedDeviance(mu - 200, mu)).toBeCloseTo(-2, 1);
  });

  it('give 1.883 for one bin of null mean 1, candidate mean 2 and 4 counts, where the exact tail of the null gives about 2.07', () => {
    const llr = poissonLogRatio(4, 1, 2);
    const score = Math.sign(llr) * Math.sqrt(2 * Math.abs(llr));
    expect(score).toBeCloseTo(1.883, 3);
    // the exact one-sided tail of 4 or more counts when the mean is 1, expressed in Gaussian sigma
    const tail = poissonTail(4, 1);
    expect(tail).toBeCloseTo(0.019, 3);
    expect(normalQuantile(tail)).toBeCloseTo(2.07, 1);
    expect(normalQuantile(tail)).toBeGreaterThan(score);
  });

  it('can still be large for very small expected counts: 3 counts where 1e-8 were expected score 10.5', () => {
    expect(signedDeviance(3, 1e-8)).toBeCloseTo(10.54, 1);
    // while one stray muon where 0.01 were expected scores 2.7 (the Gaussian rule would say 9.9)
    expect(signedDeviance(1, 0.01)).toBeCloseTo(2.69, 1);
  });
});

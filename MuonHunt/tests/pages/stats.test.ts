// The maths of the evidence pages (plan T08): the weighted line fit, the binomial interval, the
// observatory fit against numbers computed independently, and the small formatters and ticks.
import { describe, expect, it } from 'vitest';
import { niceTicks, formatLog, formatNumber, withAlpha } from '../../src/pages/charts';
import { millions, minus, percentDifference, sci, sig, signed, superscript, withError } from '../../src/pages/format';
import { CASCADE_EXCLUDED, MIN_COVERAGE, PUBLISHED_FIT, fitObservatory, missingDates, observatoryDays } from '../../src/pages/observatory';
import { lineAt, median, upperBoundNoEvents, weightedLineFit, wilson } from '../../src/pages/stats';

describe('weightedLineFit', () => {
  it('recovers an exact line and its textbook error', () => {
    const fit = weightedLineFit([0, 1, 2].map((x) => ({ x, y: 1 + 2 * x, sigma: 1 })));
    expect(fit.slope).toBeCloseTo(2, 12);
    expect(fit.intercept).toBeCloseTo(1, 12);
    expect(fit.chi2).toBeCloseTo(0, 12);
    expect(fit.dof).toBe(1);
    // equal weights: sigma_slope = sigma / sqrt(sum (x - mean)^2) = 1 / sqrt(2)
    expect(fit.slopeError).toBeCloseTo(Math.SQRT1_2, 12);
    expect(fit.correlation).toBeCloseTo(1, 12);
  });

  it('weights points by 1 / sigma^2', () => {
    // the third point is far off the line y = x but has a huge error: it must hardly pull the fit
    const heavy = weightedLineFit([
      { x: 0, y: 0, sigma: 0.1 }, { x: 1, y: 1, sigma: 0.1 }, { x: 2, y: 2, sigma: 0.1 }, { x: 3, y: 9, sigma: 100 },
    ]);
    expect(heavy.slope).toBeCloseTo(1, 2);
    const flat = weightedLineFit([
      { x: 0, y: 0, sigma: 1 }, { x: 1, y: 1, sigma: 1 }, { x: 2, y: 2, sigma: 1 }, { x: 3, y: 9, sigma: 1 },
    ]);
    expect(flat.slope).toBeGreaterThan(2);
  });

  it('gives the error of the line, smallest at the weighted mean x', () => {
    const fit = weightedLineFit([0, 1, 2, 3, 4].map((x) => ({ x, y: x, sigma: 0.5 })));
    expect(lineAt(fit, 2).y).toBeCloseTo(2, 12);
    expect(lineAt(fit, 2).error).toBeLessThan(lineAt(fit, 4).error);
    expect(lineAt(fit, 2).error).toBeCloseTo(Math.sqrt(1 / fit.sumWeights), 12);
  });

  it('refuses fewer than three points', () => {
    expect(() => weightedLineFit([{ x: 0, y: 0, sigma: 1 }, { x: 1, y: 1, sigma: 1 }])).toThrow();
  });
});

describe('wilson and median', () => {
  it('bounds a rate of zero from above by z^2 / (n + z^2)', () => {
    const w = wilson(0, 60);
    expect(w.low).toBe(0);
    expect(w.high).toBeCloseTo(1.96 ** 2 / (60 + 1.96 ** 2), 12);
  });

  it('is centered on the rate for a middling count and stays inside 0 to 1', () => {
    const w = wilson(10, 40);
    expect(w.low).toBeLessThan(0.25);
    expect(w.high).toBeGreaterThan(0.25);
    expect(wilson(40, 40).high).toBeLessThanOrEqual(1);
  });

  it('takes the median of finite numbers only', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([NaN, 5, Infinity])).toBe(5);
    expect(Number.isNaN(median([]))).toBe(true);
  });
});

describe('the observatory fit', () => {
  const days = observatoryDays();
  const fit = fitObservatory(days);

  it('uses the post-settling days with at least 90 % coverage', () => {
    expect(days).toHaveLength(190);
    expect(days.filter((d) => d.used)).toHaveLength(179);
    for (const d of days) expect(d.used).toBe(!d.settling && d.coverage >= MIN_COVERAGE);
    expect(days[0]!.day).toBe(0);
    expect(days[189]!.date).toBe('2026-11-26');
    // 191 calendar days from 20 May to 26 November, one of them missing from the file
    expect(days[189]!.day).toBe(190);
  });

  it('matches an independent computation of the same selection (Python, weighted least squares)', () => {
    // coefficient -0.35955 %/hPa, formal error 0.027749, chi2/dof 1.26018, computed outside this code
    expect(fit.days).toBe(179);
    expect(fit.coefficient).toBeCloseTo(-0.35955, 4);
    expect(fit.errorFormal).toBeCloseTo(0.027749, 5);
    expect(fit.chi2PerDof).toBeCloseTo(1.26018, 4);
    expect(fit.errorScaled).toBeCloseTo(0.027749 * Math.sqrt(1.26018), 5);
  });

  it("is a reproduction of the observatory's published -0.363 +- 0.032, and differs from the documented -0.25", () => {
    console.log(`observatory fit: ${fit.coefficient.toFixed(4)} +- ${fit.errorScaled.toFixed(4)} %/hPa from ${fit.days} days (published ${PUBLISHED_FIT.coefficient} +- ${PUBLISHED_FIT.error}, ${PUBLISHED_FIT.days} days)`);
    expect(Math.abs(fit.coefficient - PUBLISHED_FIT.coefficient)).toBeLessThan(0.5 * PUBLISHED_FIT.error);
    expect(fit.errorScaled).toBeGreaterThan(0.02);
    expect(fit.errorScaled).toBeLessThan(0.045);
    expect(fit.differenceFromPublished).toBeCloseTo(fit.coefficient - PUBLISHED_FIT.coefficient, 12);
    expect(fit.differenceFromDocumented).toBeCloseTo(fit.coefficient + 0.25, 12);
    expect(fit.pressureRangeHpa[0]).toBeGreaterThan(830);
    expect(fit.pressureRangeHpa[1]).toBeLessThan(860);
    // no significance is attached to a difference of slopes: the fit no longer carries one
    expect('sigmaFromSimulation' in fit).toBe(false);
    expect('sigmaFromDocumented' in fit).toBe(false);
  });

  it('reproduces the published fit exactly when the five days with under 1200 pressure samples are left out', () => {
    const repro = fitObservatory(days, CASCADE_EXCLUDED);
    expect(CASCADE_EXCLUDED).toEqual(['2026-07-31', '2026-08-27', '2026-08-28', '2026-08-29', '2026-08-31']);
    expect(repro.days).toBe(PUBLISHED_FIT.days);
    // -0.3634 +- 0.0315 (scaled), formal 0.0279, chi2/dof 1.274: the numbers in the snapshot published with Cascade
    expect(repro.coefficient).toBeCloseTo(-0.3634, 4);
    expect(repro.errorScaled).toBeCloseTo(0.0315, 4);
    expect(repro.errorFormal).toBeCloseTo(PUBLISHED_FIT.errorFormal, 4);
    expect(repro.chi2PerDof).toBeCloseTo(1.274, 3);
  });

  it('finds the neighboring days correlated, so the quoted error (which assumes independence) is a lower estimate', () => {
    // about +0.36 over 177 pairs of consecutive calendar days
    expect(fit.residualPairs).toBe(177);
    expect(fit.residualLagOne).toBeGreaterThan(0.3);
    expect(fit.residualLagOne).toBeLessThan(0.4);
  });

  it('finds the one missing date, and the accumulation values above 1', () => {
    expect(missingDates(days)).toEqual(['2026-08-24']);
    const over = days.filter((d) => d.coverage > 1);
    expect(over).toHaveLength(79);
    expect(Math.max(...days.map((d) => d.coverage))).toBeCloseTo(1.003, 6);
    // the settling flag covers 20 to 29 May inclusive
    const settling = days.filter((d) => d.settling).map((d) => d.date);
    expect(settling[0]).toBe('2026-05-20');
    expect(settling[settling.length - 1]).toBe('2026-05-29');
    expect(settling).toHaveLength(10);
  });
});

describe('guards and exact bounds', () => {
  it('refuses a line through points that share one x, and points without a positive error', () => {
    expect(() => weightedLineFit([0, 1, 2].map((y) => ({ x: 5, y, sigma: 1 })))).toThrow(/no spread/);
    expect(() => weightedLineFit([0, 1, 2].map((x) => ({ x, y: x, sigma: 0 })))).toThrow();
    expect(() => weightedLineFit([0, 1, 2].map((x) => ({ x, y: NaN, sigma: 1 })))).toThrow();
  });

  it('gives the exact one-sided bound for no events: 4.87 % for 0 of 60', () => {
    expect(upperBoundNoEvents(60)).toBeCloseTo(0.0487, 4);
    expect(upperBoundNoEvents(60)).toBeCloseTo(1 - 0.05 ** (1 / 60), 12);
    expect(upperBoundNoEvents(60)).toBeLessThan(wilson(0, 60).high); // the Wilson interval is two-sided and wider
    expect(upperBoundNoEvents(0)).toBe(1);
  });
});

describe('formatting', () => {
  it('writes powers of ten with raised digits and drops a power of zero', () => {
    expect(superscript(-12)).toBe('⁻¹²');
    expect(sci(0.00259, 3)).toBe('2.59 × 10⁻³');
    expect(sci(1.27, 3)).toBe('1.27');
    expect(withError(2.59e-3, 0.19e-3)).toBe('(2.59 ± 0.19) × 10⁻³');
    expect(withError(1.19, 0.08)).toBe('1.19 ± 0.08');
  });

  it('rounds to significant digits and signs differences', () => {
    expect(sig(70.1634, 4)).toBe('70.16');
    expect(sig(118.2, 3)).toBe('118');
    expect(sig(0, 3)).toBe('0');
    expect(signed(-0.094, 2)).toBe('−0.09');
    expect(signed(0.5, 1)).toBe('+0.5');
    expect(percentDifference(1.074)).toBe('+7.4 %');
    expect(minus(-0.131, 3)).toBe('−0.131');
    expect(millions(6.2256e6, 2)).toBe('6.23 million');
    expect(sig(NaN)).toBe('n/a');
  });
});

describe('chart helpers', () => {
  it('chooses round ticks inside the range', () => {
    expect(niceTicks(0, 10, 5)).toEqual([0, 2, 4, 6, 8, 10]);
    const t = niceTicks(0.0655, 0.0765, 6);
    expect(t[0]).toBeGreaterThanOrEqual(0.0655);
    expect(t[t.length - 1]).toBeLessThanOrEqual(0.0765);
    expect(t.length).toBeGreaterThanOrEqual(4);
  });

  it('labels log axes plainly in the middle and as powers at the ends', () => {
    expect(formatNumber(1)).toBe('1');
    expect(formatNumber(0.1)).toBe('0.1');
    expect(formatNumber(1e-3)).toBe('10⁻³');
    expect(formatNumber(1e5)).toBe('10⁵');
    expect(formatLog(1)).toBe('1');
    expect(formatLog(1000)).toBe('1000');
    expect(formatLog(10000)).toBe('10⁴');
    expect(formatLog(0.1)).toBe('10⁻¹');
    expect(formatLog(1e-7)).toBe('10⁻⁷');
    expect(withAlpha('#e0814a', 0.5)).toBe('rgba(224, 129, 74, 0.5)');
  });
});

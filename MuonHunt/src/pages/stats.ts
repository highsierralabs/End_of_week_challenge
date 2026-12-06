// Small statistics for the evidence pages (plan T08): a weighted least-squares line, a binomial
// interval, a median. Pure: no DOM, no clocks, no randomness.

export interface FitPoint {
  x: number;
  y: number;
  /** one-sigma error of y; the weight is 1 / sigma^2 */
  sigma: number;
}

export interface LineFit {
  n: number;
  slope: number;
  intercept: number;
  /** formal one-sigma error of the slope, from the weights alone */
  slopeError: number;
  chi2: number;
  /** n - 2 */
  dof: number;
  /** sum of the weights */
  sumWeights: number;
  /** weighted mean of x */
  meanX: number;
  /** sum of w (x - meanX)^2 */
  sxx: number;
  /** weighted linear correlation of x and y */
  correlation: number;
}

/** Weighted least squares for y = intercept + slope x with known one-sigma errors on y. */
export function weightedLineFit(points: readonly FitPoint[]): LineFit {
  const n = points.length;
  if (n < 3) throw new Error('a line fit needs at least three points');
  if (points.some((p) => !(p.sigma > 0) || !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
    throw new Error('every point needs finite values and a positive error');
  }
  let sw = 0;
  let swx = 0;
  let swy = 0;
  for (const { x, y, sigma } of points) {
    const w = 1 / (sigma * sigma);
    sw += w;
    swx += w * x;
    swy += w * y;
  }
  const meanX = swx / sw;
  const meanY = swy / sw;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const { x, y, sigma } of points) {
    const w = 1 / (sigma * sigma);
    sxx += w * (x - meanX) ** 2;
    sxy += w * (x - meanX) * (y - meanY);
    syy += w * (y - meanY) ** 2;
  }
  // all the points at one x (or weights so uneven that one point decides): there is no line to fit
  if (!(sxx > 0) || !Number.isFinite(sxx)) throw new Error('the points have no spread in x: a slope cannot be fitted');
  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  let chi2 = 0;
  for (const { x, y, sigma } of points) chi2 += ((y - intercept - slope * x) / sigma) ** 2;
  return {
    n,
    slope,
    intercept,
    slopeError: Math.sqrt(1 / sxx),
    chi2,
    dof: n - 2,
    sumWeights: sw,
    meanX,
    sxx,
    correlation: sxy / Math.sqrt(sxx * syy),
  };
}

/** The fitted line at x and the one-sigma error of the line there (formal, from the weights). */
export function lineAt(fit: LineFit, x: number): { y: number; error: number } {
  return {
    y: fit.intercept + fit.slope * x,
    error: Math.sqrt(1 / fit.sumWeights + (x - fit.meanX) ** 2 / fit.sxx),
  };
}

/** Wilson score interval for k successes in n trials (z = 1.96: nominally 95 %, for a number of trials fixed in advance). */
export function wilson(k: number, n: number, z = 1.96): { low: number; high: number } {
  if (n <= 0) return { low: 0, high: 1 };
  const p = k / n;
  const z2 = z * z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/** The median of the finite numbers in a list; NaN for an empty list. */
export function median(values: readonly number[]): number {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

/**
 * The exact one-sided upper confidence bound on a rate when no event was seen in n independent
 * trials: 1 - (1 - confidence)^(1/n). For 0 of 60 at 95 % it is 4.87 %. It holds for a number of
 * trials fixed in advance; adding trials until the answer looks good has no such guarantee.
 */
export function upperBoundNoEvents(n: number, confidence = 0.95): number {
  if (!(n > 0)) return 1;
  return 1 - (1 - confidence) ** (1 / n);
}

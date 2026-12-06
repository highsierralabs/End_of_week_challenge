// The smoothed significance map (plan T02, architecture 4): how many sigma the counts around each
// bin stand above (+) or below (-) what the known structure should give.
//
// Counts around a bin are pooled with Gaussian weights k: the pooled excess sum k (N - mu) has the
// variance sum k^2 mu. For large counts the value is that excess over the square root of that
// variance, (N - mu) / sqrt(mu) for a single bin. For small counts, where the Gaussian rule calls
// one stray muon a discovery, the same pooled numbers are scored with the Poisson deviance
// sign(n - m) sqrt(2 (n ln(n/m) - (n - m))), which tends to (n - m) / sqrt(m).

/** Width of the smoothing kernel, bins. */
export const SMOOTHING_BINS = 1;

/**
 * The signed Poisson deviance of a count n against a mean m > 0, in sigma. Near equality the
 * logarithm of the ratio is taken with log1p; far from it, as the difference of two logarithms
 * (log1p of a number next to -1 has lost every digit).
 */
export function signedDeviance(n: number, m: number): number {
  const d = n - m;
  let term: number;
  if (!(n > 0)) term = m;
  else if (Math.abs(d) < 0.5 * m) term = n * Math.log1p(d / m) - d;
  else term = n * (Math.log(n) - Math.log(m)) - d;
  const z = Math.sqrt(Math.max(0, 2 * term));
  return z === 0 ? 0 : d < 0 ? -z : z;
}

/** Signed significance per bin; 0 in a bin where nothing is expected. */
export function significanceMap(
  counts: ArrayLike<number>,
  expected: ArrayLike<number>,
  bins: number,
  smoothingBins: number = SMOOTHING_BINS,
): Float32Array {
  const reach = Math.ceil(2.5 * smoothingBins);
  const kernel: number[] = [];
  for (let d = -reach; d <= reach; d++) {
    kernel.push(smoothingBins > 0 ? Math.exp((-d * d) / (2 * smoothingBins * smoothingBins)) : d === 0 ? 1 : 0);
  }
  const out = new Float32Array(bins * bins);
  for (let iy = 0; iy < bins; iy++) {
    for (let ix = 0; ix < bins; ix++) {
      const at = iy * bins + ix;
      if (!(expected[at]! > 0)) continue;
      let n = 0;
      let m = 0;
      let v = 0;
      for (let dy = Math.max(-reach, -iy); dy <= reach && iy + dy < bins; dy++) {
        for (let dx = Math.max(-reach, -ix); dx <= reach && ix + dx < bins; dx++) {
          const j = at + dy * bins + dx;
          const k = kernel[dx + reach]! * kernel[dy + reach]!;
          const mu = expected[j]!;
          if (!(mu > 0)) continue;
          n += k * counts[j]!;
          m += k * mu;
          v += k * k * mu;
        }
      }
      // scale so that the pooled count has equal mean and variance, as a Poisson count does
      const scale = m / v;
      out[at] = signedDeviance(n * scale, m * scale);
    }
  }
  return out;
}

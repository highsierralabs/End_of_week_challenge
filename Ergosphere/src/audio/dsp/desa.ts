// The instantaneous amplitude, frequency and quadrature of a sampled wave, from five neighbouring
// samples, by the discrete energy separation algorithm DESA-2 (Maragos, Kaiser and Quatieri 1993,
// IEEE Transactions on Signal Processing 41, 3024; its DESA-2 section, equation numbers not
// re-checked for this build). The pitch shift of the chirp is built on it (plan T28, ../chirp.ts).
//
// The one thing to know before changing anything: for a pure sampled sinusoid
// x(n) = A cos(W n + p) the answers are exact, whatever W in (0, pi / 2]: with
// Psi[x](n) = x(n)^2 - x(n-1) x(n+1) (Teager's energy operator) and y(n) = x(n+1) - x(n-1),
// sin^2 W = Psi[y] / (4 Psi[x]), and the quadrature A sin(W n + p) = (x(n-1) - x(n+1)) / (2 sin W).
// The history the sound reads holds at least 32 samples to a cycle of its strongest wave, so W is
// below about 0.2 and far from the method's limit at pi / 2. For a chirp, whose amplitude and
// frequency change slowly from one sample to the next, the answers are close but not exact.

/** What one evaluation gives. Written into an object the caller owns, so nothing is allocated. */
export interface DesaOut {
  /** Angular frequency in radians per sample; the previous value is kept where it cannot be measured. */
  omega: number;
  /** The quadrature (the Hilbert transform's value) at the middle sample. */
  q: number;
}

/**
 * DESA-2 at the middle of five samples. `prevOmega` is what to keep when the energy is too small
 * to measure (silence, a zero of a mixture of tones): then the quadrature is formed with it.
 */
export function desa(xm2: number, xm1: number, x0: number, xp1: number, xp2: number, prevOmega: number, out: DesaOut): void {
  const psiX = x0 * x0 - xm1 * xp1;
  const y0 = xp1 - xm1;
  const ym1 = x0 - xm2;
  const yp1 = xp2 - x0;
  const psiY = y0 * y0 - ym1 * yp1;
  const scale = x0 * x0 + xm1 * xm1 + xp1 * xp1;
  let omega = prevOmega;
  if (psiX > 1e-9 * scale && psiX > 1e-300 && psiY >= 0) {
    const s2 = psiY / (4 * psiX);
    if (s2 > 0 && s2 <= 1) omega = Math.asin(Math.sqrt(s2));
  }
  if (!(omega > 0) || !Number.isFinite(omega)) omega = 0;
  const sinW = Math.sin(omega);
  out.omega = omega;
  out.q = sinW > 1e-9 ? (xm1 - xp1) / (2 * sinW) : 0;
  if (!Number.isFinite(out.q)) out.q = 0;
}

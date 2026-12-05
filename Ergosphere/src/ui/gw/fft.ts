// The Fourier transform behind the wave panel's spectrogram (plan T27): an in-place radix-2
// FFT on two Float64Arrays, and the Hann window. No DOM: Node tests import this file directly.
//
// The one thing to know before changing anything: the transform is unnormalised, as the
// textbook defines it, `X_k = sum_n x_n exp(-2 pi i k n / N)`, so Parseval's theorem reads
// `sum |x|^2 = (1/N) sum |X|^2`. The spectrogram divides by the window's sum itself; nothing
// here scales.

/** True when `n` is a power of two of at least 1. */
export function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && (n & (n - 1)) === 0;
}

/** The least power of two at or above `n` (1 for anything below 1). */
export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n && p < 1 << 30) p <<= 1;
  return p;
}

/**
 * Transform `re + i im` in place (forward, or inverse with `inverse`, which also divides by N
 * so that a forward then an inverse transform gives the input back). The length must be a power
 * of two; anything else throws, because a silently truncated transform would put the chirp in
 * the wrong bin. Allocation-free: the twiddle factors are computed by recurrence per stage.
 */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  if (im.length !== n) throw new Error('fft: the real and imaginary parts differ in length');
  if (!isPowerOfTwo(n)) throw new Error(`fft: length ${n} is not a power of two`);
  // Bit-reversal permutation.
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!; re[i] = re[j]!; re[j] = tr;
      const ti = im[i]!; im[i] = im[j]!; im[j] = ti;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const theta = (sign * 2 * Math.PI) / size;
    // The step rotation, as cos and sin, and the recurrence's increment written to keep
    // rounding small (Numerical Recipes section 12.2: w_{k+1} = w_k + w_k (alpha + i beta),
    // alpha = -2 sin^2(theta/2), beta = sin theta).
    const s = Math.sin(0.5 * theta);
    const alpha = -2 * s * s;
    const beta = Math.sin(theta);
    let wr = 1;
    let wi = 0;
    for (let k = 0; k < half; k++) {
      for (let start = k; start < n; start += size) {
        const a = start;
        const b = start + half;
        const xr = wr * re[b]! - wi * im[b]!;
        const xi = wr * im[b]! + wi * re[b]!;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
      }
      const t = wr;
      wr += t * alpha - wi * beta;
      wi += wi * alpha + t * beta;
    }
  }
  if (inverse) {
    const inv = 1 / n;
    for (let i = 0; i < n; i++) { re[i] = re[i]! * inv; im[i] = im[i]! * inv; }
  }
}

/** The direct O(N^2) transform, for the tests to hold the FFT against. Allocates. */
export function dft(re: ArrayLike<number>, im: ArrayLike<number>): { re: Float64Array; im: Float64Array } {
  const n = re.length;
  const outR = new Float64Array(n);
  const outI = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let sr = 0;
    let si = 0;
    for (let j = 0; j < n; j++) {
      // Reduce k j modulo n first, so the angle stays small and exact for large n.
      const a = (-2 * Math.PI * ((k * j) % n)) / n;
      const c = Math.cos(a);
      const s = Math.sin(a);
      sr += (re[j] ?? 0) * c - (im[j] ?? 0) * s;
      si += (re[j] ?? 0) * s + (im[j] ?? 0) * c;
    }
    outR[k] = sr;
    outI[k] = si;
  }
  return { re: outR, im: outI };
}

/**
 * The periodic Hann window of length `n`, `w_j = sin^2(pi j / n)`: the form whose shifted
 * copies at a quarter of the length sum to a constant, which is what an overlapping
 * spectrogram wants (the periodic form, as in Harris 1978, Proceedings of the IEEE 66, 51).
 */
export function hannWindow(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    const s = Math.sin((Math.PI * j) / n);
    w[j] = s * s;
  }
  return w;
}

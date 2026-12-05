// Spectra of rendered sound for the tests of plan T28 (Rev 5): a radix-2 FFT, a Hann-windowed
// short-time spectrum, and the peak of a band read with sub-bin precision.
//
// The one thing to know before changing anything: this file is not named *.test.ts on purpose,
// so importing it registers no tests twice (AGENTS.md, T13's gotcha).

/** In-place radix-2 FFT of (re, im); the length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]!;
      re[i] = re[j]!;
      re[j] = t;
      t = im[i]!;
      im[i] = im[j]!;
      im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = re[b]! * cr - im[b]! * ci;
        const xi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

/** The magnitude spectrum of `x[from, from + win)` under a Hann window, zero-padded to `size`; scaled so a sinusoid of amplitude A peaks at A. */
export function hannSpectrum(x: ArrayLike<number>, from: number, win: number, size: number): Float64Array {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let i = 0; i < win; i++) re[i] = (x[from + i] ?? 0) * 0.5 * (1 - Math.cos((2 * Math.PI * i) / (win - 1)));
  fft(re, im);
  const mag = new Float64Array(size / 2);
  // A Hann window's coherent gain is 1/2, and a real sinusoid splits its amplitude between two bins.
  for (let k = 0; k < size / 2; k++) mag[k] = (4 / win) * Math.hypot(re[k]!, im[k]!);
  return mag;
}

/** The largest peak of `mag` between `fLo` and `fHi` hertz: frequency and amplitude, interpolated by a parabola through the logarithms of the three bins at the top. */
export function peakIn(mag: Float64Array, rate: number, size: number, fLo: number, fHi: number): { f: number; amp: number } {
  const binHz = rate / size;
  const lo = Math.max(1, Math.floor(fLo / binHz));
  const hi = Math.min(mag.length - 2, Math.ceil(fHi / binHz));
  let k = lo;
  for (let i = lo; i <= hi; i++) if (mag[i]! > mag[k]!) k = i;
  const a = Math.log(Math.max(mag[k - 1]!, 1e-300));
  const b = Math.log(Math.max(mag[k]!, 1e-300));
  const c = Math.log(Math.max(mag[k + 1]!, 1e-300));
  const den = a - 2 * b + c;
  const d = den < 0 ? (0.5 * (a - c)) / den : 0;
  return { f: (k + d) * binHz, amp: Math.exp(b - 0.25 * (a - c) * d) };
}

/** Least-squares fit of y = c0 + c1 t + c2 t^2; returns the residuals. */
export function detrend2(t: readonly number[], y: readonly number[]): number[] {
  const n = t.length;
  const t0 = t.reduce((s, v) => s + v, 0) / n;
  // Normal equations of a quadratic in (t - t0).
  const S = [0, 0, 0, 0, 0];
  const R = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const u = t[i]! - t0;
    let p = 1;
    for (let k = 0; k < 5; k++) {
      S[k]! += p;
      if (k < 3) R[k]! += p * y[i]!;
      p *= u;
    }
  }
  const M = [
    [S[0]!, S[1]!, S[2]!, R[0]!],
    [S[1]!, S[2]!, S[3]!, R[1]!],
    [S[2]!, S[3]!, S[4]!, R[2]!],
  ];
  for (let c = 0; c < 3; c++) {
    for (let r = c + 1; r < 3; r++) {
      const f = M[r]![c]! / M[c]![c]!;
      for (let k = c; k < 4; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  const coef = [0, 0, 0];
  for (let r = 2; r >= 0; r--) {
    let s = M[r]![3]!;
    for (let k = r + 1; k < 3; k++) s -= M[r]![k]! * coef[k]!;
    coef[r] = s / M[r]![r]!;
  }
  return y.map((v, i) => {
    const u = t[i]! - t0;
    return v - (coef[0]! + coef[1]! * u + coef[2]! * u * u);
  });
}

/** Amplitude of the component of `y` (sampled at times `t`) that follows the phase `phase` (radians), by least squares. */
export function rippleAt(phase: readonly number[], y: readonly number[]): number {
  let cc = 0;
  let ss = 0;
  let cs = 0;
  let yc = 0;
  let ys = 0;
  for (let i = 0; i < y.length; i++) {
    const c = Math.cos(phase[i]!);
    const s = Math.sin(phase[i]!);
    cc += c * c;
    ss += s * s;
    cs += c * s;
    yc += y[i]! * c;
    ys += y[i]! * s;
  }
  const det = cc * ss - cs * cs;
  return Math.hypot((yc * ss - ys * cs) / det, (ys * cc - yc * cs) / det);
}

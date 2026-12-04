// FFT and spectrum measurements for tests and offline analysis (tuning, alias levels, filter
// response). Not for the audio thread: these functions allocate.
// Before changing anything here, know that the analysis helpers look at the LAST power-of-two
// block of the signal (so start-up transients are skipped) and that magnitudes are scaled so a
// sine of amplitude A reads A at its peak bin; tests across the project depend on both.

export type WindowKind = 'hann' | 'blackmanHarris';

/** In-place iterative radix-2 complex FFT. Length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n !== im.length || n < 1 || (n & (n - 1)) !== 0) throw new Error('fft: length must be a power of two');
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (-2 * Math.PI) / len;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(ang * k);
      const wi = Math.sin(ang * k);
      for (let i = k; i < n; i += len) {
        const j = i + half;
        const xr = re[j]! * wr - im[j]! * wi;
        const xi = re[j]! * wi + im[j]! * wr;
        re[j] = re[i]! - xr;
        im[j] = im[i]! - xi;
        re[i] = re[i]! + xr;
        im[i] = im[i]! + xi;
      }
    }
  }
}

function windowAt(kind: WindowKind, i: number, n: number): number {
  const x = (2 * Math.PI * i) / n;
  if (kind === 'hann') return 0.5 - 0.5 * Math.cos(x);
  return 0.35875 - 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x) - 0.01168 * Math.cos(3 * x);
}

/** The largest power of two not above n (at least 2). */
function pow2Below(n: number): number {
  let s = 2;
  while (s * 2 <= n) s *= 2;
  return s;
}

/** Windowed, transformed last `size` samples (zero-padded when the signal is shorter). */
function spectrum(signal: Float32Array | Float64Array, size: number, kind: WindowKind): { re: Float64Array; im: Float64Array; wsum: number; w2sum: number } {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const start = Math.max(0, signal.length - size);
  const count = Math.min(size, signal.length);
  let wsum = 0;
  let w2sum = 0;
  for (let i = 0; i < size; i++) {
    const w = windowAt(kind, i, size);
    wsum += w;
    w2sum += w * w;
    if (i < count) re[i] = signal[start + i]! * w;
  }
  fft(re, im);
  return { re, im, wsum, w2sum };
}

/**
 * Windowed magnitude spectrum of the last `size` samples: size/2 bins, bin k at k * sr / size.
 * Scaled so a sine of amplitude A shows A at its peak bin. Hann by default.
 */
export function magnitudes(signal: Float32Array | Float64Array, size: number, window: WindowKind = 'hann'): Float64Array {
  const { re, im, wsum } = spectrum(signal, size, window);
  const out = new Float64Array(size / 2);
  const scale = 2 / wsum;
  for (let k = 0; k < size / 2; k++) out[k] = Math.hypot(re[k]!, im[k]!) * scale;
  return out;
}

/**
 * Frequency of the strongest component between loHz and hiHz, from the largest Hann-windowed bin
 * refined by parabolic interpolation on log magnitude. Uses the last power-of-two block of the
 * signal; longer signals give finer results (a few hundredths of a bin).
 */
export function peakHz(signal: Float32Array | Float64Array, sampleRate: number, loHz = 0, hiHz = sampleRate / 2): number {
  const size = pow2Below(signal.length);
  const mags = magnitudes(signal, size);
  const binHz = sampleRate / size;
  const lo = Math.max(1, Math.ceil(loHz / binHz));
  const hi = Math.min(mags.length - 2, Math.floor(hiHz / binHz));
  let best = lo;
  for (let k = lo; k <= hi; k++) if (mags[k]! > mags[best]!) best = k;
  const a = Math.log(mags[best - 1]! + 1e-30);
  const b = Math.log(mags[best]! + 1e-30);
  const c = Math.log(mags[best + 1]! + 1e-30);
  const den = a - 2 * b + c;
  const delta = den !== 0 ? (0.5 * (a - c)) / den : 0;
  return (best + delta) * binHz;
}

/**
 * Level of the part of the signal between loHz and hiHz, in dB relative to a full-scale sine (a
 * sine of amplitude 1 inside the band reads 0 dB). Hann window, last power-of-two block.
 */
export function bandLevelDb(signal: Float32Array | Float64Array, sampleRate: number, loHz: number, hiHz: number): number {
  const size = pow2Below(signal.length);
  const { re, im, w2sum } = spectrum(signal, size, 'hann');
  const binHz = sampleRate / size;
  const lo = Math.max(0, Math.ceil(loHz / binHz));
  const hi = Math.min(size / 2, Math.floor(hiHz / binHz));
  let power = 0;
  for (let k = lo; k <= hi; k++) {
    const p = re[k]! * re[k]! + im[k]! * im[k]!;
    power += k === 0 || k === size / 2 ? p : 2 * p;
  }
  power /= size * w2sum;
  return 10 * Math.log10(power / 0.5 + 1e-30);
}

export function rms(signal: Float32Array | Float64Array): number {
  if (signal.length === 0) return 0;
  let s = 0;
  for (let i = 0; i < signal.length; i++) s += signal[i]! * signal[i]!;
  return Math.sqrt(s / signal.length);
}

export function peak(signal: Float32Array | Float64Array): number {
  let m = 0;
  for (let i = 0; i < signal.length; i++) {
    const a = Math.abs(signal[i]!);
    if (a > m) m = a;
  }
  return m;
}

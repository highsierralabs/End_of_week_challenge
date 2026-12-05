// The spectrogram of the wave panel (plan T27): a short-time Fourier transform of the strain,
// Hann windows overlapping by three quarters, one column of amplitudes per window. No DOM.
//
// The one thing to know before changing anything: the window length is counted in samples of
// the wave history, and the history's spacing already follows the fastest orbit in the scene
// (64 samples an orbit, 32 a wave cycle: plan T25). So a fixed number of samples is a fixed
// number of wave cycles, whatever the source: four cycles for 128 samples, from a stellar pair
// in milliseconds to a pair of giants in hours. Frequencies here are in cycles per sample;
// divide by the history's spacing in seconds for hertz.
import { type GwHistory } from '../../contracts/gw';
import { fft, hannWindow, isPowerOfTwo } from './fft';

/** Samples per window: four wave cycles at the history's 32 samples a cycle. */
export const WINDOW_SAMPLES = 128;
/**
 * Windows overlap by three quarters: a column every wave cycle, close enough to show the sweep
 * smoothly once the image is stretched with smoothing, and half the cost of seven eighths.
 */
export const HOP_SAMPLES = 32;

/**
 * Rev 6: samples per window when the history carries the harmonics (CCR-11), eight wave cycles.
 * The (3,3) wave lies at 1.5 times the main one, so at 128 samples the two are two bins apart, the
 * half-width of the Hann window's main lobe, and the overtone reads as a shoulder of the main ridge.
 * At 256 they are four bins or more apart with a dip between (measured on GW190412: a median dip of
 * about 8 dB, against 0.2 dB at 128). The price is a chirp smeared over twice the time, so a
 * history without the harmonics keeps the shorter window.
 */
export const HARMONIC_WINDOW_SAMPLES = 256;

/** The window for this history: the longer one only when it carries both higher series, as `strainAt` uses them. */
export function windowFor(history: GwHistory | null): number {
  return history?.i3 && history.j2 ? HARMONIC_WINDOW_SAMPLES : WINDOW_SAMPLES;
}

/** One spectrogram. Columns oldest first; within a column, bins from zero frequency up. */
export interface Spectrogram {
  /** Number of columns filled. */
  cols: number;
  /** Bins per column: n / 2 + 1, from zero to the Nyquist frequency. */
  readonly bins: number;
  /** Samples per window and between columns. */
  readonly n: number;
  readonly hop: number;
  /** `cols * bins` amplitudes, column after column: a sinusoid of amplitude A at a bin's centre reads A. */
  readonly amp: Float64Array;
  /** The sample index (fractional) at the centre of each column's window. */
  readonly centre: Float64Array;
  /** Largest amplitude in the filled columns. */
  max: number;
}

/** Work arrays for one window length and up to `maxCols` columns, made once and reused every frame. */
export interface SpectrogramWorkspace {
  readonly out: Spectrogram;
  readonly window: Float64Array;
  readonly windowSum: number;
  readonly re: Float64Array;
  readonly im: Float64Array;
}

export function createSpectrogramWorkspace(maxSamples: number, n = WINDOW_SAMPLES, hop = HOP_SAMPLES): SpectrogramWorkspace {
  if (!isPowerOfTwo(n)) throw new Error(`spectrogram: window ${n} is not a power of two`);
  const bins = n / 2 + 1;
  const maxCols = Math.max(1, Math.floor((Math.max(maxSamples, n) - n) / hop) + 1);
  const window = hannWindow(n);
  let windowSum = 0;
  for (let j = 0; j < n; j++) windowSum += window[j]!;
  return {
    out: { cols: 0, bins, n, hop, amp: new Float64Array(maxCols * bins), centre: new Float64Array(maxCols), max: 0 },
    window,
    windowSum,
    re: new Float64Array(n),
    im: new Float64Array(n),
  };
}

/**
 * The spectrogram of the first `count` values of `signal` into the workspace. The last window
 * ends at the last sample, so the newest column is always the present; earlier columns step
 * back by `hop`. Fewer samples than one window give no columns. Each window's mean is removed
 * first, so a slowly drifting baseline does not light the lowest bins. Allocation-free.
 */
export function computeSpectrogram(signal: ArrayLike<number>, count: number, ws: SpectrogramWorkspace): Spectrogram {
  const s = ws.out;
  const { n, hop, bins } = s;
  const maxCols = s.centre.length;
  const usable = Math.min(count, signal.length);
  s.cols = 0;
  s.max = 0;
  if (usable < n) return s;
  const cols = Math.min(maxCols, Math.floor((usable - n) / hop) + 1);
  // Amplitude of a sinusoid A cos(2 pi k j / n) at a bin centre: |X_k| = A sum(w) / 2.
  const scale = 2 / ws.windowSum;
  for (let c = 0; c < cols; c++) {
    const start = usable - n - (cols - 1 - c) * hop;
    let mean = 0;
    for (let j = 0; j < n; j++) mean += Number(signal[start + j]) || 0;
    mean /= n;
    for (let j = 0; j < n; j++) {
      ws.re[j] = ((Number(signal[start + j]) || 0) - mean) * ws.window[j]!;
      ws.im[j] = 0;
    }
    fft(ws.re, ws.im);
    const base = c * bins;
    for (let k = 0; k < bins; k++) {
      // The zero and Nyquist bins have no mirror image, so they take half the factor.
      const f = k === 0 || k === bins - 1 ? 0.5 * scale : scale;
      const re = ws.re[k]!;
      const im = ws.im[k]!;
      const a = Math.sqrt(re * re + im * im) * f;
      s.amp[base + k] = a;
      if (a > s.max) s.max = a;
    }
    s.centre[c] = start + 0.5 * (n - 1);
  }
  s.cols = cols;
  return s;
}

/**
 * The frequency of the strongest bin of column `c`, in cycles per sample, refined by a parabola
 * through the bin and its two neighbours on the log amplitude (the usual estimate for a Hann
 * window; good to a small fraction of a bin). Zero for an empty column.
 */
export function ridgeFrequency(s: Spectrogram, c: number): number {
  if (c < 0 || c >= s.cols) return 0;
  const base = c * s.bins;
  let best = 1;
  for (let k = 2; k < s.bins - 1; k++) if (s.amp[base + k]! > s.amp[base + best]!) best = k;
  if (!(s.amp[base + best]! > 0)) return 0;
  const a = Math.log(Math.max(s.amp[base + best - 1]!, 1e-300));
  const b = Math.log(s.amp[base + best]!);
  const d = Math.log(Math.max(s.amp[base + best + 1]!, 1e-300));
  const den = a - 2 * b + d;
  const shift = den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - d)) / den)) : 0;
  return (best + shift) / s.n;
}

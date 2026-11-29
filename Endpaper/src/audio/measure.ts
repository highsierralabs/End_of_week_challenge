// Signal measurements for the audio lab page (dev/audio-lab.html) and the unit tests: level,
// DC, spectral centroid, a sample hash. Nothing in the engine imports this file, so it is not
// part of the production build.

type Channels = readonly Float32Array[];

export interface Level {
  /** Largest absolute sample over all channels. */
  readonly peak: number;
  /** Root mean square over all channels; a full-scale sine measures 0.7071 (-3.01 dBFS). */
  readonly rms: number;
  /** Largest absolute mean of any one channel. */
  readonly dc: number;
  /** False if any sample is NaN or infinite. */
  readonly finite: boolean;
}

/** Decibels relative to full scale (an amplitude of 1). */
export const toDb = (amplitude: number): number => (amplitude > 0 ? 20 * Math.log10(amplitude) : -Infinity);

/** Level of the frames [from, to) of a set of channels. */
export function measure(channels: Channels, from = 0, to = Infinity): Level {
  let peak = 0;
  let squares = 0;
  let dc = 0;
  let count = 0;
  let finite = true;
  for (const data of channels) {
    const a = Math.max(0, Math.floor(from));
    const b = Math.min(data.length, Math.floor(to));
    let sum = 0;
    for (let i = a; i < b; i++) {
      const v = data[i]!;
      if (!Number.isFinite(v)) {
        finite = false;
        continue;
      }
      const m = v < 0 ? -v : v;
      if (m > peak) peak = m;
      squares += v * v;
      sum += v;
    }
    if (b > a) {
      dc = Math.max(dc, Math.abs(sum / (b - a)));
      count += b - a;
    }
  }
  return { peak, rms: count > 0 ? Math.sqrt(squares / count) : 0, dc, finite };
}

/**
 * The largest jump between neighbouring samples of any channel. A smooth sound moves a small
 * fraction of its peak from one sample to the next; a click (a voice cut off, a gain switched)
 * is a jump of about the size of the signal itself.
 */
export function largestStep(channels: Channels): number {
  let step = 0;
  for (const data of channels) {
    for (let i = 1; i < data.length; i++) {
      const d = Math.abs(data[i]! - data[i - 1]!);
      if (d > step) step = d;
    }
  }
  return step;
}

/** In-place radix-2 FFT; the length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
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
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const wr = Math.cos(step * k);
        const wi = Math.sin(step * k);
        const a = start + k;
        const b = a + half;
        const xr = re[b]! * wr - im[b]! * wi;
        const xi = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
      }
    }
  }
}

/**
 * Spectral centroid in hertz: the magnitude-weighted mean frequency of the long-term average
 * spectrum of the mono mix (Hann-windowed frames of `size` samples, half overlapping, each
 * frame's mean removed first so that DC does not count). Zero for silence.
 */
export function spectralCentroid(channels: Channels, sampleRate: number, size = 4096): number {
  const length = Math.min(...channels.map((c) => c.length));
  if (!(length >= size) || channels.length === 0) return 0;
  const window = new Float64Array(size);
  for (let i = 0; i < size; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  const magnitude = new Float64Array(size / 2);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let start = 0; start + size <= length; start += size / 2) {
    let mean = 0;
    for (let i = 0; i < size; i++) {
      let v = 0;
      for (const c of channels) v += c[start + i]!;
      re[i] = v / channels.length;
      mean += re[i]!;
      im[i] = 0;
    }
    mean /= size;
    for (let i = 0; i < size; i++) re[i] = (re[i]! - mean) * window[i]!;
    fft(re, im);
    for (let k = 1; k < size / 2; k++) magnitude[k] = magnitude[k]! + Math.hypot(re[k]!, im[k]!);
  }
  let weighted = 0;
  let total = 0;
  for (let k = 1; k < size / 2; k++) {
    weighted += ((k * sampleRate) / size) * magnitude[k]!;
    total += magnitude[k]!;
  }
  return total > 0 ? weighted / total : 0;
}

/** FNV-1a over the raw bits of every sample: equal hashes mean identical renders. */
export function hashSamples(channels: Channels): string {
  let h = 0x811c9dc5;
  for (const data of channels) {
    const bits = new Uint32Array(data.buffer, data.byteOffset, data.length);
    for (let i = 0; i < bits.length; i++) {
      h ^= bits[i]!;
      h = Math.imul(h, 0x01000193);
    }
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Channels holding a - b, over the frames both have. */
export function difference(a: Channels, b: Channels): Float32Array[] {
  const out: Float32Array[] = [];
  for (let c = 0; c < Math.min(a.length, b.length); c++) {
    const x = a[c]!;
    const y = b[c]!;
    const d = new Float32Array(Math.min(x.length, y.length));
    for (let i = 0; i < d.length; i++) d[i] = x[i]! - y[i]!;
    out.push(d);
  }
  return out;
}

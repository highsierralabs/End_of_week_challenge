// The band-limited resampler of the sound (plan T28): a Kaiser-windowed sinc read from a table.
// The chirp uses it to read the wave history, which is sampled on the simulation's own even time
// grid, at the arbitrary positions the audio clock asks for. Runs in the AudioWorklet and in
// Node tests.
//
// The one thing to know before changing anything: `weights` writes into a buffer the caller owns
// and allocates nothing, because the chirp calls it for every audio sample inside `process`.
// When reading faster than the source's own rate (decimating) the kernel is stretched by the
// ratio, so the number of taps grows; it is capped at a decimation by four, beyond which a tone
// near the source's Nyquist frequency is no longer fully suppressed (the chirp's pitch shift
// keeps what it reads far below that). A kernel of half width W needs W samples ahead of the
// position read: that is most of the time the sound trails the picture by, so the chirp uses the
// short kernel on the history, which holds at least 32 samples to a cycle of its strongest wave.
//
// Window: Kaiser's I0-sinh window (Kaiser and Schafer 1980, IEEE Transactions on Acoustics,
// Speech and Signal Processing 28, 105, eq. 1).

/** Table entries per source sample; between entries the table is read by a straight line (error about 1e-6). */
const PHASES = 512;
/** The deepest decimation a read honours; a lower cutoff is raised to 1 / MAX_DECIMATION. */
export const MAX_DECIMATION = 4;

/** Modified Bessel function of the first kind, order zero, by its power series. */
function besselI0(x: number): number {
  let sum = 1;
  let term = 1;
  const q = (x * x) / 4;
  for (let k = 1; k < 80; k++) {
    term *= q / (k * k);
    sum += term;
    if (term < sum * 1e-17) break;
  }
  return sum;
}

/** The cutoff a read actually uses: 1 when reading at or below the source rate, at least 1 / MAX_DECIMATION. */
export function sincCutoff(cutoff: number): number {
  return cutoff > 1 || Number.isNaN(cutoff) ? 1 : cutoff < 1 / MAX_DECIMATION ? 1 / MAX_DECIMATION : cutoff;
}

export class SincKernel {
  /** Half the kernel's width in source samples at unity ratio. */
  readonly halfWidth: number;
  /** The most taps one read uses. */
  readonly maxTaps: number;
  private readonly table: Float64Array;

  constructor(halfWidth: number, beta: number) {
    this.halfWidth = halfWidth;
    this.maxTaps = 2 * halfWidth * MAX_DECIMATION;
    const n = halfWidth * PHASES + 2;
    this.table = new Float64Array(n);
    const i0b = besselI0(beta);
    for (let i = 0; i < n; i++) {
      const u = i / PHASES;
      const r = u / halfWidth;
      const w = r >= 1 ? 0 : besselI0(beta * Math.sqrt(1 - r * r)) / i0b;
      this.table[i] = (u === 0 ? 1 : Math.sin(Math.PI * u) / (Math.PI * u)) * w;
    }
  }

  /** The windowed sinc at `u` source samples from the centre (zero outside the half width). */
  at(u: number): number {
    const a = Math.abs(u) * PHASES;
    const i = Math.floor(a);
    if (i >= this.halfWidth * PHASES) return 0;
    const f = a - i;
    return this.table[i]! * (1 - f) + this.table[i + 1]! * f;
  }

  /** Taps one read uses at this cutoff: always even. */
  taps(cutoff: number): number {
    return 2 * Math.min(this.maxTaps / 2, Math.ceil(this.halfWidth / sincCutoff(cutoff) - 1e-9));
  }

  /**
   * Kernel weights for reading at `pos` (in source samples) with `cutoff`. Writes the weights of
   * samples `first .. first + taps(cutoff) - 1` into `out`, normalised to sum to one (unity gain
   * at DC), and returns `first`.
   */
  weights(pos: number, cutoff: number, out: Float64Array): number {
    const c = sincCutoff(cutoff);
    const n = this.taps(c);
    const first = Math.floor(pos) - n / 2 + 1;
    let sum = 0;
    for (let j = 0; j < n; j++) {
      const w = this.at((first + j - pos) * c);
      out[j] = w;
      sum += w;
    }
    const inv = sum > 1e-12 ? 1 / sum : 0;
    for (let j = 0; j < n; j++) out[j] = out[j]! * inv;
    return first;
  }

  /**
   * Read a plain array at fractional position `pos`; indices outside it take the nearest end's
   * value. For tests and one-off reads: the hot path calls `weights` once and applies them to
   * several channels.
   */
  read(data: ArrayLike<number>, pos: number, cutoff: number, scratch: Float64Array = new Float64Array(this.maxTaps)): number {
    const first = this.weights(pos, cutoff, scratch);
    const n = this.taps(cutoff);
    const last = data.length - 1;
    let acc = 0;
    for (let j = 0; j < n; j++) {
      const i = first + j;
      acc += scratch[j]! * (data[i < 0 ? 0 : i > last ? last : i] ?? 0);
    }
    return acc;
  }
}

/** The general-purpose kernel: 16 taps, sidelobes near -86 dB (beta 8.6). */
export const WIDE_SINC = new SincKernel(8, 8.6);
/** The chirp's kernel on the wave history: 8 taps, beta 6, for signals well below the source's Nyquist frequency. */
export const SHORT_SINC = new SincKernel(4, 6);

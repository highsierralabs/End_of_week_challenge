// The wave history's store in the worker: the second time derivative of the scene's mass
// quadrupole at even steps of simulation time, newest last, in a ring of fixed size (plan T25,
// architecture.md section 5.6). `GwHistory` of the contracts is what it hands out.
//
// The one thing to know before changing anything: a sample's time is never stored or summed up.
// It is `anchor + index * dt` with a whole-number index, so a million samples later the grid has
// not drifted, and re-choosing the spacing (`regrid`) keeps the newest sample exactly where it
// was. `regrid` interpolates with a cubic through four neighbours, not the straight line the
// readers use: a straight line through a wave sampled sixteen times a cycle loses two percent
// of its power, and a history that is re-gridded several times in a merger would fade.
import { GW_STRIDE, type GwHistory } from '../../../contracts/gw';
import { type Vec3 } from '../../../contracts/math';

export interface WaveRing {
  readonly capacity: number;
  /** Spacing of the samples in simulation time; 0 until `start`. */
  readonly dt: number;
  /** Samples held. */
  readonly count: number;
  /** Bumped whenever the samples held are not the previous ones plus new ones: `start`, `regrid`, `jump`. */
  readonly epoch: number;
  /** Samples pushed since the epoch began. */
  readonly pushed: number;
  /** Time of the oldest sample held. Meaningless while `count` is 0. */
  readonly t0: number;
  /** Time of the newest sample held. Meaningless while `count` is 0. */
  readonly tLast: number;
  /** The time the next pushed sample stands for. */
  readonly tNext: number;
  /** Empty the ring; the next sample pushed stands for time `t`, the ones after it follow every `dt`. */
  start(t: number, dt: number): void;
  /** Append one sample: `stride` numbers (six for the history) of `q`, from `offset`. The oldest is dropped when the ring is full. */
  push(q: ArrayLike<number>, offset?: number): void;
  /** Empty the ring and move on `samples` grid steps without writing them: for a gap longer than the ring. */
  jump(samples: number): void;
  /** Re-sample what is held onto a grid of spacing `dt` that ends on the same newest sample. */
  regrid(dt: number): void;
  /** Sample `k` (0 is the oldest) into `out`. */
  read(k: number, out: Float64Array | number[]): void;
  /** Every sample held, oldest first, into `out` (at least `count * 6` long). */
  copyInto(out: Float32Array): void;
  /** What is held as the contract's history, in a new array. */
  history(origin: Vec3): GwHistory;
}

/** The weights of the cubic through four evenly spaced points at 0, 1, 2, 3, evaluated at `u` (Lagrange's form). */
function cubicWeights(u: number, w: Float64Array): void {
  w[0] = (-(u - 1) * (u - 2) * (u - 3)) / 6;
  w[1] = (u * (u - 2) * (u - 3)) / 2;
  w[2] = (-u * (u - 1) * (u - 3)) / 2;
  w[3] = (u * (u - 1) * (u - 2)) / 6;
}

/**
 * A ring of `capacity` samples of `stride` numbers each. The wave history is the default stride,
 * six; Rev 5 (CCR-11) keeps a second ring of sixteen (the octupole's ten and the current
 * quadrupole's six) in lockstep with it, every call made on both.
 */
export function createWaveRing(capacity: number, stride: number = GW_STRIDE): WaveRing {
  const width = Math.max(1, Math.floor(stride));
  const size = Math.max(4, Math.floor(capacity));
  let data = new Float32Array(size * width);
  let spare = new Float32Array(size * width);
  /** Slot of the oldest sample. */
  let head = 0;
  let count = 0;
  let dt = 0;
  /** Time of grid index 0, and the grid index of the oldest sample held. */
  let anchor = 0;
  let first = 0;
  let epoch = 0;
  let pushed = 0;
  const weights = new Float64Array(4);

  const slot = (k: number): number => ((head + k) % size) * width;

  const ring: WaveRing = {
    capacity: size,
    get dt() { return dt; },
    get count() { return count; },
    get epoch() { return epoch; },
    get pushed() { return pushed; },
    get t0() { return anchor + first * dt; },
    get tLast() { return anchor + (first + count - 1) * dt; },
    get tNext() { return anchor + (first + count) * dt; },

    start(t: number, spacing: number): void {
      dt = spacing > 0 && Number.isFinite(spacing) ? spacing : 1;
      anchor = Number.isFinite(t) ? t : 0;
      first = 0;
      head = 0;
      count = 0;
      pushed = 0;
      epoch++;
    },

    push(q: ArrayLike<number>, offset = 0): void {
      let at: number;
      if (count < size) {
        at = slot(count);
        count++;
      } else {
        at = head * width;
        head = (head + 1) % size;
        first++;
      }
      for (let c = 0; c < width; c++) {
        const v = q[offset + c]!;
        // No NaN may enter the history: every display would spread it.
        data[at + c] = Number.isFinite(v) ? v : 0;
      }
      pushed++;
    },

    jump(samples: number): void {
      first += count + Math.max(0, Math.floor(samples));
      head = 0;
      count = 0;
      pushed = 0;
      epoch++;
    },

    regrid(spacing: number): void {
      if (!(spacing > 0) || !Number.isFinite(spacing) || spacing === dt) return;
      if (count === 0) {
        // Nothing to carry over: the next sample keeps its time.
        anchor = anchor + first * dt;
        first = 0;
        dt = spacing;
        epoch++;
        return;
      }
      const newest = anchor + (first + count - 1) * dt;
      const span = (count - 1) * dt;
      const kept = Math.min(size, Math.floor(span / spacing + 1e-9) + 1);
      for (let j = 0; j < kept; j++) {
        // New sample `j` counted from the oldest kept; its place in the old samples, as a fraction.
        const x = count - 1 - ((kept - 1 - j) * spacing) / dt;
        const to = j * width;
        if (count < 4) {
          // Too few for a cubic: the straight line between neighbours.
          const i = Math.min(Math.max(Math.floor(x), 0), Math.max(count - 2, 0));
          const f = count > 1 ? Math.min(Math.max(x - i, 0), 1) : 0;
          const a = slot(i);
          const b = slot(count > 1 ? i + 1 : i);
          for (let c = 0; c < width; c++) spare[to + c] = data[a + c]! * (1 - f) + data[b + c]! * f;
          continue;
        }
        const s = Math.min(Math.max(Math.floor(x) - 1, 0), count - 4);
        cubicWeights(Math.min(Math.max(x - s, 0), 3), weights);
        const a0 = slot(s);
        const a1 = slot(s + 1);
        const a2 = slot(s + 2);
        const a3 = slot(s + 3);
        for (let c = 0; c < width; c++) {
          spare[to + c] = weights[0]! * data[a0 + c]! + weights[1]! * data[a1 + c]! + weights[2]! * data[a2 + c]! + weights[3]! * data[a3 + c]!;
        }
      }
      const old = data;
      data = spare;
      spare = old;
      head = 0;
      count = kept;
      dt = spacing;
      anchor = newest - (kept - 1) * spacing;
      first = 0;
      pushed = 0;
      epoch++;
    },

    read(k: number, out: Float64Array | number[]): void {
      const at = slot(Math.min(Math.max(Math.floor(k), 0), Math.max(count - 1, 0)));
      for (let c = 0; c < width; c++) out[c] = count > 0 ? data[at + c]! : 0;
    },

    copyInto(out: Float32Array): void {
      const tail = Math.min(count, size - head);
      out.set(data.subarray(head * width, (head + tail) * width), 0);
      if (tail < count) out.set(data.subarray(0, (count - tail) * width), tail * width);
    },

    history(origin: Vec3): GwHistory {
      const q2 = new Float32Array(count * width);
      ring.copyInto(q2);
      return { dt: dt > 0 ? dt : 1, t0: anchor + first * dt, count, q2, origin };
    },
  };
  return ring;
}

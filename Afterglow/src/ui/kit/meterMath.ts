// Meter scale and peak hold, pure. A level is a linear amplitude (0..1 and above, as the engine
// reports peaks and levels); a meter shows it on a dB scale so quiet tracks still move.
//
// Before changing it: Meter.tsx draws its colour zones at meterNorm(-6 dB) and meterNorm(0 dB),
// so moving the scale's ends moves the zones with it; nothing else needs to change.

export const METER_MIN_DB = -48;
export const METER_MAX_DB = 6;
/** How long a peak mark holds before it falls, in ms. */
export const PEAK_HOLD_MS = 900;
/** How fast a released peak mark falls, in meter heights per second. */
export const PEAK_FALL_PER_S = 0.6;

/** A linear level to a 0..1 meter position on the dB scale. */
export function meterNorm(level: number): number {
  if (!(level > 0)) return 0;
  const db = 20 * Math.log10(level);
  const n = (db - METER_MIN_DB) / (METER_MAX_DB - METER_MIN_DB);
  return Math.min(1, Math.max(0, n));
}

/** The meter position of a dB value, for scale marks and colour zones. */
export function dbNorm(db: number): number {
  return Math.min(1, Math.max(0, (db - METER_MIN_DB) / (METER_MAX_DB - METER_MIN_DB)));
}

export interface PeakState {
  /** The held mark, 0..1. */
  peak: number;
  /** Time (ms) until which it holds. */
  holdUntil: number;
  /** Time (ms) of the previous step. */
  last: number;
}

export function newPeak(): PeakState {
  return { peak: 0, holdUntil: 0, last: 0 };
}

/** Advance the peak mark to time `now` (ms) with the meter at `n`. Mutates and returns `s`. */
export function peakStep(s: PeakState, n: number, now: number): PeakState {
  const dt = s.last > 0 ? Math.max(0, now - s.last) / 1000 : 0;
  s.last = now;
  if (n >= s.peak) {
    s.peak = n;
    s.holdUntil = now + PEAK_HOLD_MS;
  } else if (now > s.holdUntil) {
    s.peak = Math.max(n, s.peak - PEAK_FALL_PER_S * dt);
  }
  return s;
}

// What every drum voice offers the machine, and the small helpers they share: decay coefficients,
// the velocity curve and the accent.
// Before changing anything here, know that the machine never calls a voice's `render` with
// anything but whole-sample indices into its own scratch buffer, and that a voice must report
// `active = false` as soon as it is silent, because idle lanes are skipped entirely.

/** Natural log of 1000: an exponential decay falls 60 dB when its exponent reaches this. */
export const LN_1000 = Math.log(1000);

/** An envelope below this (-80 dB) counts as silent. */
export const SILENT = 1e-4;

/** A velocity at or above this (110 of 127) is an accent. */
export const ACCENT_VELOCITY = 110 / 127;

/** Per-sample multiplier that makes an exponential fall 60 dB in `seconds` (at least 0.5 ms). */
export function decayCoef(seconds: number, sampleRate: number): number {
  const s = seconds > 0.0005 ? seconds : 0.0005;
  return Math.exp(-LN_1000 / (s * sampleRate));
}

/**
 * Loudness of a hit from its velocity: a gentle power curve, with accented hits a further 1.4 dB
 * up, so velocity 0.5 sits about 9 dB under a full accented hit.
 */
export function velocityGain(velocity: number): number {
  const v = velocity > 0 ? (velocity < 1 ? velocity : 1) : 0;
  const g = Math.pow(v, 1.25);
  return v >= ACCENT_VELOCITY ? g : g * 0.85;
}

/** dB to gain, with the bottom of a level range meaning silence. */
export function levelGain(db: number, minDb: number): number {
  return db <= minDb ? 0 : Math.pow(10, db / 20);
}

/**
 * One drum sound. The machine calls `arm` when a hit is scheduled (the pre-roll starts), `start`
 * when the pre-roll ends, and `render` for every stretch of samples while `active` or pre-rolling.
 * `render` overwrites out[start..end) with the voice's mono signal at unity level and pan.
 */
export interface DrumVoice {
  readonly active: boolean;
  /** A hit is coming in the pre-roll: start anything that needs a head start (oscillators). */
  arm(): void;
  /** Begin the hit. `gain` already holds the velocity curve; `velocity` 0..1 shapes brightness. */
  start(gain: number, velocity: number, accent: boolean): void;
  render(out: Float64Array, start: number, end: number): void;
  /** Silence at once. */
  stop(): void;
  /** A parameter of this lane by its short name ("tune", "decay"); the value is already clamped. */
  set(name: string, value: number): void;
}

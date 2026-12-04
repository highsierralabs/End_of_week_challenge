// Small numeric helpers shared by every instrument and effect: gain conversions, pitch ratios,
// saturators and panning.
// Before changing anything here, know that these run per sample inside the AudioWorklet: they must
// stay allocation free (except equalPowerPan, which returns a pair and is for setup code only).

export const TAU = Math.PI * 2;

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/** Gain to decibels. Silence is floored at -240 dB so that the result is always finite. */
export function gainToDb(g: number): number {
  const a = Math.abs(g);
  return 20 * Math.log10(a > 1e-12 ? a : 1e-12);
}

/**
 * A cheap tanh-like saturator: odd, unity slope at zero, and exactly within -1..1. It is the
 * cubic x - 4x^3/27 up to |x| = 1.5, where it meets +-1 with zero slope, and flat beyond.
 */
export function softClip(x: number): number {
  if (x >= 1.5) return 1;
  if (x <= -1.5) return -1;
  return x - (4 / 27) * x * x * x;
}

/**
 * A rational (Pade 3/3) approximation of tanh, clamped at |x| = 3 where it reaches +-1 exactly.
 * Its largest error is about 0.02, near |x| = 2; it is odd, monotonic and bounded, which is what
 * the filters need from it.
 */
export function fastTanh(x: number): number {
  if (x >= 3) return 1;
  if (x <= -3) return -1;
  const x2 = x * x;
  return (x * (27 + x2)) / (27 + 9 * x2);
}

export function semitonesToRatio(st: number): number {
  return Math.pow(2, st / 12);
}

export function centsToRatio(ct: number): number {
  return Math.pow(2, ct / 1200);
}

/** Equal-power pan law: pan -1 is hard left, 0 is centre (both -3 dB), 1 is hard right. */
export function equalPowerPan(pan: number): [number, number] {
  return [panLeft(pan), panRight(pan)];
}

export function panLeft(pan: number): number {
  return Math.cos((clamp(pan, -1, 1) + 1) * (Math.PI / 4));
}

export function panRight(pan: number): number {
  return Math.sin((clamp(pan, -1, 1) + 1) * (Math.PI / 4));
}

/** Zero a value small enough to be (or become) a denormal; used on filter and feedback state. */
export function flush(x: number): number {
  return x > 1e-20 || x < -1e-20 ? x : 0;
}

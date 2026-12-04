// Decoration, not physics: a faint pattern of brighter and darker patches painted on the disk
// so that its rotation can be seen. A thin steady disk is perfectly smooth, and a perfectly
// smooth disk looks the same whether or not it turns (plans/T03-disk-and-colour.md).
//
// The one thing to know before changing anything: every function here has a GLSL twin of the
// same name in disk.glsl.ts, and the two must give the same number for the same input, because
// the smoke test compares them on the GPU. That is why the random numbers come from an integer
// hash (identical in both languages) and not from a sine trick (which differs between GPUs).

/** How strongly the pattern changes the disk's flux when it is on: plus or minus this fraction. */
export const DISK_MODULATION_AMOUNT = 0.08;
/** Patches around the disk in the coarse octave. The fine octave has twice as many. */
export const DISK_MODULATION_ANGULAR_CELLS = 9;
/** Patches per factor of e in radius in the coarse octave. */
export const DISK_MODULATION_RADIAL_SCALE = 2.5;

/** A well-mixed 32-bit integer from two lattice indices and a seed. The constants are arbitrary odd numbers. */
export function diskHash(i: number, j: number, seed: number): number {
  let h = (Math.imul(i >>> 0, 0x9e3779b1) + Math.imul(j >>> 0, 0x85ebca77) + Math.imul(seed >>> 0, 0xc2b2ae3d)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}

/** The hash as a number in [0, 1), using the top 24 bits so that Float32 holds it exactly. */
function hash01(i: number, j: number, seed: number): number {
  return (diskHash(i, j, seed) >>> 8) / 16_777_216;
}

/**
 * Smooth value noise in [0, 1] on a lattice that repeats every `cells` steps of `v`, so that a
 * pattern laid round a circle has no seam. `u` does not repeat.
 */
export function diskNoise(u: number, v: number, cells: number, seed: number): number {
  const uc = Math.min(Math.max(u, -4000), 4000);
  const vw = v - cells * Math.floor(v / cells);
  const iu = Math.floor(uc);
  const iv = Math.floor(vw);
  const fu = uc - iu;
  const fv = vw - iv;
  const su = fu * fu * (3 - 2 * fu);
  const sv = fv * fv * (3 - 2 * fv);
  // The lattice index along u is offset so that it is positive for any radius a disk can have.
  const i0 = iu + 4096;
  const j0 = iv % cells;
  const j1 = (iv + 1) % cells;
  const a = hash01(i0, j0, seed);
  const b = hash01(i0 + 1, j0, seed);
  const c = hash01(i0, j1, seed);
  const d = hash01(i0 + 1, j1, seed);
  const lo = a + (b - a) * su;
  const hi = c + (d - c) * su;
  return lo + (hi - lo) * sv;
}

/** Two octaves of the noise at one place in the pattern's own (co-rotating) frame, in [-1, 1]. */
export function diskPattern(logRadius: number, angle: number, seed: number): number {
  const u = logRadius * DISK_MODULATION_RADIAL_SCALE;
  const v = (angle / (2 * Math.PI)) * DISK_MODULATION_ANGULAR_CELLS;
  const coarse = diskNoise(u, v, DISK_MODULATION_ANGULAR_CELLS, seed);
  const fine = diskNoise(2 * u + 17.5, 2 * v, 2 * DISK_MODULATION_ANGULAR_CELLS, seed + 1);
  return 2 * (0.65 * coarse + 0.35 * fine) - 1;
}

/**
 * Where the pattern's two layers are in their cycles at time `time`. Gas at each radius carries
 * the pattern round at its own rate, so a single layer would wind up into ever finer spirals;
 * instead two layers each run for `period`, half a period apart, and each fades to nothing at
 * the moment it starts again. Returns `[t1, w1, t2, w2]`: each layer's time since it last
 * started and its weight; the weights add to 1.
 *
 * Computed on the CPU in Float64 and handed to the shader, because simulation time can be far
 * too large for a Float32. `time` and `period` are in the same unit (the hole's M).
 */
export function diskModulationPhase(time: number, period: number): [number, number, number, number] {
  if (!(period > 0) || !Number.isFinite(time)) return [0, 1, 0, 0];
  const c1 = time / period - Math.floor(time / period);
  const c2 = c1 < 0.5 ? c1 + 0.5 : c1 - 0.5;
  const w1 = 1 - Math.abs(2 * c1 - 1);
  return [c1 * period, w1, c2 * period, 1 - w1];
}

/**
 * The factor the disk's flux is multiplied by at a point of the disk: `1 + amount * pattern`,
 * within `1 - amount` and `1 + amount`.
 *
 * @param x, y  the point in the disk's plane, in the hole's spin frame, in units of M
 * @param omega  angular velocity of the gas there, in 1/M
 * @param phase  from `diskModulationPhase`
 * @param amount  0 switches the pattern off (it is off in true-colour mode)
 */
export function diskModulation(x: number, y: number, omega: number, phase: readonly [number, number, number, number], amount: number): number {
  const r2 = x * x + y * y;
  if (!(Math.abs(amount) > 0) || !(r2 > 0)) return 1;
  const logRadius = 0.5 * Math.log(r2);
  const angle = Math.atan2(y, x);
  const p1 = diskPattern(logRadius, angle - omega * phase[0], 11);
  const p2 = diskPattern(logRadius, angle - omega * phase[2], 29);
  return 1 + amount * (phase[1] * p1 + phase[3] * p2);
}

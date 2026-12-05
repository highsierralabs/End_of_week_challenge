// The disk's fine structure: sheared filaments painted on the Novikov-Thorne disk. Illustrative
// texture on a physical mean (plans/T03-disk-and-colour.md, Rev 2). A thin steady disk is
// perfectly smooth; real accretion flows are turbulent (the magnetorotational instability,
// Balbus and Hawley 1991), and the disk's differential rotation shears every patch of that
// turbulence into a trailing spiral, so simulated disks show thin, tightly wound filaments of
// brighter and darker gas. The pattern here has that character, and it moves as the gas does:
// each piece of it is carried round at the angular velocity Omega(r) of the gas at its radius,
// inner rings faster than outer ones. It is not computed from any simulation; it is shaped
// so that it cannot change what the disk radiates. At every radius its average round the circle
// is exactly zero, so the flux averaged round each ring is still Page and Thorne's (tested).
//
// The one thing to know before changing anything: every function here has a GLSL twin of the
// same name in disk.glsl.ts, doing the same arithmetic in the same order, and the self-test
// compares the two on the GPU (selftest.ts). The constants are written into the GLSL from this
// file. Change both together.
//
// How the zero average is kept exactly. One layer of the pattern is n^2 rescaled, where
//   n(r, phi) = sum_i A_i(r) cos(m_i phi + psi_i(r))
// with distinct whole numbers m_i. Round a circle, cos(m phi + psi) averages 0 and the product of
// two terms of different m averages 0, so n^2 averages exactly (1/2) sum_i A_i^2, whatever the
// A_i(r) and psi_i(r) are. Subtracting that leaves a pattern of mean zero at every radius, of
// bright thin ridges where |n| is large. A share of n itself is added (dark lanes as well as
// bright ones), which also averages 0. Several layers are mixed with weights that depend only on
// radius and time, which keeps the mean zero. Turning the pattern with the gas (phi minus
// Omega(r) times its age) keeps it zero too.
//
// How it moves without winding up for ever. Differential rotation winds any pattern tighter
// without end. Real turbulence is destroyed and reborn on about an orbital time, so a layer here
// lives for one period of its rung and fades out as a new one, started half a period later, fades
// in. The periods come in a ladder (16 M, 64 M, 256 M, ...), and each radius uses the two rungs
// nearest DISK_PATTERN_LIFE_ORBITS of its own orbital period, so that inner rings, which turn in a
// few M, and outer rings, which take thousands, both renew on their own clock. Where each layer
// is in its cycle is worked out on the CPU in Float64 (`diskModulationPhase`), because simulation
// time can be far too large for a Float32.
//
// The anti-aliasing fade (`view`) stands in for a pixel averaging the streaks. With a slanted
// pixel it fades a term by different amounts round a ring, and it is the one thing that can move
// a ring's average: by up to about 3 percent (tested). The light the disk sends out is the
// unfaded pattern, whose ring averages are exact.

/**
 * Strength of the pattern: the disk's flux is multiplied by 1 + amount * pattern. The pattern is
 * never below -DISK_PATTERN_FLOOR, so an amount up to 1 / DISK_PATTERN_FLOOR keeps every point's
 * flux positive, and with it the average exact (a clamp at zero would bias it).
 */
export const DISK_MODULATION_AMOUNT = 0.3;
/** Terms (azimuthal wave numbers) in one layer of filaments. */
export const DISK_FILAMENT_MODES = 12;
/** Rungs of the ladder of layer lifetimes. */
export const DISK_PATTERN_LEVELS = 8;
/** Lifetime of a layer on the lowest rung, in M of the hole's time; each rung is DISK_PATTERN_LEVEL_RATIO times longer. */
export const DISK_PATTERN_BASE_PERIOD = 16;
export const DISK_PATTERN_LEVEL_RATIO = 4;
/** A layer lives about this many orbits of the gas it is drawn on. */
export const DISK_PATTERN_LIFE_ORBITS = 0.5;
/**
 * A layer is this share of n itself (dark lanes and bright lanes alike) and the rest n^2 (thin
 * bright ridges). The n part is n over the sum of the amplitudes, which lies in [-1, 1], times
 * the gain.
 */
export const DISK_FILAMENT_LINEAR = 0.4;
export const DISK_FILAMENT_LINEAR_GAIN = 2.5;
/** The lowest value the mixed pattern can take: one layer is at least -(1 - L) - L * gain, and the mix of up to four layers at most twice that. */
export const DISK_PATTERN_FLOOR = 2 * (1 - DISK_FILAMENT_LINEAR + DISK_FILAMENT_LINEAR * DISK_FILAMENT_LINEAR_GAIN);
/** Cycle counts are taken modulo this, so they stay exact in a Float32. */
export const DISK_PATTERN_CYCLE_WRAP = 4096;
/** Floats per disk in the phase array: two per rung (fraction of the cycle, cycle count). */
export const DISK_PATTERN_PHASE_FLOATS = 2 * DISK_PATTERN_LEVELS;
/** Fine structure finer than this many cycles per pixel starts to fade, and is gone at the second number. */
export const DISK_FILAMENT_FADE_FROM = 0.2;
export const DISK_FILAMENT_FADE_TO = 0.45;

const TWO_PI = 6.283185307179586;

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
export function diskHash01(i: number, j: number, seed: number): number {
  return (diskHash(i, j, seed) >>> 8) / 16_777_216;
}

/** One term of a layer: a wave of `m` crests round the circle, wound by `k` per unit of ln r, with a slow swell of its amplitude across radius. */
export interface FilamentMode {
  /** Crests round the circle (a whole number; the terms' numbers are all different). */
  readonly m: number;
  /** Radians of phase per unit of ln r when the layer starts: a trailing spiral of pitch atan(m / k). */
  readonly k: number;
  readonly chi: number;
  /** The swell of the amplitude: 0.55 + 0.45 cos(kappa ln r + eta + layer shift). */
  readonly kappa: number;
  readonly eta: number;
  readonly amp: number;
}

/**
 * The terms, drawn once from the hash and rounded to Float32 so that the GLSL constants are the
 * same numbers. Wave numbers from 3 to a few hundred, about one and a half times apart; amplitude
 * falling as m^-0.9, so the large swirls carry most of the contrast and the finest ones give
 * texture. Starting pitch between about 20 and 50 degrees (atan(1/0.8) to atan(1/2.5)), which the
 * shear winds tighter as the layer ages.
 */
export const DISK_FILAMENT_TABLE: readonly FilamentMode[] = (() => {
  const modes: FilamentMode[] = [];
  let last = 0;
  for (let i = 0; i < DISK_FILAMENT_MODES; i++) {
    const m = Math.max(Math.round(3 * 1.5 ** (i + 0.6 * diskHash01(i, 1, 7))), last + 1);
    last = m;
    modes.push({
      m,
      k: Math.fround(m * (0.8 + 1.7 * diskHash01(i, 2, 7))),
      chi: Math.fround(TWO_PI * diskHash01(i, 3, 7)),
      kappa: Math.fround(2 + 5 * diskHash01(i, 4, 7)),
      eta: Math.fround(TWO_PI * diskHash01(i, 5, 7)),
      amp: Math.fround(m ** -0.9),
    });
  }
  return modes;
})();

/**
 * Where each rung's layers are in their cycles at time `time` (in the hole's M): for rung j, the
 * fraction of its cycle `time / P_j` has run, and how many whole cycles have passed modulo
 * DISK_PATTERN_CYCLE_WRAP. Computed in Float64; written into `out` (DISK_PATTERN_PHASE_FLOATS
 * numbers) at `offset`, and returned.
 */
export function diskModulationPhase(time: number, out: Float32Array | number[] = new Array<number>(DISK_PATTERN_PHASE_FLOATS).fill(0), offset = 0): Float32Array | number[] {
  const t = Number.isFinite(time) ? time : 0;
  for (let j = 0; j < DISK_PATTERN_LEVELS; j++) {
    const c = t / (DISK_PATTERN_BASE_PERIOD * DISK_PATTERN_LEVEL_RATIO ** j);
    const whole = Math.floor(c);
    let fraction = c - whole;
    // Float32 must not round a fraction just under 1 up to 1, which is the start of the next cycle.
    if (Math.fround(fraction) >= 1) fraction = 0.99999994;
    const wrap = whole - DISK_PATTERN_CYCLE_WRAP * Math.floor(whole / DISK_PATTERN_CYCLE_WRAP);
    out[offset + 2 * j] = fraction;
    out[offset + 2 * j + 1] = wrap;
  }
  return out;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * One layer of filaments at a point: a number of mean zero round every circle, at least -1.
 *
 * @param r, lr  the radius in M and its natural log
 * @param cosPhi, sinPhi, phi  the point's azimuth in the hole's frame
 * @param omega, shear  Omega(r) in 1/M, and -dOmega/d ln r in 1/M
 * @param age  how long this layer has been carried round, in M
 * @param cycle, seed  which layer it is: each new one is turned and shifted at random
 * @param view  (e2x, e2y, f1, f2): the size of a pixel on the disk, f2 M along the unit vector
 *              e2 of the disk's plane and f1 M across it; zeros switch the fading off
 */
export function diskFilamentLayer(r: number, lr: number, cosPhi: number, sinPhi: number, phi: number, omega: number, shear: number, age: number, cycle: number, seed: number, view: ArrayLike<number>): number {
  const rot = TWO_PI * diskHash01(cycle, 11, seed);
  const shift = TWO_PI * diskHash01(cycle, 12, seed);
  // The layer's own angle: where the gas now here was when the layer started, turned at random.
  let w = phi - omega * age + rot;
  w -= TWO_PI * Math.floor(w / TWO_PI);
  // How much the shear has wound the layer up since it started, per unit of ln r and per crest.
  const wind = shear * age;
  const e2x = view[0]!;
  const e2y = view[1]!;
  const f1 = view[2]!;
  const f2 = view[3]!;
  const ir = 1 / r;
  let n = 0;
  let sAtt = 0;
  let sRef = 0;
  let sAbs = 0;
  for (const md of DISK_FILAMENT_TABLE) {
    const e = 0.55 + 0.45 * Math.cos(md.kappa * lr + md.eta + shift);
    const amp = md.amp * e;
    // The wave's direction and length on the disk: radial part (k + m wind)/r, azimuthal part m/r.
    const kr = (md.k + md.m * wind) * ir;
    const kp = md.m * ir;
    const kx = kr * cosPhi - kp * sinPhi;
    const ky = kr * sinPhi + kp * cosPhi;
    const a1 = (kx * -e2y + ky * e2x) * f1;
    const a2 = (kx * e2x + ky * e2y) * f2;
    const perPixel = Math.sqrt(a1 * a1 + a2 * a2) / TWO_PI;
    const att = amp * (1 - smooth(DISK_FILAMENT_FADE_FROM, DISK_FILAMENT_FADE_TO, perPixel));
    n += att * Math.cos(md.m * w + md.k * lr + md.chi + shift);
    sAtt += att * att;
    sRef += amp * amp;
    sAbs += amp;
  }
  // Mean of n^2 round the circle is sAtt / 2 exactly, and of n zero; both are scaled by unfaded
  // sums, so the pattern fades to nothing, rather than being stretched back up, where it is finer
  // than a pixel. The amplitudes are positive (the swell is at least 0.1), so |n| <= sAbs.
  const ridges = (2 * n * n - sAtt) / Math.max(sRef, 1e-12);
  const lanes = n / Math.max(sAbs, 1e-12);
  return (1 - DISK_FILAMENT_LINEAR) * ridges + DISK_FILAMENT_LINEAR * DISK_FILAMENT_LINEAR_GAIN * lanes;
}

/**
 * The factor the disk's flux is multiplied by at a point of the disk: 1 + amount * pattern,
 * never below 0, exactly 1 when amount is 0. Its average round any circle is exactly 1.
 *
 * @param x, y  the point in the disk's plane, in the hole's spin frame, in units of M
 * @param r  its radius (Kerr-Schild, units of M); @param a  the spin a/M
 * @param phase  DISK_PATTERN_PHASE_FLOATS numbers from `diskModulationPhase`
 * @param amount  0 switches the pattern off (it is off in true-colour mode)
 * @param view  the pixel's footprint on the disk (see `diskFilamentLayer`)
 */
export function diskModulation(x: number, y: number, r: number, a: number, phase: ArrayLike<number>, amount: number, view: ArrayLike<number>): number {
  const rho = Math.sqrt(x * x + y * y);
  if (!(Math.abs(amount) > 0) || !(r > 0) || !(rho > 0)) return 1;
  const lr = Math.log(r);
  const r15 = r * Math.sqrt(r);
  const kepler = r15 + a;
  if (!(kepler > 0)) return 1;
  const omega = 1 / kepler;
  // -dOmega/d ln r for Omega = 1 / (r^(3/2) + a).
  const shear = 1.5 * r15 * omega * omega;
  const cosPhi = x / rho;
  const sinPhi = y / rho;
  const phi = Math.atan2(y, x);
  // The rung whose layers live about one orbit here: s = log4(life / base period).
  const life = TWO_PI * kepler * DISK_PATTERN_LIFE_ORBITS;
  const s = Math.min(Math.max(Math.log(life / DISK_PATTERN_BASE_PERIOD) / Math.log(DISK_PATTERN_LEVEL_RATIO), 0), DISK_PATTERN_LEVELS - 1.001);
  const j0 = Math.floor(s);
  const f = s - j0;
  let sum = 0;
  let norm = 0;
  for (let jj = 0; jj < 2; jj++) {
    const j = j0 + jj;
    const wl = jj === 0 ? 1 - f : f;
    if (!(wl > 0)) continue;
    const period = DISK_PATTERN_BASE_PERIOD * DISK_PATTERN_LEVEL_RATIO ** j;
    const c1 = phase[2 * j]!;
    const n1 = phase[2 * j + 1]!;
    const second = c1 >= 0.5;
    const c2 = second ? c1 - 0.5 : c1 + 0.5;
    const n2 = (n1 + (second ? 1 : 0)) % DISK_PATTERN_CYCLE_WRAP;
    // A layer weighs nothing at the moment it starts again, so nothing jumps on screen.
    const w1 = wl * (1 - Math.abs(2 * c1 - 1));
    const w2 = wl - w1;
    const seed = 101 + 2 * j;
    if (w1 > 0) sum += w1 * diskFilamentLayer(r, lr, cosPhi, sinPhi, phi, omega, shear, c1 * period, 2 * n1, seed, view);
    if (w2 > 0) sum += w2 * diskFilamentLayer(r, lr, cosPhi, sinPhi, phi, omega, shear, c2 * period, 2 * n2 + 1, seed, view);
    norm += w1 * w1 + w2 * w2;
  }
  // Independent layers mixed with weights w add in quadrature; dividing by the root of the sum of
  // the squared weights keeps the contrast the same through a fade. It depends on r and t only,
  // so the mean round the circle stays zero.
  const pattern = sum / Math.sqrt(Math.max(norm, 1e-6));
  return Math.max(1 + amount * pattern, 0);
}

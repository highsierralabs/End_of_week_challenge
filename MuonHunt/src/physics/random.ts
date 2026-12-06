// Seeded randomness (plan T01). Generator: sfc32 (Chris Doty-Humphrey's small fast counting
// generator), seeded through splitmix32. Poisson: sequential inversion for small means, and
// W. Hormann's transformed rejection PTRS (Insurance: Mathematics and Economics 12 (1993) 39) for
// means of 10 and above.

/** A generator of uniform numbers in [0, 1). */
export type Rng = () => number;

function splitmix32(state: number): () => number {
  let s = state >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return (z ^ (z >>> 15)) >>> 0;
  };
}

/** A 32-bit seed from any mix of numbers and strings (FNV-1a over their text). */
export function hashSeed(...parts: (number | string)[]): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    const text = String(part);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ 0x1f, 0x01000193); // separator, so ('ab','c') differs from ('a','bc')
  }
  return h >>> 0;
}

/** The same seed gives the same sequence. Any finite number is a valid seed. */
export function createRng(seed: number): Rng {
  const mix = splitmix32(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff ? seed : hashSeed(seed));
  let a = mix();
  let b = mix();
  let c = mix();
  let d = mix();
  const next = (): number => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  return next;
}

/** A standard normal number (Box and Muller). */
export function normal(rng: Rng): number {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

/** ln(k!) for a whole number k >= 0. */
function logFactorial(k: number): number {
  if (k < 10) {
    let f = 1;
    for (let i = 2; i <= k; i++) f *= i;
    return Math.log(f);
  }
  // Stirling's series
  const n = k + 1;
  const n2 = n * n;
  return (n - 0.5) * Math.log(n) - n + 0.5 * Math.log(2 * Math.PI) + (1 / 12 - (1 / 360 - 1 / (1260 * n2)) / n2) / n;
}

/** From this mean up a Poisson number is drawn as a rounded normal one (see `poisson`). */
export const POISSON_EXACT_BELOW = 1e9;

/**
 * A Poisson-distributed whole number with the given mean. Zero for a mean that is not positive.
 * Exact (to the precision of the generator) below a mean of 1e9; from there up it is a rounded
 * normal number, because the rejection test subtracts logarithms of size about the mean and loses
 * its precision (at 1e9 the Poisson skewness is 3e-5, which the normal number leaves out).
 */
export function poisson(mean: number, rng: Rng): number {
  if (!(mean > 0)) return 0;
  if (mean >= POISSON_EXACT_BELOW) return Math.max(0, Math.round(mean + Math.sqrt(mean) * normal(rng)));
  if (mean < 10) {
    let k = 0;
    let p = Math.exp(-mean);
    let sum = p;
    const u = rng();
    while (u > sum) {
      k++;
      p *= mean / k;
      sum += p;
      // Past the mode the terms shrink below what u (at most 1 - 2^-53) can tell apart, and the
      // sum stops short of it: the tail is not resolvable, so stop here.
      if (k > mean && p < 1e-17) break;
    }
    return k;
  }
  // PTRS
  const b = 0.931 + 2.53 * Math.sqrt(mean);
  const a = -0.059 + 0.02483 * b;
  const invAlpha = 1.1239 + 1.1328 / (b - 3.4);
  const vr = 0.9277 - 3.6224 / (b - 2);
  const logMean = Math.log(mean);
  for (;;) {
    const u = rng() - 0.5;
    const v = rng();
    const us = 0.5 - Math.abs(u);
    const k = Math.floor(((2 * a) / us + b) * u + mean + 0.43);
    if (us >= 0.07 && v <= vr) return k;
    if (k < 0 || (us < 0.013 && v > us)) continue;
    if (Math.log((v * invAlpha) / (a / (us * us) + b)) <= k * logMean - mean - logFactorial(k)) return k;
  }
}

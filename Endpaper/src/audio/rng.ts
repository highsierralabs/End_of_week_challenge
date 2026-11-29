// Seeded random numbers. Every random choice the sound makes is drawn from one of these
// generators, so a given seed always renders the same samples.

/** Returns the next value in [0, 1). */
export type Rng = () => number;

/** mulberry32: small and fast, and plenty for music. */
export function createRng(seed: number): Rng {
  let a = (Number.isFinite(seed) ? Math.floor(seed) : 0) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A well-mixed seed for stream number `stream`, so foley and score never share a sequence. */
export function splitSeed(seed: number, stream: number): number {
  let h = (((Number.isFinite(seed) ? Math.floor(seed) : 0) >>> 0) ^ Math.imul(stream + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Index chosen with probability proportional to its weight, for u in [0, 1). Negative and
 * non-finite weights count as zero; with nothing to choose between, the choice is uniform.
 */
export function pickWeighted(weights: readonly number[], u: number): number {
  const n = weights.length;
  if (n === 0) return -1;
  let total = 0;
  for (const w of weights) if (Number.isFinite(w) && w > 0) total += w;
  const v = Math.min(Math.max(Number.isFinite(u) ? u : 0, 0), 0.999999999);
  if (total <= 0) return Math.min(n - 1, Math.floor(v * n));
  let acc = 0;
  let last = 0;
  const target = v * total;
  for (let i = 0; i < n; i++) {
    const w = weights[i]!;
    if (!(Number.isFinite(w) && w > 0)) continue;
    acc += w;
    last = i;
    if (target < acc) return i;
  }
  return last;
}

// mulberry32: a small seeded generator. The simulation never calls Math.random.

/** State kept in an object so a flock can be re-seeded without allocating. */
export interface Rng {
  state: number;
}

export function createRng(seed: number): Rng {
  return { state: seed >>> 0 };
}

export function seedRng(rng: Rng, seed: number): void {
  rng.state = seed >>> 0;
}

/** The next value in [0, 1). */
export function nextFloat(rng: Rng): number {
  rng.state = (rng.state + 0x6d2b79f5) >>> 0;
  let t = rng.state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** The same generator as a closure, for callers that want a plain function. */
export function mulberry32(seed: number): () => number {
  const rng = createRng(seed);
  return () => nextFloat(rng);
}

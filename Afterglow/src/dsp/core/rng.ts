// The seeded random generator for every pure layer (Math.random is banned there), plus stateless
// hashes for randomness that must not depend on draw order.
// Before changing anything here, know that songs must render to identical samples every time: any
// change to the generator or the hashes changes the sound of every saved song and demo.

/**
 * A 32-bit integer hash of two numbers (each is truncated to 32 bits). Uses the murmur3 finaliser
 * on a combination of both, so neighbouring inputs give unrelated outputs.
 */
export function hash32(a: number, b: number): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b);
  h ^= Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** hash32 mapped to [0, 1). */
export function hashUnit(a: number, b: number): number {
  return hash32(a, b) / 4294967296;
}

/**
 * mulberry32: a small, fast generator with a 2^32 period, plenty for audio. The seed is hashed
 * first, so seeds 0, 1, 2 start unrelated streams.
 */
export class Rng {
  // Initialised here so the fields never hold undefined: V8 would then box every state stored
  // that does not fit a small integer (about half of them), 16 bytes per draw.
  private s = 0;
  private seed = 0;

  constructor(seed: number) {
    this.seed = hash32(Number.isFinite(seed) ? Math.trunc(seed) : 0, 0x2545f491);
    this.s = this.seed | 0;
  }

  /** Uniform in [0, 1). */
  next(): number {
    const s = (this.s = (this.s + 0x6d2b79f5) | 0);
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform in [-1, 1). */
  bipolar(): number {
    return this.next() * 2 - 1;
  }

  /**
   * Write next() values into out[from, to): the same numbers, in the same order, as that many
   * calls to next(). The generator is written out here, not called, so nothing is boxed per value.
   */
  fill(out: Float32Array | Float64Array, from: number, to: number): void {
    let s = this.s;
    for (let i = from; i < to; i++) {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), s | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      out[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    this.s = s;
  }

  /** Write bipolar() values into out[from, to), the same numbers as that many calls to bipolar(). */
  fillBipolar(out: Float32Array | Float64Array, from: number, to: number): void {
    let s = this.s;
    for (let i = from; i < to; i++) {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), s | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      out[i] = (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
    }
    this.s = s;
  }

  /** Uniform integer in 0..n-1; 0 when n < 1. */
  int(n: number): number {
    if (!(n >= 1)) return 0;
    return Math.floor(this.next() * Math.floor(n));
  }

  /**
   * An independent stream derived from this generator's seed and `salt`. It does not draw from
   * or advance this generator, so fork(3) gives the same stream whenever it is called.
   */
  fork(salt: number): Rng {
    const r = new Rng(0);
    r.seed = hash32(this.seed, hash32(Number.isFinite(salt) ? Math.trunc(salt) : 0, 0x7f4a7c15));
    r.s = r.seed | 0;
    return r;
  }
}

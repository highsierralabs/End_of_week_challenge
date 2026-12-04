// Stateless integer hashes for the engine: the seed of each instrument and the choice a random
// arpeggio makes at each step. They are written here rather than taken from src/dsp/core so the
// engine depends on the contracts only.
//
// Before changing: a change to any function here changes the sound of every saved song that uses
// a random arpeggio, and the seed every instrument is created with. Treat the outputs as frozen.

/** A 32-bit finalizer (lowbias32): every input bit affects every output bit. Returns 0..2^32-1. */
export function mix32(x: number): number {
  let h = x | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Hash of three integers, order-sensitive. Non-integers are floored first. */
export function hash3(a: number, b: number, c: number): number {
  let h = mix32(Math.floor(a) ^ 0x9e3779b9);
  h = mix32(h ^ Math.imul(Math.floor(b) | 0, 0x85ebca6b));
  h = mix32(h ^ Math.imul(Math.floor(c) | 0, 0xc2b2ae35));
  return h;
}

/** FNV-1a of a string, 32 bits. */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

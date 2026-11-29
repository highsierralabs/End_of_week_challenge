// The seeded generator behind every random choice in the sound.
import { describe, expect, it } from 'vitest';
import { createRng, pickWeighted, splitSeed } from '../../../src/audio/rng';

describe('createRng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 1000; i++) expect(a()).toBe(b());
  });

  it('gives different sequences for different seeds', () => {
    const a = createRng(1);
    const b = createRng(2);
    let same = 0;
    for (let i = 0; i < 100; i++) if (a() === b()) same++;
    expect(same).toBeLessThan(3);
  });

  it('stays in [0, 1) and is roughly uniform', () => {
    const rng = createRng(7);
    const bins = new Array<number>(10).fill(0);
    let sum = 0;
    const n = 50000;
    for (let i = 0; i < n; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      bins[Math.floor(v * 10)]!++;
      sum += v;
    }
    expect(sum / n).toBeCloseTo(0.5, 2);
    for (const count of bins) expect(Math.abs(count - n / 10)).toBeLessThan(n / 10 / 10);
  });

  it('accepts any number as a seed', () => {
    for (const seed of [0, -1, 1.5, 2 ** 40, NaN, Infinity]) {
      const v = createRng(seed)();
      expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe('splitSeed', () => {
  it('gives each stream its own seed, repeatably', () => {
    const seeds = [0, 1, 2, 3].map((stream) => splitSeed(123, stream));
    expect(new Set(seeds).size).toBe(4);
    expect(splitSeed(123, 2)).toBe(seeds[2]);
    expect(splitSeed(124, 2)).not.toBe(seeds[2]);
    for (const s of seeds) expect(Number.isInteger(s) && s >= 0 && s < 2 ** 32).toBe(true);
  });
});

describe('pickWeighted', () => {
  it('follows the weights', () => {
    const rng = createRng(3);
    const counts = [0, 0, 0];
    for (let i = 0; i < 30000; i++) counts[pickWeighted([1, 2, 7], rng())]!++;
    expect(counts[0]! / 30000).toBeCloseTo(0.1, 1);
    expect(counts[1]! / 30000).toBeCloseTo(0.2, 1);
    expect(counts[2]! / 30000).toBeCloseTo(0.7, 1);
  });

  it('never picks a zero, negative or non-finite weight while a positive one exists', () => {
    const rng = createRng(4);
    for (let i = 0; i < 2000; i++) expect(pickWeighted([0, -3, NaN, 2, 0], rng())).toBe(3);
    expect(pickWeighted([0, 5, 0], 0)).toBe(1);
    expect(pickWeighted([0, 5, 0], 0.999999)).toBe(1);
  });

  it('falls back to a uniform choice when nothing has weight, and to -1 when there is nothing', () => {
    expect(pickWeighted([0, 0, 0, 0], 0.6)).toBe(2);
    expect(pickWeighted([], 0.5)).toBe(-1);
  });

  it('tolerates u outside [0, 1)', () => {
    expect(pickWeighted([1, 1], -5)).toBe(0);
    expect(pickWeighted([1, 1], 7)).toBe(1);
    expect(pickWeighted([1, 1], NaN)).toBe(0);
  });
});

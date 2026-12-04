// Tests for the seeded generator and the stateless hashes (plan T01, Checks: Rng).
// Before changing anything here, know that determinism is the point: a failure here means saved
// songs would no longer render the same.

import { describe, expect, it } from 'vitest';
import { Rng, hash32, hashUnit } from '../../../src/dsp/core';

describe('Rng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = new Rng(1234);
    const b = new Rng(1234);
    for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
  });

  it('gives different sequences for different seeds, even neighbouring ones', () => {
    const a = new Rng(1);
    const b = new Rng(2);
    let same = 0;
    for (let i = 0; i < 1000; i++) if (a.next() === b.next()) same++;
    expect(same).toBe(0);
  });

  it('stays in [0, 1) with a mean near 0.5 over 100k draws', () => {
    const r = new Rng(42);
    let sum = 0;
    let min = 1;
    let max = 0;
    for (let i = 0; i < 100_000; i++) {
      const x = r.next();
      sum += x;
      if (x < min) min = x;
      if (x > max) max = x;
    }
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThan(1);
    expect(sum / 100_000).toBeGreaterThan(0.495);
    expect(sum / 100_000).toBeLessThan(0.505);
  });

  it('bipolar stays in [-1, 1) and int stays in 0..n-1 and covers it', () => {
    const r = new Rng(7);
    const seen = new Set<number>();
    for (let i = 0; i < 10_000; i++) {
      const b = r.bipolar();
      expect(b).toBeGreaterThanOrEqual(-1);
      expect(b).toBeLessThan(1);
      const k = r.int(6);
      expect(Number.isInteger(k) && k >= 0 && k < 6).toBe(true);
      seen.add(k);
    }
    expect(seen.size).toBe(6);
    expect(r.int(0)).toBe(0);
  });

  it('fork gives a repeatable stream independent of the parent and of other salts', () => {
    const parent = new Rng(99);
    const f1 = parent.fork(1);
    parent.next();
    parent.next();
    const f1again = parent.fork(1);
    const f2 = parent.fork(2);
    const fresh = new Rng(99);
    let same12 = 0;
    let sameParent = 0;
    for (let i = 0; i < 1000; i++) {
      const x = f1.next();
      expect(f1again.next()).toBe(x);
      if (x === f2.next()) same12++;
      if (x === fresh.next()) sameParent++;
    }
    expect(same12).toBe(0);
    expect(sameParent).toBe(0);
  });

  it('hashes are deterministic, spread out and in range', () => {
    expect(hash32(3, 4)).toBe(hash32(3, 4));
    expect(hash32(3, 4)).not.toBe(hash32(4, 3));
    expect(hash32(3, 4)).not.toBe(hash32(3, 5));
    let sum = 0;
    for (let i = 0; i < 10_000; i++) {
      const u = hashUnit(i, 17);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
      sum += u;
    }
    expect(Math.abs(sum / 10_000 - 0.5)).toBeLessThan(0.01);
  });
});

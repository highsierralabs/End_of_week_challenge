// The wave history's ring (src/sim/systems/gw/ring.ts): samples come back in order with exact
// times, and re-choosing the spacing keeps the wave's power (plan T25's check: "resampling when
// the time scale changes keeps the history's power within 1 percent").
import { describe, expect, it } from 'vitest';
import { GW_STRIDE, sampleQ2 } from '../../../../src/contracts/gw';
import { createWaveRing, type WaveRing } from '../../../../src/sim/systems/gw/ring';

/** A rotating quadrupole of unit amplitude: what a circular pair gives, `perCycle` samples to a wave cycle. */
function wave(k: number, perCycle: number): number[] {
  const phase = (2 * Math.PI * k) / perCycle;
  return [-Math.cos(phase), -Math.sin(phase), 0, Math.cos(phase), 0, 0];
}

/** Mean square of all six components of the samples whose time is at or after `from`. */
function meanSquare(ring: WaveRing, from: number): number {
  const s: number[] = [0, 0, 0, 0, 0, 0];
  let sum = 0;
  let n = 0;
  for (let k = 0; k < ring.count; k++) {
    if (ring.t0 + k * ring.dt < from) continue;
    ring.read(k, s);
    for (let c = 0; c < GW_STRIDE; c++) sum += s[c]! * s[c]!;
    n++;
  }
  return sum / n;
}

describe('wave ring: order and times', () => {
  it('holds the newest samples in order, with times that are whole steps from the start', () => {
    const ring = createWaveRing(8);
    expect(ring.count).toBe(0);
    expect(ring.dt).toBe(0);
    ring.start(100, 0.25);
    expect(ring.tNext).toBe(100);
    for (let k = 0; k < 21; k++) ring.push([k, 0, 0, -k, 0, 0]);
    expect(ring.count).toBe(8);
    expect(ring.pushed).toBe(21);
    // Samples 13 to 20 are left, at 100 + k / 4 exactly.
    expect(ring.t0).toBe(100 + 13 * 0.25);
    expect(ring.tLast).toBe(105);
    expect(ring.tNext).toBe(105.25);
    const s: number[] = [];
    for (let k = 0; k < 8; k++) {
      ring.read(k, s);
      expect(s).toEqual([13 + k, 0, 0, -(13 + k), 0, 0]);
    }
    const h = ring.history([1, 2, 3]);
    expect(h.count).toBe(8);
    expect(h.dt).toBe(0.25);
    expect(h.t0).toBe(ring.t0);
    expect(h.origin).toEqual([1, 2, 3]);
    expect(Array.from(h.q2.filter((_, i) => i % GW_STRIDE === 0))).toEqual([13, 14, 15, 16, 17, 18, 19, 20]);
    // The contract's reader finds the samples where the ring says they are.
    const mid: number[] = [];
    expect(sampleQ2(h, ring.t0 + 2.5 * 0.25, mid)).toBe(true);
    expect(mid[0]).toBeCloseTo(15.5, 6);
    expect(sampleQ2(h, ring.tLast + 0.01, mid)).toBe(false);
  });

  it('does not drift: the millionth sample is where the first one says it is', () => {
    const ring = createWaveRing(16);
    const dt = 0.1;
    ring.start(7, dt);
    for (let k = 0; k < 1_000_000; k++) ring.push([0, 0, 0, 0, 0, 0]);
    // Summing 0.1 a million times is off by about 1e-6; one multiplication is off by rounding only.
    expect(ring.tLast).toBe(7 + 999_999 * dt);
    expect(ring.tNext).toBe(7 + 1_000_000 * dt);
  });

  it('keeps a number that is not finite out of the history', () => {
    const ring = createWaveRing(4);
    ring.start(0, 1);
    ring.push([NaN, Infinity, -Infinity, 2, 0, 0]);
    const s: number[] = [];
    ring.read(0, s);
    expect(s).toEqual([0, 0, 0, 2, 0, 0]);
  });

  it('starts afresh, and jumps a gap longer than itself, under a new epoch', () => {
    const ring = createWaveRing(4);
    ring.start(0, 1);
    for (let k = 0; k < 6; k++) ring.push(wave(k, 8));
    const epoch = ring.epoch;
    // 100 samples go unrecorded; the next one is still on the same grid.
    ring.jump(100);
    expect(ring.count).toBe(0);
    expect(ring.epoch).toBe(epoch + 1);
    expect(ring.tNext).toBe(106);
    ring.push(wave(0, 8));
    expect(ring.t0).toBe(106);
    ring.start(50, 2);
    expect(ring.epoch).toBe(epoch + 2);
    expect(ring.count).toBe(0);
    expect(ring.tNext).toBe(50);
    expect(ring.dt).toBe(2);
  });
});

describe('wave ring: re-choosing the spacing', () => {
  it('refines a wave sampled 16 times a cycle with under 1 percent of its power lost', () => {
    // 16 samples a wave cycle is the coarsest the wave system lets the history get (32 an orbit).
    const ring = createWaveRing(4096);
    ring.start(0, 1);
    for (let k = 0; k < 4096; k++) ring.push(wave(k, 16));
    const newest: number[] = [];
    ring.read(ring.count - 1, newest);
    const tLast = ring.tLast;
    const before = meanSquare(ring, tLast - 1000);
    const epoch = ring.epoch;
    ring.regrid(0.5);
    expect(ring.epoch).toBe(epoch + 1);
    expect(ring.dt).toBe(0.5);
    expect(ring.count).toBe(4096);
    // The newest sample has not moved or changed; the ring now reaches back half as far.
    expect(ring.tLast).toBe(tLast);
    const s: number[] = [];
    ring.read(ring.count - 1, s);
    expect(s).toEqual(newest);
    expect(ring.t0).toBe(tLast - 4095 * 0.5);
    const after = meanSquare(ring, tLast - 1000);
    console.log(`refining by 2 at 16 samples a cycle: power ratio ${(after / before).toFixed(5)}`);
    expect(Math.abs(after / before - 1)).toBeLessThan(0.01);
    // And each new sample is the wave itself, to the cubic's accuracy.
    let worst = 0;
    for (let k = 0; k < ring.count; k++) {
      ring.read(k, s);
      const truth = wave((ring.t0 + k * ring.dt) / 1, 16);
      for (let c = 0; c < GW_STRIDE; c++) worst = Math.max(worst, Math.abs(s[c]! - truth[c]!));
    }
    expect(worst).toBeLessThan(2e-3);
  });

  it('refines by an uneven factor and coarsens a slow wave, each within 1 percent', () => {
    const ring = createWaveRing(2048);
    ring.start(-300, 1);
    for (let k = 0; k < 2048; k++) ring.push(wave(k, 20));
    const tLast = ring.tLast;
    const before = meanSquare(ring, tLast - 500);
    ring.regrid(1 / 6.3);
    expect(ring.tLast).toBeCloseTo(tLast, 9);
    const fine = meanSquare(ring, tLast - 300);
    expect(Math.abs(fine / before - 1)).toBeLessThan(0.01);

    // A wave of 200 samples a cycle, coarsened 2.5 times: still 80 a cycle.
    const slow = createWaveRing(2048);
    slow.start(0, 1);
    for (let k = 0; k < 2048; k++) slow.push(wave(k, 200));
    const whole = meanSquare(slow, 0);
    slow.regrid(2.5);
    expect(slow.dt).toBe(2.5);
    expect(slow.count).toBe(Math.floor(2047 / 2.5) + 1);
    expect(slow.tLast).toBe(2047);
    expect(Math.abs(meanSquare(slow, 0) / whole - 1)).toBeLessThan(0.01);
  });

  it('handles a ring that is empty or nearly so', () => {
    const ring = createWaveRing(8);
    ring.start(10, 1);
    ring.regrid(0.25);
    expect(ring.dt).toBe(0.25);
    expect(ring.tNext).toBe(10);
    ring.push([1, 0, 0, 0, 0, 0]);
    ring.push([3, 0, 0, 0, 0, 0]);
    // Two samples: the straight line between them.
    ring.regrid(0.125);
    expect(ring.count).toBe(3);
    const s: number[] = [];
    ring.read(1, s);
    expect(s[0]).toBeCloseTo(2, 6);
    expect(ring.tLast).toBe(10.25);
    // A spacing that is not a number is ignored.
    ring.regrid(NaN);
    ring.regrid(0);
    expect(ring.dt).toBe(0.125);
  });
});

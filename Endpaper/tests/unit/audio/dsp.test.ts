// The sample generators: noise, impulse responses, the soft clip, a rendered sprinkle.
import { describe, expect, it } from 'vitest';
import { crackleNoise, HALL, harmonicWave, impulseResponse, pinkNoise, renderSprinkle, ROOM, softClipCurve, SPRINKLE_TAIL, whiteNoise } from '../../../src/audio/dsp';
import { sprinklePlan } from '../../../src/audio/logic';
import { measure, spectralCentroid, toDb } from '../../../src/audio/measure';
import { createRng } from '../../../src/audio/rng';

const SR = 44100;
const energy = (x: Float32Array, from = 0, to = x.length): number => {
  let e = 0;
  for (let i = from; i < to; i++) e += x[i]! * x[i]!;
  return e;
};
const same = (a: Float32Array, b: Float32Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
/** Energy of the sample-to-sample steps over the energy of the signal: 2 for white noise, near 0 for a dark one. */
const brightness = (x: Float32Array): number => {
  let steps = 0;
  for (let i = 1; i < x.length; i++) steps += (x[i]! - x[i - 1]!) ** 2;
  return steps / energy(x);
};

describe('noise', () => {
  it('white noise is repeatable, bounded, flat and free of DC', () => {
    const a = whiteNoise(SR, createRng(1));
    expect(same(a, whiteNoise(SR, createRng(1)))).toBe(true);
    expect(same(a, whiteNoise(SR, createRng(2)))).toBe(false);
    const m = measure([a]);
    expect(m.peak).toBeLessThan(1);
    expect(m.rms).toBeCloseTo(1 / Math.sqrt(3), 2);
    expect(m.dc).toBeLessThan(0.01);
    expect(spectralCentroid([a], SR)).toBeGreaterThan(9000);
    expect(whiteNoise(0, createRng(1)).length).toBe(1);
  });

  it('pink noise is repeatable, darker than white, peaks at 0.9 and loops without a seam', () => {
    const a = pinkNoise(2 * SR, createRng(1));
    expect(same(a, pinkNoise(2 * SR, createRng(1)))).toBe(true);
    const m = measure([a]);
    expect(m.peak).toBeCloseTo(0.9, 6);
    expect(m.finite).toBe(true);
    expect(Math.abs(m.dc)).toBeLessThan(0.05);
    // Equal energy per octave puts the magnitude-weighted centroid at a third of the band;
    // white noise sits at half of it.
    expect(spectralCentroid([a], SR)).toBeGreaterThan(6300);
    expect(spectralCentroid([a], SR)).toBeLessThan(8400);
    expect(brightness(a)).toBeLessThan(brightness(whiteNoise(2 * SR, createRng(1))) / 3);
    // The step across the loop point is no bigger than the steps anywhere else.
    let worst = 0;
    for (let i = 1; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i]! - a[i - 1]!));
    expect(Math.abs(a[0]! - a[a.length - 1]!)).toBeLessThanOrEqual(worst);
    // The cross-faded head is as loud as the rest.
    const head = Math.sqrt(energy(a, 0, 2048) / 2048);
    const body = Math.sqrt(energy(a, 2048, a.length) / (a.length - 2048));
    expect(Math.abs(toDb(head / body))).toBeLessThan(3);
  });

  it('crackle is bursts over a faint floor', () => {
    const a = crackleNoise(2 * SR, SR, createRng(1));
    expect(same(a, crackleNoise(2 * SR, SR, createRng(1)))).toBe(true);
    const m = measure([a]);
    expect(m.peak).toBeLessThanOrEqual(1);
    expect(m.finite).toBe(true);
    // Much burstier than steady noise: the loudest 10 ms stretch is far above the quietest.
    const blocks: number[] = [];
    for (let i = 0; i + 441 <= a.length; i += 441) blocks.push(Math.sqrt(energy(a, i, i + 441) / 441));
    blocks.sort((x, y) => x - y);
    expect(blocks[blocks.length - 1]! / blocks[0]!).toBeGreaterThan(8);
    expect(blocks[0]!).toBeGreaterThan(0.01);
  });
});

describe('impulse responses', () => {
  for (const [name, shape] of [['room', ROOM], ['hall', HALL]] as const) {
    it(`the ${name} decays, ends at zero, has no DC and passes its band at about unity`, () => {
      const [left, right] = impulseResponse(shape, SR, createRng(5));
      expect(left.length).toBe(Math.round(shape.seconds * SR));
      expect(right.length).toBe(left.length);
      expect(same(left, impulseResponse(shape, SR, createRng(5))[0])).toBe(true);
      // The two ears differ.
      expect(same(left, right)).toBe(false);
      for (const ch of [left, right]) {
        const m = measure([ch]);
        expect(m.finite).toBe(true);
        expect(ch[ch.length - 1]).toBe(0);
        expect(m.dc * ch.length).toBeLessThan(0.05);
        // Silence through the pre-delay.
        const pre = Math.round(shape.predelay * SR);
        expect(energy(ch, 0, pre)).toBe(0);
        // Energy at most one (the tone filters only take away), and not negligible.
        const e = energy(ch);
        expect(e).toBeLessThanOrEqual(1.05);
        expect(e).toBeGreaterThan(0.02);
        // It dies away: the last third holds a small fraction of the first.
        const third = Math.floor(ch.length / 3);
        expect(energy(ch, 2 * third) / energy(ch, 0, third)).toBeLessThan(0.02);
        // And darkens: the tail's centroid is below the head's.
        const quarter = Math.floor(ch.length / 4);
        expect(brightness(ch.subarray(2 * quarter, 3 * quarter))).toBeLessThan(brightness(ch.subarray(pre, pre + quarter)) * 0.7);
      }
    });
  }

  it('the hall is longer and darker than the room', () => {
    const room = impulseResponse(ROOM, SR, createRng(5))[0];
    const hall = impulseResponse(HALL, SR, createRng(5))[0];
    expect(hall.length).toBeGreaterThan(room.length * 3);
    expect(HALL.rt60).toBeGreaterThan(ROOM.rt60 * 4);
    expect(brightness(hall)).toBeLessThan(brightness(room) / 2);
    expect(brightness(hall)).toBeLessThan(0.3);
    expect(spectralCentroid([hall], SR)).toBeLessThan(spectralCentroid([room], SR));
  });

  it('follows the sample rate', () => {
    const at48 = impulseResponse(ROOM, 48000, createRng(5))[0];
    expect(at48.length).toBe(Math.round(ROOM.seconds * 48000));
    expect(measure([at48]).finite).toBe(true);
  });
});

describe('softClipCurve', () => {
  it('is the identity below the knee, bends above it, and never reaches the ceiling', () => {
    const n = 4097;
    const curve = softClipCurve(n, 0.6, 0.95);
    expect(curve.length).toBe(n);
    expect(curve[(n - 1) / 2]).toBe(0);
    for (let i = 0; i < n; i++) {
      const x = (2 * i) / (n - 1) - 1;
      const y = curve[i]!;
      expect(Math.abs(y)).toBeLessThan(0.95);
      expect(y).toBeCloseTo(-curve[n - 1 - i]!, 7);
      if (Math.abs(x) <= 0.6) expect(y).toBeCloseTo(x, 6);
      else expect(Math.abs(y)).toBeLessThanOrEqual(Math.fround(Math.abs(x)));
      if (Math.abs(x) > 0.8) expect(Math.abs(y)).toBeLessThan(Math.abs(x) - 0.01);
      if (i > 0) expect(y).toBeGreaterThan(curve[i - 1]!);
    }
    expect(curve[n - 1]).toBeGreaterThan(0.85);
  });

  it('always has an odd number of points, so that silence stays silent', () => {
    expect(softClipCurve(4096, 0.6, 0.95).length % 2).toBe(1);
    expect(softClipCurve(1, 0.6, 0.95).length).toBe(3);
    const c = softClipCurve(4096, 0.6, 0.95);
    expect(c[(c.length - 1) / 2]).toBe(0);
  });
});

describe('harmonicWave', () => {
  it('puts the partials in the sine terms and leaves DC empty', () => {
    const w = harmonicWave([1, 0.5, 0.25]);
    expect(Array.from(w.imag)).toEqual([0, 1, 0.5, 0.25]);
    expect(Array.from(w.real)).toEqual([0, 0, 0, 0]);
  });
});

describe('renderSprinkle', () => {
  const render = (count: number, spread: number, pan: number, seed = 3) => renderSprinkle({ ...sprinklePlan(count, spread), pan }, SR, createRng(seed));

  it('is repeatable and exactly as long as the spread and its tail', () => {
    const a = render(200, 0.6, 0);
    const b = render(200, 0.6, 0);
    expect(same(a.left, b.left) && same(a.right, b.right)).toBe(true);
    expect(same(a.left, render(200, 0.6, 0, 4).left)).toBe(false);
    expect(a.left.length).toBe(Math.ceil((0.6 + SPRINKLE_TAIL) * SR));
    expect(a.right.length).toBe(a.left.length);
  });

  it('stays far from clipping at any count, with no DC and nothing left ringing at the end', () => {
    for (const count of [1, 5, 24, 200, 5000]) {
      const { left, right } = render(count, 0.6, 0);
      const m = measure([left, right]);
      expect(m.finite).toBe(true);
      expect(m.peak).toBeGreaterThan(0.05);
      expect(m.peak).toBeLessThan(1.6);
      expect(m.dc).toBeLessThan(0.01);
      expect(Math.abs(left[left.length - 1]!)).toBeLessThan(1e-3);
      expect(Math.abs(right[right.length - 1]!)).toBeLessThan(1e-3);
    }
  });

  it('200 droplets are only a few decibels above 12', () => {
    const level = (count: number): number => {
      let sum = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const { left, right } = render(count, 0.6, 0, seed);
        sum += toDb(measure([left, right]).rms);
      }
      return sum / 6;
    };
    const gap = level(200) - level(12);
    expect(gap).toBeGreaterThan(1.5);
    expect(gap).toBeLessThan(7);
    expect(level(100000) - level(200)).toBeLessThan(2.5);
  });

  it('sounds like droplets: bright, most of them early, scattered around the pan it is given', () => {
    const { left, right } = render(200, 0.6, 0);
    const centroid = spectralCentroid([left, right], SR);
    expect(centroid).toBeGreaterThan(1500);
    expect(centroid).toBeLessThan(7000);
    const half = Math.floor(0.3 * SR);
    expect(energy(left, 0, half) + energy(right, 0, half)).toBeGreaterThan(energy(left, half) + energy(right, half));
    const balance = (pan: number): number => {
      const s = render(48, 0.5, pan);
      return toDb(Math.sqrt(energy(s.left) / energy(s.right)));
    };
    expect(balance(-0.7)).toBeGreaterThan(4);
    expect(balance(0.7)).toBeLessThan(-4);
    expect(Math.abs(balance(0))).toBeLessThan(3);
  });

  it('renders nothing for no droplets', () => {
    const { left, right } = renderSprinkle({ grains: 0, gain: 0, bed: 0, seconds: 0.3, pan: 0 }, SR, createRng(1));
    expect(measure([left, right]).peak).toBe(0);
  });
});

// The stick's arithmetic (plan T31): dead zone, the quadratic response, the knob held on its
// base, the screen's y turned into "forward", and the keyboard's equivalent.
import { describe, expect, it } from 'vitest';
import { STICK_DEAD, STICK_REST, stickFromKeys, stickFromOffset, stickVector } from '../../../src/ui/touch/stick';

describe('stickFromOffset', () => {
  it('asks for nothing inside the dead zone, but still draws the knob under the thumb', () => {
    const r = stickFromOffset(5, 0, 56);
    expect(5 / 56).toBeLessThan(STICK_DEAD);
    expect(r.right).toBe(0);
    expect(r.forward).toBe(0);
    expect(r.knobX).toBeCloseTo(5, 12);
  });

  it('gives exactly 1 at the rim and keeps the knob on the base beyond it', () => {
    const r = stickFromOffset(200, 0, 56);
    expect(r.right).toBeCloseTo(1, 12);
    expect(r.forward).toBeCloseTo(0, 12);
    expect(r.knobX).toBeCloseTo(56, 12);
  });

  it('turns a push up the screen into forward', () => {
    const r = stickFromOffset(0, -56, 56);
    expect(r.forward).toBeCloseTo(1, 12);
    expect(r.right).toBeCloseTo(0, 12);
    expect(stickFromOffset(0, 56, 56).forward).toBeCloseTo(-1, 12);
  });

  it('is quadratic past the dead zone: half way out of the live band gives a quarter', () => {
    const radius = 100;
    const mid = (STICK_DEAD + (1 - STICK_DEAD) / 2) * radius;
    expect(stickFromOffset(mid, 0, radius).right).toBeCloseTo(0.25, 12);
  });

  it('never gives more than 1 in length, in any direction', () => {
    for (let a = 0; a < 2 * Math.PI; a += 0.1) {
      for (const d of [10, 40, 56, 80, 500]) {
        const r = stickFromOffset(d * Math.cos(a), d * Math.sin(a), 56);
        expect(Math.hypot(r.right, r.forward)).toBeLessThanOrEqual(1 + 1e-12);
      }
    }
  });

  it('gives rest for bad input instead of NaN', () => {
    expect(stickFromOffset(Number.NaN, 3, 56)).toEqual({ right: 0, forward: 0, knobX: 0, knobY: 3 });
    expect(stickFromOffset(10, 10, 0)).toBe(STICK_REST);
    expect(stickFromOffset(0, 0, 56)).toBe(STICK_REST);
    const r = stickFromOffset(Infinity, Infinity, 56);
    expect(Number.isFinite(r.right) && Number.isFinite(r.forward)).toBe(true);
  });
});

describe('stickVector', () => {
  it('puts right, rise and forward in the order the camera reads them', () => {
    expect(stickVector({ right: 0.5, forward: -0.25 }, 1)).toEqual([0.5, 1, -0.25]);
    expect(stickVector({ right: 0, forward: 0 }, 5)).toEqual([0, 1, 0]);
    expect(stickVector({ right: Number.NaN, forward: 0 }, Number.NaN)).toEqual([0, 0, 0]);
  });
});

describe('stickFromKeys', () => {
  it('maps arrows and W A S D, with diagonals of length 1', () => {
    expect(stickFromKeys(new Set(['ArrowUp']))).toEqual({ right: 0, forward: 1 });
    expect(stickFromKeys(new Set(['KeyA']))).toEqual({ right: -1, forward: 0 });
    const d = stickFromKeys(new Set(['KeyD', 'ArrowDown']));
    expect(Math.hypot(d.right, d.forward)).toBeCloseTo(1, 12);
    expect(d.right).toBeGreaterThan(0);
    expect(d.forward).toBeLessThan(0);
    expect(stickFromKeys(new Set(['KeyW', 'KeyS']))).toEqual({ right: 0, forward: 0 });
  });
});

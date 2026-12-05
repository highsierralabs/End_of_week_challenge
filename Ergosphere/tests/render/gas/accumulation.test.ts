// Rev 9 of plan T23 (2026-12-05: the gas of "AT2018hyz" vanished after about 30 s of wall time
// while the fluid still held it): the scale the gas is added up at in its half-float target
// follows the picture's key, so faint debris never rounds to zero.
import { describe, expect, it } from 'vitest';
import {
  GAS_ACCUM_KEY_LEVEL, GAS_ACCUM_MAX, GAS_ACCUM_SCALE, GAS_DECADES, GAS_KEY_MAX, GAS_KEY_MIN, gasAccumScale,
} from '../../../src/render/gas/physics';
import { createGasVolumeState, packGasVolume } from '../../../src/render/gas/volume';
import { type LensGasFrame } from '../../../src/render/lens/volume';
import { type FluidTextures } from '../../../src/contracts/sph';

/** The largest half float, its smallest normal and its smallest subnormal (IEEE 754 binary16). */
const HALF_MAX = 65504;
const HALF_MIN_NORMAL = 2 ** -14;
const HALF_MIN = 2 ** -24;

/** x rounded to the nearest half float (round to nearest; flushed to 0 under half the smallest subnormal). */
function toHalf(x: number): number {
  if (!(x > 0)) return 0;
  if (x >= HALF_MAX + 16) return Infinity;
  if (x < HALF_MIN_NORMAL) return Math.round(x / HALF_MIN) * HALF_MIN;
  const ulp = 2 ** (Math.floor(Math.log2(x)) - 10);
  return Math.round(x / ulp) * ulp;
}

describe('the scale the gas is added up at (Rev 9)', () => {
  it('at the fixed scale, the debris of AT2018hyz at 30 s rounds to nothing', () => {
    // Measured in the real app (production build, GPU Chromium, 2026-12-05): the key fell from
    // 7.6e-8 at 2 s to 3.4e-11 at 28 s, then stayed there with no cell lit; 3.4e-11 times 2,048 is
    // about the smallest subnormal half float. A splat's light at a tenth of that key rounds to 0.
    const key = 3.4e-11;
    expect(toHalf(0.1 * key * GAS_ACCUM_SCALE)).toBe(0);
    // With the scale from the key it is a normal half float with ten bits of precision.
    const s = gasAccumScale(key, false);
    expect(toHalf(0.1 * key * s)).toBeGreaterThan(HALF_MIN_NORMAL);
    expect(Math.abs(toHalf(0.1 * key * s) / (0.1 * key * s) - 1)).toBeLessThan(1e-3);
  });

  it('holds the key at GAS_ACCUM_KEY_LEVEL, its tone floor a normal half float, 200,000 times it under the largest', () => {
    for (const key of [1e-15, 2e-14, 3.4e-11, 1e-9, 1e-6]) {
      const s = gasAccumScale(key, false);
      expect(key * s).toBeCloseTo(GAS_ACCUM_KEY_LEVEL, 12);
      // The tone curve shows GAS_DECADES under the key.
      expect(key * Math.pow(10, -GAS_DECADES) * s).toBeGreaterThan(HALF_MIN_NORMAL);
      expect(2e5 * key * s).toBeLessThan(HALF_MAX);
    }
  });

  it('is never below the fixed scale, and exactly it while a star still whole adds its light', () => {
    // A bright key: the fixed scale, as every frame had before Rev 9.
    expect(gasAccumScale(1e-3, false)).toBe(GAS_ACCUM_SCALE);
    expect(gasAccumScale(GAS_KEY_MAX * 10, false)).toBe(GAS_ACCUM_SCALE);
    // A star's centre, about 8 and beamed up to 30 in scene units, fits only at the fixed scale.
    expect(gasAccumScale(1e-12, true)).toBe(GAS_ACCUM_SCALE);
    expect(toHalf(30 * gasAccumScale(1e-12, true))).toBeLessThan(HALF_MAX);
    // No key known yet: the fixed scale.
    expect(gasAccumScale(0, false)).toBe(GAS_ACCUM_SCALE);
    expect(gasAccumScale(Number.NaN, false)).toBe(GAS_ACCUM_SCALE);
    // A key under the floor: the floor's scale, finite.
    expect(gasAccumScale(1e-30, false)).toBe(Math.min(GAS_ACCUM_KEY_LEVEL / GAS_KEY_MIN, GAS_ACCUM_MAX));
  });

  it('scales the deposit into the lens volume by the same number', () => {
    const frame = {
      grid: { centre: [0, 0, 0], halfSize: 10, cells: 32 },
      rot: [1, 0, 0, 0, 1, 0, 0, 0, 1],
      origin: [0, 0, 0],
      unit: 2,
    } as unknown as LensGasFrame;
    const fluid = { anchor: [0, 0, 0], unit: 0.5 } as unknown as FluidTextures;
    const a = createGasVolumeState();
    const b = createGasVolumeState();
    expect(packGasVolume(frame, fluid, 8, a)).toBe(true);
    expect(packGasVolume(frame, fluid, 8, b, 1e9)).toBe(true);
    expect(b.depositScale / a.depositScale).toBeCloseTo(1e9 / GAS_ACCUM_SCALE, 6);
  });
});

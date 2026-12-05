// Rev 9 of plan T23 (2026-12-05: the gas of "AT2018hyz" vanished after about 30 s of wall time
// while the fluid still held it): the scale the gas is added up at in its half-float target
// follows the picture's key, so faint debris never rounds to zero.
import { describe, expect, it } from 'vitest';
import {
  GAS_ACCUM_KEY_LEVEL, GAS_ACCUM_MAX, GAS_ACCUM_SCALE, GAS_DECADES, GAS_KEY_BLEND, GAS_KEY_MAX, GAS_KEY_MIN, GAS_PROBE_DOWN, GAS_PROBE_UP,
  gasAccumScale, gasFrameScale, gasProbeFloor,
} from '../../../src/render/gas/physics';
import { createGasUniforms, gasPoolsPlain, type GasPool } from '../../../src/render/gas/pack';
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

describe('the probe of the scale (Rev 10, final review finding 3)', () => {
  /**
   * The layer's loop in one function: every read (six frames) the key pass reports whether any cell
   * was lit, the key eases towards the debris's key while some are (GAS_KEY_BLEND a frame, in its
   * logarithm), and the next scale is the key's, never below the probe's floor. Debris is lit when
   * its light at the key, a tenth of it to be safe, is not rounded to zero in the half float.
   */
  function run(trueKey: number, staleKey: number, reads: number): { scale: number[]; lit: boolean[]; floor: number[] } {
    let key = staleKey;
    let floor = 0;
    let scale = gasAccumScale(key, false);
    const out = { scale: [] as number[], lit: [] as boolean[], floor: [] as number[] };
    for (let r = 0; r < reads; r++) {
      const lit = trueKey > 0 && toHalf(0.1 * trueKey * scale) > 0;
      if (lit) key = Math.exp(Math.log(key) + (Math.log(trueKey) - Math.log(key)) * (1 - Math.pow(1 - GAS_KEY_BLEND, 6)));
      floor = gasProbeFloor(floor, lit, scale, false);
      scale = Math.max(gasAccumScale(key, false), floor);
      out.scale.push(scale);
      out.lit.push(lit);
      out.floor.push(floor);
    }
    return out;
  }

  it('finds debris that fell seven decades in one go, and settles on the key\'s own scale', () => {
    // The key was 1e-8 (scale 2.5e7) and the debris is now at 1e-15: a tenth of it at that scale is
    // 2.5e-9, under half the smallest subnormal half float (3e-8), so every contribution is 0.
    const s = run(1e-15, 1e-8, 60);
    expect(s.lit[0]).toBe(false);
    // Before Rev 10 the scale stayed at 2.5e7 for ever (no lit cell, the key never moved).
    const first = s.lit.indexOf(true);
    console.log(`probe: first lit at read ${first}, scale ${s.scale[first - 1]!.toExponential(2)}`);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(10);
    // Once lit it stays lit: the floor comes down no faster than the key catches up.
    expect(s.lit.slice(first).every((x) => x)).toBe(true);
    // And the floor is gone: the scale is the key's, which holds it at GAS_ACCUM_KEY_LEVEL.
    expect(s.floor.at(-1)).toBe(0);
    expect(s.scale.at(-1)! * 1e-15).toBeCloseTo(GAS_ACCUM_KEY_LEVEL, 2);
  });

  it('climbs by GAS_PROBE_UP a read, never past GAS_ACCUM_MAX, and comes down by GAS_PROBE_DOWN', () => {
    const s = run(0, 1e-6, 30);
    expect(s.lit.some((x) => x)).toBe(false);
    expect(s.scale[1]! / s.scale[0]!).toBeCloseTo(GAS_PROBE_UP, 9);
    expect(Math.max(...s.scale)).toBe(GAS_ACCUM_MAX);
    expect(s.scale.at(-1)).toBe(GAS_ACCUM_MAX);
    // Lit again (the gas came back into view): down by GAS_PROBE_DOWN a read, to none.
    expect(gasProbeFloor(GAS_ACCUM_MAX, true, GAS_ACCUM_MAX, false)).toBe(GAS_ACCUM_MAX / GAS_PROBE_DOWN);
    let f = GAS_ACCUM_MAX;
    let n = 0;
    while (f > 0 && n < 100) {
      f = gasProbeFloor(f, true, f, false);
      n++;
    }
    expect(n).toBeLessThanOrEqual(Math.ceil(Math.log(GAS_ACCUM_MAX / GAS_ACCUM_SCALE) / Math.log(GAS_PROBE_DOWN)));
  });

  it('does not run while a star still whole adds its light: the fixed scale holds', () => {
    expect(gasProbeFloor(1e9, false, GAS_ACCUM_SCALE, true)).toBe(0);
    expect(gasProbeFloor(0, false, GAS_ACCUM_SCALE, true)).toBe(0);
  });
});

describe('one scale a frame for the deposit and the splats (Rev 10, final review finding 4)', () => {
  it('is the fixed scale for both once a star still whole is among the pools', () => {
    // Before Rev 10 the lens pass's deposit used the last frame's scale (1e10 here) and the splats
    // the fixed one, and the lensed gas, deposited at the larger scale, overflowed and dimmed.
    expect(gasFrameScale(1e10, true)).toBe(GAS_ACCUM_SCALE);
    expect(gasFrameScale(1e10, false)).toBe(1e10);
    expect(gasFrameScale(100, true)).toBe(100);
  });

  it('a pool shown whose stretched share is under 1 is a star still whole; debris and hidden pools are not', () => {
    const u = createGasUniforms();
    const pool = (slot: number, fade: number) => ({ slot, fade }) as unknown as GasPool;
    u.u_poolShift[4 * 0 + 3] = 1;
    u.u_poolShift[4 * 1 + 3] = 0.4;
    expect(gasPoolsPlain([pool(0, 1)], u)).toBe(false);
    expect(gasPoolsPlain([pool(0, 1), pool(1, 0.5)], u)).toBe(true);
    // Not yet shown (fade 0): the sphere draws it, not the splats.
    expect(gasPoolsPlain([pool(1, 0)], u)).toBe(false);
  });
});

// The decorative pattern on the disk: that it is bounded, seamless, repeatable, carried round
// with the gas, and exactly absent when switched off. Nothing here is physics; the tests guard
// the properties the picture needs.
import { describe, expect, it } from 'vitest';
import {
  DISK_MODULATION_AMOUNT,
  DISK_MODULATION_ANGULAR_CELLS,
  diskHash,
  diskModulation,
  diskModulationPhase,
  diskNoise,
  diskPattern,
} from '../../../src/physics/disk/modulation';
import { diskModulationAmount } from '../../../src/physics/disk/params';

describe('the hash and the noise', () => {
  it('gives the same 32-bit integers every time, and different ones for different cells', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) {
      for (let j = 0; j < 40; j++) {
        const h = diskHash(i, j, 11);
        expect(Number.isInteger(h)).toBe(true);
        expect(h).toBeGreaterThanOrEqual(0);
        expect(h).toBeLessThan(2 ** 32);
        expect(diskHash(i, j, 11)).toBe(h);
        seen.add(h);
      }
    }
    expect(seen.size).toBe(1600);
    // Pinned values: the GLSL twin must produce these same bits (the smoke test compares the
    // noise built on them; a change here is a change there).
    expect(diskHash(0, 0, 0)).toBe(0);
    expect(diskHash(4096, 3, 11)).toBe(926911367);
    expect(diskHash(1, 2, 3)).toBe(2389668290);
    expect(diskHash(1, 2, 3)).not.toBe(diskHash(2, 1, 3));
    expect(diskNoise(1.25, 2.5, 9, 11)).toBeCloseTo(0.4127046996727586, 14);
  });

  it('is smooth, stays in [0, 1], averages one half and has no seam round the circle', () => {
    const n = DISK_MODULATION_ANGULAR_CELLS;
    let sum = 0;
    let count = 0;
    let steepest = 0;
    for (let u = -3; u < 12; u += 0.113) {
      for (let v = -n; v < 2 * n; v += 0.083) {
        const x = diskNoise(u, v, n, 5);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1);
        steepest = Math.max(steepest, Math.abs(diskNoise(u, v + 1e-4, n, 5) - x) / 1e-4, Math.abs(diskNoise(u + 1e-4, v, n, 5) - x) / 1e-4);
        sum += x;
        count++;
      }
      // One whole turn later it is the same pattern.
      expect(diskNoise(u, 0.3 + n, n, 5)).toBeCloseTo(diskNoise(u, 0.3, n, 5), 12);
      expect(diskNoise(u, 0.3 - 3 * n, n, 5)).toBeCloseTo(diskNoise(u, 0.3, n, 5), 12);
    }
    expect(sum / count).toBeCloseTo(0.5, 1);
    // A smoothstep between lattice values 0 and 1 has slope at most 1.5: no jumps anywhere.
    expect(steepest).toBeLessThan(1.6);
    for (const bad of [NaN, Infinity, -Infinity, 1e300]) expect(Number.isNaN(diskNoise(bad, 1, n, 5)) && Number.isFinite(bad)).toBe(false);
  });

  it('gives a pattern in [-1, 1] that meets itself across the angle pi', () => {
    for (let logR = 0; logR < 5; logR += 0.21) {
      for (let angle = -Math.PI; angle <= Math.PI; angle += 0.05) {
        const p = diskPattern(logR, angle, 11);
        expect(p).toBeGreaterThanOrEqual(-1);
        expect(p).toBeLessThanOrEqual(1);
      }
      expect(diskPattern(logR, Math.PI, 11)).toBeCloseTo(diskPattern(logR, -Math.PI, 11), 12);
    }
  });
});

describe('diskModulationPhase', () => {
  it('gives two layers half a period apart whose weights add to 1', () => {
    for (const t of [-1234.5, 0, 1, 149.9, 150, 150.1, 299.999, 300, 1e9 + 0.25]) {
      const [t1, w1, t2, w2] = diskModulationPhase(t, 300);
      expect(w1 + w2).toBeCloseTo(1, 14);
      expect(w1).toBeGreaterThanOrEqual(0);
      expect(w2).toBeGreaterThanOrEqual(0);
      expect(t1).toBeGreaterThanOrEqual(0);
      expect(t1).toBeLessThan(300);
      expect(t2).toBeGreaterThanOrEqual(0);
      expect(t2).toBeLessThan(300);
      expect(Math.abs(Math.abs(t1 - t2) - 150)).toBeLessThan(1e-6);
    }
    // A layer has no weight at the moment it starts again, so nothing jumps on screen.
    expect(diskModulationPhase(600, 300)[1]).toBe(0);
    expect(diskModulationPhase(450, 300)[3]).toBe(0);
    expect(diskModulationPhase(5, 0)).toEqual([0, 1, 0, 0]);
    expect(diskModulationPhase(NaN, 300)).toEqual([0, 1, 0, 0]);
  });
});

describe('diskModulation', () => {
  const phase = diskModulationPhase(77, 300);

  it('is exactly 1 when switched off, and within 1 +- amount when on', () => {
    expect(diskModulation(7, 3, 0.05, phase, 0)).toBe(1);
    expect(diskModulation(0, 0, 0.05, phase, 0.08)).toBe(1);
    expect(diskModulation(7, 3, 0.05, phase, NaN)).toBe(1);
    let lo = Infinity;
    let hi = -Infinity;
    let sum = 0;
    let count = 0;
    for (let x = -40; x <= 40; x += 0.9) {
      for (let y = -40; y <= 40; y += 0.9) {
        const r = Math.hypot(x, y);
        if (r < 6) continue;
        const m = diskModulation(x, y, r ** -1.5, phase, DISK_MODULATION_AMOUNT);
        lo = Math.min(lo, m);
        hi = Math.max(hi, m);
        sum += m;
        count++;
      }
    }
    console.log(`pattern over a disk from 6 M to 57 M: factor between ${lo.toFixed(4)} and ${hi.toFixed(4)}, mean ${(sum / count).toFixed(4)}`);
    expect(lo).toBeGreaterThanOrEqual(1 - DISK_MODULATION_AMOUNT);
    expect(hi).toBeLessThanOrEqual(1 + DISK_MODULATION_AMOUNT);
    // It is there to be seen: the swing is at least a third of what was asked for.
    expect(hi - lo).toBeGreaterThan((2 * DISK_MODULATION_AMOUNT) / 3);
    // It does not change the disk's brightness on average by more than a fraction of a percent.
    expect(Math.abs(sum / count - 1)).toBeLessThan(0.005);
  });

  it('is carried round with the gas at its angular velocity', () => {
    // One layer, followed for a time dt: the pattern at angle phi is later at phi + omega dt.
    const omega = 0.03;
    const r = 10;
    for (const phi of [0.1, 1.7, 3.0, -2.2]) {
      const dt = 12.5;
      const before = diskModulation(r * Math.cos(phi), r * Math.sin(phi), omega, [40, 1, 0, 0], 0.08);
      const after = diskModulation(r * Math.cos(phi + omega * dt), r * Math.sin(phi + omega * dt), omega, [40 + dt, 1, 0, 0], 0.08);
      expect(after).toBeCloseTo(before, 10);
    }
  });

  it('changes smoothly through the moment a layer starts again', () => {
    const at = (t: number): number => diskModulation(9, 4, 0.04, diskModulationPhase(t, 300), 0.08);
    for (const t of [300, 450, 600]) expect(Math.abs(at(t + 1e-3) - at(t - 1e-3))).toBeLessThan(1e-4);
  });

  it('is off in true-colour mode and on with a display temperature', () => {
    expect(diskModulationAmount({ mdot: 1, outer: 30, displayKelvin: null })).toBe(0);
    expect(diskModulationAmount({ mdot: 1, outer: 30, displayKelvin: 6500 })).toBe(DISK_MODULATION_AMOUNT);
  });
});

// The disk's fine structure (plan T03 Rev 2): illustrative texture on a physical mean. What is
// tested is what must hold whatever the texture looks like: round every ring it averages to
// exactly the Page-Thorne flux, it never makes a point's flux negative, it is carried round at
// the gas's own angular velocity, and nothing jumps when layers restart or rungs hand over.
import { describe, expect, it } from 'vitest';
import { fluxPeak, pageThorneRoots } from '../../../src/physics/disk/flux';
import {
  DISK_FILAMENT_TABLE,
  DISK_MODULATION_AMOUNT,
  DISK_PATTERN_BASE_PERIOD,
  DISK_PATTERN_CYCLE_WRAP,
  DISK_PATTERN_FLOOR,
  DISK_PATTERN_LEVELS,
  DISK_PATTERN_LEVEL_RATIO,
  DISK_PATTERN_PHASE_FLOATS,
  diskFilamentLayer,
  diskHash,
  diskModulation,
  diskModulationPhase,
} from '../../../src/physics/disk/modulation';
import { diskModulationAmount, pageThorneFluxNorm } from '../../../src/physics/disk/params';
import { orbitIscoRadius } from '../../../src/physics/disk/orbit';

const NO_VIEW = [1, 0, 0, 0] as const;
const omegaOf = (r: number, a: number): number => 1 / (r * Math.sqrt(r) + a);

/** Mean of the factor round the circle of radius r, on `n` evenly spaced angles. */
function ringMean(r: number, a: number, phase: ArrayLike<number>, n: number, view: ArrayLike<number> = NO_VIEW): { mean: number; min: number; max: number; rms: number } {
  // A point of the plane at Kerr-Schild radius r is sqrt(r^2 + a^2) from the axis.
  const rho = Math.sqrt(r * r + a * a);
  let sum = 0;
  let sq = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    const phi = (2 * Math.PI * (i + 0.37)) / n;
    const f = diskModulation(rho * Math.cos(phi), rho * Math.sin(phi), r, a, phase, DISK_MODULATION_AMOUNT, view);
    sum += f;
    sq += (f - 1) * (f - 1);
    min = Math.min(min, f);
    max = Math.max(max, f);
  }
  return { mean: sum / n, min, max, rms: Math.sqrt(sq / n) };
}

describe('the hash and the table of terms', () => {
  it('gives the same 32-bit integers every time (the GLSL twin must give the same bits)', () => {
    expect(diskHash(0, 0, 0)).toBe(0);
    expect(diskHash(4096, 3, 11)).toBe(926911367);
    expect(diskHash(1, 2, 3)).toBe(2389668290);
    expect(diskHash(1, 2, 3)).not.toBe(diskHash(2, 1, 3));
    // Indices past 2^31 (a cycle count of -1 seen as unsigned) are hashed as unsigned in both languages.
    expect(diskHash(-1, 11, 101)).toBe(diskHash(4294967295, 11, 101));
  });

  it('has distinct whole wave numbers, positive amplitudes, and Float32 values (the GLSL constants are the same numbers)', () => {
    const ms = DISK_FILAMENT_TABLE.map((m) => m.m);
    expect(new Set(ms).size).toBe(ms.length);
    for (let i = 1; i < ms.length; i++) expect(ms[i]!).toBeGreaterThan(ms[i - 1]!);
    for (const md of DISK_FILAMENT_TABLE) {
      expect(Number.isInteger(md.m) && md.m >= 1).toBe(true);
      for (const v of [md.k, md.chi, md.kappa, md.eta, md.amp]) expect(Math.fround(v)).toBe(v);
      expect(md.amp).toBeGreaterThan(0);
      // Starting pitch atan(m / k) between about 20 and 50 degrees: a trailing spiral.
      const pitch = (Math.atan(md.m / md.k) * 180) / Math.PI;
      expect(pitch).toBeGreaterThan(20);
      expect(pitch).toBeLessThan(52);
    }
    console.log(`filament wave numbers: ${ms.join(' ')}`);
  });
});

describe('diskModulationPhase', () => {
  it('gives each rung the fraction of its cycle and the cycle count, exact for any time', () => {
    for (const t of [0, 1, 15.999, 16, 1234.5, 1e6 + 0.25, 3.7e9, 2.9e13]) {
      const p = diskModulationPhase(t);
      expect(p).toHaveLength(DISK_PATTERN_PHASE_FLOATS);
      for (let j = 0; j < DISK_PATTERN_LEVELS; j++) {
        const period = DISK_PATTERN_BASE_PERIOD * DISK_PATTERN_LEVEL_RATIO ** j;
        const c = p[2 * j]!;
        const n = p[2 * j + 1]!;
        expect(c).toBeGreaterThanOrEqual(0);
        expect(Math.fround(c)).toBeLessThan(1);
        expect(Number.isInteger(n) && n >= 0 && n < DISK_PATTERN_CYCLE_WRAP).toBe(true);
        expect(c).toBeCloseTo(t / period - Math.floor(t / period), 9);
      }
    }
    expect(Array.from(diskModulationPhase(NaN))).toEqual(new Array(DISK_PATTERN_PHASE_FLOATS).fill(0));
    // Written into a shared array at an offset, as the lens pass packs several holes.
    const out = new Float32Array(3 * DISK_PATTERN_PHASE_FLOATS);
    diskModulationPhase(1000, out, DISK_PATTERN_PHASE_FLOATS);
    expect(out[0]).toBe(0);
    expect(out[DISK_PATTERN_PHASE_FLOATS]).toBeCloseTo(1000 / 16 - 62, 6);
  });
});

describe('diskModulation keeps the disk physical on average', () => {
  // Page and Thorne (1974, ApJ 191, 499, eq. 11b and 15n) give the flux of a steady thin disk as a
  // function of radius alone. The texture may move light round a ring but not add or remove any:
  // the flux averaged round every ring must still be theirs. Sampled on N angles, the average of a
  // sum of cosines of whole multiples of the angle below N is exact, and the pattern's highest is
  // twice the largest wave number (it squares a sum of them).
  const N = 4 * 2 * Math.max(...DISK_FILAMENT_TABLE.map((m) => m.m)) + 8;

  it('averages round every ring to exactly the Page-Thorne flux, at every spin, radius and time', () => {
    let worst = 0;
    let rmsMin = Infinity;
    let rmsMax = 0;
    let lowest = Infinity;
    let highest = 0;
    for (const a of [0, 0.5, 0.998]) {
      const k = pageThorneRoots(a);
      const roots = [k.x0, k.x1, k.x2, k.x3] as const;
      const coef = [k.c1, k.c2, k.c3, 1 / fluxPeak(a).shape] as const;
      const inner = orbitIscoRadius(a);
      for (const r of [inner * 1.01, inner * 1.7, 9.55, 17, 40, 300, 2500]) {
        for (const t of [0, 77.7, 5123.4, 3.3e6, 7.1e11]) {
          const phase = diskModulationPhase(t);
          const ring = ringMean(r, a, phase, N);
          const flux = pageThorneFluxNorm(r, a, roots, coef);
          // The averaged flux, against the flux itself (relative).
          worst = Math.max(worst, Math.abs(flux * ring.mean - flux) / Math.max(flux, 1e-300), Math.abs(ring.mean - 1));
          rmsMin = Math.min(rmsMin, ring.rms);
          rmsMax = Math.max(rmsMax, ring.rms);
          lowest = Math.min(lowest, ring.min);
          highest = Math.max(highest, ring.max);
        }
      }
    }
    console.log(`ring averages: worst |mean - 1| ${worst.toExponential(2)}; contrast (rms of the factor) ${rmsMin.toFixed(3)} to ${rmsMax.toFixed(3)}; factor from ${lowest.toFixed(3)} to ${highest.toFixed(3)}`);
    expect(worst).toBeLessThan(1e-12);
    // Every point keeps a positive flux, so no clamp ever acts (a clamp would bias the average).
    expect(lowest).toBeGreaterThan(0);
    expect(DISK_MODULATION_AMOUNT * DISK_PATTERN_FLOOR).toBeLessThan(1);
    // It is there to be seen, and modest: the typical departure is between a tenth and a half.
    expect(rmsMin).toBeGreaterThan(0.1);
    expect(rmsMax).toBeLessThan(0.5);
  });

  it('keeps the average where the fine structure fades for being smaller than a pixel', () => {
    // A pixel the same size in every direction fades each term by an amount that depends on its
    // wave number alone, so the average stays exact.
    for (const view of [[1, 0, 0.02, 0.02], [0.6, 0.8, 0.3, 0.3], [0, 1, 2, 2]]) {
      for (const r of [3, 12, 35]) {
        const ring = ringMean(r, 0.5, diskModulationPhase(4321), N, view);
        expect(Math.abs(ring.mean - 1)).toBeLessThan(1e-12);
        expect(ring.min).toBeGreaterThan(0);
      }
    }
    // A slanted pixel fades a term more in one direction than the other. That is a stand-in for
    // the camera averaging over the pixel, not part of the light the disk sends out, and it moves
    // a ring's average a little: measured here for slants of 1 to 50 and pixels of 0.01 to 3 M.
    let worst = 0;
    for (const slant of [1.5, 4, 12, 50]) {
      for (const f of [0.01, 0.05, 0.2, 1, 3]) {
        for (const r of [2, 6, 15, 40]) {
          for (const e of [[1, 0], [0.6, 0.8]]) {
            const ring = ringMean(r, 0.5, diskModulationPhase(4321 + r), N, [e[0]!, e[1]!, f, f * slant]);
            worst = Math.max(worst, Math.abs(ring.mean - 1));
            expect(ring.min).toBeGreaterThan(0);
          }
        }
      }
    }
    console.log(`slanted pixels: worst change of a ring's average ${worst.toFixed(4)}`);
    expect(worst).toBeLessThan(0.05);
    // A pixel far larger than any streak: nothing is left, exactly.
    const phase = diskModulationPhase(999);
    for (const phi of [0.1, 2.0, 4.4]) expect(diskModulation(20 * Math.cos(phi), 20 * Math.sin(phi), 20, 0.5, phase, DISK_MODULATION_AMOUNT, [1, 0, 1e4, 1e4])).toBe(1);
    // A pixel finer than the finest streak changes nothing.
    expect(diskModulation(7, 5, Math.hypot(7, 5), 0, phase, DISK_MODULATION_AMOUNT, [1, 0, 1e-9, 1e-9])).toBeCloseTo(diskModulation(7, 5, Math.hypot(7, 5), 0, phase, DISK_MODULATION_AMOUNT, NO_VIEW), 9);
  });

  it('is exactly 1 when switched off, and off in true colour', () => {
    const phase = diskModulationPhase(77);
    expect(diskModulation(7, 3, 7.6, 0.5, phase, 0, NO_VIEW)).toBe(1);
    expect(diskModulation(0, 0, 7, 0.5, phase, DISK_MODULATION_AMOUNT, NO_VIEW)).toBe(1);
    expect(diskModulation(7, 3, 7.6, 0.5, phase, NaN, NO_VIEW)).toBe(1);
    expect(diskModulationAmount({ mdot: 1, outer: 30, displayKelvin: null })).toBe(0);
    expect(diskModulationAmount({ mdot: 1, outer: 30, displayKelvin: 6500 })).toBe(DISK_MODULATION_AMOUNT);
  });
});

describe('diskModulation moves with the gas', () => {
  it('carries each layer round at the angular velocity of the gas at its radius, inner rings faster', () => {
    // One layer followed for a time dt: what was at angle phi is later at phi + Omega(r) dt.
    const a = 0.5;
    for (const r of [4, 10, 30]) {
      const omega = omegaOf(r, a);
      const shear = 1.5 * r * Math.sqrt(r) * omega * omega;
      const lr = Math.log(r);
      for (const phi of [0.1, 1.7, 3.0, 5.2]) {
        const dt = 12.5;
        const before = diskFilamentLayer(r, lr, Math.cos(phi), Math.sin(phi), phi, omega, shear, 40, 7, 103, NO_VIEW);
        const p2 = phi + omega * dt;
        const after = diskFilamentLayer(r, lr, Math.cos(p2), Math.sin(p2), p2, omega, shear, 40 + dt, 7, 103, NO_VIEW);
        expect(after).toBeCloseTo(before, 9);
      }
    }
    // Kepler's law with the hole's spin (Bardeen, Press and Teukolsky 1972, eq. 2.16): inner gas turns faster.
    expect(omegaOf(4, 0.5)).toBeGreaterThan(omegaOf(10, 0.5));
  });

  it('changes smoothly through every restart of a layer and every hand-over between rungs', () => {
    const at = (t: number, r: number): number => {
      const phase = diskModulationPhase(t);
      const rho = Math.sqrt(r * r + 0.25);
      return diskModulation(rho * 0.6, rho * 0.8, r, 0.5, phase, DISK_MODULATION_AMOUNT, NO_VIEW);
    };
    // In time: the restarts of rung 2's layers (period 256 M) and a wrap of rung 0's cycle count.
    const wrap0 = DISK_PATTERN_BASE_PERIOD * DISK_PATTERN_CYCLE_WRAP;
    let worstT = 0;
    for (const t of [256, 384, 512, 640, wrap0, wrap0 + 8, 2 * wrap0]) worstT = Math.max(worstT, Math.abs(at(t + 1e-4, 8) - at(t - 1e-4, 8)));
    // In radius, across the radii where one rung hands over to the next (life = 16 * 4^j M).
    let worstR = 0;
    for (let j = 1; j < 5; j++) {
      const life = DISK_PATTERN_BASE_PERIOD * DISK_PATTERN_LEVEL_RATIO ** j;
      // 2 pi (r^1.5 + a) * 0.5 orbits = life.
      const r = (life / Math.PI - 0.5) ** (2 / 3);
      worstR = Math.max(worstR, Math.abs(at(5000, r * (1 + 1e-7)) - at(5000, r * (1 - 1e-7))));
    }
    console.log(`largest step across a restart ${worstT.toExponential(2)}, across a rung ${worstR.toExponential(2)}`);
    expect(worstT).toBeLessThan(1e-3);
    expect(worstR).toBeLessThan(1e-3);
  });
});

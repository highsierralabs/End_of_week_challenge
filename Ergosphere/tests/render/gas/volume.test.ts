// The gas layer's side of the lensed gas volume (plan T23 Rev 6): which share of a particle's
// light the volume takes, how the grid is put into the fluid's frame, and that a particle laid
// into the grid by the deposit's arithmetic and read back by the march's (filtered samples a cell
// apart, summed along straight rays) sends the same total light as its splat, so that nothing
// brightens or dims where the gas crosses the volume's edge.
import { describe, expect, it } from 'vitest';
import { type FluidTextures } from '../../../src/contracts/sph';
import { sphKernel } from '../../../src/physics/tidal/sph';
import { type LensGasFrame } from '../../../src/render/lens/volume';
import { GAS_ACCUM_SCALE } from '../../../src/render/gas/physics';
import { GAS_VOLUME, GAS_VOLUME_SLICES, createGasVolumeState, gasVolumeWeight, packGasVolume } from '../../../src/render/gas/volume';

const fluidAt = (anchor: [number, number, number], unit: number): FluidTextures =>
  ({ anchor, unit, count: 1, width: 1, height: 1 }) as unknown as FluidTextures;

describe('the share of a particle that the volume draws', () => {
  const half = 60;
  const cell = 2;
  it('is the debris share inside, none at the edge, none for a diffuse particle and none when off', () => {
    expect(gasVolumeWeight([1, 2, 3], 0.5, 1, half, cell, true)).toBe(1);
    expect(gasVolumeWeight([1, 2, 3], 0.5, 0.4, half, cell, true)).toBeCloseTo(0.4, 12);
    // A star still whole keeps its light as splats.
    expect(gasVolumeWeight([1, 2, 3], 0.5, 0, half, cell, true)).toBe(0);
    // Its kernel (2 h, at least 2 cells) reaching the outer fade's end.
    expect(gasVolumeWeight([GAS_VOLUME.edgeOut * half - 2 * cell, 0, 0], 0.5, 1, half, cell, true)).toBe(0);
    expect(gasVolumeWeight([0.5 * (GAS_VOLUME.edgeIn + GAS_VOLUME.edgeOut) * half - 2 * cell, 0, 0], 0.5, 1, half, cell, true)).toBeCloseTo(0.5, 12);
    expect(gasVolumeWeight([0, 0, 0], GAS_VOLUME.hHiCells * cell, 1, half, cell, true)).toBe(0);
    expect(gasVolumeWeight([0, 0, 0], 0.5, 1, half, cell, false)).toBe(0);
  });

  it('never needs more slices than the deposit draws', () => {
    // The widest kernel taken reaches 2 hHiCells cells either side of its own slice.
    expect(GAS_VOLUME_SLICES).toBe(2 * Math.ceil(2 * GAS_VOLUME.hHiCells) + 1);
  });
});

describe('the grid in the fluid frame', () => {
  it('maps the lens grid centre back to the scene and into the anchor-relative unit', () => {
    // Lens axes: a rotation of 90 degrees about z (rows: scene to lens).
    const rot = [0, 1, 0, -1, 0, 0, 0, 0, 1];
    const frame = { ctx: null, origin: [100, 200, 300], unit: 2, rot, grid: { centre: [1, 0, 0], halfSize: 30, cells: 64 } } as unknown as LensGasFrame;
    const state = createGasVolumeState();
    expect(packGasVolume(frame, fluidAt([101, 202, 303], 0.5), 8, state)).toBe(true);
    // Lens x is scene y (row 0), so lens (1, 0, 0) is scene (0, 1, 0) about the origin, times 2:
    // scene (100, 202, 300), which is (-1, 0, -3) from the anchor, (-2, 0, -6) in units of 0.5.
    expect(Array.from(state.centre).map((x) => Math.round(x * 1e6) / 1e6 + 0)).toEqual([-2, 0, -6]);
    expect(state.halfSize).toBeCloseTo(120, 12);
    expect(state.cell).toBeCloseTo(240 / 64, 12);
    // Rev 8: row-major, as the kit takes matrices (src/gfx/uniforms.ts transposes them for GLSL).
    // Column-major here (the Rev 6 answer, [0, -1, 0, 1, 0, 0, 0, 0, 1]) gave the shader the inverse.
    expect(Array.from(state.rot)).toEqual([0, 1, 0, -1, 0, 0, 0, 0, 1]);
    const s = 0.5 / 2;
    const cellLens = 60 / 64;
    expect(state.depositScale).toBeCloseTo((GAS_ACCUM_SCALE * s * s) / cellLens ** 3, 6);
  });
});

describe('a particle drawn by the volume and as a splat', () => {
  it('sends the same light both ways, for kernels narrower and wider than a cell', () => {
    // Lens unit 1 sim length, fluid unit 0.47 (a Sun-like star's radius round a hole of 1e6).
    const fu = 0.47;
    const frame = { ctx: null, origin: [0, 0, 0], unit: 1, rot: [1, 0, 0, 0, 1, 0, 0, 0, 1], grid: { centre: [0, 0, 0], halfSize: 30, cells: 64 } } as unknown as LensGasFrame;
    const state = createGasVolumeState();
    packGasVolume(frame, fluidAt([0, 0, 0], fu), 8, state);
    const N = state.cells;
    const cellLens = 60 / N;
    for (const [hLens, at] of [[0.3, [3.1, -2.7, 1.3]], [1.6, [-5.55, 0.42, 7.9]]] as const) {
      const e = 1.7;
      const rel: [number, number, number] = [at[0] / fu, at[1] / fu, at[2] / fu];
      const h = hLens / fu;
      const share = gasVolumeWeight(rel, h, 1, state.halfSize, state.cell, true);
      expect(share).toBeGreaterThan(0.5);
      // The deposit (GAS_DEPOSIT_VERT and FRAG): kernel per cell^3 at each cell centre of its footprint.
      const grid = new Float64Array(N * N * N);
      const gc = rel.map((x) => x / state.cell + N / 2);
      const hEff = Math.max(h / state.cell, GAS_VOLUME.minHCells);
      const reach = 2 * hEff;
      for (let k = -(GAS_VOLUME_SLICES >> 1); k <= GAS_VOLUME_SLICES >> 1; k++) {
        const z = Math.floor(gc[2]!) + k;
        const dz = z + 0.5 - gc[2]!;
        if (z < 0 || z >= N || Math.abs(dz) >= reach) continue;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          const d = Math.hypot(x + 0.5 - gc[0]!, y + 0.5 - gc[1]!, dz);
          grid[(z * N + y) * N + x]! += e * share * state.depositScale * sphKernel(d, hEff);
        }
      }
      // The march: rays along z, filtered between the eight nearest cells, sampled a cell apart
      // at an offset of half a cell; summed over rays a quarter of a cell apart.
      const at3 = (x: number, y: number, z: number): number => {
        const fx = Math.min(Math.max(x - 0.5, 0), N - 1);
        const fy = Math.min(Math.max(y - 0.5, 0), N - 1);
        const fz = z - 0.5;
        const x0 = Math.floor(fx), y0 = Math.floor(fy), z0 = Math.floor(fz);
        const tx = fx - x0, ty = fy - y0, tz = fz - z0;
        let v = 0;
        for (const [dx, wx] of [[0, 1 - tx], [1, tx]] as const) for (const [dy, wy] of [[0, 1 - ty], [1, ty]] as const) for (const [dzz, wz] of [[0, 1 - tz], [1, tz]] as const) {
          const xi = Math.min(x0 + dx, N - 1), yi = Math.min(y0 + dy, N - 1), zi = Math.min(Math.max(z0 + dzz, 0), N - 1);
          v += wx * wy * wz * grid[(zi * N + yi) * N + xi]!;
        }
        return v;
      };
      const span = Math.ceil(reach) + 2;
      const step = 0.25;
      let total = 0;
      for (let y = gc[1]! - span; y <= gc[1]! + span; y += step) for (let x = gc[0]! - span; x <= gc[0]! + span; x += step) {
        let column = 0;
        for (let z = Math.floor(gc[2]!) - span + 0.5; z <= gc[2]! + span; z += 1) column += at3(x, y, z) * cellLens;
        total += column * (step * cellLens) ** 2;
      }
      // The splat of the same light integrates to GAS_ACCUM_SCALE e s^2 over the picture plane in
      // lens units (its profile is normalised by SPLAT_AREA: tests/render/gas/physics.test.ts).
      const s = fu / 1;
      const splat = GAS_ACCUM_SCALE * e * share * s * s;
      console.log(`volume light over splat light, h = ${hLens} M: ${(total / splat).toFixed(4)}`);
      expect(total / splat).toBeGreaterThan(0.97);
      expect(total / splat).toBeLessThan(1.03);
    }
  });
});

// The linear system of the 3D picture (cases found by an independent review, and the box edge).
import { describe, expect, it } from 'vitest';
import type { Body, SiteDef } from '../../src/contracts';
import {
  buildSystem, densityBounds, detectorGeometry, expectation, meanDensity, voxelGrid, walkVoxels,
} from '../../src/analysis';
import { createFluxTable } from '../../src/physics';
import { telescope } from './fixtures';

const box = (id: string, center: [number, number, number], size: [number, number, number], material: Body['material']): Body => ({
  id, material, shape: { kind: 'box', center, size },
});

describe('rock too thin to be felt carries no weight', () => {
  it('a bin with a line through 1 m of concrete and one through 40 m of rock puts the change on the rock', () => {
    const table = createFluxTable(0);
    // one half of the sky above the detector is 1 m of concrete (230 g/cm^2, under the 498 g/cm^2
    // below which a count does not depend on the thickness), the other half is 40 m of limestone
    const known = [box('thin', [-10, 10.5, 0], [20, 1, 20], 'concrete'), box('rock', [10, 30, 0], [20, 40, 20], 'limestone')];
    const geom = detectorGeometry(telescope('floor', [0, 0.3, 0], { size: 'large' }));
    const reference = expectation(geom, known, table);
    const counts = reference.rate.map((r) => r * 3);
    const analysis: SiteDef['analysis'] = { min: [-2, 10, -2], max: [2, 12, 2], voxelM: 2 };
    const system = buildSystem([{ geom, reference, counts, expected: counts, days: 3 }], analysis, table);
    const grid = voxelGrid(analysis);
    expect(grid.dims).toEqual([2, 1, 2]);
    const total = new Float64Array(grid.count);
    for (let i = 0; i < system.rows; i++) for (let e = system.rowStart[i]!; e < system.rowStart[i + 1]!; e++) total[system.col[e]!]! += system.length[e]!;
    // voxels with x < 0 hold the concrete; those with x > 0 the rock (index = ix + 2 iz)
    const concrete = total[0]! + total[2]!;
    const rock = total[1]! + total[3]!;
    expect(rock).toBeGreaterThan(0);
    // The first form of the weights gave the concrete 96.7 % of this. A few lines pass through the
    // concrete and on into the rock, and those are rightly counted.
    expect(concrete).toBeLessThan(0.05 * rock);
  });

  it('a line through thicker rock has the weight of its muons per g/cm^2', () => {
    const table = createFluxTable(0);
    const geom = detectorGeometry(telescope('floor', [0, 0.3, 0], { size: 'standard' }));
    const known = [box('rock', [0, 30, 0], [100, 40, 100], 'limestone')];
    const reference = expectation(geom, known, table);
    for (let bin = 0; bin < 32 * 32; bin += 97) {
      if (!(reference.rate[bin]! > 0)) continue;
      let sens = 0;
      for (let s = 0; s < geom.raysPerBin; s++) sens += reference.raySens[bin * geom.raysPerBin + s]!;
      const cos = geom.cosVisible[bin]!;
      const x = reference.opacity[bin]!;
      // the same bin as a whole: its rate times the slope of ln F at its thickness
      expect(sens / (reference.rate[bin]! * -table.dLnFluxDOpacity(cos, x))).toBeGreaterThan(0.9);
      expect(sens / (reference.rate[bin]! * -table.dLnFluxDOpacity(cos, x))).toBeLessThan(1.1);
    }
  });
});

describe('the voxels of the box', () => {
  it('count only the part of a line that is inside the box, also in the last, partial voxel', () => {
    const grid = voxelGrid({ min: [0, 0, 0], max: [10.5, 3, 3], voxelM: 1 });
    expect(grid.dims).toEqual([11, 3, 3]);
    const seen = new Map<number, number>();
    walkVoxels(grid, [-5, 1.5, 1.5], [1, 0, 0], 0, Infinity, (voxel, metres) => seen.set(voxel, (seen.get(voxel) ?? 0) + metres));
    const total = [...seen.values()].reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(10.5, 9);
    expect(seen.get(10 + 11 * (1 + 3 * 1))).toBeCloseTo(0.5, 9);
    // a line that runs only in the sliver past the box edge sees nothing
    const outside = new Map<number, number>();
    walkVoxels(grid, [10.7, -5, 1.5], [0, 1, 0], 0, Infinity, (voxel, metres) => outside.set(voxel, metres));
    expect(outside.size).toBe(0);
  });

  it('have the mean density of what is in them, a thin layer included', () => {
    const grid = voxelGrid({ min: [0, 0, 0], max: [2, 2, 2], voxelM: 1 });
    // a layer 0.1 m thick at the bottom of the lowest voxels, which three height samples would miss
    const layer = box('layer', [1, 0.05, 1], [2, 0.1, 2], 'limestone');
    const rho = meanDensity(grid, [layer]);
    // index = ix + 2 (iy + 2 iz): the voxels with iy = 0 are 0, 1, 4 and 5, those above are 2, 3, 6 and 7
    for (const j of [0, 1, 4, 5]) expect(rho[j]).toBeCloseTo(0.22, 9);
    for (const j of [2, 3, 6, 7]) expect(rho[j]).toBe(0); // open space
    const { lower, upper } = densityBounds(grid, [layer]);
    // matter can be emptied (not to less than nothing) and open space filled with something dense
    expect(upper[0]).toBeCloseTo(0.22 - 0.0012, 6);
    expect(upper[2]).toBe(0);
    expect(lower[0]).toBeCloseTo(0.22 - 18.9, 5);
    expect(lower[2]).toBeCloseTo(-18.9, 5);
  });

  it('overrides as the bodies do: a later body replaces an earlier one', () => {
    const grid = voxelGrid({ min: [0, 0, 0], max: [1, 4, 1], voxelM: 1 });
    const rock = box('rock', [0.5, 2, 0.5], [1, 4, 1], 'limestone');
    const hole = box('hole', [0.5, 2, 0.5], [1, 2, 1], 'air');
    const rho = meanDensity(grid, [rock, hole]);
    expect(rho[0]).toBeCloseTo(2.2, 9);
    expect(rho[1]).toBeCloseTo(0.0012, 9);
    expect(rho[2]).toBeCloseTo(0.0012, 9);
    expect(rho[3]).toBeCloseTo(2.2, 9);
  });
});

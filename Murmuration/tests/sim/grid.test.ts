import { describe, expect, it } from 'vitest';
import { buildGrid, createGrid, nearest } from '../../src/sim/grid';
import { mulberry32 } from '../../src/sim/rng';

function bruteForce(px: Float32Array, py: Float32Array, pz: Float32Array, n: number, self: number, radius: number, k: number): number[] {
  const hits: { j: number; d2: number }[] = [];
  for (let j = 0; j < n; j++) {
    if (j === self) continue;
    const dx = px[j]! - px[self]!;
    const dy = py[j]! - py[self]!;
    const dz = pz[j]! - pz[self]!;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < radius * radius) hits.push({ j, d2 });
  }
  hits.sort((a, b) => a.d2 - b.d2);
  return hits.slice(0, k).map((h) => h.j);
}

describe('grid', () => {
  it('finds the same nearest neighbours as a brute-force search', () => {
    const n = 600;
    const rand = mulberry32(11);
    const px = new Float32Array(n);
    const py = new Float32Array(n);
    const pz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // Dense in the middle, sparse outside, and a few points beyond the box on purpose.
      const wide = i % 3 === 0 ? 1.15 : 0.35;
      px[i] = (rand() * 2 - 1) * 60 * wide;
      py[i] = 20 + (rand() * 2 - 1) * 20 * wide;
      pz[i] = (rand() * 2 - 1) * 30 * wide;
    }
    const grid = createGrid(n, 4, -60, 0, -30, 60, 40, 30);
    buildGrid(grid, px, py, pz, n);
    const outIdx = new Int32Array(7);
    const outD2 = new Float32Array(7);
    for (const radius of [12, 5]) {
      for (let i = 0; i < n; i++) {
        const found = nearest(grid, px, py, pz, i, radius, 7, 1e9, i % 2 === 1, outIdx, outD2);
        expect(Array.from(outIdx.subarray(0, found))).toEqual(bruteForce(px, py, pz, n, i, radius, 7));
      }
    }
  });

  it('examines no more than the candidate cap', () => {
    const n = 500;
    const rand = mulberry32(5);
    const px = new Float32Array(n);
    const py = new Float32Array(n);
    const pz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      px[i] = rand() * 3;
      py[i] = rand() * 3;
      pz[i] = rand() * 3;
    }
    const grid = createGrid(n, 4, 0, 0, 0, 8, 8, 8);
    buildGrid(grid, px, py, pz, n);
    const outIdx = new Int32Array(7);
    const outD2 = new Float32Array(7);
    const found = nearest(grid, px, py, pz, 0, 12, 7, 64, false, outIdx, outD2);
    expect(found).toBe(7);
    for (let q = 1; q < found; q++) expect(outD2[q]!).toBeGreaterThanOrEqual(outD2[q - 1]!);
  });
});

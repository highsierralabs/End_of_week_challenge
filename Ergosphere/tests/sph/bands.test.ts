// The banding of a heavy pass across frames (plan T22 Rev 2, review finding 2): a pass cut into
// bands and spread over several `step` calls must cover every row of the particle texture once,
// even when the measured cost of the pass, and with it the band count a fresh pass would choose,
// changes between the calls.
import { describe, expect, it } from 'vitest';
import { tileStart } from '../../src/gfx/tiles';
import { TILE_MS, createBandPass, drawBands, tilesOf } from '../../src/sph/bands';

/** The rows each draw covered, as drawTiled covers them (tileStart). */
function rowsOf(draws: readonly [number, number][], height: number): number[] {
  const seen = new Array<number>(height).fill(0);
  for (const [band, bands] of draws) for (let r = tileStart(height, bands, band); r < tileStart(height, bands, band + 1); r++) seen[r]!++;
  return seen;
}

describe('a banded pass', () => {
  it('chooses about one band per TILE_MS of cost, at least one and at most one per row', () => {
    expect(tilesOf(5, 64)).toBe(1);
    expect(tilesOf(30.1, 64)).toBe(Math.ceil(30.1 / TILE_MS));
    expect(tilesOf(1e6, 64)).toBe(64);
  });

  it('keeps the band count it started with when the cost estimate changes between frames', () => {
    // The reviewer's numbers: 30.1 ms gives 4 bands of 128 rows (rows 0 to 31 in band 0); 29.9 ms
    // gives 3. Before Rev 2 the next frame resumed at band 1 of 3 (row 42) and rows 32 to 41 were
    // never drawn: 10 rows of 128 texels, 1,280 particles left with stale numbers.
    const height = 128;
    const draws: [number, number][] = [];
    const pass = createBandPass();
    const first = drawBands(pass, height, 30.1, { left: 7, did: 0 }, (b, n) => draws.push([b, n]));
    expect(first).toBe(false);
    expect(draws).toEqual([[0, 4]]);
    const second = drawBands(pass, height, 29.9, { left: 1000, did: 0 }, (b, n) => draws.push([b, n]));
    expect(second).toBe(true);
    const seen = rowsOf(draws, height);
    expect(seen.every((c) => c === 1)).toBe(true);
  });

  it('covers every row once whatever the estimates do over many frames', () => {
    const height = 64;
    const estimates = [95, 12, 40, 88, 3, 61, 25];
    const draws: [number, number][] = [];
    const pass = createBandPass();
    let k = 0;
    while (!drawBands(pass, height, estimates[k % estimates.length]!, { left: 9, did: 0 }, (b, n) => draws.push([b, n]))) k++;
    expect(rowsOf(draws, height).every((c) => c === 1)).toBe(true);
  });

  it('costs a fixed amount per band when told so (a pass without fluid forces)', () => {
    const pass = createBandPass();
    // Four bands at 0.02 each fit in 0.1 even though the pass's own estimate (40 ms) does not.
    const budget = { left: 0.1, did: 1 };
    expect(drawBands(pass, 64, 40, budget, () => undefined, 0.02)).toBe(true);
    expect(budget.did).toBe(1 + tilesOf(40, 64));
  });
});

// Tiled draws must cover every row of a target exactly once, and a self-test's cases must each
// have their own texel. Both are plain arithmetic, checked here over many sizes.
import { describe, expect, it } from 'vitest';
import { SELF_TEST_MAX_COLS, selfTestLayout, tileCount, tileStart } from '../../src/gfx/tiles';

describe('tiled draws', () => {
  it('cover every row exactly once, for any height and band count', () => {
    for (const height of [1, 2, 7, 64, 128, 129, 1000, 4096]) {
      for (const rows of [1, 2, 3, 8, 16, 100, 5000]) {
        const n = tileCount(height, rows);
        const hits = new Uint8Array(height);
        for (let i = 0; i < n; i++) {
          const y0 = tileStart(height, n, i);
          const y1 = tileStart(height, n, i + 1);
          expect(y1).toBeGreaterThan(y0);
          for (let y = y0; y < y1; y++) hits[y]!++;
        }
        expect(Array.from(hits).every((h) => h === 1), `height ${height}, rows ${rows}`).toBe(true);
      }
    }
  });

  it('never use more bands than there are rows, nor fewer than one', () => {
    expect(tileCount(4, 16)).toBe(4);
    expect(tileCount(128, 8)).toBe(8);
    expect(tileCount(128, 0)).toBe(1);
    expect(tileCount(128, -3)).toBe(1);
    expect(tileCount(128, Number.NaN)).toBe(1);
    expect(tileCount(128, 2.9)).toBe(2);
  });

  it('make bands of nearly equal height', () => {
    const n = tileCount(130, 8);
    const heights = Array.from({ length: n }, (_, i) => tileStart(130, n, i + 1) - tileStart(130, n, i));
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
    expect(tileStart(130, n, 0)).toBe(0);
    expect(tileStart(130, n, n)).toBe(130);
  });
});

describe('selfTestLayout', () => {
  it('puts a few cases in one row', () => {
    expect(selfTestLayout(4 * 10, 1, 4096)).toEqual({ cases: 10, cols: 10, rows: 1, inputWidth: 10 });
    expect(selfTestLayout(4 * 3 * 10, 3, 4096)).toEqual({ cases: 10, cols: 10, rows: 1, inputWidth: 30 });
  });

  it('wraps many cases into rows and has room for all of them', () => {
    const layout = selfTestLayout(4 * 1000, 1, 4096);
    expect(layout.cols).toBe(SELF_TEST_MAX_COLS);
    expect(layout.rows).toBe(4);
    expect(layout.cols * layout.rows).toBeGreaterThanOrEqual(layout.cases);
  });

  it('keeps the input texture inside the GPU limit', () => {
    const layout = selfTestLayout(4 * 16 * 500, 16, 2048);
    expect(layout.inputWidth).toBeLessThanOrEqual(2048);
    expect(layout.cols).toBe(128);
    expect(layout.cols * layout.rows).toBeGreaterThanOrEqual(500);
  });

  it('refuses inputs that are not a whole number of cases', () => {
    expect(() => selfTestLayout(0, 1, 4096)).toThrow(RangeError);
    expect(() => selfTestLayout(6, 1, 4096)).toThrow(RangeError);
    expect(() => selfTestLayout(4 * 3, 2, 4096)).toThrow(RangeError);
    expect(() => selfTestLayout(8, 0, 4096)).toThrow(RangeError);
    expect(() => selfTestLayout(8, 1.5, 4096)).toThrow(RangeError);
    expect(() => selfTestLayout(4 * 17, 17, 4096)).toThrow(RangeError);
  });
});

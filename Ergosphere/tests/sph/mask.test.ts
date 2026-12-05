// The marks that take a condensed core out of the gas (plan T22 Rev 2, review finding 3): marks
// made for two cores before a drift must both be applied; marks made while a substep is under
// way must survive the end of that substep; the marks a drift used are cleared only when that
// drift's substep is finished.
import { describe, expect, it } from 'vitest';
import { createRemovalMask } from '../../src/sph/mask';

const marked = (data: Float32Array, i: number): boolean => data[4 * i]! > 0.5;

describe('the removal mask', () => {
  it('keeps the marks of two cores condensed in one readback', () => {
    const m = createRemovalMask(16);
    m.mark(0, 4, Uint8Array.from([1, 1, 0, 0]));
    m.mark(8, 4, Uint8Array.from([0, 1, 1, 0]));
    expect(m.active).toBe(true);
    // Before Rev 2 the second core's marking cleared the first's.
    expect(marked(m.data, 0) && marked(m.data, 1) && marked(m.data, 9) && marked(m.data, 10)).toBe(true);
    expect(marked(m.data, 2) || marked(m.data, 8)).toBe(false);
  });

  it('clears the marks only when the substep whose drift used them is finished', () => {
    const m = createRemovalMask(8);
    m.mark(0, 2, Uint8Array.from([1, 1]));
    const used = m.beginDrift();
    expect(used.apply).toBe(true);
    m.finish(used);
    expect(m.active).toBe(false);
    expect(marked(m.data, 0)).toBe(false);
  });

  it('keeps marks made after a drift ran (an asynchronous readback landed mid-substep)', () => {
    const m = createRemovalMask(8);
    // The drift runs with nothing to remove; then a readback condenses a core; then the substep ends.
    const used = m.beginDrift();
    expect(used.apply).toBe(false);
    m.mark(4, 2, Uint8Array.from([1, 1]));
    m.finish(used);
    // Before Rev 2 finishing the substep turned the mask off: the core stayed as gas and as a star.
    expect(m.active).toBe(true);
    const next = m.beginDrift();
    expect(next.apply).toBe(true);
    m.finish(next);
    expect(m.active).toBe(false);
  });

  it('keeps marks added between a drift that used older marks and the end of its substep', () => {
    const m = createRemovalMask(8);
    m.mark(0, 1, Uint8Array.from([1]));
    const used = m.beginDrift();
    m.mark(5, 1, Uint8Array.from([1]));
    m.finish(used);
    expect(m.active).toBe(true);
    expect(marked(m.data, 5)).toBe(true);
  });

  it('drops the marks of a freed pool and an abandoned drift changes nothing', () => {
    const m = createRemovalMask(8);
    m.mark(0, 4, Uint8Array.from([1, 1, 1, 1]));
    m.beginDrift();
    // The substep was abandoned (no finish); the pool is freed.
    m.clearRange(0, 4);
    expect(m.active).toBe(false);
    expect(Array.from(m.data).every((x) => x === 0)).toBe(true);
  });
});

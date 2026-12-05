// Plan T22 Rev 4: the bookkeeping of the per-particle (block) time steps, src/sph/blocks.ts. The
// GPU twins of blockStep, blockWakeEnd and blockSplitLog2 are compared with these on the GPU by
// the fluid's self-test; the comparison of whole runs with and without block steps is on the dev
// page (plans/T22-gpu-fluid.md, Rev 4).
import { describe, expect, it } from 'vitest';
import { BLOCK_LEVELS, BLOCK_LIMIT, BLOCK_SPAN_MAX, BLOCK_SPLIT_LOG2_MAX, BLOCK_SPLIT_SPREAD, activeByLevel, blockSplitLog2, blockStep, blockWakeEnd, createBlockClock, onGrid, pow2Floor, type BlockTick } from '../../src/sph/blocks';

describe('pow2Floor and onGrid', () => {
  it('rounds down to a power of two, exactly at powers of two', () => {
    expect(pow2Floor(1)).toBe(1);
    expect(pow2Floor(0.75)).toBe(0.5);
    expect(pow2Floor(1023.9)).toBe(512);
    expect(pow2Floor(2 ** -30)).toBe(2 ** -30);
    expect(pow2Floor(0)).toBe(0);
    expect(pow2Floor(Number.NaN)).toBe(0);
  });
  it('tells multiples of a power of two', () => {
    expect(onGrid(0, 0.25)).toBe(true);
    expect(onGrid(1.75, 0.25)).toBe(true);
    expect(onGrid(1.75, 0.5)).toBe(false);
  });
});

describe('blockStep', () => {
  it('is the largest power of two under the stable step, on its own grid, at least the floor', () => {
    // Stable step 0.9 at t = 0: 0.5 (Phantom: steps in factor-of-two decrements, Price et al. 2018, appendix A.6).
    expect(blockStep(0.9, 1, 0, 1 / 64, 64, Infinity)).toBe(0.5);
    // At t = 0.25 only steps of 0.25 or less start on their grid (Springel 2005, section 4.2).
    expect(blockStep(0.9, 1, 0.25, 1 / 64, 64, Infinity)).toBe(0.25);
    // Never more than twice the last step.
    expect(blockStep(100, 0.125, 0, 1 / 64, 64, Infinity)).toBe(0.25);
    // Never below the floor, never above the block, never above the limiter.
    expect(blockStep(1e-6, 1, 0, 1 / 64, 64, Infinity)).toBe(1 / 64);
    expect(blockStep(1e6, 1e6, 0, 1 / 64, 4, Infinity)).toBe(4);
    expect(blockStep(1e6, 1e6, 0, 1 / 64, 64, 0.5)).toBe(0.5);
  });
});

describe('blockWakeEnd', () => {
  it('leaves a step alone while it is within BLOCK_LIMIT of the neighbour', () => {
    expect(blockWakeEnd(0, BLOCK_LIMIT * 0.25, 0.25, 0.25)).toBe(BLOCK_LIMIT * 0.25);
  });
  it('cuts a long step to the next multiple of BLOCK_LIMIT times the neighbour step (Saitoh and Makino 2009, section 2)', () => {
    // Step 0 to 8, neighbour kicked at 3 takes 0.25: the bound is 0.5, so the step ends at 3.5.
    expect(blockWakeEnd(0, 8, 3, 0.25)).toBe(3 + BLOCK_LIMIT * 0.25);
    // Never later than the old end.
    expect(blockWakeEnd(0, 8, 7.9375, 1)).toBe(8);
  });
});

describe('blockSplitLog2', () => {
  it('spreads the active particles\' sums over up to BLOCK_SPLIT_SPREAD times the texels', () => {
    // 2^s fragments per particle, the largest with active * 2^s <= spread * capacity.
    expect(BLOCK_SPLIT_SPREAD).toBe(4);
    expect(blockSplitLog2(16384, 16384)).toBe(2);
    expect(blockSplitLog2(8192, 16384)).toBe(3);
    expect(blockSplitLog2(1000, 16384)).toBe(6);
    expect(blockSplitLog2(10, 16384)).toBe(BLOCK_SPLIT_LOG2_MAX);
    for (const n of [1, 7, 100, 3000, 16384]) expect(n * 2 ** blockSplitLog2(n, 16384)).toBeLessThanOrEqual(BLOCK_SPLIT_SPREAD * 16384);
  });
});

describe('the block clock', () => {
  const run = (floors: readonly number[], start = 1): BlockTick[] => {
    const clock = createBlockClock(4);
    clock.start(start);
    const out: BlockTick[] = [];
    for (const f of floors) {
      const t = clock.plan(f);
      clock.commit(t);
      out.push(t);
    }
    return out;
  };
  it('ticks at the floor and ends a block after 2^levels of it', () => {
    const ticks = run(new Array<number>(16).fill(1));
    expect(ticks.map((t) => t.end)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    expect(ticks[15]!.full).toBe(true);
    expect(ticks.slice(0, 15).every((t) => !t.full)).toBe(true);
    expect(ticks.map((t) => t.level).slice(0, 8)).toEqual([0, 1, 0, 2, 0, 1, 0, 3]);
  });
  it('refines at any tick, coarsens one level at a time where the coarser grid passes', () => {
    const ticks = run([0.25, 4, 4, 4, 4, 4, 4]);
    // The plan of the first tick asks for 0.25: the tick after it is 0.25.
    expect(ticks[0]!.floorNext).toBe(0.25);
    expect(ticks.map((t) => t.end)).toEqual([1, 1.25, 1.5, 2, 3, 4, 6]);
    for (const t of ticks) expect(onGrid(t.end, t.floorNext) || t.full).toBe(true);
  });
  it('never refines below 2^-SPAN_MAX of the block, so block times stay exact in Float32', () => {
    const clock = createBlockClock(BLOCK_LEVELS);
    clock.start(1);
    const t = clock.plan(2 ** -60);
    expect(t.floorNext).toBe(clock.top / 2 ** BLOCK_SPAN_MAX);
  });
  it('refines the tick now to fit a moment it may not pass, as far as the block allows', () => {
    const clock = createBlockClock(4);
    clock.start(1);
    clock.commit(clock.plan(1));
    expect(clock.refine(0.3)).toBe(true);
    expect(clock.tick).toBe(0.25);
    const t = clock.plan(1);
    expect(t.start).toBe(1);
    expect(t.end).toBe(1.25);
    expect(clock.refine(16 / 2 ** (BLOCK_SPAN_MAX + 1))).toBe(false);
  });
  it('starts a new block at the time 0 with any floor', () => {
    const ticks = run([...new Array<number>(15).fill(1), 0.5, 0.5]);
    expect(ticks[15]!.full).toBe(true);
    expect(ticks[16]!.start).toBe(0);
    expect(ticks[16]!.dt).toBe(0.5);
  });
});

describe('activeByLevel', () => {
  it('counts the particles a tick of each level kicks, cumulatively', () => {
    const stable = [1, 1.5, 2, 5, 100, Number.NaN];
    const levels = activeByLevel(stable, (i) => stable[i]! > 0, 1, 3);
    // Steps 1, 1, 2, 4 and 8 (the last capped at level 3); NaN is dead.
    expect(levels).toEqual([2, 3, 4, 5]);
  });
});

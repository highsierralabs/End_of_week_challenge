// Plan T22 Rev 4: the bookkeeping of the per-particle (block) time steps, src/sph/blocks.ts. The
// GPU twins of blockStep, blockWakeEnd and blockSplitLog2 are compared with these on the GPU by
// the fluid's self-test; the comparison of whole runs with and without block steps is on the dev
// page (plans/T22-gpu-fluid.md, Rev 4).
import { describe, expect, it } from 'vitest';
import { BLOCK_LEVELS, BLOCK_LIMIT, BLOCK_SPAN_MAX, BLOCK_SPLIT_LOG2_MAX, BLOCK_SPLIT_SPREAD, activeByLevel, blockSplitLog2, blockStep, blockWakeEnd, blockSelect, createBlockClock, fitTick, onGrid, pow2Floor, roomFloor, type BlockParticle, type BlockTick } from '../../src/sph/blocks';
import { R_SUN_M, SIM_LENGTH_M, SIM_TIME_S } from '../../src/contracts/units';
import { createClock } from '../../src/state/time';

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

describe('the gas at a low warp (Rev 5, review finding 3)', () => {
  // The app's clock (src/state/time.ts) asks for at most 0.1 wall seconds times the warp beyond
  // what the worker reached, and the worker is held to the gas (src/app/boot.ts). A Sun-like star
  // (texture unit: one solar radius) whose finest stable step is about 2.3 s gets a block whose
  // finest legal tick is top / 2^22 = 2.3 s / 1024, about 2.27 ms of gas time; at a warp of 1e-6
  // the lead is 1e-7 s. This drives the three of them together, frame by frame, as boot.ts does.
  const SUN_UNIT = R_SUN_M / SIM_LENGTH_M;
  const floor = pow2Floor(2.32 / SIM_TIME_S / SUN_UNIT);

  function run(warps: { warp: number; frames: number }[], t0 = 0): { times: number[] } {
    const appClock = createClock();
    appClock.reset(t0);
    const clock = createBlockClock();
    clock.start(floor);
    let gas = t0;
    let reached = t0;
    const times: number[] = [];
    for (const { warp, frames } of warps) {
      for (let f = 0; f < frames; f++) {
        const want = appClock.target(1 / 60, reached, false, warp);
        for (let n = 0; n < 64; n++) {
          const fit = fitTick(clock, floor, (want - gas) / SUN_UNIT, roomFloor(gas, SUN_UNIT));
          if (fit.kind === 'tick') {
            gas += fit.tick.dt * SUN_UNIT;
            clock.commit(fit.tick);
          } else if (fit.kind === 'sync') {
            // fluid.ts: one global substep to the moment, then a new block from there.
            gas += fit.dt * SUN_UNIT;
            clock.start(floor);
            break;
          } else break;
        }
        reached = Math.min(want, Math.max(reached, gas));
        times.push(reached);
      }
    }
    return { times };
  }

  it('keeps moving when the warp is lowered to 1e-6 while gas is active', () => {
    const { times } = run([{ warp: 2000, frames: 120 }, { warp: 1e-6, frames: 600 }]);
    const atSwitch = times[119]!;
    expect(atSwitch).toBeGreaterThan(0);
    const end = times[times.length - 1]!;
    // 600 frames of 1/60 s at 1e-6: 1e-5 simulated seconds.
    expect((end - atSwitch) * SIM_TIME_S).toBeGreaterThan(0.5e-5);
    expect((end - atSwitch) * SIM_TIME_S).toBeLessThan(2e-5);
  });

  it('keeps moving at 1e-6 a week into the disruption (the clock of the gas is large: the least room must be its rounding, not 1e-9 of it)', () => {
    // Seen in the app (tde-star-torn-apart, 5.5e5 s in): the old least room, 1e-9 of the clock in
    // texture time, was about 5e-7 s of gas time, more than a frame's advance at this warp.
    const t0 = 5.5e5 / SIM_TIME_S;
    const { times } = run([{ warp: 1e-6, frames: 600 }], t0);
    expect((times[times.length - 1]! - t0) * SIM_TIME_S).toBeGreaterThan(0.5e-5);
  });

  it('starts at all from a low warp', () => {
    const { times } = run([{ warp: 1e-6, frames: 600 }]);
    expect(times[times.length - 1]! * SIM_TIME_S).toBeGreaterThan(0.5e-5);
  });
});

describe('the steps chosen at one tick, neighbours reconciled (Rev 5, review finding 5)', () => {
  /** A tick ending at `end` of a block long enough, finest step 1. */
  const tickAt = (end: number, full = false): BlockTick => ({ start: end - 1, dt: 1, end, floorNext: 1, top: full ? end : 64, full, level: 0 });
  const ratio = (a: number, b: number): number => Math.max(a, b) / Math.min(a, b);

  it('keeps two neighbours kicked together within BLOCK_LIMIT (the reviewer\'s case: steps 4, stable steps 1 and 8, at 8)', () => {
    // Both on step 4 from 4 to 8; at 8 one may take 1 and the other 8. Before Rev 5 the force pass
    // limited each by the other's previous step (8 <= 2 x 4) and the wake skipped particles just
    // kicked: they kept 1 and 8.
    const ps: BlockParticle[] = [
      { start: 4, step: 4, stable: 1, neighbours: [1] },
      { start: 4, step: 4, stable: 8, neighbours: [0] },
    ];
    const got = blockSelect(ps, tickAt(8));
    expect(got[0]).toEqual({ start: 8, step: 1 });
    expect(got[1]!.start).toBe(8);
    expect(ratio(got[0]!.step, got[1]!.step)).toBeLessThanOrEqual(BLOCK_LIMIT);
  });

  it('does so at the end of a block too, where everyone is kicked', () => {
    const ps: BlockParticle[] = [
      { start: 56, step: 8, stable: 1, neighbours: [1] },
      { start: 56, step: 8, stable: 64, neighbours: [0] },
    ];
    const got = blockSelect(ps, tickAt(64, true));
    expect(got.map((g) => g.start)).toEqual([0, 0]);
    expect(ratio(got[0]!.step, got[1]!.step)).toBeLessThanOrEqual(BLOCK_LIMIT);
  });

  it('keeps every pair of neighbours kicked together within BLOCK_LIMIT in chains of two hops, and within twice that in longer ones', () => {
    let seed = 12345;
    const rnd = (): number => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return seed / 4294967296;
    };
    const worst = [0, 0];
    for (let trial = 0; trial < 600; trial++) {
      // A chain of three to five particles on step 8 ending at 16, each with a random stable step.
      const n = 3 + Math.floor(rnd() * 3);
      const links = new Set<string>();
      for (let i = 0; i + 1 < n; i++) links.add(`${i},${i + 1}`);
      const nb: number[][] = Array.from({ length: n }, () => []);
      for (const l of links) {
        const [a, b] = l.split(',').map(Number) as [number, number];
        nb[a]!.push(b);
        nb[b]!.push(a);
      }
      const ps: BlockParticle[] = nb.map((neighbours) => ({ start: 8, step: 8, stable: 2 ** Math.floor(rnd() * 5), neighbours }));
      const got = blockSelect(ps, tickAt(16));
      for (let i = 0; i < n; i++) for (const j of nb[i]!) worst[n === 3 ? 0 : 1] = Math.max(worst[n === 3 ? 0 : 1]!, ratio(got[i]!.step, got[j]!.step));
    }
    // Chains of up to two hops are reconciled within the tick (BLOCK_WAKE_ROUNDS = 2); a longer chain
    // finishes at the next kick of the particles cut, which then wake their neighbours.
    expect(worst[0]).toBeLessThanOrEqual(BLOCK_LIMIT);
    expect(worst[1]).toBeLessThanOrEqual(BLOCK_LIMIT * 2);
  });

  it('still wakes a neighbour on a long step that was not kicked (Saitoh and Makino 2009)', () => {
    const ps: BlockParticle[] = [
      { start: 6, step: 2, stable: 1, neighbours: [1] },
      { start: 0, step: 16, stable: 16, neighbours: [0] },
    ];
    const got = blockSelect(ps, tickAt(8));
    expect(got[0]).toEqual({ start: 8, step: 1 });
    // Cut to end at the next multiple of 2 x 1 after 8.
    expect(got[1]).toEqual({ start: 0, step: 10 });
  });
});

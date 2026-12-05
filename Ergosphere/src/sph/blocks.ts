// Per-particle time steps for the GPU fluid (plan T22, Rev 4): the bookkeeping of the block
// (power-of-two) time-step hierarchy, pure arithmetic tested in Node, and the TypeScript twins of
// the GLSL functions in blocks.glsl.ts that choose a particle's next step and decide whether a
// particle on a long step must be woken.
//
// The scheme is the usual one of SPH codes (Springel 2005, GADGET-2, section 4.2; Price et al.
// 2018, Phantom, section 2.3.4 and appendix A.6): every step is a power of two in texture time;
// the whole gas is drifted to the next moment some particle's step ends; only the particles whose
// step ends then get new densities and forces and are kicked ("drift all, kick active"); a
// particle may move to a shorter step whenever it is kicked, to a longer one only by a factor of
// two and only where the longer step starts on its own grid; and a time-step limiter (Saitoh and
// Makino 2009) keeps every particle's step within LIMIT of its neighbours', waking a particle on
// a long step early when a neighbour's step falls.
//
// The one thing to know before changing anything: every time here is a dyadic number (an integer
// times a power of two) measured from the start of the current block, and the GPU compares such
// times for exact equality in Float32. That is exact only while the block is at most 2^SPAN_MAX
// ticks of the finest step long; the clock refuses a finer tick than that, and a block ends (every
// particle is kicked at once and the clock starts again at 0) every `top` of texture time.

/** Steps of neighbours may differ by at most this factor (Price et al. 2018, Phantom, section 2.3.4 and appendix A.6: a factor of two; Saitoh and Makino 2009 found 2 and 4 acceptable, 2 slightly better). */
export const BLOCK_LIMIT = 2;
/**
 * Rounds of the wake at each tick (blocks.glsl.ts pass 10; Rev 5): a particle kicked now and cut by
 * a neighbour's short step wakes its own neighbours in the next round, so chains of this many hops
 * are reconciled within the tick. Each round is four small passes.
 */
export const BLOCK_WAKE_ROUNDS = 2;
/** A block is this many powers of two of the finest step long when it starts: 2^12 = 4,096 ticks. */
export const BLOCK_LEVELS = 12;
/** The finest tick is never shorter than 2^-SPAN_MAX of the block, so that every time stays exact in Float32 (24-bit significand). */
export const BLOCK_SPAN_MAX = 22;
/** A particle's step is the largest power of two at most this times its stable step (Phantom takes the stable step itself; appendix A.6, eq. A2). */
export const BLOCK_SAFETY = 1;
/**
 * A particle's orbital step limit (the force pass's SPH_C_ORBIT times the local orbital time) is
 * multiplied by this under per-particle steps. Under one global step nobody ever took the orbital
 * limit; with per-particle steps the gas away from the shocks does, and the leapfrog's error with
 * a step that changes from step to step (Springel 2005, section 4.2 and figure 5) showed as a bias
 * in the debris' energies (plans/T22-gpu-fluid.md, Rev 4).
 */
export const BLOCK_ORBIT_SCALE = 0.25;
/** The finest tick is this fraction of the smallest stable step read back, rounded down to a power of two: the margin for a step that falls between readbacks. */
export const BLOCK_FLOOR_MARGIN = 1;
/** One fragment's share of a particle's sum is at least 1 / 2^SPLIT_LOG2_MAX of the texels. */
export const BLOCK_SPLIT_LOG2_MAX = 10;
/**
 * The split sums may use this many times as many fragments as there are texels: with only part of
 * the pool active, the sums are bound by how long one fragment's loop is, not by how many
 * fragments run (measured, plans/T22-gpu-fluid.md Rev 4), so more and shorter loops are faster.
 */
export const BLOCK_SPLIT_SPREAD = 4;

/** The largest power of two at or below x (x > 0); 0 for anything else. */
export function pow2Floor(x: number): number {
  if (!(x > 0) || !Number.isFinite(x)) return 0;
  let p = 2 ** Math.floor(Math.log2(x));
  // log2 may be off by one ulp right at a power of two.
  if (p > x) p /= 2;
  else if (2 * p <= x) p *= 2;
  return p;
}

/** True when `t` is a whole multiple of the power of two `step` (both dyadic). */
export function onGrid(t: number, step: number): boolean {
  return step > 0 && Math.floor(t / step) * step === t;
}

/**
 * A kicked particle's next step: the largest power of two that is at most BLOCK_SAFETY times its
 * stable step `dtCrit`, at most `limit` (BLOCK_LIMIT times its neighbours' smallest step), at most
 * twice its last step `previous` and at most `top`, that starts on its own grid at `at`; never
 * below `floor`, the finest tick. The GLSL twin is `blockStep` in blocks.glsl.ts.
 */
export function blockStep(dtCrit: number, previous: number, at: number, floor: number, top: number, limit: number): number {
  const want = BLOCK_SAFETY * dtCrit;
  let step = floor;
  for (let k = 0; k < 40; k++) {
    const next = 2 * step;
    if (!(next <= want && next <= top && next <= limit && next <= 2 * previous && onGrid(at, next))) break;
    step = next;
  }
  return step;
}

/**
 * When a neighbour kicked at `at` takes the step `neighbourStep`, the time a particle whose step
 * started at `start` and lasts `step` must be kicked instead, or its old end when it may stay
 * (Saitoh and Makino 2009, condition 2 and section 2: it is shortened to the limiter's bound; when
 * that would end before now, at the next possible moment). The new end is the first multiple of
 * BLOCK_LIMIT times the neighbour's step after `at`, which lies on the grid of every finer tick and
 * of the finest tick the clock may coarsen to before then. The GLSL twin is `blockWakeEnd`.
 */
export function blockWakeEnd(start: number, step: number, at: number, neighbourStep: number): number {
  const end = start + step;
  const bound = BLOCK_LIMIT * neighbourStep;
  if (!(step > bound)) return end;
  const wake = (Math.floor(at / bound) + 1) * bound;
  return wake < end ? wake : end;
}

/** Fragments that share one particle's sum, as a power of two, for `active` particles on `capacity` texels (BLOCK_SPLIT_SPREAD times as many fragments at most). The GLSL twin is `blockSplitLog2`. */
export function blockSplitLog2(active: number, capacity: number): number {
  let s = 0;
  while (s < BLOCK_SPLIT_LOG2_MAX && active * 2 ** (s + 1) <= BLOCK_SPLIT_SPREAD * capacity) s++;
  return s;
}

/** A particle as the step choice of one tick sees it (`blockSelect`): its present step and its stable step if kicked now. */
export interface BlockParticle {
  /** Block time its present step started, and its length (shortened if it was woken). */
  readonly start: number;
  readonly step: number;
  /** Its stable step from this tick's forces (used only if it is kicked now). */
  readonly stable: number;
  /** Indices of the particles inside either's kernel. */
  readonly neighbours: readonly number[];
}

/**
 * The TypeScript selector of one tick's steps: what passes 9 and 10 of blocks.glsl.ts do, on the
 * CPU, for checks (Node tests; the GPU self-test holds the shaders to the same invariant). Returns
 * each particle's (start, step) after the tick.
 *
 * 9 (step): a particle kicked now proposes blockStep, within BLOCK_LIMIT of its neighbours' present
 * steps, and is flagged a waker when a neighbour's present step is more than BLOCK_LIMIT times its
 * new one, or when its step fell (a neighbour kicked with it may then take up to BLOCK_LIMIT times
 * its old step, more than BLOCK_LIMIT times its new one). 10 (wake), BLOCK_WAKE_ROUNDS times, each
 * round reading the last one's steps as the GPU's ping-pong textures do: every particle within a
 * waker's kernel whose step is more than BLOCK_LIMIT times the waker's is cut by blockWakeEnd
 * (Saitoh and Makino 2009, section 2); one kicked now is cut too and becomes a waker for the next
 * round. Rev 5 (review finding 5): before, the wake skipped particles kicked at the same tick and
 * did not run at a block's end, so two neighbours on step 4 kicked together at 8 with stable steps
 * 1 and 8 kept 1 and 8. A chain longer than BLOCK_WAKE_ROUNDS hops is finished at the next kicks.
 */
export function blockSelect(ps: readonly BlockParticle[], t: BlockTick, rounds = BLOCK_WAKE_ROUNDS): { start: number; step: number }[] {
  const at = t.full ? 0 : t.end;
  let out = ps.map((p) => ({ start: p.start, step: p.step, woken: false }));
  const kicked = ps.map((p) => t.full || p.start + p.step === t.end);
  const waker = ps.map(() => false);
  for (let i = 0; i < ps.length; i++) {
    if (!kicked[i]) continue;
    const p = ps[i]!;
    let shortest = Infinity;
    let longest = 0;
    for (const j of p.neighbours) {
      shortest = Math.min(shortest, ps[j]!.step);
      longest = Math.max(longest, ps[j]!.step);
    }
    const step = blockStep(p.stable, p.step, t.end, t.floorNext, t.top, BLOCK_LIMIT * shortest);
    out[i] = { start: at, step, woken: false };
    waker[i] = longest > BLOCK_LIMIT * step || step < p.step;
  }
  for (let r = 0; r < rounds; r++) {
    const next = out.map((o) => ({ ...o }));
    const flagged = waker.slice();
    for (let j = 0; j < ps.length; j++) {
      let nearest = Infinity;
      for (const i of ps[j]!.neighbours) if (flagged[i]) nearest = Math.min(nearest, out[i]!.step);
      if (!Number.isFinite(nearest)) continue;
      const o = out[j]!;
      const end = blockWakeEnd(o.start, o.step, at, nearest);
      if (end < o.start + o.step) {
        next[j] = { start: o.start, step: end - o.start, woken: true };
        if (kicked[j]) waker[j] = true;
      }
    }
    out = next;
  }
  return out.map((o) => ({ start: o.start, step: o.step }));
}

/** One tick of the clock: the substep from `start` to `end` (block time) and what the kick at its end must know. */
export interface BlockTick {
  readonly start: number;
  readonly dt: number;
  readonly end: number;
  /** The finest tick after this one: the shortest step a particle kicked at `end` may take. */
  readonly floorNext: number;
  /** The longest step a particle kicked at `end` may take. */
  readonly top: number;
  /** True when every particle is kicked at `end`: the block ends and its clock starts again at 0. */
  readonly full: boolean;
  /** Ticks of the finest step since the end of the block (`end` / finest tick ever used): the level of the tick, for cost. */
  readonly level: number;
}

export interface BlockClock {
  /** Block time of the gas, texture time units. */
  readonly time: number;
  /** The finest tick now. */
  readonly tick: number;
  /** The length of the present block. */
  readonly top: number;
  /** True until `start` has been called. */
  readonly idle: boolean;
  /** Start a block at the gas's present moment: every particle starts a step of `floor`. */
  start(floor: number): void;
  /** The next tick, given the finest tick wanted now (from the last readback). Does not move the clock. */
  plan(floorWanted: number): BlockTick;
  /** The tick returned by `plan` has been run. */
  commit(tick: BlockTick): void;
  /**
   * Make the finest tick at most `limit` now, where the block allows it (a finer grid holds every
   * coarser grid point, so this is always safe): for a gas that must not pass a moment closer than
   * one tick. False when the block cannot go that fine.
   */
  refine(limit: number): boolean;
  /** Forget everything: the next tick starts a block. */
  reset(): void;
}

/** How many times 2 divides n/unit: 0 for an odd multiple. */
function levelOf(t: number, unit: number): number {
  let level = 0;
  let q = t / unit;
  while (level < 60 && q > 0 && Math.floor(q / 2) * 2 === q) {
    q /= 2;
    level++;
  }
  return level;
}

export function createBlockClock(levels = BLOCK_LEVELS): BlockClock {
  let time = 0;
  let tick = 0;
  let top = 0;
  let idle = true;
  return {
    get time() {
      return time;
    },
    get tick() {
      return tick;
    },
    get top() {
      return top;
    },
    get idle() {
      return idle;
    },
    start(floor) {
      const f = pow2Floor(floor);
      if (!(f > 0)) throw new Error('blockClock.start: the finest tick must be a positive finite number');
      time = 0;
      tick = f;
      top = f * 2 ** levels;
      idle = false;
    },
    plan(floorWanted) {
      if (idle) throw new Error('blockClock.plan: start the clock first');
      const end = time + tick;
      const full = end >= top;
      let floorNext = tick;
      let nextTop = top;
      const wanted = pow2Floor(floorWanted);
      if (full) {
        // A new block: any finest tick at all, and a block that many levels above it.
        floorNext = wanted > 0 ? wanted : tick;
        nextTop = floorNext * 2 ** levels;
      } else if (wanted > 0 && wanted < tick) {
        // Finer at any moment: every coarser grid point is on the finer grid.
        floorNext = Math.max(wanted, top / 2 ** BLOCK_SPAN_MAX);
      } else if (wanted > tick && 2 * tick <= top && onGrid(end, 2 * tick)) {
        // Coarser by one level, and only where the coarser grid passes (Springel 2005, section 4.2).
        floorNext = 2 * tick;
      }
      return { start: time, dt: tick, end, floorNext, top: nextTop, full, level: full ? levels : levelOf(end, tick) };
    },
    commit(t) {
      time = t.full ? 0 : t.end;
      tick = t.floorNext;
      top = t.top;
    },
    refine(limit) {
      const f = pow2Floor(limit);
      if (idle || !(f > 0) || f < top / 2 ** BLOCK_SPAN_MAX) return false;
      if (f < tick) tick = f;
      return true;
    },
    reset() {
      time = 0;
      tick = 0;
      top = 0;
      idle = true;
    },
  };
}

/**
 * The least room before a moment worth a step of the gas whose clock reads `time` (sim units), in
 * texture time (`unit` sim times per texture time): a few units in the last place of the Float64
 * clock. Rev 5: it was 1e-9 of the clock, about 5e-7 s of gas time a week into a disruption, more
 * than a frame's advance at the lowest warps, and the gas waited for good.
 */
export function roomFloor(time: number, unit: number): number {
  return (8 * Number.EPSILON * Math.max(unit, Math.abs(time))) / unit;
}

/** What the gas does next under a moment it may not pass (`fitTick`). */
export type TickFit =
  /** Run this tick of the block clock. */
  | { readonly kind: 'tick'; readonly tick: BlockTick }
  /**
   * No legal tick of the block ends in time: synchronise. Every particle takes one global substep
   * of `dt` (all kicked, as in the global passes) and a new block starts from there (Rev 5).
   */
  | { readonly kind: 'sync'; readonly dt: number }
  /** Wait: there is no room worth a step. */
  | { readonly kind: 'wait' };

/**
 * The next step of the gas that ends no later than `room` (texture time left before the moment it
 * may not pass): the planned tick of `clock`, or the clock refined to fit (BlockClock.refine), or,
 * when the block cannot go that fine (a tick is never shorter than 2^-BLOCK_SPAN_MAX of the block),
 * a synchronising substep of the whole room. Before Rev 5 that last case waited, and at a low warp
 * it waited for ever: the app asks for at most 0.1 wall seconds times the warp beyond what the
 * worker reached and the worker waits for the gas (review finding 3: at a warp of 1e-6 a Sun-like
 * star's finest tick was 2.27 ms of gas time and the lead 1e-7 s). `minRoom` is the least room
 * worth a step (Float64 rounding of the gas's clock). Does not move the clock unless it refines it.
 */
export function fitTick(clock: BlockClock, floorWanted: number, room: number, minRoom = 0): TickFit {
  if (!(room > minRoom)) return { kind: 'wait' };
  let t = clock.plan(floorWanted > 0 ? floorWanted : clock.tick);
  if (t.dt <= room) return { kind: 'tick', tick: t };
  if (clock.refine(room)) {
    t = clock.plan(floorWanted > 0 ? floorWanted : clock.tick);
    if (t.dt <= room) return { kind: 'tick', tick: t };
  }
  return { kind: 'sync', dt: room };
}

/**
 * The particles a tick of each level kicks, estimated from the stable steps read back: a particle
 * whose step would be `s` (BLOCK_SAFETY times its stable step, as a power of two, at least `floor`)
 * is kicked by every tick whose level is at least log2(s / floor). `counts[l]` is the estimate for
 * a tick of level l, for l up to `levels`. For the frame's budget, not for the physics.
 */
export function activeByLevel(stable: ArrayLike<number>, alive: (i: number) => boolean, floor: number, levels: number): number[] {
  const perLevel = new Array<number>(levels + 1).fill(0);
  if (!(floor > 0)) return perLevel;
  for (let i = 0; i < stable.length; i++) {
    if (!alive(i)) continue;
    const s = pow2Floor(BLOCK_SAFETY * stable[i]!);
    const l = s > floor ? Math.min(levels, Math.round(Math.log2(s / floor))) : 0;
    perLevel[l]!++;
  }
  for (let l = 1; l <= levels; l++) perLevel[l] = perLevel[l]! + perLevel[l - 1]!;
  return perLevel;
}

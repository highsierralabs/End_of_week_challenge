// The warp ladder and the frame clock: what `targetTime` hands the worker each frame.
import { describe, expect, it } from 'vitest';
import { SIM_TIME_S } from '../../src/contracts/units';
import { MAX_FRAME_S, STEP_WALL_S, WARP_MAX, WARP_MIN, clampWarp, createClock, nextWarp, simRate } from '../../src/state/time';

const FRAME = 1 / 60;

describe('warp', () => {
  it('clamps to the range and turns anything unusable into 1', () => {
    expect(clampWarp(1e-9)).toBe(WARP_MIN);
    expect(clampWarp(1e12)).toBe(WARP_MAX);
    expect(clampWarp(37)).toBe(37);
    for (const bad of [0, -5, NaN, Infinity, -Infinity]) expect(clampWarp(bad)).toBe(1);
  });

  it('steps 1, 2, 5 through each decade', () => {
    expect(nextWarp(1, 1)).toBe(2);
    expect(nextWarp(2, 1)).toBe(5);
    expect(nextWarp(5, 1)).toBe(10);
    expect(nextWarp(1, -1)).toBe(0.5);
    expect(nextWarp(1e-5, -1)).toBe(5e-6);
    expect(nextWarp(5e8, 1)).toBe(1e9);
  });

  it('moves a warp between two rungs to the nearest rung in that direction', () => {
    expect(nextWarp(3, 1)).toBe(5);
    expect(nextWarp(3, -1)).toBe(2);
    expect(nextWarp(276480, 1)).toBe(500000);
    expect(nextWarp(276480, -1)).toBe(200000);
  });

  it('stops at both ends', () => {
    expect(nextWarp(WARP_MAX, 1)).toBe(WARP_MAX);
    expect(nextWarp(WARP_MIN, -1)).toBe(WARP_MIN);
  });

  it('climbs the whole range in 45 strictly rising steps and comes back the same way', () => {
    const up: number[] = [WARP_MIN];
    while (up[up.length - 1]! < WARP_MAX && up.length < 100) up.push(nextWarp(up[up.length - 1]!, 1));
    // Fifteen decades of three rungs each.
    expect(up.length).toBe(46);
    for (let i = 1; i < up.length; i++) expect(up[i]!).toBeGreaterThan(up[i - 1]!);
    const down: number[] = [WARP_MAX];
    while (down[down.length - 1]! > WARP_MIN && down.length < 100) down.push(nextWarp(down[down.length - 1]!, -1));
    expect(down.reverse()).toEqual(up);
  });
});

describe('the frame clock', () => {
  it('advances by warp times frame time when the worker keeps up', () => {
    for (const warp of [1e-6, 1, 3600, 1e9]) {
      const clock = createClock();
      clock.reset(0);
      let reached: number | null = null;
      for (let i = 0; i < 120; i++) reached = clock.target(FRAME, reached, false, warp);
      // Two wall seconds at this warp, in sim time units.
      expect(reached! / ((2 * warp) / SIM_TIME_S)).toBeCloseTo(1, 9);
    }
  });

  it('starts from the time of the scene that was loaded', () => {
    const clock = createClock();
    clock.reset(1e9);
    const first = clock.target(FRAME, null, false, 1);
    expect(first - 1e9).toBeCloseTo(FRAME * simRate(1), 3);
  });

  it('stands still while paused', () => {
    const clock = createClock();
    clock.reset(50);
    let reached = clock.target(FRAME, 50, false, 1);
    for (let i = 0; i < 10; i++) expect(clock.target(FRAME, reached, true, 1)).toBe(reached);
    // And picks up from the same place.
    const resumed = clock.target(FRAME, reached, false, 1);
    expect(resumed - reached).toBeCloseTo(FRAME * simRate(1), 3);
    reached = resumed;
  });

  it('pausing stops where the world is, not where it was asked to go', () => {
    const clock = createClock();
    clock.reset(0);
    // The worker reaches nothing: the target runs ahead, then pause pulls it back.
    for (let i = 0; i < 10; i++) clock.target(FRAME, 0, false, 1e6);
    expect(clock.target(FRAME, 0, true, 1e6)).toBe(0);
  });

  it('steps once on request and then stands still', () => {
    const clock = createClock();
    clock.reset(0);
    expect(clock.target(FRAME, 0, true, 100)).toBe(0);
    clock.requestStep();
    const stepped = clock.target(FRAME, 0, true, 100);
    expect(stepped).toBeCloseTo(STEP_WALL_S * simRate(100), 3);
    // The same answer whether or not the snapshot of the step has come back yet.
    expect(clock.target(FRAME, 0, true, 100)).toBe(stepped);
    expect(clock.target(FRAME, stepped, true, 100)).toBe(stepped);
    expect(clock.target(FRAME, stepped, true, 100)).toBe(stepped);
  });

  it('two steps asked for before the first comes back are two steps', () => {
    const clock = createClock();
    clock.reset(0);
    clock.requestStep();
    const one = clock.target(FRAME, 0, true, 1);
    clock.requestStep();
    const two = clock.target(FRAME, 0, true, 1);
    expect(two).toBeCloseTo(2 * one, 6);
  });

  it('counts a long frame, as after a background tab, as a tenth of a second', () => {
    const clock = createClock();
    clock.reset(0);
    expect(clock.target(30, 0, false, 1)).toBeCloseTo(MAX_FRAME_S * simRate(1), 3);
  });

  it('clamps a long frame also when the newest snapshot is ahead of the clock', () => {
    // A background tab, an undo on return: the snapshot says 5e8, the scene just loaded says 100.
    const clock = createClock();
    clock.reset(100);
    expect(clock.target(30, 5e8, false, 1) - 100).toBeCloseTo(MAX_FRAME_S * simRate(1), 3);
  });

  it('ignores a frame time that is negative or not a number', () => {
    const clock = createClock();
    clock.reset(7);
    for (const bad of [-1, NaN, -Infinity]) expect(clock.target(bad, 7, false, 1)).toBe(7);
    expect(clock.target(Infinity, 7, false, 1)).toBe(7);
  });

  it('never leads a worker that cannot keep up by more than a tenth of a second of warp', () => {
    const clock = createClock();
    clock.reset(0);
    let target = 0;
    for (let i = 0; i < 600; i++) target = clock.target(FRAME, 1000, false, 1e9);
    expect(target).toBeLessThanOrEqual(1000 + MAX_FRAME_S * simRate(1e9));
    // Lowering the warp shrinks the lead at once: no debt is carried over.
    target = clock.target(FRAME, 1000, false, 1);
    expect(target).toBeLessThanOrEqual(1000 + MAX_FRAME_S * simRate(1));
  });

  it('keeps moving after the warp is lowered while an advance asked at the old warp is still on its way (T22 Rev 5)', () => {
    // Seen in the app: at a warp of 1e5 the clock asked for U; the visitor lowered the warp to
    // 1e-6 before the answer came back, which shrank the clock's target to the old time plus a
    // tenth of a second at the new warp; then the world arrived at U, far ahead of the target,
    // and every later request (target + 1.7e-8 s a frame) was behind the world: time stood still.
    const clock = createClock();
    clock.reset(0);
    const asked = clock.target(FRAME, 0, false, 1e5);
    clock.target(FRAME, 0, false, 1e-6);
    let world = asked;
    for (let i = 0; i < 600; i++) world = Math.max(world, clock.target(FRAME, world, false, 1e-6));
    // 600 frames of 1/60 s at 1e-6: 1e-5 simulated seconds.
    expect((world - asked) * SIM_TIME_S).toBeCloseTo(1e-5, 7);
  });

  it('is not thrown forward by a stale snapshot after an undo to an earlier time', () => {
    const clock = createClock();
    clock.reset(0);
    clock.target(FRAME, 5e8, false, 1);
    // Undo loads a scene at t = 100 while the newest snapshot still says 5e8.
    clock.reset(100);
    const running = clock.target(FRAME, 5e8, false, 1);
    expect(running - 100).toBeCloseTo(FRAME * simRate(1), 3);
    clock.reset(100);
    expect(clock.target(FRAME, 5e8, true, 1)).toBe(100);
    clock.requestStep();
    expect(clock.target(FRAME, 5e8, true, 1) - 100).toBeCloseTo(STEP_WALL_S * simRate(1), 3);
  });

  it('is not held back by a stale snapshot after a load at a later time', () => {
    const clock = createClock();
    clock.reset(0);
    clock.target(FRAME, 10, false, 1);
    clock.reset(5e8);
    const target = clock.target(FRAME, 10, false, 1);
    expect(target).toBeGreaterThan(5e8);
    expect(clock.target(FRAME, 10, true, 1)).toBe(5e8);
  });
});

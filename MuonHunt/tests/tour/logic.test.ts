// The pure step logic: what to change in the game, where the patch is, how the clock runs.
import { describe, expect, it } from 'vitest';
import type { Body, Peak } from '../../src/contracts';
import {
  centerOf, distance3, isLast, nextIndex, patchPoint, plan, prevIndex, stepClock, wantAt, type Snapshot,
} from '../../src/tour/logic';
import { NONE, STEPS, type TourStep } from '../../src/tour/steps';

const fresh: Snapshot = { telescope: false, days: 0, imageMode: 'sigma', beams: false, marker: false, open: false };
const kinds = (now: Snapshot, want: Partial<typeof NONE>): string[] =>
  plan(now, { ...NONE, ...want }).map((a) => (a.kind === 'expose' ? `expose ${a.days}` : a.kind));

describe('plan: from what the game shows to what a stop wants', () => {
  it('does nothing when the game already shows it', () => {
    expect(plan(fresh, NONE)).toEqual([]);
    const shown: Snapshot = { telescope: true, days: 7, imageMode: 'sigma', beams: true, marker: true, open: true };
    expect(plan(shown, { telescope: true, days: 7, imageMode: 'sigma', beams: true, marker: true, open: true })).toEqual([]);
  });

  it('places the telescope, then sets the picture, then counts', () => {
    expect(kinds(fresh, { telescope: true, days: 1, imageMode: 'counts' })).toEqual(['placeTelescope', 'imageMode', 'expose 1']);
  });

  it('sets the picture before a long count, so the count is watched in that picture', () => {
    const now: Snapshot = { ...fresh, telescope: true, days: 1, imageMode: 'counts' };
    expect(kinds(now, { telescope: true, days: 7, imageMode: 'sigma' })).toEqual(['imageMode', 'expose 6']);
  });

  it('adds only the days that are missing', () => {
    const now: Snapshot = { ...fresh, telescope: true, days: 3 };
    expect(kinds(now, { telescope: true, days: 7 })).toEqual(['expose 4']);
  });

  it('clears and counts again when fewer days are wanted, and only clears for none', () => {
    const now: Snapshot = { ...fresh, telescope: true, days: 7 };
    expect(kinds(now, { telescope: true, days: 1 })).toEqual(['resetCounts', 'expose 1']);
    expect(kinds(now, { telescope: true, days: 0 })).toEqual(['resetCounts']);
  });

  it('closes the stone and lifts the marker before it takes the telescope away', () => {
    const now: Snapshot = { telescope: true, days: 7, imageMode: 'sigma', beams: true, marker: true, open: true };
    expect(kinds(now, {})).toEqual(['close', 'cancelMarker', 'removeTelescope', 'beams']);
  });

  it('puts the marker down only with a telescope that has counted, and opens the stone last', () => {
    const now: Snapshot = { ...fresh, telescope: true, days: 7 };
    expect(kinds(now, { telescope: true, days: 7, marker: true, open: true })).toEqual(['startMarker', 'open']);
    expect(kinds(fresh, { marker: true })).toEqual([]);
  });

  it('counts days of a telescope that is not there as none', () => {
    // a removed telescope keeps no counts: a new one starts from nothing, whatever the old said
    const stale: Snapshot = { ...fresh, telescope: false, days: 7 };
    expect(kinds(stale, { telescope: true, days: 7 })).toEqual(['placeTelescope', 'expose 7']);
  });
});

describe('wantAt', () => {
  const step = STEPS.find((s) => s.id === 'day')!;
  it('is the stop itself until a beat comes, then the beat on top', () => {
    expect(wantAt(step, 0).days).toBe(0);
    expect(wantAt(step, step.beats![0]!.atS - 0.01).days).toBe(0);
    expect(wantAt(step, step.beats![0]!.atS).days).toBe(1);
    expect(wantAt(step, 100).days).toBe(1);
    expect(wantAt(step, 100).imageMode).toBe('counts');
  });
});

const peak = (over: Partial<Peak>): Peak => ({
  detectorId: 'A', origin: [0, 0.2, 0], direction: [0.2, 0.9, -0.15], sigma: 10, sign: 1, u: 0, v: 0, ...over,
});

describe('patchPoint: the line of sight, taken to the height of the drawings', () => {
  it('lands on the plane at that height, along the line', () => {
    const p = patchPoint([peak({})], 18)!;
    expect(p[1]).toBe(18);
    const t = (18 - 0.2) / 0.9;
    expect(p[0]).toBeCloseTo(0.2 * t, 9);
    expect(p[2]).toBeCloseTo(-0.15 * t, 9);
  });

  it('takes the strongest line that means emptier, not a stronger one that means denser', () => {
    const weak = peak({ sigma: 6, direction: [0, 1, 0] });
    const strong = peak({ sigma: 30, direction: [1, 1, 0] });
    const dense = peak({ sigma: 90, sign: -1, direction: [0, 1, 1] });
    expect(patchPoint([weak, dense, strong], 10)).toEqual([9.8, 10, 0]);
    expect(patchPoint([dense], 10)).toBeNull();
  });

  it('has no answer for a line that never gets to that height', () => {
    expect(patchPoint([], 18)).toBeNull();
    expect(patchPoint([peak({ direction: [1, 0, 0] })], 18)).toBeNull();
    expect(patchPoint([peak({ direction: [1, -1, 0] })], 18)).toBeNull();
    // a height below the telescope is behind it
    expect(patchPoint([peak({ origin: [0, 20, 0] })], 18)).toBeNull();
  });
});

describe('centerOf and distance3', () => {
  it('reads the middle of a box or an ellipsoid and nothing else', () => {
    const room = { id: 'r', material: 'air', shape: { kind: 'box', center: [4, 18, -3], size: [3, 2.5, 3] } } as Body;
    expect(centerOf(room)).toEqual([4, 18, -3]);
    expect(centerOf(undefined)).toBeNull();
    expect(centerOf({ id: 'x', material: 'air', shape: { kind: 'box', center: [0, NaN, 0], size: [1, 1, 1] } } as Body)).toBeNull();
    expect(distance3([0, 0, 0], [3, 4, 0])).toBe(5);
  });
});

describe('navigation and the clock', () => {
  it('stays inside the list', () => {
    expect(nextIndex(3, 11)).toBe(4);
    expect(nextIndex(10, 11)).toBe(10);
    expect(prevIndex(0)).toBe(0);
    expect(prevIndex(5)).toBe(4);
    expect(isLast(10, 11)).toBe(true);
    expect(isLast(9, 11)).toBe(false);
  });

  const stop = STEPS[1] as TourStep;
  const run = (elapsed: number, over: Partial<{ paused: boolean; settled: boolean }>, dt = 0.1, i = 1) =>
    stepClock({ elapsedS: elapsed, paused: false, settled: true, ...over }, dt, stop, i, STEPS.length);

  it('moves on when the hold is up and the game has caught up', () => {
    expect(run(stop.holdS - 0.2, {}).advance).toBe(false);
    expect(run(stop.holdS - 0.05, {}).advance).toBe(true);
    expect(run(stop.holdS + 3, { settled: false }).advance).toBe(false);
  });

  it('does not run while paused', () => {
    const r = run(2, { paused: true }, 5);
    expect(r.timeline.elapsedS).toBe(2);
    expect(r.advance).toBe(false);
  });

  it('never ends the last stop by itself, and reports its progress', () => {
    const last = stepClock({ elapsedS: 500, paused: false, settled: true }, 1, STEPS.at(-1)!, STEPS.length - 1, STEPS.length);
    expect(last.advance).toBe(false);
    expect(run(stop.holdS / 2, {}, 0).progress).toBeCloseTo(0.5, 5);
  });
});

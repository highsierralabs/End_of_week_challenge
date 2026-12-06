// The two live experiments of the Validation page, through the local engine (plan T08): a hidden
// ball is found where it is, nothing hidden gives no 3D spot, and the summaries say what they should.
import { describe, expect, it } from 'vitest';
import { createLocalEngine } from '../../src/engine/local';
import {
  VOID_RADIUS_M, runOnce, summarizeNull, summarizeRecovery, type RunResult,
} from '../../src/pages/scenarios';

const result = (patch: Partial<RunResult>): RunResult => ({
  seed: 1, viewpoints: 3, hidden: true, blips: 0, maxSigma: 3.5, spot: false, spotM: null, crossingM: null,
  streakLengthM: null, streakOffsetM: null, ...patch,
});

describe('summaries', () => {
  it('summarize recovery: counts spots, those inside the ball, medians and the worst miss', () => {
    const s = summarizeRecovery([
      result({ seed: 1, spotM: 1, crossingM: 0.5, streakLengthM: 30, streakOffsetM: 1 }),
      result({ seed: 2, spotM: 3, crossingM: 0.9, streakLengthM: 50, streakOffsetM: 2 }),
      result({ seed: 3, spotM: 9, streakLengthM: 40, streakOffsetM: 3 }),
      result({ seed: 4, spotM: null }),
    ]);
    expect(s.streakLengthMedianM).toBe(40);
    expect(s.streakOffsetMedianM).toBe(2);
    expect(s.runs).toBe(4);
    expect(s.withSpot).toBe(3);
    expect(s.inside).toBe(2);
    expect(s.medianM).toBe(3);
    expect(s.worstM).toBe(9);
    expect(s.withCrossing).toBe(2);
    expect(s.crossingMedianM).toBeCloseTo(0.7, 12);
    expect(s.spotsM).toEqual([1, 3, 9]);
    expect(VOID_RADIUS_M).toBe(5);
  });

  it('summarize nothing-hidden runs with intervals that cover the observed rate', () => {
    const runs = [
      ...Array.from({ length: 6 }, (_, i) => result({ seed: i, hidden: false, blips: 1, maxSigma: 4.2 })),
      ...Array.from({ length: 24 }, (_, i) => result({ seed: 10 + i, hidden: false, blips: 0, maxSigma: 3.4 })),
    ];
    const s = summarizeNull(runs);
    expect(s.runs).toBe(30);
    expect(s.withBlip).toBe(6);
    expect(s.withSpot).toBe(0);
    expect(s.worstSigma).toBe(4.2);
    expect(s.blipRate.low).toBeLessThan(0.2);
    expect(s.blipRate.high).toBeGreaterThan(0.2);
    expect(s.spotRate.low).toBe(0);
    expect(s.spotRate.high).toBeGreaterThan(0);
    expect(s.spotRate.high).toBeLessThan(0.15);
  });
});

describe('runs through the engine', () => {
  it('finds a hidden ball: one viewpoint offers no spot, only a streak on the line of sight; two or three land a spot inside it', async () => {
    const engine = createLocalEngine();
    const one = await runOnce(engine, { seed: 1, viewpoints: 1, hidden: true });
    const two = await runOnce(engine, { seed: 1, viewpoints: 2, hidden: true });
    const three = await runOnce(engine, { seed: 1, viewpoints: 3, hidden: true });
    engine.dispose();
    console.log(`seed 1: one viewpoint spot ${one.spot}, streak ${one.streakLengthM?.toFixed(0)} m long with its strongest voxel ${one.streakOffsetM?.toFixed(1)} m off the line of sight; two viewpoints spot ${two.spotM?.toFixed(1)} m (sight lines ${two.crossingM?.toFixed(1)} m); three ${three.spotM?.toFixed(1)} m`);
    // one telescope gives a direction, never a place
    expect(one.spot).toBe(false);
    expect(one.spotM).toBeNull();
    expect(one.crossingM).toBeNull();
    expect(one.streakLengthM).not.toBeNull();
    expect(one.streakLengthM!).toBeGreaterThan(4 * VOID_RADIUS_M); // a streak much longer than the ball is wide
    expect(one.streakOffsetM!).toBeLessThan(VOID_RADIUS_M); // and it lies on the line of sight to the ball
    expect(two.spotM).not.toBeNull();
    expect(three.spotM).not.toBeNull();
    expect(two.spotM!).toBeLessThan(VOID_RADIUS_M);
    expect(three.spotM!).toBeLessThan(VOID_RADIUS_M);
    expect(two.crossingM!).toBeLessThan(VOID_RADIUS_M);
    expect(two.blips).toBeGreaterThan(0);
  });

  it('puts no 3D spot in a pyramid with nothing hidden', async () => {
    const engine = createLocalEngine();
    const runs: RunResult[] = [];
    for (const seed of [1, 2, 3]) runs.push(await runOnce(engine, { seed, viewpoints: 3, hidden: false }));
    engine.dispose();
    for (const r of runs) {
      expect(r.spot).toBe(false);
      expect(r.spotM).toBeNull();
      expect(r.maxSigma).toBeLessThan(5);
    }
  });

  it('is the same twice with the same seed, and different with another', async () => {
    const engine = createLocalEngine();
    const a = await runOnce(engine, { seed: 7, viewpoints: 2, hidden: false, days: 20 });
    const b = await runOnce(engine, { seed: 7, viewpoints: 2, hidden: false, days: 20 });
    const c = await runOnce(engine, { seed: 8, viewpoints: 2, hidden: false, days: 20 });
    engine.dispose();
    expect(b).toEqual(a);
    expect(c.maxSigma).not.toBe(a.maxSigma);
  });
});

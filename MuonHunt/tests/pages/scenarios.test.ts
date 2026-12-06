// The two live experiments of the Validation page, through the local engine (plan T08): a hidden
// ball is found where it is, nothing hidden gives no 3D spot, and the summaries say what they should.
import { describe, expect, it } from 'vitest';
import { createLocalEngine } from '../../src/engine/local';
import {
  VOID_RADIUS_M, runOnce, summarizeNull, summarizeRecovery, type RunResult,
} from '../../src/pages/scenarios';

const result = (patch: Partial<RunResult>): RunResult => ({
  seed: 1, viewpoints: 3, hidden: true, blips: 0, maxSigma: 3.5, spot: false, voidSpot: false, denseSpot: false, spotM: null,
  crossingM: null, crossingRmsM: null, extentM: null, offsetM: null, brightVoxels: 0, ...patch,
});

describe('summaries', () => {
  it('summarize recovery over the runs with a void spot only, and count the others as what they are', () => {
    const s = summarizeRecovery([
      result({ seed: 1, spot: true, voidSpot: true, spotM: 1, crossingM: 0.5, crossingRmsM: 0.2 }),
      result({ seed: 2, spot: true, voidSpot: true, spotM: 3, crossingM: 0.9, crossingRmsM: 0.4 }),
      result({ seed: 3, spot: true, voidSpot: true, spotM: 9 }),
      result({ seed: 4, spot: true, denseSpot: true }),
      result({ seed: 5, extentM: 40, offsetM: 2, brightVoxels: 12 }),
      result({ seed: 6 }),
    ]);
    expect(s.runs).toBe(6);
    expect(s.withSpot).toBe(3); // void spots: the medians are over these
    expect(s.denseSpots).toBe(1);
    expect(s.noSpot).toBe(2);
    expect(s.streakRuns).toBe(1); // no spot, with bright voxels
    expect(s.emptyRuns).toBe(1); // no spot and no bright voxel: an empty reconstruction, not a streak
    expect(s.inside).toBe(2);
    expect(s.medianM).toBe(3);
    expect(s.worstM).toBe(9);
    expect(s.withCrossing).toBe(2);
    expect(s.crossingMedianM).toBeCloseTo(0.7, 12);
    expect(s.crossingRmsMedianM).toBeCloseTo(0.3, 12);
    expect(s.spotsM).toEqual([1, 3, 9]);
    expect(s.extentMedianM).toBe(40);
    expect(s.offsetMedianM).toBe(2);
    expect(VOID_RADIUS_M).toBe(5);
  });

  it('give a lower bound for ten recoveries out of ten, nominal and about 72 %', () => {
    const s = summarizeRecovery(Array.from({ length: 10 }, (_, i) => result({ seed: i, spot: true, voidSpot: true, spotM: 2 })));
    expect(s.inside).toBe(10);
    expect(s.insideLowerBound).toBeGreaterThan(0.71);
    expect(s.insideLowerBound).toBeLessThan(0.73);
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
    // with no spot in 30 runs the exact one-sided bound is 1 - 0.05^(1/30), about 9.5 %
    expect(s.spotZeroBound).toBeCloseTo(1 - 0.05 ** (1 / 30), 12);
    expect(summarizeNull([result({ hidden: false, spot: true })]).spotZeroBound).toBeNull();
  });
});

describe('runs through the engine', () => {
  it('finds a hidden ball: one viewpoint offers no spot, only a streak on the line of sight; two or three land a spot inside it', async () => {
    const engine = createLocalEngine();
    const one = await runOnce(engine, { seed: 1, viewpoints: 1, hidden: true });
    const two = await runOnce(engine, { seed: 1, viewpoints: 2, hidden: true });
    const three = await runOnce(engine, { seed: 1, viewpoints: 3, hidden: true });
    engine.dispose();
    console.log(`seed 1: one viewpoint spot ${one.spot}, bright voxels project over ${one.extentM?.toFixed(0)} m of the line of sight with the strongest voxel ${one.offsetM?.toFixed(1)} m off it; two viewpoints spot ${two.spotM?.toFixed(1)} m (sight lines ${two.crossingM?.toFixed(1)} m); three ${three.spotM?.toFixed(1)} m`);
    // one telescope gives a direction, never a place
    expect(one.spot).toBe(false);
    expect(one.spotM).toBeNull();
    expect(one.crossingM).toBeNull();
    expect(one.extentM).not.toBeNull();
    expect(one.brightVoxels).toBeGreaterThan(0);
    expect(one.extentM!).toBeGreaterThan(4 * VOID_RADIUS_M); // projected over much more than the ball is wide
    expect(one.offsetM!).toBeLessThan(VOID_RADIUS_M); // and the strongest voxel lies on the line of sight to the ball
    expect(one.voidSpot).toBe(false);
    expect(one.denseSpot).toBe(false);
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

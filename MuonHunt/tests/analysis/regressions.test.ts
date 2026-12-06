// Cases found by an independent review of src/analysis.
import { describe, expect, it } from 'vitest';
import { HORIZON_COS, createFluxTable } from '../../src/physics';
import {
  detectorGeometry, expectation, findPeaks, hypothesisBody, hypothesisTest, poissonLogRatio, signedDeviance, triangulate,
} from '../../src/analysis';
import { blockSite, telescope } from './fixtures';

describe('the likelihood of a candidate', () => {
  it('has the zero cases the mathematics gives', () => {
    expect(poissonLogRatio(1, 1, 0)).toBe(-Infinity);
    expect(poissonLogRatio(0, 0, 1)).toBe(-1);
    expect(poissonLogRatio(0, 3, 1)).toBe(2);
    expect(poissonLogRatio(4, 0, 2)).toBe(Infinity);
    expect(poissonLogRatio(0, 0, 0)).toBe(0);
    expect(poissonLogRatio(7, 2, 2)).toBe(0);
    expect(poissonLogRatio(10, 5, 8)).toBeCloseTo(10 * Math.log(8 / 5) - 3, 12);
  });

  it('gives the candidate every day counted, with its own response to that day pressure', () => {
    const table = createFluxTable(0);
    const geom = detectorGeometry(telescope('floor', [0, 0.3, 0], { size: 'standard' }));
    const known = blockSite.known;
    const ball = { center: [2, 5, -1] as [number, number, number], radiusM: 1.5, sign: 'void' as const };
    const reference = expectation(geom, known, table);
    const candidate = expectation(geom, [...known, hypothesisBody(ball)], table);
    // three days with large swings of pressure, as altitude shifts in meters
    const shifts = [-300, 20, 450];
    const mu0 = reference.rate.map((r, i) => shifts.reduce((s, d) => s + r * Math.exp(reference.sensitivity[i]! * d), 0));
    const mu1 = candidate.rate.map((r, i) => shifts.reduce((s, d) => s + r * Math.exp(candidate.sensitivity[i]! * d), 0));
    // the counts are what the candidate gives
    const counts = mu1;
    let exact = 0;
    let sloppy = 0;
    for (let i = 0; i < counts.length; i++) {
      if (!(reference.rate[i]! > 0)) continue;
      exact += poissonLogRatio(counts[i]!, mu0[i]!, mu1[i]!);
      // what the test used to do: the ratio of rates at the mean pressure on the corrected expectation
      sloppy += poissonLogRatio(counts[i]!, mu0[i]!, mu0[i]! * (candidate.rate[i]! / reference.rate[i]!));
    }
    const result = hypothesisTest([{ geom, reference, counts, expected: mu0, shifts }], known, ball, table);
    expect(Math.abs(result.logLikelihoodRatio / exact - 1)).toBeLessThan(1e-9);
    expect(result.sigma).toBeCloseTo(Math.sqrt(2 * exact), 6);
    // the old way was off by a relative amount that is far above rounding
    expect(Math.abs(sloppy / exact - 1)).toBeGreaterThan(1e-6);

    // without the weather the expectation is the rate times the days, and the same function applies
    const plain = reference.rate.map((r) => r * 3);
    const plainCounts = candidate.rate.map((r) => r * 3);
    const flat = hypothesisTest([{ geom, reference, counts: plainCounts, expected: plain, days: 3 }], known, ball, table);
    let flatExact = 0;
    for (let i = 0; i < plain.length; i++) if (reference.rate[i]! > 0) flatExact += poissonLogRatio(plainCounts[i]!, plain[i]!, plainCounts[i]!);
    expect(Math.abs(flat.logLikelihoodRatio / flatExact - 1)).toBeLessThan(1e-9);
  });

  it('is zero for a ball that no line goes through', () => {
    const table = createFluxTable(0);
    const geom = detectorGeometry(telescope('floor', [0, 0.3, 0], { size: 'standard' }));
    const reference = expectation(geom, blockSite.known, table);
    const counts = reference.rate.map((r) => r * 2);
    const far = { center: [0, -30, 0] as [number, number, number], radiusM: 1, sign: 'dense' as const };
    expect(hypothesisTest([{ geom, reference, counts, expected: counts, days: 2 }], blockSite.known, far, table))
      .toEqual({ logLikelihoodRatio: 0, sigma: 0 });
  });
});

describe('the significance of far-off counts', () => {
  it('keeps its sign and size when the mean is huge or tiny', () => {
    const z = signedDeviance(1, 1e17);
    expect(z).toBeLessThan(-4e8);
    expect(z).toBeGreaterThan(-5e8);
    expect(signedDeviance(1e17, 1)).toBeGreaterThan(1e8);
    expect(signedDeviance(0, 1e17)).toBeCloseTo(-Math.sqrt(2e17), -3);
    expect(Object.is(signedDeviance(5, 5), 0)).toBe(true);
    expect(Object.is(signedDeviance(0, 0.0), 0) || Number.isNaN(signedDeviance(0, 0))).toBe(true);
    // and agrees with the other branch where they meet
    expect(signedDeviance(150, 100)).toBeCloseTo(Math.sqrt(2 * (150 * Math.log(1.5) - 50)), 12);
    expect(signedDeviance(149.999999, 100)).toBeCloseTo(signedDeviance(150, 100), 4);
  });
});

describe('peaks and crossings at the edges', () => {
  it('finds no peak in a map of zeros, and none with a centre that is not a number', () => {
    const geom = detectorGeometry(telescope('t', [0, 0, 0]));
    expect(findPeaks(geom, new Float32Array(geom.bins * geom.bins), 0)).toEqual([]);
    const some = new Float32Array(geom.bins * geom.bins);
    some[100] = 2;
    const peaks = findPeaks(geom, some, 0);
    expect(peaks).toHaveLength(1);
    expect(Number.isFinite(peaks[0]!.u) && Number.isFinite(peaks[0]!.v)).toBe(true);
    expect(peaks[0]!.sigma).toBe(2);
  });

  it('crosses lines that meet exactly at a detector', () => {
    const a = { origin: [0, 0, 0] as [number, number, number], direction: [0, 1, 0] as [number, number, number] };
    const b = { origin: [5, 0, 0] as [number, number, number], direction: [-1, 0, 0] as [number, number, number] };
    const crossing = triangulate([a, b])!;
    expect(crossing).not.toBeNull();
    expect(crossing.point[0]).toBeCloseTo(0, 9);
    expect(crossing.point[1]).toBeCloseTo(0, 9);
    expect(crossing.rmsM).toBeCloseTo(0, 9);
    // still null when the crossing is clearly behind
    expect(triangulate([a, { origin: [5, 0, 0], direction: [1, 0, 0] }])).toBeNull();
  });
});

describe('what a bin can see', () => {
  it('has a thickness for a bin whose centre is below the horizon but whose samples are not', () => {
    const geom = detectorGeometry(telescope('side', [0, 1, 0], { azimuthDeg: 0, tiltDeg: 88 }));
    const table = createFluxTable(0);
    const out = expectation(geom, [], table);
    let straddling = 0;
    for (let i = 0; i < geom.bins * geom.bins; i++) {
      if (geom.cosCentre[i]! <= HORIZON_COS && geom.visibleAcceptance[i]! > 0) {
        straddling++;
        expect(out.rate[i]!).toBeGreaterThan(0);
        expect(Number.isFinite(out.opacity[i]!)).toBe(true);
        expect(geom.cosVisible[i]!).toBeGreaterThan(HORIZON_COS);
      }
      if (geom.visibleAcceptance[i]! === 0) expect(out.rate[i]).toBe(0);
    }
    expect(straddling).toBeGreaterThan(0);
  });
});

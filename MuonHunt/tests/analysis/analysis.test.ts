import { describe, expect, it } from 'vitest';
import { DAY_S, DETECTORS, type Body } from '../../src/contracts';
import {
  detectorGeometry, distanceToSightLine, expectation, findPeaks, hypothesisBody, hypothesisTest, reconstruct,
  signedDeviance, significanceMap, triangulate, voxelCentre, voxelGrid,
} from '../../src/analysis';
import { createFluxTable, createRng, poisson } from '../../src/physics';
import { hidden, pyramidSite, telescope, VOID_AT, VOID_RADIUS, west } from './fixtures';

const table = createFluxTable(pyramidSite.altitudeM);

describe('what a telescope should count', () => {
  it('has the acceptance of two parallel squares', () => {
    const { sizeM, gapM, bins } = DETECTORS.large;
    const geom = detectorGeometry(west);
    expect(geom.bins).toBe(bins);
    expect(geom.uMax).toBeCloseTo(1.25, 12);
    const at = (ix: number, iy: number): number => {
      const u = -geom.uMax + (ix + 0.5) * geom.du;
      const v = -geom.uMax + (iy + 0.5) * geom.du;
      return ((sizeM - gapM * Math.abs(u)) * (sizeM - gapM * Math.abs(v)) * geom.du ** 2) / (1 + u * u + v * v) ** 2;
    };
    for (const [ix, iy] of [[20, 20], [3, 31], [39, 19]] as const) {
      expect(geom.acceptance[iy * bins + ix]! / at(ix, iy)).toBeCloseTo(1, 1);
    }
    // the whole acceptance against a fine independent sum
    const n = 600;
    const step = (2 * geom.uMax) / n;
    let total = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const u = -geom.uMax + (i + 0.5) * step;
        const v = -geom.uMax + (j + 0.5) * step;
        total += ((sizeM - gapM * Math.abs(u)) * (sizeM - gapM * Math.abs(v)) * step * step) / (1 + u * u + v * v) ** 2;
      }
    }
    const sum = geom.acceptance.reduce((s, g) => s + g, 0);
    expect(Math.abs(sum / total - 1)).toBeLessThan(0.002);
  });

  it('counts flux times acceptance times a day in the open', () => {
    const geom = detectorGeometry(west);
    const open = expectation(geom, [], table);
    const bin = 20 * 40 + 20;
    const flux = table.flux(geom.cosCentre[bin]!, 0);
    expect(open.rate[bin]! / (flux * geom.acceptance[bin]! * DAY_S)).toBeCloseTo(1, 2);
    expect(open.opacity[bin]).toBe(0);
  });

  it('lays the radiograph out as the contract says: north at the top, west on the right', () => {
    const geom = detectorGeometry(telescope('t', [0, 0, 0]));
    const slab = (x: number, z: number): Body => ({ id: 'b', material: 'rock', shape: { kind: 'box', center: [x, 30, z], size: [12, 4, 12] } });
    const middle = (body: Body): [number, number] => {
      const { opacity } = expectation(geom, [body], table);
      let sx = 0;
      let sy = 0;
      let sw = 0;
      for (let i = 0; i < opacity.length; i++) {
        sx += opacity[i]! * (i % geom.bins);
        sy += opacity[i]! * Math.floor(i / geom.bins);
        sw += opacity[i]!;
      }
      return [sx / sw, sy / sw];
    };
    const centre = (geom.bins - 1) / 2;
    const north = middle(slab(0, -18)); // north is -z
    expect(north[1]).toBeGreaterThan(centre + 5);
    expect(north[0]).toBeCloseTo(centre, 0);
    const west_ = middle(slab(-18, 0));
    expect(west_[0]).toBeGreaterThan(centre + 5);
    expect(west_[1]).toBeCloseTo(centre, 0);
  });

  it('gives nothing below the horizon', () => {
    const geom = detectorGeometry(telescope('side', [0, 1, 0], { azimuthDeg: 0, tiltDeg: 90 }));
    const out = expectation(geom, [], table);
    expect(out.rate[0]).toBe(0); // the bottom row looks into the ground
    expect(out.opacity[0]).toBeNaN();
    expect(out.rate[geom.bins * geom.bins - 1]).toBeGreaterThan(0);
  });
});

describe('significance', () => {
  it('is (N - mu) / sqrt(mu) for large counts and careful for small ones', () => {
    expect(signedDeviance(10_300, 10_000)).toBeCloseTo(3, 1);
    expect(signedDeviance(9_700, 10_000)).toBeCloseTo(-3, 1);
    expect(signedDeviance(0, 2)).toBeCloseTo(-2, 9);
    // one muon where 0.01 were expected is not a ten sigma event
    expect(signedDeviance(1, 0.01)).toBeLessThan(3);
    expect(significanceMap([110], [100], 1)[0]).toBeCloseTo(signedDeviance(110, 100), 5);
  });

  it('has unit spread on noise, smoothed or not, and is zero where nothing is expected', () => {
    const bins = 40;
    const expected = new Float64Array(bins * bins).fill(200);
    expected[0] = 0;
    const rng = createRng(5);
    for (const smoothing of [0, 1]) {
      let sum = 0;
      let n = 0;
      for (let trial = 0; trial < 20; trial++) {
        const counts = expected.map((mu) => poisson(mu, rng));
        const map = significanceMap(counts, expected, bins, smoothing);
        expect(map[0]).toBe(0);
        for (let i = 1; i < map.length; i++) {
          sum += map[i]! ** 2;
          n++;
        }
      }
      expect(Math.sqrt(sum / n)).toBeCloseTo(1, 1);
    }
  });
});

describe('peaks and sight lines', () => {
  it('finds the strongest regions of each sign, at most three', () => {
    const geom = detectorGeometry(west);
    const sigma = new Float32Array(geom.bins * geom.bins);
    const blob = (ix: number, iy: number, value: number): void => {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sigma[(iy + dy) * geom.bins + ix + dx] = value;
    };
    blob(10, 30, 7);
    blob(30, 5, -9);
    blob(20, 20, 5);
    blob(5, 5, 4.2);
    sigma[39 * 40 + 39] = 3.9;
    const peaks = findPeaks(geom, sigma);
    expect(peaks.map((p) => [p.sign, p.sigma])).toEqual([[-1, 9], [1, 7], [1, 5]]);
    expect(peaks[1]!.u).toBeCloseTo(-1.25 + 10.5 * geom.du, 9);
    expect(peaks[1]!.v).toBeCloseTo(-1.25 + 30.5 * geom.du, 9);
    expect(peaks[1]!.detectorId).toBe('west');
    expect(Math.hypot(...peaks[1]!.direction)).toBeCloseTo(1, 9);
  });

  it('crosses lines of sight', () => {
    const line = (origin: [number, number, number], to: [number, number, number]) => {
      const d = [to[0] - origin[0], to[1] - origin[1], to[2] - origin[2]] as const;
      const n = Math.hypot(...d);
      return { origin, direction: [d[0] / n, d[1] / n, d[2] / n] as [number, number, number] };
    };
    const crossing = triangulate([line([0, 0, 0], [3, 40, 5]), line([20, 0, -4], [3, 40, 5]), line([-9, 2, 30], [3, 40, 5])])!;
    expect(crossing.point[0]).toBeCloseTo(3, 6);
    expect(crossing.point[1]).toBeCloseTo(40, 6);
    expect(crossing.point[2]).toBeCloseTo(5, 6);
    expect(crossing.rmsM).toBeCloseTo(0, 6);
    expect(triangulate([line([0, 0, 0], [0, 10, 0])])).toBeNull();
    expect(triangulate([line([0, 0, 0], [0, 10, 0]), line([5, 0, 0], [5, 10, 0])])).toBeNull(); // parallel
    expect(triangulate([line([0, 0, 0], [-10, 10, 0]), line([5, 0, 0], [15, 10, 0])])).toBeNull(); // behind
    expect(distanceToSightLine([3, 5, 0], line([0, 0, 0], [0, 10, 0]))).toBeCloseTo(3, 9);
    expect(distanceToSightLine([0, -4, 3], line([0, 0, 0], [0, 10, 0]))).toBeCloseTo(5, 9);
  });
});

describe('the hypothesis test and the picture, on exact expected counts', () => {
  const geom = detectorGeometry(west);
  const reference = expectation(geom, pyramidSite.known, table);
  const truth = expectation(geom, [...pyramidSite.known, hidden()], table);
  const days = 30;
  const expected = reference.rate.map((r) => r * days);

  it('prefers the true body by exactly the likelihood ratio, and a wrong place less', () => {
    const counts = truth.rate.map((r) => r * days);
    const data = [{ geom, reference, counts, expected }];
    const h = { center: VOID_AT, radiusM: VOID_RADIUS, sign: 'void' as const };
    const right = hypothesisTest(data, pyramidSite.known, h, table);
    let llr = 0;
    for (let i = 0; i < counts.length; i++) {
      if (expected[i]! > 0) llr += counts[i]! * Math.log(counts[i]! / expected[i]!) - (counts[i]! - expected[i]!);
    }
    expect(right.logLikelihoodRatio / llr).toBeCloseTo(1, 9);
    expect(right.sigma).toBeCloseTo(Math.sqrt(2 * llr), 6);
    const aside = hypothesisTest(data, pyramidSite.known, { ...h, center: [-6, 62, 4] }, table);
    expect(aside.sigma).toBeLessThan(right.sigma);
    const wrongSign = hypothesisTest(data, pyramidSite.known, { ...h, sign: 'dense' }, table);
    expect(wrongSign.sigma).toBeLessThan(0);
    expect(hypothesisBody(h).material).toBe('air');
    expect(hypothesisBody({ ...h, sign: 'dense' }).material).toBe('ore');
  });

  it('is empty when the counts are as expected', () => {
    const result = reconstruct([{ geom, reference, counts: expected, expected }], pyramidSite.known, pyramidSite.analysis, table);
    expect(Math.max(...result.delta.map(Math.abs))).toBeLessThan(1e-6);
    expect(result.voidPeak).toBeNull();
    expect(result.densePeak).toBeNull();
  });

  it('has the layout of the contract', () => {
    const result = reconstruct([], pyramidSite.known, pyramidSite.analysis, table);
    expect(result.dims).toEqual([30, 30, 30]);
    expect(result.min).toEqual([-45, 10, -45]);
    expect(result.delta).toHaveLength(27_000);
    expect(result.voidPeak).toBeNull();
    const grid = voxelGrid(pyramidSite.analysis);
    expect(voxelCentre(grid, 1 + 30 * (2 + 30 * 3))).toEqual([-40.5, 17.5, -34.5]);
  });

  it('finds a dense lump behind a wall too thin to be felt on its own', () => {
    const wall: Body = { id: 'wall', material: 'concrete', shape: { kind: 'box', center: [0, 6, 0], size: [24, 1.5, 24] } };
    const lead: Body = { id: 'cask', material: 'lead', shape: { kind: 'box', center: [2, 9, -1], size: [2, 2, 2] } };
    const bay: Body = { id: 'bay', material: 'air', shape: { kind: 'box', center: [0, 9, 0], size: [8, 4, 8] } };
    const site = [wall, bay];
    const flat = createFluxTable(0);
    const data = [telescope('a', [-3, 0, 0]), telescope('b', [6, 0, 3])].map((placement) => {
      const g = detectorGeometry(placement);
      const ref = expectation(g, site, flat);
      const real = expectation(g, [...site, lead], flat);
      return { geom: g, reference: ref, counts: real.rate.map((r) => r * 2), expected: ref.rate.map((r) => r * 2) };
    });
    const result = reconstruct(data, site, { min: [-8, 4, -8], max: [8, 12, 8], voxelM: 1 }, flat);
    expect(result.densePeak).not.toBeNull();
    const c = result.densePeak!.center;
    expect(Math.hypot(c[0] - 2, c[2] + 1)).toBeLessThan(2);
    expect(result.densePeak!.value).toBeLessThan(0);
  });
});

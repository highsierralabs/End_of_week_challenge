// End to end through the engine: nothing hidden gives nothing; something hidden is found where it
// is (plan T02, "Done when").
import { describe, expect, it } from 'vitest';
import { SIGNAL_SIGMA, type Body, type Engine, type Placement, type ReconResult, type Vec3 } from '../../src/contracts';
import { distanceToSightLine, triangulate, voxelCentre } from '../../src/analysis';
import { createLocalEngine } from '../../src/engine/local';
import { distance, normalize, sub } from '../../src/geometry';
import { coneSite, east, fromEast, fromSouth, hidden, north, pipe, pyramidSite, telescope, VOID_AT, VOID_RADIUS, west, yardSite } from '../analysis/fixtures';

async function run(secrets: Body[], placements: Placement[], days: number, seed: number): Promise<Engine> {
  const engine = createLocalEngine();
  await engine.configure({ site: pyramidSite, secrets, seed, weather: true, barometer: true });
  await engine.setPlacements(placements);
  await engine.expose(days);
  return engine;
}

describe('nothing hidden', () => {
  it('shows nothing beyond 5 sigma in 60 days with 2 detectors, and rarely a chance peak', async () => {
    const seeds = 20;
    let withPeak = 0;
    let worst = 0;
    for (let seed = 1; seed <= seeds; seed++) {
      const engine = await run([], [west, east], 60, seed);
      const state = await engine.reset().then(() => engine.expose(60));
      for (const image of state.images) for (const s of image.sigma) worst = Math.max(worst, Math.abs(s));
      if (state.peaks.length) withPeak++;
      engine.dispose();
    }
    console.log(`no secret: largest smoothed |sigma| over ${seeds} seeds ${worst.toFixed(2)}; seeds with a chance peak >= ${SIGNAL_SIGMA}: ${withPeak}`);
    expect(worst).toBeLessThan(5);
    // chance alone crosses the threshold in about one run in ten (3200 bins looked at)
    expect(withPeak).toBeLessThanOrEqual(5);
  });

  it('puts no spot in the 3D picture', async () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const engine = await run([], [west, east, north], 60, seed);
      const recon = await engine.reconstruct();
      expect(recon.voidPeak).toBeNull();
      expect(recon.densePeak).toBeNull();
      engine.dispose();
    }
  });
});

describe('a hidden ball of air', () => {
  for (const seed of [11, 12, 13]) {
    it(`is found by sight lines, the test and the picture (seed ${seed})`, async () => {
      const engine = await run([hidden()], [west, east], 60, seed);
      const state = await engine.expose(0);
      const best = ['west', 'east'].map((id) => state.peaks.find((p) => p.detectorId === id && p.sign === 1)!);
      for (const peak of best) {
        expect(peak.sigma).toBeGreaterThan(10);
        expect(distanceToSightLine(VOID_AT, peak)).toBeLessThan(1.5 * VOID_RADIUS);
      }
      const crossing = triangulate(best)!;
      expect(crossing.rmsM).toBeLessThan(2);
      expect(distance(crossing.point, VOID_AT)).toBeLessThan(VOID_RADIUS);

      const at = (center: Vec3) => engine.hypothesis({ center, radiusM: VOID_RADIUS, sign: 'void' });
      const truth = await at(VOID_AT);
      expect(truth.sigma).toBeGreaterThan(20);
      for (const [dx, dy, dz] of [[7, 0, 0], [-7, 0, 0], [0, 12, 0], [0, -12, 0], [0, 0, 7], [0, 0, -7]] as const) {
        const aside = await at([VOID_AT[0] + dx, VOID_AT[1] + dy, VOID_AT[2] + dz]);
        expect(aside.sigma).toBeLessThan(truth.sigma);
      }

      const recon = await engine.reconstruct();
      expect(recon.voidPeak).not.toBeNull();
      expect(recon.voidPeak!.value).toBeGreaterThan(0.1);
      const miss = distance(recon.voidPeak!.center, VOID_AT);
      const voxel = distance(strongestVoxel(recon), VOID_AT);
      console.log(`two viewpoints, seed ${seed}: sight lines cross ${distance(crossing.point, VOID_AT).toFixed(1)} m from the center; voidPeak ${miss.toFixed(1)} m; strongest voxel ${voxel.toFixed(1)} m (radius ${VOID_RADIUS} m)`);
      expect(miss).toBeLessThan(VOID_RADIUS);
      expect(voxel).toBeLessThan(1.5 * VOID_RADIUS);
      engine.dispose();
    });
  }

  it('is placed better with a third viewpoint', async () => {
    const engine = await run([hidden()], [west, east, north], 60, 11);
    const recon = await engine.reconstruct();
    const miss = distance(recon.voidPeak!.center, VOID_AT);
    console.log(`three viewpoints: voidPeak ${miss.toFixed(1)} m from the center`);
    expect(miss).toBeLessThan(0.7 * VOID_RADIUS);
    engine.dispose();
  });

  it('seen from one viewpoint only has a direction, not a distance', async () => {
    const engine = await run([hidden()], [west], 60, 11);
    const state = await engine.expose(0);
    const peak = state.peaks[0]!;
    expect(distanceToSightLine(VOID_AT, peak)).toBeLessThan(1.5 * VOID_RADIUS);
    expect(triangulate([peak])).toBeNull();

    // The picture is a streak: much longer along the line of sight than across it.
    const recon = await engine.reconstruct();
    const top = Math.max(...recon.delta);
    const line = normalize(sub(VOID_AT, [-12, 22, 0]));
    let near = Infinity;
    let far = -Infinity;
    let across = 0;
    for (let j = 0; j < recon.delta.length; j++) {
      if (recon.delta[j]! < 0.5 * top) continue;
      const rel = sub(voxelCentre({ min: recon.min, dims: recon.dims, voxelM: recon.voxelM }, j), [-12, 22, 0]);
      const along = rel[0] * line[0] + rel[1] * line[1] + rel[2] * line[2];
      near = Math.min(near, along);
      far = Math.max(far, along);
      across = Math.max(across, Math.sqrt(Math.max(0, rel[0] ** 2 + rel[1] ** 2 + rel[2] ** 2 - along ** 2)));
    }
    console.log(`one viewpoint: bright voxels run ${(far - near).toFixed(0)} m along the line of sight, at most ${across.toFixed(0)} m off it`);
    expect(far - near).toBeGreaterThan(6 * VOID_RADIUS);
    expect(far - near).toBeGreaterThan(2.5 * across);
    engine.dispose();
  });

  it('a dense body shows as a deficit and as the dense spot', async () => {
    const engine = await run([hidden(VOID_AT, 6, 'ore')], [west, east, north], 90, 4);
    const state = await engine.expose(0);
    expect(state.peaks[0]!.sign).toBe(-1);
    const recon = await engine.reconstruct();
    expect(recon.densePeak).not.toBeNull();
    expect(recon.densePeak!.value).toBeLessThan(0);
    expect(distance(recon.densePeak!.center, VOID_AT)).toBeLessThan(6);
    expect((await engine.hypothesis({ center: VOID_AT, radiusM: 6, sign: 'dense' })).sigma).toBeGreaterThan(20);
    engine.dispose();
  });
});

describe('a dense body in open air, outside every body of the model', () => {
  it('is in the picture, with coverage, and is the dense spot', async () => {
    const ball: [number, number, number] = [3, 6, -1];
    const engine = createLocalEngine();
    await engine.configure({ site: yardSite, secrets: [hidden(ball, 1.5, 'ore')], seed: 3, weather: false, barometer: true });
    await engine.setPlacements([telescope('a', [3, 0.3, -8], { size: 'large' }), telescope('b', [7, 0.3, 6], { size: 'large' })]);
    await engine.expose(5);
    expect((await engine.hypothesis({ center: ball, radiusM: 1.5, sign: 'dense' })).sigma).toBeGreaterThan(20);
    const recon = await engine.reconstruct();
    // the voxel the ball is in: x 13, y 6, z 9 of a 1 m grid from (-10, 0, -10)
    const j = 13 + recon.dims[0] * (6 + recon.dims[1] * 9);
    expect(recon.coverage[j]!).toBeGreaterThan(0.5);
    expect(recon.delta[j]!).toBeLessThan(0);
    expect(recon.densePeak).not.toBeNull();
    expect(distance(recon.densePeak!.center, ball)).toBeLessThan(2);
    expect(recon.densePeak!.value).toBeLessThan(0);
    expect(recon.voidPeak).toBeNull();
    engine.dispose();
  });
});

describe('looking sideways at a cone with a pipe', () => {
  it('tells an open pipe from a plug by the sign, and where each is', async () => {
    const engine = createLocalEngine();
    await engine.configure({ site: coneSite, secrets: pipe, seed: 5, weather: true, barometer: true });
    await engine.setPlacements([fromEast, fromSouth]);
    const state = await engine.expose(14);
    const excess = state.peaks.find((p) => p.sign === 1)!;
    expect(excess.sigma).toBeGreaterThan(30);
    // the line of sight to the open top runs through the open pipe
    expect(distanceToSightLine([0, 20, 0], excess)).toBeLessThan(4);
    const recon = await engine.reconstruct();
    const open = recon.voidPeak!;
    const plug = recon.densePeak!;
    console.log(`cone: open pipe spot ${open.center.map((v) => v.toFixed(1))}, plug spot ${plug.center.map((v) => v.toFixed(1))}`);
    expect(open.value).toBeGreaterThan(0);
    expect(plug.value).toBeLessThan(0);
    expect(Math.hypot(open.center[0], open.center[2])).toBeLessThan(4);
    expect(open.center[1]).toBeGreaterThan(13);
    expect(open.center[1]).toBeLessThan(28);
    expect(Math.hypot(plug.center[0], plug.center[2])).toBeLessThan(4);
    expect(plug.center[1]).toBeGreaterThan(2);
    expect(plug.center[1]).toBeLessThan(14);
    engine.dispose();
  });

  it('shows nothing where the pipe is as the cone is known', async () => {
    const engine = createLocalEngine();
    await engine.configure({ site: coneSite, secrets: [], seed: 5, weather: true, barometer: true });
    await engine.setPlacements([fromEast, fromSouth]);
    const state = await engine.expose(14);
    expect(state.peaks.filter((p) => p.sigma > 5)).toEqual([]);
    const recon = await engine.reconstruct();
    expect(recon.voidPeak).toBeNull();
    expect(recon.densePeak).toBeNull();
    engine.dispose();
  });
});

function strongestVoxel(recon: ReconResult): Vec3 {
  let at = 0;
  for (let j = 0; j < recon.delta.length; j++) {
    if (recon.coverage[j]! >= 0.02 && recon.delta[j]! > recon.delta[at]!) at = j;
  }
  return voxelCentre({ min: recon.min, dims: recon.dims, voxelM: recon.voxelM }, at);
}

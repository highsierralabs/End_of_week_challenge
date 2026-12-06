// The Engine contract: determinism, weather and barometer, placements, stopping, speed.
import { describe, expect, it } from 'vitest';
import type { Engine, EngineConfig, ExposureState } from '../../src/contracts';
import { createLocalEngine } from '../../src/engine/local';
import { pressureAnomalies } from '../../src/physics';
import { blockSite, east, hidden, north, pyramidSite, telescope, west } from '../analysis/fixtures';

const config = (patch: Partial<EngineConfig> = {}): EngineConfig => ({
  site: pyramidSite,
  secrets: [hidden()],
  seed: 1234,
  weather: true,
  barometer: true,
  ...patch,
});

const small = telescope('small', [3, 2, 3], { size: 'small' });
const standard = telescope('standard', [-5, 2, -3], { size: 'standard' });

async function engineWith(placements = [small, standard], patch: Partial<EngineConfig> = {}): Promise<Engine> {
  const engine = createLocalEngine();
  await engine.configure(config(patch));
  await engine.setPlacements(placements);
  return engine;
}

const counts = (state: ExposureState): number[][] => state.images.map((i) => [...i.counts]);
const sum = (a: ArrayLike<number>): number => Array.from(a).reduce((s, x) => s + x, 0);

describe('state', () => {
  it('starts empty, with the known thickness already there', async () => {
    const engine = createLocalEngine();
    await expect(engine.setPlacements([])).rejects.toThrow('not configured');
    await engine.configure(config());
    const state = await engine.setPlacements([small, standard]);
    expect(state).toMatchObject({ day: 0, detectorDays: 0, muons: 0, pressureAnomalyHpa: 0, peaks: [] });
    expect(state.images.map((i) => [i.detectorId, i.bins, i.uMax, i.days, i.total])).toEqual([['small', 24, 1.25, 0, 0], ['standard', 32, 1.25, 0, 0]]);
    const image = state.images[0]!;
    expect(image.counts).toHaveLength(576);
    expect(image.sigma.every((s) => s === 0)).toBe(true);
    expect(image.impliedOpacity.every((x) => Number.isNaN(x))).toBe(true);
    expect(image.opacity[12 * 24 + 12]).toBeGreaterThan(15_000);
  });

  it('counts, and infers the thickness back', async () => {
    const engine = await engineWith([west], { secrets: [] });
    const state = await engine.expose(30);
    const image = state.images[0]!;
    expect(state.day).toBe(30);
    expect(state.detectorDays).toBe(30);
    expect(image.days).toBe(30);
    expect(state.muons).toBe(image.total);
    expect(sum(image.counts)).toBe(image.total);
    expect(image.total / sum(image.expected)).toBeCloseTo(1, 2);
    const ratios: number[] = [];
    for (let i = 0; i < image.counts.length; i++) {
      if (image.opacity[i]! > 5000 && image.counts[i]! > 2000) ratios.push(image.impliedOpacity[i]! / image.opacity[i]!);
    }
    ratios.sort((a, b) => a - b);
    expect(ratios.length).toBeGreaterThan(500);
    expect(Math.abs(ratios[ratios.length >> 1]! - 1)).toBeLessThan(0.02);
  });

  it('gives each caller its own copy', async () => {
    const engine = await engineWith();
    const first = await engine.expose(2);
    const before = first.images[0]!.counts[300]!;
    first.images[0]!.counts[300] = -1;
    const second = await engine.expose(0);
    expect(second.images[0]!.counts[300]).toBe(before);
  });
});

describe('determinism', () => {
  it('does not depend on how the days are split into calls or watched', async () => {
    const whole = await (await engineWith()).expose(130);
    const parts = await engineWith();
    await parts.expose(1);
    await parts.expose(9);
    await parts.expose(0);
    await parts.setBarometer(false);
    await parts.hypothesis({ center: [6, 62, 4], radiusM: 3, sign: 'void' });
    await parts.setBarometer(true);
    const split = await parts.expose(120);
    let reports = 0;
    const watched = await (await engineWith()).expose(130, { durationMs: 200, onProgress: () => reports++ });
    expect(counts(split)).toEqual(counts(whole));
    expect(counts(watched)).toEqual(counts(whole));
    expect([...split.images[0]!.expected]).toEqual([...whole.images[0]!.expected]);
    expect(reports).toBeGreaterThan(0);
    expect(reports).toBeLessThanOrEqual(6);
  });

  it('replays the same after reset, and differs with another seed', async () => {
    const engine = await engineWith();
    const first = counts(await engine.expose(5));
    const cleared = await engine.reset();
    expect(cleared).toMatchObject({ day: 0, detectorDays: 0, muons: 0 });
    expect(counts(await engine.expose(5))).toEqual(first);
    expect(counts(await (await engineWith(undefined, { seed: 1235 })).expose(5))).not.toEqual(first);
  });

  it('does not depend on the order of the detectors', async () => {
    const a = await (await engineWith([small, standard])).expose(4);
    const b = await (await engineWith([standard, small])).expose(4);
    expect([...a.images[0]!.counts]).toEqual([...b.images[1]!.counts]);
  });
});

describe('placements', () => {
  it('keeps the counts of unchanged detectors and restarts the others', async () => {
    const engine = await engineWith([small, standard]);
    const first = await engine.expose(10);
    const moved = { ...standard, position: [-5, 2, -2] as [number, number, number] };
    const state = await engine.setPlacements([{ ...small, padId: 'renamed' }, moved, west]);
    expect([...state.images[0]!.counts]).toEqual([...first.images[0]!.counts]);
    expect(state.images.map((i) => i.days)).toEqual([10, 0, 0]);
    expect(state.images[1]!.total).toBe(0);
    expect(state.muons).toBe(first.images[0]!.total);
    expect(state.day).toBe(10);
    expect(state.detectorDays).toBe(20);
    const later = await engine.expose(5);
    expect(later.images.map((i) => i.days)).toEqual([15, 5, 5]);
    // time spent is not given back by taking a detector away
    expect(later.detectorDays).toBe(35);
    expect((await engine.setPlacements([])).detectorDays).toBe(35);
  });

  it('does not let a detector listed twice share its counters', async () => {
    const engine = await engineWith([small]);
    await engine.expose(2);
    await engine.setPlacements([small, small]);
    const state = await engine.expose(1);
    expect(state.images.map((i) => i.days)).toEqual([3, 1]);
  });

  it('restarts a detector that is turned, tilted or resized', async () => {
    const engine = await engineWith([small]);
    for (const patch of [{ azimuthDeg: 45 }, { tiltDeg: 10 }, { size: 'standard' as const }]) {
      await engine.setPlacements([small]);
      await engine.expose(1);
      expect((await engine.setPlacements([{ ...small, ...patch }])).images[0]!.days).toBe(0);
    }
  });
});

describe('weather and barometer', () => {
  const floor = telescope('floor', [0, 0, 0]);

  it('expects what the weather says when the barometer correction is on', async () => {
    const engine = await engineWith([floor], { site: blockSite, secrets: [] });
    const on = await engine.expose(1);
    const off = await engine.setBarometer(false);
    const anomaly = on.pressureAnomalyHpa;
    expect(anomaly).not.toBe(0);
    expect(pressureAnomalies()).toContain(anomaly);
    expect([...off.images[0]!.counts]).toEqual([...on.images[0]!.counts]);
    const ratio = sum(on.images[0]!.expected) / sum(off.images[0]!.expected);
    // about -0.1 % per hPa with nothing overhead, less behind rock
    const perHpa = (ratio - 1) / anomaly;
    expect(perHpa).toBeLessThan(-0.0004);
    expect(perHpa).toBeGreaterThan(-0.0011);
    expect([...(await engine.setBarometer(true)).images[0]!.expected]).toEqual([...on.images[0]!.expected]);

    // deep in the pyramid only fast muons arrive, and they hardly feel the pressure
    const deep = await engineWith([west], { secrets: [] });
    const deepOn = await deep.expose(1);
    const deepOff = await deep.setBarometer(false);
    const deepPerHpa = (sum(deepOn.images[0]!.expected) / sum(deepOff.images[0]!.expected) - 1) / deepOn.pressureAnomalyHpa;
    console.log(`barometric coefficient: ${(100 * perHpa).toFixed(3)} % per hPa behind 6 m of limestone, ${(100 * deepPerHpa).toFixed(3)} % deep in the pyramid`);
    expect(deepPerHpa).toBeLessThan(0);
    expect(deepPerHpa).toBeGreaterThan(-0.0004);
  });

  it('has no weather when the site has none', async () => {
    const engine = await engineWith([west], { weather: false });
    const on = await engine.expose(8);
    const off = await engine.setBarometer(false);
    expect(on.pressureAnomalyHpa).toBe(0);
    expect([...off.images[0]!.expected]).toEqual([...on.images[0]!.expected]);
  });

  it('starts the record at a day set by the seed', async () => {
    const starts = new Set<number>();
    for (const seed of [1, 2, 3, 4]) starts.add((await (await engineWith([small], { seed })).expose(1)).pressureAnomalyHpa);
    expect(starts.size).toBeGreaterThan(1);
  });

  it('the counts follow the weather, so an uncorrected reference is off', async () => {
    const corrected: number[] = [];
    const uncorrected: number[] = [];
    const engine = createLocalEngine();
    for (let seed = 1; seed <= 16; seed++) {
      await engine.configure(config({ site: blockSite, secrets: [], seed }));
      await engine.setPlacements([floor]);
      const on = (await engine.expose(14)).images[0]!;
      const off = (await engine.setBarometer(false)).images[0]!;
      corrected.push((on.total - sum(on.expected)) / Math.sqrt(sum(on.expected)));
      uncorrected.push((off.total - sum(off.expected)) / Math.sqrt(sum(off.expected)));
    }
    const spread = (a: number[]): number => Math.sqrt(sum(a.map((x) => x * x)) / a.length);
    console.log(`total counts against expectation, rms over 16 seeds of 14 days: ${spread(corrected).toFixed(1)} sigma corrected, ${spread(uncorrected).toFixed(1)} sigma uncorrected`);
    expect(spread(corrected)).toBeLessThan(1.6);
    expect(spread(uncorrected)).toBeGreaterThan(3 * spread(corrected));
  });
});

describe('stopping', () => {
  it('stop() ends a watched exposure with the state reached', async () => {
    const engine = await engineWith([small]);
    const pending = engine.expose(100_000, { durationMs: 60_000 });
    await new Promise((r) => setTimeout(r, 130));
    engine.stop();
    const state = await pending;
    expect(state.day).toBeGreaterThan(0);
    expect(state.day).toBeLessThan(100_000);
    expect((await engine.expose(0)).day).toBe(state.day);
  });

  it('stop() can be called from onProgress, and ends an unwatched run between slices', async () => {
    const engine = await engineWith([small]);
    const watched = await engine.expose(1000, { durationMs: 500, onProgress: () => engine.stop() });
    expect(watched.day).toBeGreaterThan(0);
    expect(watched.day).toBeLessThan(1000);
    await engine.reset();
    const unwatched = engine.expose(5000);
    engine.stop();
    expect((await unwatched).day).toBe(100);
  });

  it('a change of detectors or a new exposure first ends the running one', async () => {
    const engine = await engineWith([small]);
    const first = engine.expose(1000, { durationMs: 60_000 });
    const second = engine.expose(3);
    expect((await first).day).toBe(0);
    expect((await second).day).toBe(3);
    const third = engine.expose(1000, { durationMs: 60_000 });
    await engine.setPlacements([standard]);
    expect((await third).day).toBe(3);
  });

  it('does nothing after dispose', async () => {
    const engine = await engineWith([small]);
    engine.dispose();
    await expect(engine.expose(1)).rejects.toThrow('disposed');
  });
});

describe('speed', () => {
  it('sets up 3 large detectors, counts 100 days and reconstructs in good time', async () => {
    const engine = createLocalEngine();
    let start = performance.now();
    await engine.configure(config());
    await engine.setPlacements([west, east, north]);
    const setup = performance.now() - start;
    start = performance.now();
    await engine.expose(100);
    const exposure = performance.now() - start;
    start = performance.now();
    await engine.reconstruct();
    const recon = performance.now() - start;
    start = performance.now();
    await engine.hypothesis({ center: [6, 62, 4], radiusM: 5, sign: 'void' });
    const test = performance.now() - start;
    console.log(`3 large detectors: configure and place ${setup.toFixed(0)} ms, 100 days ${exposure.toFixed(0)} ms, reconstruct ${recon.toFixed(0)} ms, hypothesis ${test.toFixed(0)} ms`);
    // the aims are 1 s, 0.5 s and 2 s; the bounds here leave room for a loaded CI machine
    expect(setup).toBeLessThan(3000);
    expect(exposure).toBeLessThan(1500);
    expect(recon).toBeLessThan(6000);
  });
});

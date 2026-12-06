// Cases found by an independent review of src/engine.
import { describe, expect, it } from 'vitest';
import type { EngineConfig, ExposureState } from '../../src/contracts';
import { detectorGeometry } from '../../src/analysis';
import { createWorkerEngine } from '../../src/engine/client';
import { createLocalEngine } from '../../src/engine/local';
import { serve, type EngineRequest } from '../../src/engine/serve';
import { HORIZON_COS } from '../../src/physics';
import { blockSite, hidden, pyramidSite, telescope } from '../analysis/fixtures';

const config = (patch: Partial<EngineConfig> = {}): EngineConfig => ({
  site: pyramidSite, secrets: [hidden()], seed: 42, weather: true, barometer: true, ...patch,
});
const small = telescope('small', [3, 2, 3], { size: 'small' });
const within = <T>(p: Promise<T>, ms: number): Promise<T> =>
  Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`still waiting after ${ms} ms`)), ms))]);

describe('detectors listed twice', () => {
  it('are refused, and nothing changes', async () => {
    const engine = createLocalEngine();
    await engine.configure(config());
    await engine.setPlacements([small]);
    const one = await engine.expose(1);
    await expect(engine.setPlacements([small, small])).rejects.toThrow('two detectors have the id "small"');
    await expect(engine.setPlacements([small, { ...small, position: [4, 2, 3] }])).rejects.toThrow('two detectors');
    const after = await engine.expose(1);
    expect(after.images.map((i) => i.days)).toEqual([2]);
    expect(after.day).toBe(2);
    expect(after.images[0]!.total).toBeGreaterThan(one.images[0]!.total);
    const placed = await engine.setPlacements([small, telescope('other', [3, 2, 3], { size: 'small' })]);
    expect(placed.images.map((i) => i.days)).toEqual([2, 0]);
    // the same place under another id gets its own draws
    const both = await engine.expose(1);
    expect([...both.images[0]!.counts]).not.toEqual([...both.images[1]!.counts]);
  });
});

describe('an exposure whose callback starts another', () => {
  it('leaves the new one running to its end, even when the callback then throws', async () => {
    const engine = createLocalEngine();
    await engine.configure(config());
    await engine.setPlacements([small]);
    let second: Promise<ExposureState> | null = null;
    const first = engine.expose(50, {
      durationMs: 60,
      onProgress: () => {
        if (second) return;
        second = engine.expose(5);
        throw new Error('callback failed');
      },
    });
    // the first was ended by the second and has its state; the callback's error cannot reach it
    const a = await within(first, 3000);
    expect(a.day).toBeGreaterThan(0);
    expect(second).not.toBeNull();
    const b = await within(second!, 3000);
    expect(b.day).toBe(a.day + 5);
  });

  it('and a callback that only throws fails its own exposure, which stops where it is', async () => {
    const engine = createLocalEngine();
    await engine.configure(config());
    await engine.setPlacements([small]);
    await expect(within(engine.expose(1000, { durationMs: 60_000, onProgress: () => { throw new Error('nope'); } }), 3000)).rejects.toThrow('nope');
    const state = await within(engine.expose(0), 1000);
    expect(state.day).toBeLessThan(1000);
    expect((await within(engine.expose(2), 1000)).day).toBe(state.day + 2);
  });
});

describe('a bin whose centre is below the horizon', () => {
  it('has a thickness once it has counted muons', async () => {
    const placement = telescope('side', [0, 1.2, 0], { azimuthDeg: 0, tiltDeg: 88, size: 'standard' });
    const geom = detectorGeometry(placement);
    const engine = createLocalEngine();
    await engine.configure({ site: blockSite, secrets: [], seed: 8, weather: false, barometer: true });
    await engine.setPlacements([placement]);
    const state = await engine.expose(60);
    const image = state.images[0]!;
    let checked = 0;
    for (let i = 0; i < image.counts.length; i++) {
      if (geom.cosCentre[i]! <= HORIZON_COS && image.counts[i]! >= 10) {
        checked++;
        expect(Number.isFinite(image.opacity[i]!), `bin ${i}`).toBe(true);
        expect(Number.isFinite(image.impliedOpacity[i]!), `bin ${i}`).toBe(true);
      }
      // nothing visible, nothing counted, nothing shown
      if (geom.visibleAcceptance[i]! === 0) {
        expect(image.counts[i]).toBe(0);
        expect(Number.isNaN(image.opacity[i]!)).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('the total of a detector', () => {
  it('is exact where the bins, in single precision, may not be', async () => {
    const engine = createLocalEngine();
    await engine.configure({ site: blockSite, secrets: [], seed: 2, weather: false, barometer: true });
    await engine.setPlacements([telescope('floor', [0, 0.3, 0], { size: 'large' })]);
    const image = (await engine.expose(30)).images[0]!;
    let sum = 0;
    for (const c of image.counts) sum += c;
    // small counts per bin: here the two agree to the muon
    expect(image.total).toBe(sum);
    expect(Number.isInteger(image.total)).toBe(true);
    // the largest whole number a Float32 holds without gaps
    expect(Math.fround(2 ** 24 + 1)).toBe(2 ** 24);
  });
});

// A stand-in worker that clones every message, with hooks to make it misbehave.
function fakeWorker() {
  const worker = {
    onmessage: null as ((event: { data: unknown }) => void) | null,
    onerror: null as ((event: { message: string }) => void) | null,
    onmessageerror: null as (() => void) | null,
    terminations: 0,
    sent: [] as string[],
    postMessage(message: unknown) {
      const copy = structuredClone(message) as EngineRequest;
      worker.sent.push(copy.method);
      setTimeout(() => handle(copy), 0);
    },
    terminate() {
      worker.terminations++;
    },
  };
  const handle = serve(createLocalEngine(), (reply) => {
    const copy = structuredClone(reply);
    setTimeout(() => worker.terminations === 0 && worker.onmessage?.({ data: copy }), 0);
  });
  return worker;
}

describe('the worker client', () => {
  it('fails a request whose progress callback throws, and tells the worker to stop', async () => {
    const worker = fakeWorker();
    const remote = createWorkerEngine(() => worker as unknown as Worker);
    await remote.configure(config());
    await remote.setPlacements([small]);
    const pending = remote.expose(100_000, { durationMs: 60_000, onProgress: () => { throw new Error('callback failed'); } });
    await expect(within(pending, 3000)).rejects.toThrow('callback failed');
    expect(worker.sent).toContain('stop');
    // the engine itself is fine, and counting did stop
    const state = await within(remote.expose(0), 3000);
    expect(state.day).toBeLessThan(100_000);
    expect((await within(remote.expose(1), 3000)).day).toBe(state.day + 1);
    remote.dispose();
  });

  it('fails everything waiting when a reply cannot be read', async () => {
    const worker = fakeWorker();
    const remote = createWorkerEngine(() => worker as unknown as Worker);
    const waiting = remote.configure(config());
    worker.onmessageerror?.();
    await expect(within(waiting, 1000)).rejects.toThrow('could not be read');
    await expect(remote.reset()).rejects.toThrow('could not be read');
  });

  it('terminates the worker on dispose even after an error, once', async () => {
    const worker = fakeWorker();
    const remote = createWorkerEngine(() => worker as unknown as Worker);
    const waiting = remote.configure(config());
    worker.onerror?.({ message: 'boom' });
    await expect(within(waiting, 1000)).rejects.toThrow('boom');
    remote.dispose();
    remote.dispose();
    expect(worker.terminations).toBe(1);
    await expect(remote.reset()).rejects.toThrow('boom');
  });
});

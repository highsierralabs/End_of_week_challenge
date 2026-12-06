// The worker protocol, with a stand-in worker that clones every message the way a real one does.
import { describe, expect, it } from 'vitest';
import type { EngineConfig, ExposureState } from '../../src/contracts';
import { createWorkerEngine } from '../../src/engine/client';
import { createLocalEngine } from '../../src/engine/local';
import { serve, type EngineRequest } from '../../src/engine/serve';
import { hidden, pyramidSite, telescope } from '../analysis/fixtures';

function fakeWorker() {
  const worker = {
    onmessage: null as ((event: { data: unknown }) => void) | null,
    onerror: null as ((event: { message: string }) => void) | null,
    terminated: false,
    postMessage(message: unknown) {
      const copy = structuredClone(message) as EngineRequest;
      setTimeout(() => handle(copy), 0);
    },
    terminate() {
      worker.terminated = true;
    },
  };
  const handle = serve(createLocalEngine(), (reply) => {
    const copy = structuredClone(reply);
    setTimeout(() => {
      if (!worker.terminated) worker.onmessage?.({ data: copy });
    }, 0);
  });
  return worker;
}

const config: EngineConfig = { site: pyramidSite, secrets: [hidden()], seed: 9, weather: true, barometer: true };
const small = telescope('small', [3, 2, 3], { size: 'small' });

describe('the worker engine', () => {
  it('gives the same results as the local engine, with progress', async () => {
    const local = createLocalEngine();
    const worker = fakeWorker();
    const remote = createWorkerEngine(() => worker as unknown as Worker);
    for (const engine of [local, remote]) {
      await engine.configure(config);
      await engine.setPlacements([small]);
    }
    const progress: ExposureState[] = [];
    const [a, b] = [await local.expose(20), await remote.expose(20, { durationMs: 120, onProgress: (s) => progress.push(s) })];
    expect([...b.images[0]!.counts]).toEqual([...a.images[0]!.counts]);
    expect(b.images[0]!.counts).toBeInstanceOf(Float32Array);
    expect(progress.length).toBeGreaterThan(0);
    expect(progress[progress.length - 1]!.day).toBe(20);
    expect(await remote.hypothesis({ center: [6, 62, 4], radiusM: 5, sign: 'void' }))
      .toEqual(await local.hypothesis({ center: [6, 62, 4], radiusM: 5, sign: 'void' }));
    expect((await remote.reconstruct()).delta).toEqual((await local.reconstruct()).delta);
    expect([...(await remote.setBarometer(false)).images[0]!.expected]).toEqual([...(await local.setBarometer(false)).images[0]!.expected]);
    expect((await remote.reset()).day).toBe(0);
    remote.dispose();
    expect(worker.terminated).toBe(true);
    await expect(remote.expose(1)).rejects.toThrow('disposed');
    remote.stop(); // harmless after dispose
  });

  it('passes stop and errors across', async () => {
    const remote = createWorkerEngine(() => fakeWorker() as unknown as Worker);
    await expect(remote.setPlacements([small])).rejects.toThrow('not configured');
    await remote.configure(config);
    await remote.setPlacements([small]);
    const pending = remote.expose(100_000, { durationMs: 60_000 });
    setTimeout(() => remote.stop(), 120);
    const state = await pending;
    expect(state.day).toBeGreaterThan(0);
    expect(state.day).toBeLessThan(100_000);
    remote.dispose();
  });

  it('rejects everything waiting when the worker fails', async () => {
    const worker = fakeWorker();
    const remote = createWorkerEngine(() => worker as unknown as Worker);
    const pending = remote.configure(config);
    worker.onerror?.({ message: 'boom' });
    await expect(pending).rejects.toThrow('boom');
    await expect(remote.reset()).rejects.toThrow('boom');
  });
});

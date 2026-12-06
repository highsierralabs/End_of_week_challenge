// The Engine contract over a module Web Worker (plan T02).
import type { Engine, ExposureState, HypothesisResult, ReconResult } from '../contracts';
import type { EngineMethod, EngineReply, WireExposeOptions } from './serve';

interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
  progress?: (state: ExposureState) => void;
}

/** `spawn` exists so tests can stand in a fake worker; callers leave it out. */
export function createWorkerEngine(
  spawn: () => Worker = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
): Engine {
  const worker = spawn();
  const pending = new Map<number, Pending>();
  let nextId = 1;
  let dead: Error | null = null;
  let terminated = false;

  const terminate = (): void => {
    if (terminated) return;
    terminated = true;
    worker.terminate();
  };

  const fail = (error: Error): void => {
    dead = error;
    for (const p of pending.values()) p.reject(error);
    pending.clear();
  };

  worker.onmessage = (event: MessageEvent) => {
    const reply = event.data as EngineReply;
    const p = pending.get(reply.id);
    if (!p) return;
    if (reply.type === 'progress') {
      try {
        p.progress?.(reply.state);
      } catch (error) {
        // The caller's callback failed: its request fails with that error, and the worker is told
        // to stop counting for it (later replies of this request find nothing waiting).
        pending.delete(reply.id);
        p.reject(error instanceof Error ? error : new Error(String(error)));
        if (!dead) worker.postMessage({ id: nextId++, method: 'stop', args: [] });
      }
      return;
    }
    pending.delete(reply.id);
    if (reply.type === 'done') p.resolve(reply.value);
    else p.reject(new Error(reply.message));
  };
  worker.onerror = (event: ErrorEvent) => fail(new Error(`engine worker failed: ${event.message || 'could not start'}`));
  // a reply that arrived but could not be read back (it did not clone): nothing can be trusted now
  worker.onmessageerror = () => fail(new Error('engine worker sent a message that could not be read'));

  function call<T>(method: EngineMethod, args: unknown[], progress?: (state: ExposureState) => void): Promise<T> {
    if (dead) return Promise.reject(dead);
    const id = nextId++;
    return new Promise<T>((resolve, reject) => {
      pending.set(id, { resolve: resolve as (value: unknown) => void, reject, progress });
      try {
        worker.postMessage({ id, method, args });
      } catch (error) {
        pending.delete(id);
        reject(error as Error);
      }
    });
  }

  return {
    configure: (config) => call<void>('configure', [config]),
    setPlacements: (placements) => call<ExposureState>('setPlacements', [placements]),
    expose(days, options) {
      const wire: WireExposeOptions = { durationMs: options?.durationMs, progress: !!options?.onProgress };
      return call<ExposureState>('expose', [days, wire], options?.onProgress);
    },
    stop() {
      if (!dead) worker.postMessage({ id: nextId++, method: 'stop', args: [] });
    },
    setBarometer: (on) => call<ExposureState>('setBarometer', [on]),
    hypothesis: (h) => call<HypothesisResult>('hypothesis', [h]),
    reconstruct: () => call<ReconResult>('reconstruct', []),
    reset: () => call<ExposureState>('reset', []),
    dispose() {
      // after an error too: a failed worker may still be running
      terminate();
      if (!dead) fail(new Error('engine disposed'));
    },
  };
}

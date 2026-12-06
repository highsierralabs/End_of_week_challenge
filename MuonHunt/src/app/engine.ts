// The engine the app hands the store: the worker engine, with the same-thread engine behind it.
//
// If a Worker cannot be made, or its script cannot be loaded (a browser without module workers, a
// blocked file), the first call that fails for that reason moves everything to the same-thread
// engine and is run again there. The visitor sees nothing: counting is a little less smooth and
// that is all. A failure of any other kind is an ordinary error and goes on to the store.
//
// The same-thread engine is a spare: its code (the analysis, about 17 KB) is fetched only when it
// is needed, not with the first page.
import type { Engine, EngineConfig, ExposeOptions, ExposureState, Hypothesis, Placement } from '../contracts';
import { createWorkerEngine } from '../engine/client';

export interface EngineFactories {
  worker: () => Engine;
  /** may load its code first */
  local: () => Engine | Promise<Engine>;
}

/** An engine whose real work is made, on first use, by `make` (which may fetch code). */
export function deferredEngine(make: () => Engine | Promise<Engine>): Engine {
  let loading: Promise<Engine> | null = null;
  let loaded: Engine | null = null;
  const get = (): Promise<Engine> => {
    loading ??= Promise.resolve()
      .then(make)
      .then((engine) => (loaded = engine));
    return loading;
  };
  return {
    configure: async (config) => (await get()).configure(config),
    setPlacements: async (placements) => (await get()).setPlacements(placements),
    expose: async (days, options) => (await get()).expose(days, options),
    stop: () => loaded?.stop(),
    setBarometer: async (on) => (await get()).setBarometer(on),
    hypothesis: async (h) => (await get()).hypothesis(h),
    reconstruct: async () => (await get()).reconstruct(),
    reset: async () => (await get()).reset(),
    dispose: () => loaded?.dispose(),
  };
}

export const defaultFactories: EngineFactories = {
  worker: () => createWorkerEngine(),
  local: async () => (await import('../engine/local')).createLocalEngine(),
};

/** The client rejects every call with this prefix once its worker has failed (src/engine/client.ts). */
const WORKER_FAILED = 'engine worker failed';

export const isWorkerFailure = (error: unknown): boolean =>
  error instanceof Error && error.message.startsWith(WORKER_FAILED);

export interface ResilientEngine extends Engine {
  /** which engine is doing the work now */
  readonly kind: 'worker' | 'local';
}

export function createResilientEngine(
  factories: EngineFactories = defaultFactories,
  onFallback?: (reason: unknown) => void,
): ResilientEngine {
  let kind: 'worker' | 'local' = 'worker';
  let current: Engine;
  try {
    current = factories.worker();
  } catch (error) {
    current = deferredEngine(factories.local);
    kind = 'local';
    onFallback?.(error);
  }

  // what a replacement engine needs to be told, to stand where the old one stood
  let config: EngineConfig | null = null;
  let placements: Placement[] | null = null;
  let barometer: boolean | null = null;
  let switching: Promise<void> | null = null;
  let disposed = false;

  function toLocal(reason: unknown): Promise<void> {
    if (!switching) {
      switching = (async () => {
        const failed = current;
        const next = await factories.local();
        kind = 'local';
        current = next;
        onFallback?.(reason);
        try {
          failed.dispose();
        } catch {
          // it is already gone
        }
        if (config) await next.configure(config);
        if (placements) await next.setPlacements(placements);
        if (config && barometer !== null && barometer !== config.barometer) await next.setBarometer(barometer);
      })();
    }
    return switching;
  }

  /** run `use` on the current engine; if the worker turns out dead, move and run it once more */
  async function call<T>(use: (engine: Engine) => Promise<T>): Promise<T> {
    const engine = current;
    try {
      return await use(engine);
    } catch (error) {
      if (kind === 'local' && engine === current) throw error;
      if (!isWorkerFailure(error) || disposed) throw error;
      await toLocal(error);
      return use(current);
    }
  }

  return {
    get kind() {
      return kind;
    },
    async configure(next: EngineConfig) {
      // a new experiment supersedes what the last one told the engine
      config = placements = barometer = null;
      await call((e) => e.configure(next));
      config = next;
      barometer = next.barometer;
    },
    async setPlacements(next: Placement[]) {
      const state = await call((e) => e.setPlacements(next));
      placements = next.map((p) => ({ ...p, position: [...p.position] as Placement['position'] }));
      return state;
    },
    expose(days: number, options?: ExposeOptions): Promise<ExposureState> {
      return call((e) => e.expose(days, options));
    },
    stop() {
      current.stop();
    },
    async setBarometer(on: boolean) {
      const state = await call((e) => e.setBarometer(on));
      barometer = on;
      return state;
    },
    hypothesis(h: Hypothesis) {
      return call((e) => e.hypothesis(h));
    },
    reconstruct() {
      return call((e) => e.reconstruct());
    },
    reset() {
      return call((e) => e.reset());
    },
    dispose() {
      disposed = true;
      current.dispose();
    },
  };
}

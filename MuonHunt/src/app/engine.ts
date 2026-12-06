// The engine the app hands the store: the worker engine, with the same-thread engine behind it.
//
// If a Worker cannot be made, or its script cannot be loaded (a browser without module workers, a
// blocked file), the first call that fails for that reason moves everything to the same-thread
// engine and is run again there. The visitor sees nothing: counting is a little less smooth and
// that is all. A failure of any other kind is an ordinary error and goes on to the store.
//
// The move is an explicit state machine, so that nothing runs twice and nothing is lost on the way:
//
//   worker --(a call finds the worker dead)--> swapping --(replacement loaded, told where the old one
//   stood)--> local;   any state --dispose--> disposed
//
//   - While swapping, every other call waits for the move and then runs once on the new engine.
//   - Stop is carried through the move: a count that was stopped (before the failure was seen, or
//     while the replacement was still loading) is not run again; its call ends with the new engine's
//     own state, which is honest, because that engine has counted nothing yet. The store keeps its own
//     tally of detector-days and tolerates the engine's day counter going back.
//   - Dispose during the move stops it: a replacement that arrives late is disposed and never told
//     anything.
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

/**
 * An engine whose real work is made, on first use, by `make` (which may fetch code). Stop before it
 * has loaded keeps a count that was waiting for it from running; dispose before it has loaded
 * disposes it the moment it arrives and refuses every call.
 */
export function deferredEngine(make: () => Engine | Promise<Engine>): Engine {
  let loading: Promise<Engine> | null = null;
  let loaded: Engine | null = null;
  let disposed = false;
  let stops = 0;
  const get = (): Promise<Engine> => {
    if (disposed) return Promise.reject(new Error('engine disposed'));
    loading ??= Promise.resolve()
      .then(make)
      .then((engine) => {
        if (disposed) {
          engine.dispose();
          throw new Error('engine disposed');
        }
        loaded = engine;
        return engine;
      });
    return loading;
  };
  return {
    configure: async (config) => (await get()).configure(config),
    setPlacements: async (placements) => (await get()).setPlacements(placements),
    expose: async (days, options) => {
      const before = stops;
      const engine = await get();
      // stopped while loading: count nothing, say where the engine stands
      return engine.expose(stops !== before ? 0 : days, options);
    },
    stop: () => {
      stops++;
      loaded?.stop();
    },
    setBarometer: async (on) => (await get()).setBarometer(on),
    hypothesis: async (h) => (await get()).hypothesis(h),
    reconstruct: async () => (await get()).reconstruct(),
    reset: async () => (await get()).reset(),
    dispose: () => {
      disposed = true;
      loaded?.dispose();
    },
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

export type EnginePhase = 'worker' | 'swapping' | 'local' | 'disposed';

export interface ResilientEngine extends Engine {
  /** which engine is doing the work now (the worker until the move to the same-thread one is done) */
  readonly kind: 'worker' | 'local';
  readonly phase: EnginePhase;
  /**
   * Which engine's counts the answers are about: 0 for the first, and one more each time the engine is
   * REPLACED (the move from a dead worker to the same-thread engine). The replacement starts every telescope
   * it is told about at its own day 0, whatever day the old one had reached, so a day number (and the day a
   * telescope began counting) means something only inside one generation. The store reads this after each
   * call and rebases what it keeps (src/game/store.ts, `engineReplaced`). It is an addition to the client
   * object only: the `Engine` contract is unchanged.
   */
  readonly generation: number;
}

export function createResilientEngine(
  factories: EngineFactories = defaultFactories,
  onFallback?: (reason: unknown) => void,
): ResilientEngine {
  let phase: EnginePhase = 'worker';
  let current: Engine;
  try {
    current = factories.worker();
  } catch (error) {
    current = deferredEngine(factories.local);
    phase = 'local';
    onFallback?.(error);
  }
  let kind: 'worker' | 'local' = phase === 'local' ? 'local' : 'worker';

  // what a replacement engine needs to be told, to stand where the old one stood
  let config: EngineConfig | null = null;
  let placements: Placement[] | null = null;
  let barometer: boolean | null = null;
  let swap: Promise<void> | null = null;
  /** bumped by every stop(): a call that sees it changed was stopped */
  let stops = 0;
  /** bumped when the engine is replaced (see `ResilientEngine.generation`) */
  let generation = 0;

  const gone = (): never => {
    throw new Error('engine disposed');
  };

  /** the move from the worker to the same-thread engine, once */
  function toLocal(reason: unknown): Promise<void> {
    swap ??= (async () => {
      phase = 'swapping';
      const failed = current;
      let next: Engine;
      try {
        next = await factories.local();
      } catch (error) {
        // the spare could not be loaded: stay dead, and let the next call try again
        if (phase === 'swapping') phase = 'worker';
        swap = null;
        throw error;
      }
      // disposed while the replacement was on its way: it is not used, and nothing is told to it
      if ((phase as EnginePhase) === 'disposed') {
        next.dispose();
        return gone();
      }
      current = next;
      kind = 'local';
      // from here every answer is about the replacement's counts, which begin at day 0
      generation++;
      onFallback?.(reason);
      try {
        failed.dispose();
      } catch {
        // it is already gone
      }
      // tell it where the old one stood, step by step, stopping at once if the app is closed meanwhile
      if (config) await next.configure(config);
      if (placements) await next.setPlacements(placements);
      if (config && barometer !== null && barometer !== config.barometer) await next.setBarometer(barometer);
      if ((phase as EnginePhase) === 'disposed') return gone();
      phase = 'local';
    })();
    return swap;
  }

  /**
   * Run `use` on the engine that is current. If the worker turns out dead, move to the same-thread
   * engine and run it there once, unless it was stopped meanwhile and `stopped` says what to do instead.
   */
  async function call<T>(use: (engine: Engine) => Promise<T>, stopped?: (engine: Engine) => Promise<T>): Promise<T> {
    if (phase === 'disposed') gone();
    if (phase === 'swapping' && swap) await swap;
    if ((phase as EnginePhase) === 'disposed') gone();
    const seen = stops;
    const engine = current;
    try {
      return await use(engine);
    } catch (error) {
      if (phase === 'local' && engine === current) throw error;
      if (!isWorkerFailure(error) || (phase as EnginePhase) === 'disposed') throw error;
      await toLocal(error);
      if (stopped && stops !== seen) return stopped(current);
      return use(current);
    }
  }

  return {
    get kind() {
      return kind;
    },
    get phase() {
      return phase;
    },
    get generation() {
      return generation;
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
      // stopped during a move: count nothing more, and report the engine as it stands
      return call((e) => e.expose(days, options), (e) => e.expose(0, options));
    },
    stop() {
      stops++;
      try {
        current.stop();
      } catch {
        // a dead worker has nothing to stop
      }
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
      phase = 'disposed';
      current.dispose();
    },
  };
}

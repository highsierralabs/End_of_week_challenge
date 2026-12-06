// Stand-ins for the tests of a run that survives a reload: a fake sessionStorage, timers the test turns by hand,
// one "page load" (a store on an engine over the same session), and engines that can be held mid-command.
import type { Engine, EngineConfig, ExposeOptions, ExposureState, Placement } from '../../src/contracts';
import { RESUME_KEY, type SessionLike, type Timers } from '../../src/game/resume';
import { createStore, type MuonStore, type StoreOptions } from '../../src/game/store';
import { FakeEngine, rig } from './fixtures';

export interface FakeSession extends SessionLike { data: Map<string, string> }

export function fakeSession(): FakeSession {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

/** timers the test fires by hand: a coalesced save is one `fire()` */
export class ManualTimers implements Timers {
  pending = new Map<number, () => void>();
  private n = 0;
  set(fn: () => void): unknown {
    this.pending.set(++this.n, fn);
    return this.n;
  }
  clear(handle: unknown): void {
    this.pending.delete(handle as number);
  }
  fire(): void {
    const fns = [...this.pending.values()];
    this.pending.clear();
    for (const fn of fns) fn();
  }
}

export interface Page {
  engine: Engine;
  session: FakeSession;
  timers: ManualTimers;
  store: MuonStore;
  a: MuonStore['actions'];
  saved: Map<string, string>;
}

/** one page load: a store on a new engine, over the same session (and the same localStorage) */
export function page(patch: Partial<StoreOptions> = {}, session: FakeSession = fakeSession(), engine?: Engine, saved?: Map<string, string>): Page {
  const r = rig({ ...(saved ? { storage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) } } : {}) });
  const eng = engine ?? r.engine;
  const timers = new ManualTimers();
  const store = createStore({ ...r.deps, engine: eng, session, timers, ...patch });
  return { engine: eng, session, timers, store, a: store.actions, saved: saved ?? r.saved };
}

/** let the engine finish, then let a coalesced save happen */
export async function settle(p: Page): Promise<void> {
  await p.store.idle();
  p.timers.fire();
}

/** the page is reloaded: a new store, the same tab */
export function reload(p: Page, patch: Partial<StoreOptions> = {}, engine?: Engine): Page {
  p.store.dispose();
  return page(patch, p.session, engine, p.saved);
}

export const stored = (p: Pick<Page, 'session'>): Record<string, unknown> =>
  JSON.parse(p.session.data.get(RESUME_KEY) ?? 'null') as Record<string, unknown>;

/** the page opens an address: what the router does on a load and on Back and Forward */
export const openAddress = async (p: Page, id: string): Promise<void> => {
  p.store.fromAddress(() => p.a.startLevel(id));
  await p.store.idle();
};

/** the page goes away: the listener the store put on `pagehide` runs (what a browser does) */
export function withPageEvents<T>(body: (leave: () => void) => Promise<T>): Promise<T> {
  const listeners = new Map<string, () => void>();
  const g = globalThis as unknown as { addEventListener?: unknown; removeEventListener?: unknown };
  const before = { add: g.addEventListener, remove: g.removeEventListener };
  g.addEventListener = (type: string, fn: () => void) => void listeners.set(type, fn);
  g.removeEventListener = (type: string) => void listeners.delete(type);
  return body(() => listeners.get('pagehide')?.()).finally(() => {
    if (before.add === undefined) delete g.addEventListener;
    else g.addEventListener = before.add;
    if (before.remove === undefined) delete g.removeEventListener;
    else g.removeEventListener = before.remove;
  });
}

/** An engine whose answer to "Clear the counts" is held until the test lets it go, and whose exposure can be
 *  made to report a day by hand. */
export class HeldEngine extends FakeEngine {
  private gate: (() => void) | null = null;
  holdReset = false;
  /** a reset has arrived and is being held */
  waiting = false;

  /** the held reset is answered */
  releaseReset(): void {
    this.holdReset = false;
    this.waiting = false;
    this.gate?.();
    this.gate = null;
  }

  override async reset(): Promise<ExposureState> {
    if (this.holdReset) {
      this.waiting = true;
      await new Promise<void>((resolve) => { this.gate = resolve; });
    }
    return super.reset();
  }

  /** a stop that the engine has not answered: the test ends the exposure itself (`finish`) */
  override stop(): void {
    this.calls.push({ name: 'stop', args: [] });
  }

  /** the held exposure reports that it has reached `day` (a progress report) */
  report(day: number): void {
    this.day = day;
    this.open?.options?.onProgress?.(this.state());
  }
}

/**
 * An engine that can be REPLACED, as the app's resilient engine is when its worker dies: from the moment of the
 * swap a fresh engine counts, with every telescope at its own day 0 whatever the old one had reached, and
 * `generation` says so. `inner` makes a real (or fake) engine each time.
 */
export class Replaceable implements Engine {
  generation = 0;
  private current: Engine;
  private config: EngineConfig | null = null;
  private placements: Placement[] = [];
  /** the next exposure finds the old engine dead: the swap happens inside it, as it does in the app */
  failNextExpose = false;

  constructor(private readonly make: () => Engine) {
    this.current = make();
  }

  /** the old engine is gone; a new one stands where it stood, every telescope at its own day 0 */
  async swap(): Promise<void> {
    this.current.dispose();
    this.current = this.make();
    this.generation++;
    if (this.config) await this.current.configure(this.config);
    await this.current.setPlacements(this.placements);
  }

  async configure(config: EngineConfig): Promise<void> {
    this.config = config;
    this.placements = [];
    await this.current.configure(config);
  }

  async setPlacements(placements: Placement[]): Promise<ExposureState> {
    const state = await this.current.setPlacements(placements);
    this.placements = placements.map((p) => ({ ...p, position: [...p.position] as Placement['position'] }));
    return state;
  }

  async expose(days: number, options?: ExposeOptions): Promise<ExposureState> {
    if (this.failNextExpose) {
      this.failNextExpose = false;
      await this.swap();
    }
    return this.current.expose(days, options);
  }

  stop(): void {
    this.current.stop();
  }

  setBarometer(on: boolean): Promise<ExposureState> {
    return this.current.setBarometer(on);
  }

  hypothesis(h: Parameters<Engine['hypothesis']>[0]): ReturnType<Engine['hypothesis']> {
    return this.current.hypothesis(h);
  }

  reconstruct(): ReturnType<Engine['reconstruct']> {
    return this.current.reconstruct();
  }

  reset(): Promise<ExposureState> {
    return this.current.reset();
  }

  dispose(): void {
    this.current.dispose();
  }
}

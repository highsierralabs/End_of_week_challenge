// The engine the app hands the store: a worker engine that falls back to the same-thread engine
// when its worker is dead, and says nothing about it.
import { describe, expect, it, vi } from 'vitest';
import { createResilientEngine, isWorkerFailure, type EngineFactories } from '../../src/app/engine';
import type { Engine, EngineConfig, ExposureState, Placement } from '../../src/contracts';

const state = (day: number): ExposureState => ({ day, detectorDays: day, muons: day * 10, pressureAnomalyHpa: 0, images: [], peaks: [] });
const config = { seed: 7, weather: false, barometer: true } as unknown as EngineConfig;
const pl = (id: string): Placement => ({ id, padId: 'p', position: [0, 0, 0], azimuthDeg: 0, tiltDeg: 0, size: 'standard' });
const dead = () => new Error('engine worker failed: could not start');

function fakeEngine(name: string, failWith: Error | null = null) {
  const calls: string[] = [];
  /** the number of days each expose asked for */
  const exposed: number[] = [];
  const run = <T>(label: string, value: T): Promise<T> => {
    calls.push(label);
    return failWith ? Promise.reject(failWith) : Promise.resolve(value);
  };
  const engine: Engine = {
    configure: vi.fn(() => run(`${name}.configure`, undefined)),
    setPlacements: vi.fn(() => run(`${name}.setPlacements`, state(0))),
    expose: vi.fn((days: number) => {
      exposed.push(days);
      return run(`${name}.expose`, state(days));
    }),
    stop: vi.fn(() => {
      calls.push(`${name}.stop`);
    }),
    setBarometer: vi.fn(() => run(`${name}.setBarometer`, state(0))),
    hypothesis: vi.fn(() => run(`${name}.hypothesis`, { sigma: 5, logLikelihoodRatio: 12 })),
    reconstruct: vi.fn(() => run(`${name}.reconstruct`, {} as never)),
    reset: vi.fn(() => run(`${name}.reset`, state(0))),
    dispose: vi.fn(() => {
      calls.push(`${name}.dispose`);
    }),
  };
  return { engine, calls, exposed };
}

function setup(workerFails: Error | null = null, constructorThrows = false) {
  const worker = fakeEngine('worker', workerFails);
  const local = fakeEngine('local');
  const fallbacks: unknown[] = [];
  const factories: EngineFactories = {
    worker: () => {
      if (constructorThrows) throw new Error('Worker is not defined');
      return worker.engine;
    },
    local: () => local.engine,
  };
  const engine = createResilientEngine(factories, (reason) => fallbacks.push(reason));
  return { engine, worker, local, fallbacks };
}

describe('the resilient engine', () => {
  it('uses the worker when it works, and never makes the local engine', async () => {
    const make = vi.fn();
    const w = fakeEngine('worker');
    const engine = createResilientEngine({ worker: () => w.engine, local: make });
    await engine.configure(config);
    expect(await engine.expose(3)).toEqual(state(3));
    expect(engine.kind).toBe('worker');
    expect(make).not.toHaveBeenCalled();
  });

  it('uses the local engine at once when a worker cannot be made', async () => {
    const { engine, local, fallbacks } = setup(null, true);
    expect(engine.kind).toBe('local');
    expect(fallbacks).toHaveLength(1);
    await engine.configure(config);
    expect(local.calls).toEqual(['local.configure']);
  });

  it('moves to the local engine when the first call finds the worker dead, and runs that call again', async () => {
    const { engine, worker, local, fallbacks } = setup(dead());
    await engine.configure(config);
    expect(engine.kind).toBe('local');
    expect(fallbacks).toHaveLength(1);
    expect(worker.engine.dispose).toHaveBeenCalledTimes(1);
    expect(local.calls).toEqual(['local.configure']);
  });

  it('puts the new engine where the old one stood: configuration, telescopes and the barometer', async () => {
    // the worker works for a while, then dies
    const w = fakeEngine('worker2');
    const l = fakeEngine('local2');
    let alive = true;
    const flaky: Engine = {
      ...w.engine,
      expose: vi.fn(() => (alive ? Promise.resolve(state(1)) : Promise.reject(dead()))),
    };
    const e = createResilientEngine({ worker: () => flaky, local: () => l.engine });
    await e.configure({ ...config, barometer: true } as EngineConfig);
    await e.setPlacements([pl('A'), pl('B')]);
    await e.setBarometer(false);
    await e.expose(1);
    alive = false;
    const after = await e.expose(2);
    expect(after).toEqual(state(2));
    expect(l.calls).toEqual(['local2.configure', 'local2.setPlacements', 'local2.setBarometer', 'local2.expose']);
    expect(e.kind).toBe('local');
  });

  it('moves only once when several calls fail together', async () => {
    const make = vi.fn();
    const w = fakeEngine('w', dead());
    const l = fakeEngine('l');
    const factories: EngineFactories = { worker: () => w.engine, local: () => (make(), l.engine) };
    const e = createResilientEngine(factories);
    await Promise.all([e.configure(config), e.hypothesis({ center: [0, 0, 0], radiusM: 1, sign: 'void' }), e.reconstruct()]);
    expect(make).toHaveBeenCalledTimes(1);
    expect(l.calls.filter((c) => c === 'l.configure')).toHaveLength(1);
  });

  it('lets an ordinary error through untouched, without moving', async () => {
    const { engine, local, fallbacks } = setup(new Error('no detectors placed'));
    await expect(engine.expose(1)).rejects.toThrow('no detectors placed');
    expect(engine.kind).toBe('worker');
    expect(fallbacks).toHaveLength(0);
    expect(local.calls).toEqual([]);
  });

  it('does not hide a failure of the local engine itself', async () => {
    const l = fakeEngine('l', dead());
    const e = createResilientEngine({ worker: () => { throw new Error('no worker'); }, local: () => l.engine });
    await expect(e.configure(config)).rejects.toThrow('engine worker failed');
  });

  it('sends stop and dispose to whichever engine is current', async () => {
    const { engine, worker, local } = setup(dead());
    engine.stop();
    expect(worker.engine.stop).toHaveBeenCalledTimes(1);
    await engine.configure(config);
    engine.stop();
    expect(local.engine.stop).toHaveBeenCalledTimes(1);
    engine.dispose();
    expect(local.engine.dispose).toHaveBeenCalledTimes(1);
  });

  it('does not start a replacement after dispose', async () => {
    const make = vi.fn();
    const w = fakeEngine('w', dead());
    const e = createResilientEngine({ worker: () => w.engine, local: make });
    e.dispose();
    await expect(e.configure(config)).rejects.toThrow('engine disposed');
    expect(make).not.toHaveBeenCalled();
  });
});

describe('isWorkerFailure', () => {
  it('knows the client\'s own message and nothing else', () => {
    expect(isWorkerFailure(new Error('engine worker failed: x'))).toBe(true);
    expect(isWorkerFailure(new Error('engine disposed'))).toBe(false);
    expect(isWorkerFailure('engine worker failed')).toBe(false);
    expect(isWorkerFailure(null)).toBe(false);
  });
});

describe('the spare engine is loaded only when it is needed', () => {
  it('is not made when the worker works, and not even when the worker cannot start until a call needs it', async () => {
    const l = fakeEngine('local');
    const make = vi.fn(async () => l.engine);
    const e = createResilientEngine({ worker: () => { throw new Error('Worker is not defined'); }, local: make });
    expect(e.kind).toBe('local');
    expect(make).not.toHaveBeenCalled();
    await e.configure(config);
    await e.setPlacements([pl('A')]);
    expect(make).toHaveBeenCalledTimes(1);
    expect(l.calls).toEqual(['local.configure', 'local.setPlacements']);
  });

  it('waits for the code to load when the worker dies on the first call, and replays what is needed', async () => {
    const w = fakeEngine('worker', dead());
    const l = fakeEngine('local');
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const e = createResilientEngine({ worker: () => w.engine, local: async () => { await gate; return l.engine; } });
    const done = e.configure(config);
    release();
    await done;
    expect(e.kind).toBe('local');
    expect(l.calls).toEqual(['local.configure']);
  });

  it('stop and dispose are safe before anything has loaded', () => {
    const e = createResilientEngine({ worker: () => { throw new Error('no worker'); }, local: async () => fakeEngine('l').engine });
    expect(() => { e.stop(); e.dispose(); }).not.toThrow();
  });
});

/** a worker that works until told otherwise, then fails every call the way the client does */
function dyingWorker() {
  const w = fakeEngine('worker');
  let alive = true;
  const guard = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => (...args: A): Promise<R> =>
    (alive ? fn(...args) : Promise.reject(dead()));
  const engine: Engine = {
    ...w.engine,
    configure: guard(w.engine.configure),
    setPlacements: guard(w.engine.setPlacements),
    expose: guard(w.engine.expose),
    setBarometer: guard(w.engine.setBarometer),
    hypothesis: guard(w.engine.hypothesis),
    reconstruct: guard(w.engine.reconstruct),
    reset: guard(w.engine.reset),
  };
  return { engine, calls: w.calls, kill: () => { alive = false; } };
}

/** a local engine that arrives when the test lets it */
function slowLocal() {
  const l = fakeEngine('local');
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  let asked = 0;
  return { l, release, factory: async () => { asked++; await gate; return l.engine; }, asked: () => asked };
}

describe('the move from the worker to the same-thread engine', () => {
  it('runs a count that was not stopped once, in full, on the new engine', async () => {
    const w = dyingWorker();
    const s = slowLocal();
    const e = createResilientEngine({ worker: () => w.engine, local: s.factory });
    await e.configure(config);
    await e.setPlacements([pl('A')]);
    w.kill();
    const counted = e.expose(30);
    expect(e.phase).toBe('worker');
    await Promise.resolve();
    s.release();
    expect(await counted).toEqual(state(30));
    expect(s.l.exposed).toEqual([30]);
    expect(e.phase).toBe('local');
    expect(e.kind).toBe('local');
  });

  it('does not run a count that was stopped while the new engine was still loading', async () => {
    const w = dyingWorker();
    const s = slowLocal();
    const e = createResilientEngine({ worker: () => w.engine, local: s.factory });
    await e.configure(config);
    await e.setPlacements([pl('A'), pl('B')]);
    w.kill();
    const counted = e.expose(100);
    await new Promise((r) => setTimeout(r, 0));
    expect(e.phase).toBe('swapping');
    e.stop();
    s.release();
    const final = await counted;
    // nothing was counted on the new engine, and it says so: its own state, day 0
    expect(s.l.exposed).toEqual([0]);
    expect(final).toEqual(state(0));
    expect(e.phase).toBe('local');
    // the new engine was told what the old one stood on, and nothing more
    expect(s.l.calls).toEqual(['local.configure', 'local.setPlacements', 'local.expose']);
  });

  it('does not run a count that was stopped just before the failure was seen', async () => {
    const w = dyingWorker();
    const s = slowLocal();
    s.release();
    const e = createResilientEngine({ worker: () => w.engine, local: s.factory });
    await e.configure(config);
    w.kill();
    const counted = e.expose(50);
    e.stop();
    expect(await counted).toEqual(state(0));
    expect(s.l.exposed).toEqual([0]);
  });

  it('a stop pressed after the move reaches the new engine, and a later count runs normally', async () => {
    const w = dyingWorker();
    const s = slowLocal();
    s.release();
    const e = createResilientEngine({ worker: () => w.engine, local: s.factory });
    await e.configure(config);
    w.kill();
    await e.setPlacements([pl('A')]);
    e.stop();
    expect(s.l.engine.stop).toHaveBeenCalledTimes(1);
    expect(await e.expose(5)).toEqual(state(5));
    expect(s.l.exposed).toEqual([5]);
  });

  it('a call that arrives during the move waits for it and runs once, on the new engine', async () => {
    const w = dyingWorker();
    const s = slowLocal();
    const e = createResilientEngine({ worker: () => w.engine, local: s.factory });
    await e.configure(config);
    await e.setPlacements([pl('A')]);
    w.kill();
    const first = e.expose(3);
    await new Promise((r) => setTimeout(r, 0));
    expect(e.phase).toBe('swapping');
    const second = e.expose(4);
    s.release();
    await Promise.all([first, second]);
    expect(s.l.exposed).toEqual([3, 4]);
    expect(s.asked()).toBe(1);
  });

  it('keeps asking the worker no more once it has moved', async () => {
    const w = dyingWorker();
    const s = slowLocal();
    s.release();
    const e = createResilientEngine({ worker: () => w.engine, local: s.factory });
    await e.configure(config);
    w.kill();
    await e.expose(1);
    const before = w.calls.length;
    await e.expose(2);
    await e.hypothesis({ center: [0, 0, 0], radiusM: 1, sign: 'void' });
    expect(w.calls.length).toBe(before);
  });

  it('a spare that cannot be loaded leaves the error to the caller, and the next call may try again', async () => {
    const w = dyingWorker();
    const l = fakeEngine('local');
    let tries = 0;
    const e = createResilientEngine({
      worker: () => w.engine,
      local: async () => {
        tries++;
        if (tries === 1) throw new Error('chunk failed to load');
        return l.engine;
      },
    });
    await e.configure(config);
    w.kill();
    await expect(e.expose(2)).rejects.toThrow('chunk failed to load');
    expect(e.phase).toBe('worker');
    expect(await e.expose(2)).toEqual(state(2));
    expect(tries).toBe(2);
  });
});

describe('closing the engine while it moves or loads', () => {
  it('disposes a replacement that arrives after dispose, and never tells it anything', async () => {
    const w = dyingWorker();
    const s = slowLocal();
    const e = createResilientEngine({ worker: () => w.engine, local: s.factory });
    await e.configure(config);
    await e.setPlacements([pl('A')]);
    w.kill();
    const counted = e.expose(10);
    await new Promise((r) => setTimeout(r, 0));
    e.dispose();
    s.release();
    await expect(counted).rejects.toThrow('engine disposed');
    expect(s.l.calls).toEqual(['local.dispose']);
    expect(e.phase).toBe('disposed');
  });

  it('refuses every call after dispose, on either engine', async () => {
    const { engine, local } = setup();
    engine.dispose();
    await expect(engine.configure(config)).rejects.toThrow('engine disposed');
    await expect(engine.expose(1)).rejects.toThrow('engine disposed');
    expect(local.calls).toEqual([]);
  });

  it('with no worker at all: a spare that arrives after dispose is disposed and configure never runs on it', async () => {
    const s = slowLocal();
    const e = createResilientEngine({ worker: () => { throw new Error('no worker'); }, local: s.factory });
    const pending = e.configure(config);
    await new Promise((r) => setTimeout(r, 0));
    expect(s.asked()).toBe(1);
    e.dispose();
    s.release();
    await expect(pending).rejects.toThrow('engine disposed');
    expect(s.l.calls).toEqual(['local.dispose']);
  });

  it('with no worker at all: a count stopped before the spare has loaded counts nothing', async () => {
    const s = slowLocal();
    const e = createResilientEngine({ worker: () => { throw new Error('no worker'); }, local: s.factory });
    const counted = e.expose(20);
    e.stop();
    s.release();
    expect(await counted).toEqual(state(0));
    expect(s.l.exposed).toEqual([0]);
  });
});

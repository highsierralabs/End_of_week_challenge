// The store's scenarios behind a light index (T13 Rev 4): the index is known at once, a
// scenario's file loads only when it is opened, a late file does not overturn a newer choice, and
// an index that names a scenario its file no longer exports is an error naming the file.
import { describe, expect, it } from 'vitest';
import { type ScenarioDef } from '../../src/contracts/scenario';
import { type Scene } from '../../src/contracts/scene';
import { type SimCommand } from '../../src/contracts/sim';
import { eagerScenarioSource, entryOf, lazyScenarioSource, type ScenarioEntry } from '../../src/state/scenario-source';
import { buildStore } from '../../src/state/store';
import { FakeClient, tick } from './fake-client';
import { small, solarSystemLike } from './fixtures';

const def = (id: string, order: number, build: () => Scene, warp = 3600): ScenarioDef => ({
  id, title: `Title ${id}`, caption: `Caption ${id}`, blurb: 'A long paragraph.', group: 'orbits', order, needs: id === 'b' ? ['tde'] : [], warp, build,
});
const A = def('a', 20, () => small);
const B = def('b', 10, solarSystemLike, 1e6);

/** Two files, each loaded by hand: `release(file)` lets its import resolve. */
function deferredFiles(): { loaders: Record<string, () => Promise<unknown>>; release(file: string): void; calls: string[] } {
  const waits = new Map<string, () => void>();
  const calls: string[] = [];
  const mods: Record<string, unknown> = { './one/scenarios.ts': { scenarios: [A] }, './two/scenarios.ts': { scenarios: [B] } };
  const loaders: Record<string, () => Promise<unknown>> = {};
  for (const file of Object.keys(mods)) {
    loaders[file] = () => {
      calls.push(file);
      return new Promise((resolve) => waits.set(file, () => resolve(mods[file])));
    };
  }
  return { loaders, calls, release: (file) => waits.get(file)?.() };
}

const index: Record<string, readonly ScenarioEntry[]> = { './one/scenarios.ts': [entryOf(A)], './two/scenarios.ts': [entryOf(B)] };
const loadsOf = (client: FakeClient): Scene[] => client.sent.filter((c): c is Extract<SimCommand, { type: 'load' }> => c.type === 'load').map((c) => c.scene);

describe('scenario sources', () => {
  it('index everything but the blurb and build, sorted by order', () => {
    const src = eagerScenarioSource([A, B]);
    expect(src.index.map((e) => e.id)).toEqual(['b', 'a']);
    expect(src.index[0]).toEqual({ id: 'b', title: 'Title b', caption: 'Caption b', group: 'orbits', order: 10, needs: ['tde'], warp: 1e6 });
    expect('build' in src.index[0]!).toBe(false);
    expect(src.loaded('a')).toBe(A);
  });

  it('load a scenario file only when one of its scenarios is wanted, once', async () => {
    const files = deferredFiles();
    const src = lazyScenarioSource(index, files.loaders);
    expect(src.index.map((e) => e.title)).toEqual(['Title b', 'Title a']);
    expect(files.calls).toEqual([]);
    expect(src.loaded('a')).toBeNull();
    const first = src.load('a');
    const second = src.load('a');
    files.release('./one/scenarios.ts');
    expect(await first).toBe(A);
    expect(await second).toBe(A);
    expect(files.calls).toEqual(['./one/scenarios.ts']);
    expect(src.loaded('a')).toBe(A);
    expect(await src.load('nowhere')).toBeNull();
  });

  it('refuse a file that no longer exports a scenario its index names, naming the file', async () => {
    const src = lazyScenarioSource({ './one/scenarios.ts': [entryOf(A), { ...entryOf(B), id: 'gone' }] }, { './one/scenarios.ts': async () => ({ scenarios: [A] }) });
    await expect(src.load('a')).rejects.toThrow(/one\/scenarios\.ts.*"gone"/);
  });

  it('let the store open a scenario whose file is still on its way', async () => {
    const files = deferredFiles();
    const client = new FakeClient();
    const store = buildStore(client, { scenarios: lazyScenarioSource(index, files.loaders), storage: null });
    expect(store.scenarioIndex.map((e) => e.id)).toEqual(['b', 'a']);
    store.openScenario('b');
    expect(loadsOf(client)).toHaveLength(0);
    files.release('./two/scenarios.ts');
    await tick();
    await store.settled();
    expect(store.scenario.value).toBe('b');
    expect(store.time.value.warp).toBe(1e6);
    expect(loadsOf(client)).toHaveLength(1);
  });

  it('let a newer choice win over a scenario file that arrives late', async () => {
    const files = deferredFiles();
    const client = new FakeClient();
    const store = buildStore(client, { scenarios: lazyScenarioSource(index, files.loaders), storage: null });
    store.openScenario('b');
    store.loadScene(small);
    files.release('./two/scenarios.ts');
    await tick();
    await store.settled();
    expect(store.scenario.value).toBeNull();
    expect(loadsOf(client)).toHaveLength(1);
  });
});

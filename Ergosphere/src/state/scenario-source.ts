// Where the store finds its scenarios (plan T13 Rev 4): a light index that is known at once (ids,
// titles, groups, order, needs, warps), and the full definitions, with their `build` and every
// module it imports (the known holes' data, the orbit helpers), loaded on demand, one scenario
// file at a time. The catalog and boot read the index; only opening a scenario loads its file.
//
// The one thing to know before changing anything: an index entry and the definition its file
// exports must agree, or the catalog offers a scene that is not what opens. `lazyScenarioSource`
// checks every file it loads against its entries and refuses a file that no longer exports an id
// its index names, naming the file, as the registry does everywhere (src/registry/collect.ts).
import { type ScenarioDef } from '../contracts/scenario';
import { collect } from '../registry/collect';

/** A scenario as the catalog and boot need it before its code has loaded: everything but the blurb and `build`. */
export type ScenarioEntry = Omit<ScenarioDef, 'build' | 'blurb'>;

/** The scenarios a store can open. */
export interface ScenarioSource {
  /** Every scenario, sorted by `order` and then `id`. Known before any definition has loaded. */
  readonly index: readonly ScenarioEntry[];
  /** The full definition if its file has loaded, else null (also for an unknown id). */
  loaded(id: string): ScenarioDef | null;
  /** The full definition, loading its file the first time. Null for an id the index does not have; rejects when the file cannot be loaded. */
  load(id: string): Promise<ScenarioDef | null>;
}

/** The index entry of a definition: the same object less its blurb and `build`. */
export function entryOf(def: ScenarioDef): ScenarioEntry {
  const { build: _build, blurb: _blurb, ...entry } = def;
  return entry;
}

const byOrder = (a: ScenarioEntry, b: ScenarioEntry): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** A source over definitions already in memory (tests, and any caller that has them all). */
export function eagerScenarioSource(defs: readonly ScenarioDef[]): ScenarioSource {
  const byId = new Map(defs.map((d) => [d.id, d] as const));
  const index = defs.map(entryOf).sort(byOrder);
  return {
    index,
    loaded: (id) => byId.get(id) ?? null,
    load: (id) => Promise.resolve(byId.get(id) ?? null),
  };
}

/**
 * A source over an index keyed by scenario file and one loader per file (a non-eager
 * `import.meta.glob` of the same pattern as src/registry/scenarios.ts). A file the index lists but
 * no loader has is left out. A failed load may be tried again.
 */
export function lazyScenarioSource(index: Readonly<Record<string, readonly ScenarioEntry[]>>, loaders: Readonly<Record<string, () => Promise<unknown>>>): ScenarioSource {
  const fileOf = new Map<string, string>();
  const entries: ScenarioEntry[] = [];
  for (const [file, list] of Object.entries(index)) {
    if (!loaders[file]) continue;
    for (const e of list) {
      fileOf.set(e.id, file);
      entries.push(e);
    }
  }
  entries.sort(byOrder);
  const done = new Map<string, ScenarioDef>();
  const pending = new Map<string, Promise<void>>();
  const loadFile = (file: string): Promise<void> => {
    let p = pending.get(file);
    if (!p) {
      p = loaders[file]!().then((mod) => {
        const defs = collect<ScenarioDef>({ [file]: mod }, 'scenarios');
        for (const d of defs) if (fileOf.get(d.id) === file) done.set(d.id, d);
        for (const e of index[file] ?? []) {
          if (!done.has(e.id)) throw new Error(`${file}: the index names scenario "${e.id}" but the file no longer exports it`);
        }
      });
      p.catch(() => pending.delete(file));
      pending.set(file, p);
    }
    return p;
  };
  return {
    index: entries,
    loaded: (id) => done.get(id) ?? null,
    async load(id) {
      const ready = done.get(id);
      if (ready) return ready;
      const file = fileOf.get(id);
      if (file === undefined) return null;
      await loadFile(file);
      return done.get(id) ?? null;
    },
  };
}

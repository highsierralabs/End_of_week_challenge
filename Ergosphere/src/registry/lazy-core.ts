// The lazy registry (Rev 2 of plan T00, backlog D6): panels and pointer tools whose code loads on
// first use, described until then by the manifest (`manifest.ts`). Pure: the globs and the
// manifest module are joined in `lazy.ts`, so tests can build one from a scan.
//
// The one thing to know before changing anything: `has` and the lists answer from the manifest
// alone, so they are right before any plug-in's code has loaded. A loaded module is checked
// against the manifest: a panel or tool the manifest named but the module no longer exports is an
// error that names the file, never a silent skip, as everywhere else in this folder.
import { type PanelDef, type ToolDef } from '../contracts/ui';
import { collect } from './collect';
import { type PanelEntry, type RegistryManifest, type ToolEntry } from './manifest';

/** A dynamic import, as a non-eager `import.meta.glob` gives one per file. */
export type Loader = () => Promise<unknown>;

export interface LazyLoaders {
  readonly panels: Readonly<Record<string, Loader>>;
  readonly tools: Readonly<Record<string, Loader>>;
}

export interface LazyRegistry {
  /** Every panel, sorted by `order` and then `id`. */
  readonly panels: readonly PanelEntry[];
  /** Every pointer tool, sorted by `order` and then `id`. */
  readonly tools: readonly ToolEntry[];
  /** Ids of the worker's systems (their code runs in the worker only). */
  readonly systemIds: readonly string[];
  /** Ids of every physics note. */
  readonly noteIds: ReadonlySet<string>;
  /** True for the id of any panel, tool or worker system in the build, loaded or not. */
  has(id: string): boolean;
  /** The panel's full definition, loading its file the first time. Rejects for an unknown id. */
  loadPanel(id: string): Promise<PanelDef>;
  /** The panel's full definition if its file has loaded, else null. */
  loadedPanel(id: string): PanelDef | null;
  loadTool(id: string): Promise<ToolDef>;
  loadedTool(id: string): ToolDef | null;
}

const byOrder = <T extends { id: string; order: number }>(a: T, b: T): number => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * One kind's loader: which file holds each id, a promise per file (cleared on failure, so a
 * dropped connection can be retried), and the definitions of the files that have arrived.
 */
function loaderFor<D extends { id: string }>(fileOf: ReadonlyMap<string, string>, loaders: Readonly<Record<string, Loader>>, exportName: string, kind: string) {
  const pending = new Map<string, Promise<readonly D[]>>();
  const loaded = new Map<string, D>();
  const loadFile = (file: string): Promise<readonly D[]> => {
    let p = pending.get(file);
    if (!p) {
      p = loaders[file]!().then((mod) => {
        const defs = collect<D & { order?: number }>({ [file]: mod }, exportName);
        for (const d of defs) loaded.set(d.id, d);
        return defs;
      });
      p.catch(() => pending.delete(file));
      pending.set(file, p);
    }
    return p;
  };
  return {
    async load(id: string): Promise<D> {
      const file = fileOf.get(id);
      if (file === undefined) throw new Error(`No ${kind} "${id}" is registered.`);
      const done = loaded.get(id);
      if (done) return done;
      await loadFile(file);
      const def = loaded.get(id);
      if (!def) throw new Error(`${file}: the manifest names ${kind} "${id}" but the file no longer exports it`);
      return def;
    },
    loaded: (id: string): D | null => loaded.get(id) ?? null,
  };
}

/** The lazy registry of a manifest and the loaders of a non-eager glob per kind. A file the manifest lists but no loader has is left out. */
export function createLazyRegistry(manifest: RegistryManifest, loaders: LazyLoaders): LazyRegistry {
  const panelFile = new Map<string, string>();
  const toolFile = new Map<string, string>();
  const panels: PanelEntry[] = [];
  const tools: ToolEntry[] = [];
  for (const [file, entries] of Object.entries(manifest.panels)) {
    if (!loaders.panels[file]) continue;
    for (const e of entries) { panelFile.set(e.id, file); panels.push(e); }
  }
  for (const [file, entries] of Object.entries(manifest.tools)) {
    if (!loaders.tools[file]) continue;
    for (const e of entries) { toolFile.set(e.id, file); tools.push(e); }
  }
  panels.sort(byOrder);
  tools.sort(byOrder);
  const systemIds = Object.values(manifest.systems).flat();
  const noteIds = new Set(Object.values(manifest.notes).flat());
  const features = new Set<string>([...systemIds, ...panelFile.keys(), ...toolFile.keys()]);
  const panelLoader = loaderFor<PanelDef>(panelFile, loaders.panels, 'panels', 'panel');
  const toolLoader = loaderFor<ToolDef>(toolFile, loaders.tools, 'tools', 'tool');
  return {
    panels,
    tools,
    systemIds,
    noteIds,
    has: (id) => features.has(id),
    loadPanel: panelLoader.load,
    loadedPanel: panelLoader.loaded,
    loadTool: toolLoader.load,
    loadedTool: toolLoader.loaded,
  };
}

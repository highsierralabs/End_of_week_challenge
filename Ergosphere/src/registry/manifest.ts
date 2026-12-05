// The registry's manifest (Rev 2 of plan T00, backlog D6): what the app must know about the
// plug-ins before their code has loaded. For each panel, tool, worker system and note file, the
// ids and the few fields the shell draws (a panel's title, dock, order and icon; a tool's title,
// order, icon and whether it has a palette). The panels' and tools' code then loads on first use,
// and the systems' code never loads on the main thread at all: it runs in the worker.
//
// The one thing to know before changing anything: nobody writes a manifest by hand. vite.config.ts
// imports `scan.ts` in Node at build time (and when the dev server starts) and serves
// `manifestOf(scan)` as the module `virtual:ergosphere-registry`, so adding a plug-in file is still
// all it takes to plug in. A file that lacks its export or repeats an id fails the build, naming
// the file, through the same `collect` the eager lists use.
import { type Dock, type PanelDef, type ToolDef } from '../contracts/ui';
import { collect } from './collect';

/** A panel as the shell needs it before its component has loaded. */
export interface PanelEntry {
  readonly id: string;
  readonly title: string;
  readonly order: number;
  readonly dock: Dock;
  readonly icon?: string;
}

/** A pointer tool as the top bar needs it before its code has loaded. */
export interface ToolEntry {
  readonly id: string;
  readonly title: string;
  readonly order: number;
  readonly icon?: string;
  /** True when the tool shows a palette while it is in hand. */
  readonly palette: boolean;
}

/**
 * Each map is keyed by the plug-in file, spelled as the globs in this folder spell it
 * (`../ui/catalog/panel.tsx`), so a lazy glob's loader and its entries meet by key.
 */
export interface RegistryManifest {
  readonly panels: Readonly<Record<string, readonly PanelEntry[]>>;
  readonly tools: Readonly<Record<string, readonly ToolEntry[]>>;
  readonly systems: Readonly<Record<string, readonly string[]>>;
  readonly notes: Readonly<Record<string, readonly string[]>>;
}

/** The eager modules of every plug-in file by kind, as `scan.ts` finds them. */
export interface RegistryScan {
  readonly panels: Record<string, unknown>;
  readonly tools: Record<string, unknown>;
  readonly systems: Record<string, unknown>;
  readonly notes: Record<string, unknown>;
}

function byFile<T extends { id: string }, E>(modules: Record<string, unknown>, exportName: string, entry: (def: T) => E): Record<string, E[]> {
  // The whole set through `collect` first: a missing export or an id used twice throws, naming the file.
  collect<T>(modules, exportName);
  const out: Record<string, E[]> = {};
  for (const file of Object.keys(modules).sort()) out[file] = collect<T>({ [file]: modules[file] }, exportName).map(entry);
  return out;
}

/** The manifest of a scan. Plain data, so it can be written into the bundle as JSON. */
export function manifestOf(scan: RegistryScan): RegistryManifest {
  return {
    panels: byFile<PanelDef, PanelEntry>(scan.panels, 'panels', (p) => ({ id: p.id, title: p.title, order: p.order, dock: p.dock, ...(p.icon !== undefined ? { icon: p.icon } : {}) })),
    tools: byFile<ToolDef, ToolEntry>(scan.tools, 'tools', (t) => ({ id: t.id, title: t.title, order: t.order, ...(t.icon !== undefined ? { icon: t.icon } : {}), palette: typeof t.palette === 'function' })),
    systems: byFile<{ id: string }, string>(scan.systems, 'systems', (s) => s.id),
    notes: byFile<{ id: string }, string>(scan.notes, 'notes', (n) => n.id),
  };
}

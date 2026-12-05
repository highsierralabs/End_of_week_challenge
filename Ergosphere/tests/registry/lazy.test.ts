// The lazy registry and its manifest (plan T00 Rev 2, backlog D6): the manifest describes every
// plug-in exactly as the eager lists do, `has` answers from it before any code has loaded, and a
// panel or tool loads on demand into the same definition the eager list holds.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type PanelDef } from '../../src/contracts/ui';
import { createLazyRegistry, type Loader } from '../../src/registry/lazy-core';
import { manifestOf, type RegistryManifest } from '../../src/registry/manifest';
import { notes } from '../../src/registry/notes';
import { panels } from '../../src/registry/panels';
import { scan } from '../../src/registry/scan';
import { systems } from '../../src/registry/systems';
import { tools } from '../../src/registry/tools';

/** Loaders over the scan's modules, counting the loads, as a non-eager glob would give them. */
function loadersOf(modules: Record<string, unknown>, counts: Map<string, number>): Record<string, Loader> {
  return Object.fromEntries(Object.entries(modules).map(([file, mod]) => [file, () => {
    counts.set(file, (counts.get(file) ?? 0) + 1);
    return Promise.resolve(mod);
  }]));
}

describe('manifestOf', () => {
  const manifest = manifestOf(scan);

  it('describes every panel as the eager list does, without its component', () => {
    const fromManifest = Object.values(manifest.panels).flat().sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
    expect(fromManifest).toEqual(panels.map((p) => ({ id: p.id, title: p.title, order: p.order, dock: p.dock, ...(p.icon !== undefined ? { icon: p.icon } : {}) })));
  });

  it('describes every tool, and whether it has a palette', () => {
    const fromManifest = Object.values(manifest.tools).flat().sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
    expect(fromManifest).toEqual(tools.map((t) => ({ id: t.id, title: t.title, order: t.order, ...(t.icon !== undefined ? { icon: t.icon } : {}), palette: typeof t.palette === 'function' })));
  });

  it('holds the id of every worker system and every note', () => {
    expect(Object.values(manifest.systems).flat().sort()).toEqual(systems.map((s) => s.id).sort());
    expect(Object.values(manifest.notes).flat().sort()).toEqual(notes.map((n) => n.id).sort());
  });

  it('is plain data that survives JSON, as the build writes it', () => {
    expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest);
  });

  it('refuses a file without its list, and an id used twice, naming the files', () => {
    const empty = { panels: {}, tools: {}, systems: {}, notes: {} };
    expect(() => manifestOf({ ...empty, panels: { './a/panel.tsx': {} } })).toThrow(/a\/panel\.tsx.*"panels"/);
    const def = { id: 'same', title: 'Same', order: 0, dock: 'left', component: () => null };
    expect(() => manifestOf({ ...empty, panels: { './a/panel.tsx': { panels: [def] }, './b/panel.tsx': { panels: [def] } } })).toThrow(/b\/panel\.tsx.*"same".*a\/panel\.tsx/);
  });
});

describe('createLazyRegistry', () => {
  const manifest = manifestOf(scan);

  it('answers has() for every system, panel and tool before anything has loaded', () => {
    const counts = new Map<string, number>();
    const reg = createLazyRegistry(manifest, { panels: loadersOf(scan.panels, counts), tools: loadersOf(scan.tools, counts) });
    for (const id of [...systems.map((s) => s.id), ...panels.map((p) => p.id), ...tools.map((t) => t.id)]) expect(reg.has(id)).toBe(true);
    expect(reg.has('no-such-feature')).toBe(false);
    expect(reg.panels.map((p) => p.id)).toEqual(panels.map((p) => p.id));
    expect(reg.tools.map((t) => t.id)).toEqual(tools.map((t) => t.id));
    expect([...reg.noteIds].sort()).toEqual(notes.map((n) => n.id).sort());
    expect(counts.size).toBe(0);
    for (const p of panels) expect(reg.loadedPanel(p.id)).toBeNull();
  });

  it('loads a panel or a tool once, into the definition the eager list holds', async () => {
    const counts = new Map<string, number>();
    const reg = createLazyRegistry(manifest, { panels: loadersOf(scan.panels, counts), tools: loadersOf(scan.tools, counts) });
    for (const p of panels) {
      const [a, b] = await Promise.all([reg.loadPanel(p.id), reg.loadPanel(p.id)]);
      expect(a).toBe(p);
      expect(b).toBe(p);
      expect(reg.loadedPanel(p.id)).toBe(p);
    }
    for (const t of tools) expect(await reg.loadTool(t.id)).toBe(t);
    for (const n of counts.values()) expect(n).toBe(1);
  });

  it('rejects an unknown id, and a manifest entry the file no longer exports, naming the file', async () => {
    const def = { id: 'real', title: 'Real', order: 0, dock: 'left', component: () => null } as unknown as PanelDef;
    const stale: RegistryManifest = { panels: { './x/panel.tsx': [{ id: 'gone', title: 'Gone', order: 0, dock: 'left' }] }, tools: {}, systems: {}, notes: {} };
    const reg = createLazyRegistry(stale, { panels: { './x/panel.tsx': () => Promise.resolve({ panels: [def] }) }, tools: {} });
    await expect(reg.loadPanel('nope')).rejects.toThrow(/No panel "nope"/);
    await expect(reg.loadPanel('gone')).rejects.toThrow(/x\/panel\.tsx.*"gone"/);
  });

  it('tries a file again after a failed load (a dropped connection)', async () => {
    const def = { id: 'p', title: 'P', order: 0, dock: 'left', component: () => null } as unknown as PanelDef;
    const m: RegistryManifest = { panels: { './p/panel.tsx': [{ id: 'p', title: 'P', order: 0, dock: 'left' }] }, tools: {}, systems: {}, notes: {} };
    let calls = 0;
    const reg = createLazyRegistry(m, { panels: { './p/panel.tsx': () => (++calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve({ panels: [def] })) }, tools: {} });
    await expect(reg.loadPanel('p')).rejects.toThrow(/offline/);
    expect(await reg.loadPanel('p')).toBe(def);
    expect(calls).toBe(2);
  });

  it('leaves out a file the manifest lists but no loader has, and sorts by order then id', () => {
    const m: RegistryManifest = {
      panels: {
        './b/panel.tsx': [{ id: 'b', title: 'B', order: 5, dock: 'left' }],
        './a/panel.tsx': [{ id: 'a', title: 'A', order: 5, dock: 'left' }, { id: 'first', title: 'F', order: 1, dock: 'right' }],
        './gone/panel.tsx': [{ id: 'gone', title: 'G', order: 0, dock: 'left' }],
      },
      tools: {}, systems: { './s/system.ts': ['s'] }, notes: {},
    };
    const none = (): Promise<unknown> => Promise.resolve({});
    const reg = createLazyRegistry(m, { panels: { './a/panel.tsx': none, './b/panel.tsx': none }, tools: {} });
    expect(reg.panels.map((p) => p.id)).toEqual(['first', 'a', 'b']);
    expect(reg.has('gone')).toBe(false);
    expect(reg.has('s')).toBe(true);
  });
});

describe('the glob patterns', () => {
  // The manifest's keys (scan.ts) must be the lazy loaders' keys (lazy.ts) and the eager lists' files.
  const globs = (file: string): string[] => [...readFileSync(`src/registry/${file}`, 'utf8').matchAll(/import\.meta\.glob\((\[[^\]]*\]|'[^']*')/g)].map((m) => m[1]!);
  const scanGlobs = globs('scan.ts');

  it('are the same in scan.ts, lazy.ts and the eager lists', () => {
    expect(scanGlobs).toHaveLength(4);
    const [panelGlob, toolGlob, systemGlob, noteGlob] = scanGlobs;
    expect(globs('panels.ts')).toEqual([panelGlob]);
    expect(globs('tools.ts')[0]).toBe(toolGlob);
    expect(globs('systems.ts')).toEqual([systemGlob]);
    expect(globs('notes.ts')).toEqual([noteGlob]);
    expect(globs('lazy.ts')).toEqual([panelGlob, toolGlob]);
  });
});

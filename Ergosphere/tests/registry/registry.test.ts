// The plug-in points: that a glob really finds files under vitest, that a malformed plug-in is
// refused by name, and that the real registries load (empty or not) without importing themselves.
import { describe, expect, it } from 'vitest';
import { type RenderLayerDef } from '../../src/contracts/render';
import { collect } from '../../src/registry/collect';
import { layers } from '../../src/registry/layers';
import { notes } from '../../src/registry/notes';
import { panels } from '../../src/registry/panels';
import { scenarios } from '../../src/registry/scenarios';
import { systems } from '../../src/registry/systems';
import { rigs, tools } from '../../src/registry/tools';

describe('collect', () => {
  it('finds plug-in files by glob, with an exclusion, and sorts by order then id', () => {
    const found = collect<RenderLayerDef>(import.meta.glob(['./fixtures/*/layer.ts', '!./fixtures/broken/**'], { eager: true }), 'layers');
    expect(found.map((l) => l.id)).toEqual(['alpha-early', 'beta', 'alpha']);
  });

  it('refuses a matching file that lacks the export, naming the file', () => {
    expect(() => collect(import.meta.glob('./fixtures/*/layer.ts', { eager: true }), 'layers')).toThrow(/broken\/layer\.ts.*"layers"/);
  });

  it('refuses two entries with one id, naming both files', () => {
    const a = { layers: [{ id: 'same', order: 0 }] };
    const b = { layers: [{ id: 'same', order: 1 }] };
    expect(() => collect({ './a.ts': a, './b.ts': b }, 'layers')).toThrow(/b\.ts.*"same".*a\.ts/);
  });

  it('refuses an entry without an id', () => {
    expect(() => collect({ './a.ts': { layers: [{ order: 0 }] } }, 'layers')).toThrow(/no id/);
  });

  it('gives an empty list for no files', () => {
    expect(collect({}, 'layers')).toEqual([]);
  });
});

describe('the registries', () => {
  it('load and hold unique ids', () => {
    for (const list of [layers, systems, panels, tools, rigs, scenarios, notes]) {
      expect(Array.isArray(list)).toBe(true);
      const ids = list.map((d: { id: string }) => d.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});

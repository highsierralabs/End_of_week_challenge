// The editor's plug-in file (plan T15): what the registry will find, loaded as the registry
// loads it.
//
// The one thing to know before changing anything: this imports the real panel file, which
// imports the notes registry, so it also proves that the editor's notes sit in the build
// beside everyone else's with no id used twice (the registry throws if one is).
import { describe, expect, it } from 'vitest';
import { notes } from '../../../src/registry/notes';
import { OVERLAY_ROWS } from '../../../src/ui/editor/Overlays';
import { panels } from '../../../src/ui/editor/panel';
import { DEFAULT_VIEW } from '../../../src/contracts/scene';
import { isIconName } from '../../../src/ui/kit/icons';

describe('the editor panel definition', () => {
  it('is one panel, docked right, with a kit icon and a component', () => {
    expect(panels).toHaveLength(1);
    const def = panels[0]!;
    expect(def).toMatchObject({ id: 'editor', title: 'Editor', dock: 'right' });
    expect(isIconName(def.icon ?? '')).toBe(true);
    expect(typeof def.component).toBe('function');
    expect(Number.isFinite(def.order)).toBe(true);
  });

  it('has a switch for every overlay of the view settings, each said in one line', () => {
    expect(OVERLAY_ROWS.map((r) => r.key).sort()).toEqual(Object.keys(DEFAULT_VIEW.overlays).sort());
    for (const row of OVERLAY_ROWS) {
      expect(row.label).toMatch(/\S/);
      expect(row.hint).toMatch(/\.$/);
      expect(row.hint.length).toBeLessThan(90);
    }
  });

  it('links only to notes of its own that exist in the build', () => {
    const ids = new Set(notes.map((n) => n.id));
    for (const id of ['editor-tidal-radius', 'editor-orbit-form', 'editor-hawking-temperature', 'editor-shadow-size']) expect(ids.has(id)).toBe(true);
    for (const row of OVERLAY_ROWS) if (row.note?.startsWith('editor-')) expect(ids.has(row.note)).toBe(true);
  });
});

// The layout reducer at both widths: one panel per side on a wide window, one sheet at a time
// on a narrow one, and one state shared by the two.
import { describe, expect, it } from 'vitest';
import { EMPTY_LAYOUT, NARROW_PX, NARROW_QUERY, initialLayout, isNarrow, isOpen, reduceLayout, savedLayout, visiblePanels, withoutPanel, type LayoutAction, type LayoutState, type PanelInfo } from '../../../src/ui/shell/layout';

const PANELS: readonly PanelInfo[] = [
  { id: 'catalog', dock: 'left' },
  { id: 'tour', dock: 'left' },
  { id: 'editor', dock: 'right' },
  { id: 'notes', dock: 'right' },
  { id: 'waves', dock: 'bottom' },
  { id: 'about', dock: 'modal' },
];

const WIDE = false;
const NARROW = true;

function run(state: LayoutState, narrow: boolean, ...actions: LayoutAction[]): LayoutState {
  return actions.reduce((s, a) => reduceLayout(s, a, PANELS, narrow), state);
}

describe('the width', () => {
  it('is narrow below 900 px, as the kit\'s CSS is', () => {
    expect(NARROW_PX).toBe(900);
    expect(isNarrow(899)).toBe(true);
    expect(isNarrow(900)).toBe(false);
    expect(isNarrow(412)).toBe(true);
    expect(isNarrow(1440)).toBe(false);
  });

  it('is narrow for a phone held sideways: a coarse pointer in a short window (Rev 3)', () => {
    expect(NARROW_QUERY).toBe('(max-width: 899px), (pointer: coarse) and (max-height: 500px)');
    expect(isNarrow(915, 412, true)).toBe(true);
    expect(isNarrow(915, 412, false)).toBe(false);
    expect(isNarrow(1280, 800, true)).toBe(false);
  });
});

describe('a first visit', () => {
  it('has the catalog open on a wide window and nothing covering the picture on a phone', () => {
    const start = initialLayout(PANELS, true);
    expect(start.left).toBe('catalog');
    expect(visiblePanels(start, WIDE)).toEqual(['catalog']);
    expect(visiblePanels(start, NARROW)).toEqual([]);
  });

  it('opens nothing by itself on a touch screen (Rev 3)', () => {
    expect(initialLayout(PANELS, true, null, false)).toEqual(EMPTY_LAYOUT);
  });

  it('copes with a build that has no catalog', () => {
    expect(initialLayout([{ id: 'editor', dock: 'right' }], true)).toEqual(EMPTY_LAYOUT);
  });

  it('ignores what was saved, and a later visit restores it', () => {
    const saved = { left: null, right: 'notes', bottom: null };
    expect(initialLayout(PANELS, true, saved).left).toBe('catalog');
    expect(initialLayout(PANELS, false, saved)).toEqual({ ...EMPTY_LAYOUT, right: 'notes' });
  });

  it('drops saved panels the build no longer has, or has at another side', () => {
    expect(initialLayout(PANELS, false, { left: 'gone', right: 'catalog', bottom: 'waves' })).toEqual({ ...EMPTY_LAYOUT, bottom: 'waves' });
    expect(initialLayout(PANELS, false, null)).toEqual({ ...EMPTY_LAYOUT, left: 'catalog' });
  });

  it('by a shared link drops the catalog at either width, and nothing else (Rev 12)', () => {
    const start = initialLayout(PANELS, true);
    const linked = withoutPanel(start, 'catalog');
    expect(visiblePanels(linked, WIDE)).toEqual([]);
    expect(visiblePanels(linked, NARROW)).toEqual([]);
    const busy: LayoutState = { left: 'catalog', right: 'notes', bottom: 'waves', modal: null, sheet: 'catalog' };
    expect(withoutPanel(busy, 'catalog')).toEqual({ ...EMPTY_LAYOUT, right: 'notes', bottom: 'waves' });
  });
});

describe('wide', () => {
  it('opens one panel per side, each side by itself', () => {
    const s = run(EMPTY_LAYOUT, WIDE, { type: 'open', id: 'catalog' }, { type: 'open', id: 'editor' }, { type: 'open', id: 'waves' });
    expect(visiblePanels(s, WIDE)).toEqual(['catalog', 'waves', 'editor']);
    expect(s.sheet).toBeNull();
  });

  it('replaces the panel of the same side', () => {
    const s = run(EMPTY_LAYOUT, WIDE, { type: 'open', id: 'editor' }, { type: 'open', id: 'notes' });
    expect(s.right).toBe('notes');
    expect(isOpen(s, 'editor', WIDE)).toBe(false);
    expect(isOpen(s, 'notes', WIDE)).toBe(true);
  });

  it('toggles', () => {
    const open = run(EMPTY_LAYOUT, WIDE, { type: 'toggle', id: 'editor' });
    expect(open.right).toBe('editor');
    expect(run(open, WIDE, { type: 'toggle', id: 'editor' }).right).toBeNull();
    // Toggling the other panel of the side swaps, it does not close.
    expect(run(open, WIDE, { type: 'toggle', id: 'notes' }).right).toBe('notes');
  });

  it('closes only the panel named, and only if it is the one open', () => {
    const s = run(EMPTY_LAYOUT, WIDE, { type: 'open', id: 'catalog' }, { type: 'open', id: 'editor' });
    expect(run(s, WIDE, { type: 'close', id: 'notes' })).toBe(s);
    expect(run(s, WIDE, { type: 'close', id: 'editor' })).toEqual({ ...EMPTY_LAYOUT, left: 'catalog' });
  });

  it('Escape closes a dialog and leaves docked panels alone', () => {
    const s = run(EMPTY_LAYOUT, WIDE, { type: 'open', id: 'catalog' }, { type: 'open', id: 'about' });
    expect(s.modal).toBe('about');
    const closed = run(s, WIDE, { type: 'close-top' });
    expect(closed.modal).toBeNull();
    expect(closed.left).toBe('catalog');
    expect(run(closed, WIDE, { type: 'close-top' })).toBe(closed);
  });

  it('ignores an id no panel has, and returns the same state when nothing changes', () => {
    const s = run(EMPTY_LAYOUT, WIDE, { type: 'open', id: 'catalog' });
    expect(run(s, WIDE, { type: 'open', id: 'nope' })).toBe(s);
    expect(run(s, WIDE, { type: 'toggle', id: 'nope' })).toBe(s);
    expect(run(s, WIDE, { type: 'open', id: 'catalog' })).toBe(s);
  });
});

describe('narrow', () => {
  it('shows one panel at a time, whatever its side', () => {
    const s = run(EMPTY_LAYOUT, NARROW, { type: 'open', id: 'catalog' }, { type: 'open', id: 'editor' });
    expect(visiblePanels(s, NARROW)).toEqual(['editor']);
    expect(isOpen(s, 'catalog', NARROW)).toBe(false);
  });

  it('toggles the sheet from the tab bar', () => {
    const open = run(EMPTY_LAYOUT, NARROW, { type: 'toggle', id: 'notes' });
    expect(open.sheet).toBe('notes');
    expect(run(open, NARROW, { type: 'toggle', id: 'notes' }).sheet).toBeNull();
    expect(run(open, NARROW, { type: 'toggle', id: 'waves' }).sheet).toBe('waves');
  });

  it('Escape closes the dialog first, then the sheet', () => {
    const s = run(EMPTY_LAYOUT, NARROW, { type: 'open', id: 'editor' }, { type: 'open', id: 'about' });
    expect(visiblePanels(s, NARROW)).toEqual(['editor', 'about']);
    const one = run(s, NARROW, { type: 'close-top' });
    expect(visiblePanels(one, NARROW)).toEqual(['editor']);
    expect(visiblePanels(run(one, NARROW, { type: 'close-top' }), NARROW)).toEqual([]);
  });

  it('closing the sheet does not forget what is open at the sides', () => {
    const wide = run(EMPTY_LAYOUT, WIDE, { type: 'open', id: 'catalog' }, { type: 'open', id: 'editor' });
    const phone = run(wide, NARROW, { type: 'open', id: 'notes' }, { type: 'close', id: 'notes' });
    expect(visiblePanels(phone, NARROW)).toEqual([]);
    // Back on a wide window: the catalog is still there, and the notes took the editor's side.
    expect(visiblePanels(phone, WIDE)).toEqual(['catalog', 'notes']);
  });
});

describe('changing width', () => {
  it('a wide layout shows no sheet on a phone until a tab is pressed', () => {
    const wide = run(EMPTY_LAYOUT, WIDE, { type: 'open', id: 'catalog' }, { type: 'open', id: 'editor' });
    expect(visiblePanels(wide, NARROW)).toEqual([]);
  });

  it('what is remembered between visits is the sides only', () => {
    const s = run(EMPTY_LAYOUT, NARROW, { type: 'open', id: 'editor' }, { type: 'open', id: 'about' });
    expect(savedLayout(s)).toEqual({ left: null, right: 'editor', bottom: null });
  });
});

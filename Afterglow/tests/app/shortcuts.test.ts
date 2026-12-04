// Space plays or stops everywhere but in a typing target, a dialog or menu, and a control that
// focus reached by keyboard (`:focus-visible`), which keeps Space as a keyboard user expects.
// A control focused by a click or a tap lets Space play: click, then Space, is what most visitors
// do. (Plan T14 revision 2, as corrected by the orchestrator, 2026-12-03.) Node has no selector
// engine, so the focus-visible fact is passed in; the browser checks in shots/ press Space on real
// controls focused both ways.
import { describe, expect, it } from 'vitest';
import { controlKeepsSpace, focusCameByKeyboard, isControlNode, shortcutFor, spacePlays, type NodeFacts } from '../../src/app/shortcuts';

const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({
  key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods,
});

const CONTROLS: NodeFacts[] = [
  ...['BUTTON', 'SELECT', 'TEXTAREA', 'SUMMARY', 'button'].map((tagName) => ({ tagName, role: null })),
  { tagName: 'INPUT', role: null, type: 'checkbox' },
  { tagName: 'INPUT', role: null, type: 'radio' },
  { tagName: 'INPUT', role: null, type: 'range' },
  { tagName: 'A', role: null, href: true },
  ...['button', 'link', 'tab', 'checkbox', 'switch', 'radio', 'menuitem', 'option', 'slider', 'spinbutton', 'grid', 'gridcell', 'Slider extra']
    .map((role) => ({ tagName: 'DIV', role })),
  { tagName: 'DIV', role: null, editable: true },
];

const NOT_CONTROLS: NodeFacts[] = [
  { tagName: 'BODY', role: null },
  { tagName: 'SECTION', role: null },
  { tagName: 'DIV', role: 'region' },
  { tagName: 'A', role: null, href: false },
  { tagName: 'INPUT', role: null, type: 'hidden' },
];

describe('Space', () => {
  it('is the play shortcut', () => {
    expect(shortcutFor(key(' '))).toEqual({ type: 'play' });
    expect(shortcutFor(key(' ', { shiftKey: true }))).toBeNull();
  });

  it('knows a control from a pane', () => {
    for (const c of CONTROLS) expect(isControlNode(c), JSON.stringify(c)).toBe(true);
    for (const n of NOT_CONTROLS) expect(isControlNode(n), JSON.stringify(n)).toBe(false);
  });

  it('is kept by a control that focus reached by keyboard', () => {
    for (const c of CONTROLS) expect(controlKeepsSpace({ ...c, focusVisible: true }), JSON.stringify(c)).toBe(true);
  });

  it('plays from the same control when a click or a tap focused it', () => {
    for (const c of CONTROLS) {
      expect(controlKeepsSpace({ ...c, focusVisible: false }), JSON.stringify(c)).toBe(false);
      expect(controlKeepsSpace({ ...c }), JSON.stringify(c)).toBe(false);
    }
  });

  it('plays from the page or a pane, however focus got there', () => {
    for (const n of NOT_CONTROLS) {
      expect(controlKeepsSpace({ ...n, focusVisible: true })).toBe(false);
      expect(controlKeepsSpace({ ...n, focusVisible: false })).toBe(false);
    }
    expect(spacePlays(null)).toBe(true);
  });

  it('reads how focus arrived: keyboard only if visible and not caused by a pointer press', () => {
    expect(focusCameByKeyboard({ focusVisible: true, nearPointer: false, msSincePointer: 50 })).toBe(true);
    expect(focusCameByKeyboard({ focusVisible: true, nearPointer: true, msSincePointer: 5000 })).toBe(true);
    expect(focusCameByKeyboard({ focusVisible: false, nearPointer: false, msSincePointer: Infinity })).toBe(false);
    // A view that focuses itself from its pointerdown inherits a visible ring: still a pointer focus.
    expect(focusCameByKeyboard({ focusVisible: true, nearPointer: true, msSincePointer: 0 })).toBe(false);
  });
});

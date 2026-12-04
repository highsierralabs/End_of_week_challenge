// Keyboard shortcuts for the whole studio: Space play/stop, Ctrl/Cmd+Z undo, Shift+Ctrl/Cmd+Z or
// Ctrl+Y redo, L loop the section, 1 to 5 views, ? help. `shortcutFor` is the pure key map
// (tested in Node); `installShortcuts` listens on the window and calls the shell's handlers.
//
// Before changing it: a shortcut never fires while the visitor types in a field, or inside an
// open dialog or menu (those own their keys). Space plays or stops everywhere else, with one
// exception: a control (button, link, tab, checkbox, slider, grid) that focus reached by keyboard
// keeps Space, as a keyboard user expects. A control focused by a click or a tap does not: click,
// then Space to play, is what most visitors do. How focus arrived is read when it arrives (does the
// element match `:focus-visible` at `focusin`), never at the keydown: Chromium makes a clicked
// button match `:focus-visible` as soon as any key is pressed on it (observed 2026-12-03), so a
// test at keydown would keep Space on every clicked button. A pointer press forgets it. Views that
// use a key themselves (arrows, Enter, Delete in the song grid, Space in the step grid) call
// preventDefault, and a prevented event is left alone here.

import { type View } from '../state';

export type ShortcutAction =
  | { type: 'play' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'loop' }
  | { type: 'help' }
  | { type: 'view'; view: View };

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** Views in the order of the 1 to 5 keys and of the phone's tab bar. */
export const VIEW_ORDER: readonly View[] = ['song', 'clip', 'sound', 'mix', 'scene'];

export function shortcutFor(e: KeyLike): ShortcutAction | null {
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (mod && !e.altKey) {
    if (key === 'z') return e.shiftKey ? { type: 'redo' } : { type: 'undo' };
    if (key === 'y' && !e.shiftKey) return { type: 'redo' };
    return null;
  }
  if (e.altKey || mod) return null;
  if (key === ' ' || key === 'Spacebar') return e.shiftKey ? null : { type: 'play' };
  if (key === '?') return { type: 'help' };
  if (e.shiftKey) return null;
  if (key === 'l') return { type: 'loop' };
  const n = Number(key);
  if (key.length === 1 && n >= 1 && n <= VIEW_ORDER.length) return { type: 'view', view: VIEW_ORDER[n - 1]! };
  return null;
}

/** True when keys typed at this element are text, so shortcuts must stay out of the way. */
export function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !['button', 'submit', 'reset', 'checkbox', 'radio'].includes((el as HTMLInputElement).type);
  return false;
}

/** What `isControlNode` reads of an element: plain data, so the rule is tested in Node. */
export interface NodeFacts {
  tagName: string;
  role: string | null;
  /** The `type` of an input. */
  type?: string;
  /** An anchor with an href. */
  href?: boolean;
  editable?: boolean;
  /** Focus reached the element by keyboard (it matched `:focus-visible` when it arrived), not by a click or a tap. */
  focusVisible?: boolean;
}

/** Roles whose element does something of its own with Space (or owns the keys, as a grid does). */
const CONTROL_ROLES: ReadonlySet<string> = new Set([
  'button', 'link', 'tab', 'checkbox', 'switch', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'option', 'slider', 'spinbutton', 'combobox', 'textbox', 'searchbox', 'treeitem', 'grid', 'gridcell',
  'listbox', 'radiogroup', 'tablist', 'scrollbar',
]);

/** True when the element is a control: something that does a thing of its own with Space. */
export function isControlNode(n: NodeFacts): boolean {
  const tag = n.tagName.toUpperCase();
  if (n.editable) return true;
  if (tag === 'BUTTON' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'SUMMARY' || tag === 'OPTION') return true;
  if (tag === 'INPUT') return (n.type ?? 'text').toLowerCase() !== 'hidden';
  if (tag === 'A' && n.href) return true;
  const role = n.role?.trim().split(/\s+/)[0]?.toLowerCase();
  return role !== undefined && CONTROL_ROLES.has(role);
}

/** The facts of a DOM element for isControlNode; `byKeyboard`: focus reached it by keyboard. */
function factsOf(el: Element, byKeyboard: boolean): NodeFacts {
  return {
    tagName: el.tagName,
    role: el.getAttribute('role'),
    type: el instanceof HTMLInputElement ? el.type : undefined,
    href: el.hasAttribute('href'),
    editable: el instanceof HTMLElement && el.isContentEditable,
    focusVisible: byKeyboard,
  };
}

/** `el.matches(':focus-visible')`, false where the selector is unknown or throws. */
function matchesFocusVisible(el: Element): boolean {
  try {
    return el.matches(':focus-visible');
  } catch {
    return false;
  }
}

/** True when Space belongs to the focused element: a control that focus reached by keyboard. */
export function controlKeepsSpace(n: NodeFacts): boolean {
  return n.focusVisible === true && isControlNode(n);
}

/**
 * Whether Space, pressed with focus on `el`, plays or stops: always, unless `el` is a control that
 * focus reached by keyboard (`byKeyboard`). (Typing targets, dialogs and menus are excluded before this.)
 */
export function spacePlays(el: EventTarget | null, byKeyboard = false): boolean {
  if (typeof Element === 'undefined' || !(el instanceof Element)) return true;
  return !controlKeepsSpace(factsOf(el, byKeyboard));
}

/** A focus this soon (ms) after a pointer press or release, on or around its target, came from the pointer: a focus made in script from a pointerdown handler (0 ms), or a tap's focus right after its release. */
const POINTER_FOCUS_MS = 100;

/**
 * Whether a focus that just arrived came by keyboard: the element matched `:focus-visible` when it
 * arrived, and it was not on or around the target of a pointer press of the last moment.
 */
export function focusCameByKeyboard(f: { focusVisible: boolean; nearPointer: boolean; msSincePointer: number }): boolean {
  if (!f.focusVisible) return false;
  return !(f.nearPointer && f.msSincePointer < POINTER_FOCUS_MS);
}

/** Listen for shortcuts on the window. Returns the function that stops listening. */
export function installShortcuts(run: (action: ShortcutAction) => void): () => void {
  // The element focus last reached by keyboard, or null; read when focus arrives (see the header).
  let keyboardFocused: Element | null = null;
  // The last pointer press, to tell a focus it caused from a keyboard one. A view may move focus
  // in script from its pointerdown (the step grid focuses itself), and Chromium then copies
  // `:focus-visible` from the element focused before, which a key press may have made visible
  // (observed 2026-12-03: click a cell, Space, Space, then click the drum grid read as keyboard).
  let pointer: { target: Node | null; at: number } = { target: null, at: -Infinity };
  const onFocusIn = (e: FocusEvent) => {
    const el = e.target instanceof Element ? e.target : null;
    if (!el) {
      keyboardFocused = null;
      return;
    }
    const near = pointer.target !== null && (el.contains(pointer.target) || pointer.target.contains(el));
    const byKeyboard = focusCameByKeyboard({ focusVisible: matchesFocusVisible(el), nearPointer: near, msSincePointer: performance.now() - pointer.at });
    keyboardFocused = byKeyboard ? el : null;
  };
  const onPointer = (e: PointerEvent) => {
    keyboardFocused = null;
    pointer = { target: e.target instanceof Node ? e.target : null, at: performance.now() };
  };
  // Focus leaving to the page (no new owner) forgets it too.
  const onFocusOut = (e: FocusEvent) => {
    if (e.relatedTarget === null) keyboardFocused = null;
  };
  // A button presses itself on Space's keyup. Preventing the keydown stops that in desktop
  // Chromium but not in its mobile mode (observed 2026-12-03: a tapped mute button was pressed
  // again), so the keyup of a Space that played is prevented too.
  let swallowSpaceUp = false;
  const onKeyUp = (e: KeyboardEvent) => {
    if (swallowSpaceUp && (e.key === ' ' || e.key === 'Spacebar')) {
      swallowSpaceUp = false;
      e.preventDefault();
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return;
    const action = shortcutFor(e);
    if (!action) return;
    if (isTypingTarget(e.target)) return;
    if (action.type === 'play' && !spacePlays(e.target, e.target !== null && e.target === keyboardFocused)) return;
    const t = e.target instanceof Element ? e.target : null;
    if (t?.closest('[role="dialog"], [role="menu"]')) return;
    if (document.querySelector('[aria-modal="true"]')) return;
    e.preventDefault();
    if (action.type === 'play') swallowSpaceUp = true;
    if (e.repeat && action.type !== 'undo' && action.type !== 'redo') return;
    run(action);
  };
  window.addEventListener('focusin', onFocusIn, true);
  window.addEventListener('pointerdown', onPointer, true);
  window.addEventListener('pointerup', onPointer, true);
  window.addEventListener('focusout', onFocusOut, true);
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKeyUp, true);
  return () => {
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('focusin', onFocusIn, true);
    window.removeEventListener('pointerdown', onPointer, true);
    window.removeEventListener('pointerup', onPointer, true);
    window.removeEventListener('focusout', onFocusOut, true);
    window.removeEventListener('keydown', onKey);
  };
}

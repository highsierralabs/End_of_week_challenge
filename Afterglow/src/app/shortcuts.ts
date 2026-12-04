// Keyboard shortcuts for the whole studio: Space play/stop, Ctrl/Cmd+Z undo, Shift+Ctrl/Cmd+Z or
// Ctrl+Y redo, L loop the section, 1 to 5 views, ? help. `shortcutFor` is the pure key map
// (tested in Node); `installShortcuts` listens on the window and calls the shell's handlers.
//
// Before changing it: a shortcut never fires while the visitor types in a field, or inside an
// open dialog or menu (those own their keys). Space on a focused button plays rather than
// pressing the button, because the transport is the thing most often reached for; every button
// still works with Enter. Views that use a key themselves (arrows, Enter, Delete in the song
// grid) call preventDefault, and a prevented event is left alone here.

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

/** Listen for shortcuts on the window. Returns the function that stops listening. */
export function installShortcuts(run: (action: ShortcutAction) => void): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return;
    const action = shortcutFor(e);
    if (!action) return;
    if (isTypingTarget(e.target)) return;
    const t = e.target instanceof Element ? e.target : null;
    if (t?.closest('[role="dialog"], [role="menu"]')) return;
    if (document.querySelector('[aria-modal="true"]')) return;
    e.preventDefault();
    if (e.repeat && action.type !== 'undo' && action.type !== 'redo') return;
    run(action);
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

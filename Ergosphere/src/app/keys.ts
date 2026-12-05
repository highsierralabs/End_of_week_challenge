// The app's keyboard shortcuts as a pure table (plan T14): which key does what, given what has
// the focus. The camera's own keys (W A S D and the rest) belong to the input layer of plan T11
// and are not here; `APP_KEYS` only lists the app's for the shortcut sheet. V (next camera) and
// I (may go inside a horizon) are here since Rev 2: the shell creates the camera with
// `shortcuts: false`, because V must pass over the ship's rig while there is no ship (rigs.ts).
//
// The one thing to know before changing anything: a key that a focused control would use
// itself must never reach the app. A text field takes every character, a select box takes
// letters to jump to an option, a button takes the space bar. So space plays and pauses only
// when nothing, or the picture, has the focus, and nothing at all fires inside a text field.
// The picture takes the focus when it is pressed (plan T11), which is what gives space back to
// the time bar after a visitor has used a panel.

export type ShortcutAction = 'toggle-play' | 'step' | 'warp-down' | 'warp-up' | 'focus-selection' | 'close-top' | 'help' | 'undo' | 'redo' | 'next-rig' | 'toggle-inside' | 'next-region' | 'prev-region';

/** What holds the keyboard focus, as far as shortcuts care. */
export type FocusKind = 'none' | 'text' | 'control';

/** The fields of a `KeyboardEvent` the table reads. */
export interface KeyLike {
  readonly key: string;
  readonly code: string;
  readonly ctrl?: boolean;
  readonly meta?: boolean;
  readonly alt?: boolean;
  readonly shift?: boolean;
  readonly repeat?: boolean;
}

/** The action a key press asks for, or null when it is not a shortcut here and now. */
export function shortcutFor(key: KeyLike, focus: FocusKind): ShortcutAction | null {
  // Rev 7: F6 moves between the parts of the page from anywhere, a text field too: it types nothing.
  if (key.key === 'F6' && !key.ctrl && !key.meta && !key.alt) return key.shift ? 'prev-region' : 'next-region';
  if (focus === 'text') return null;
  if (key.alt) return null;
  if (key.ctrl || key.meta) {
    if (key.repeat) return null;
    if (key.code === 'KeyZ') return key.shift ? 'redo' : 'undo';
    if (key.code === 'KeyY' && !key.shift) return 'redo';
    return null;
  }
  if (key.key === 'Escape') return key.repeat ? null : 'close-top';
  if (key.code === 'Space' || key.key === ' ') {
    // A focused button or switch is pressed by the space bar; a held key must not flicker the clock.
    return focus === 'none' && !key.repeat ? 'toggle-play' : null;
  }
  if (key.key === ',' || key.key === '<') return 'warp-down';
  if (key.key === '.' || key.key === '>') return 'warp-up';
  if (key.repeat) return null;
  if (key.key === '?') return 'help';
  if (key.code === 'KeyF') return 'focus-selection';
  if (key.code === 'KeyN') return 'step';
  if (key.code === 'KeyV') return 'next-rig';
  if (key.code === 'KeyI') return 'toggle-inside';
  return null;
}

/** What `focusKindOf` reads of the focused element. Plain fields, so the tests need no page. */
export interface FocusedElement {
  readonly tag: string;
  readonly type?: string | null;
  readonly role?: string | null;
  /** `isContentEditable`. */
  readonly editable?: boolean;
  /** True for the picture itself, which takes the focus when pressed (plan T11). */
  readonly isCanvas?: boolean;
}

const TEXT_ROLES: ReadonlySet<string> = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton']);
const PRESS_ROLES: ReadonlySet<string> = new Set(['button', 'switch', 'radio', 'checkbox', 'tab', 'slider', 'menuitem', 'option', 'link']);
const PRESS_INPUTS: ReadonlySet<string> = new Set(['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color']);

/**
 * What kind of thing has the focus, for `shortcutFor`. A scrolling region or a tab's panel can
 * hold the focus without using any key itself; that counts as nothing.
 */
export function focusKindOf(el: FocusedElement | null): FocusKind {
  if (!el || el.isCanvas) return 'none';
  const tag = el.tag.toLowerCase();
  const role = (el.role ?? '').toLowerCase();
  if (el.editable || tag === 'textarea' || tag === 'select' || TEXT_ROLES.has(role)) return 'text';
  if (tag === 'input') return PRESS_INPUTS.has((el.type ?? 'text').toLowerCase()) ? 'control' : 'text';
  if (tag === 'button' || tag === 'a' || tag === 'summary' || PRESS_ROLES.has(role)) return 'control';
  return 'none';
}

/** The app's shortcuts, for the shortcut sheet. */
export const APP_KEYS: readonly { readonly keys: string; readonly does: string }[] = [
  { keys: 'Space', does: 'Play or pause' },
  { keys: 'N', does: 'Step once' },
  { keys: ', .', does: 'Slow down or speed up time' },
  { keys: 'F', does: 'Centre the view on the selected body' },
  { keys: 'V', does: 'Next camera: orbit, fly, and the ship when there is one' },
  { keys: 'Ctrl Z', does: 'Undo the last change' },
  { keys: 'Ctrl Shift Z', does: 'Redo' },
  // Rev 7: what Escape really does. On a wide window the panels at the sides are not on top of
  // anything and stay; the Help sheet said they closed (accessibility audit).
  { keys: 'Esc', does: 'Close the dialog on top, or the sheet on a narrow window, or put down a tool' },
  { keys: 'F6', does: 'Go to the next part of the page: bar, panels, time bar, picture (Shift F6: back)' },
  { keys: '?', does: 'Show this list' },
];

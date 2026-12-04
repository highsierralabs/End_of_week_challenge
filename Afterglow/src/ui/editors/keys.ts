// Who owns the space bar while an editor has focus. The studio's rule: Space plays or stops the
// song, except in a text field and except on a control that focus reached by keyboard (the
// browser's `:focus-visible`), where Space belongs to the control. A visitor who clicks a step and
// then presses Space wants to hear it, not toggle another step.
//
// Before changing it: when Space is the page's, the editor must neither act on the event nor
// prevent its default, so it reaches the shell's shortcut. Enter acts at the cursor either way.
// Ask `isKeyboardFocus` when focus ARRIVES (the focus event), never in the keydown handler:
// Chromium makes the focused element match `:focus-visible` as soon as any key is pressed, before
// keydown handlers run (observed 2026-12-03, Playwright Chromium: a grid focused by a click read
// false at rest and true inside the Space keydown). A pointer press on the editor clears it.

export type SpaceOwner = 'editor' | 'page';

/** Space is the editor's only when its focus came from the keyboard. */
export function spaceOwner(keyboardFocus: boolean): SpaceOwner {
  return keyboardFocus ? 'editor' : 'page';
}

/** True when `el` shows keyboard focus. A browser that does not know the selector counts as no. */
export function isKeyboardFocus(el: { matches(selector: string): boolean } | null | undefined): boolean {
  if (!el) return false;
  try {
    return el.matches(':focus-visible');
  } catch {
    return false;
  }
}

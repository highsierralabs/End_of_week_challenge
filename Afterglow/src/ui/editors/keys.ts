// Who owns the space bar while an editor has focus. The studio's rule: Space plays or stops the
// song, except in a text field and except on a control that focus reached by keyboard (the
// browser's `:focus-visible`), where Space belongs to the control. A visitor who clicks a step and
// then presses Space wants to hear it, not toggle another step.
//
// Before changing it: when Space is the page's, the editor must neither act on the event nor
// prevent its default, so it reaches the shell's shortcut. Enter acts at the cursor either way.
// The owner is decided when focus ARRIVES (the focus event), never in the keydown handler, and
// from two facts, because `:focus-visible` alone misleads in both directions (observed
// 2026-12-03, Playwright Chromium):
// - pressing any key makes the focused element match `:focus-visible` before keydown handlers
//   run, so a grid focused by a click read false at rest and true inside the Space keydown;
// - the editors focus themselves in script from their own pointer press, and a focus made in
//   script inherits `:focus-visible` from the element focused before it, so clicking into the
//   grid from a control that had keyboard focus read true.
// So a focus that arrives inside the editor's own focus() call from its pointer press is pointer
// focus, whatever `:focus-visible` says (the focus event fires synchronously inside focus(), so a
// flag set around that call marks it exactly; a time window wrongly caught a Tab back soon after a
// click), and a later pointer press on the editor makes Space the page's.

export type SpaceOwner = 'editor' | 'page';

export interface FocusArrival {
  /** The editor matched `:focus-visible` when focus arrived. */
  focusVisible: boolean;
  /** Focus arrived because of the editor's own pointer press. */
  byOwnPointer: boolean;
}

/** Space is the editor's only when focus came by keyboard and not from its own pointer press. */
export function spaceOwner(arrival: FocusArrival): SpaceOwner {
  return arrival.focusVisible && !arrival.byOwnPointer ? 'editor' : 'page';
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

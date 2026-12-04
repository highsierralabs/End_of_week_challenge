// Which panels are showing (plan T14, architecture.md section 8), as a pure reducer: one panel
// per dock side on a wide window, and below 900 px one panel at a time as a sheet over the
// picture.
//
// The one thing to know before changing anything: the wide and the narrow layouts share one
// state. Opening a panel on a phone also notes it at its dock side, and closing the sheet does
// not clear the sides, so turning a tablet or widening a window brings back what was open
// there. Which of the two is on screen is decided by `visiblePanels(state, narrow)`, never by
// the state alone.
import { type Dock } from '../../contracts/ui';

/** Below this many CSS pixels of window width the layout is the narrow one (architecture.md section 8; the kit's CSS uses the same number). */
export const NARROW_PX = 900;

export function isNarrow(width: number): boolean {
  return width < NARROW_PX;
}

export interface PanelInfo {
  readonly id: string;
  readonly dock: Dock;
}

export interface LayoutState {
  /** Id of the panel open at each side of a wide window, or null. */
  readonly left: string | null;
  readonly right: string | null;
  readonly bottom: string | null;
  /** The panel shown as a dialog, at either width. */
  readonly modal: string | null;
  /** The one panel shown as a sheet in the narrow layout, or null. */
  readonly sheet: string | null;
}

export const EMPTY_LAYOUT: LayoutState = { left: null, right: null, bottom: null, modal: null, sheet: null };

export type LayoutAction =
  | { readonly type: 'open'; readonly id: string }
  | { readonly type: 'close'; readonly id: string }
  | { readonly type: 'toggle'; readonly id: string }
  /** Escape: the dialog if there is one, else the sheet in the narrow layout. */
  | { readonly type: 'close-top' };

/** Id of the panel the catalog lives in; it is open on a first visit to a wide window (plan T18). */
export const FIRST_PANEL_ID = 'catalog';

/**
 * The layout a visit starts with. A first visit to a wide window has the catalog open; on a
 * phone nothing is open, because a sheet would cover the picture the visitor came to see.
 */
export function initialLayout(panels: readonly PanelInfo[], firstVisit: boolean, saved: Partial<LayoutState> | null = null): LayoutState {
  const known = (id: unknown, dock: Dock): string | null => (typeof id === 'string' && panels.some((p) => p.id === id && p.dock === dock) ? id : null);
  if (saved && !firstVisit) {
    return { left: known(saved.left, 'left'), right: known(saved.right, 'right'), bottom: known(saved.bottom, 'bottom'), modal: null, sheet: null };
  }
  const first = panels.find((p) => p.id === FIRST_PANEL_ID);
  if (!first || first.dock === 'modal') return EMPTY_LAYOUT;
  return { ...EMPTY_LAYOUT, [first.dock]: first.id };
}

/** True when the panel is on screen in this layout. */
export function isOpen(state: LayoutState, id: string, narrow: boolean): boolean {
  if (state.modal === id) return true;
  return narrow ? state.sheet === id : state.left === id || state.right === id || state.bottom === id;
}

/** Ids of the panels on screen, in the order left, bottom, right, modal (narrow: the sheet, then the modal). */
export function visiblePanels(state: LayoutState, narrow: boolean): string[] {
  const ids = narrow ? [state.sheet, state.modal] : [state.left, state.bottom, state.right, state.modal];
  return ids.filter((id): id is string => id !== null);
}

function open(state: LayoutState, panel: PanelInfo, narrow: boolean): LayoutState {
  if (panel.dock === 'modal') return { ...state, modal: panel.id };
  const next: LayoutState = { ...state, [panel.dock]: panel.id };
  return narrow ? { ...next, sheet: panel.id } : next;
}

function close(state: LayoutState, panel: PanelInfo, narrow: boolean): LayoutState {
  if (panel.dock === 'modal') return state.modal === panel.id ? { ...state, modal: null } : state;
  if (narrow) return state.sheet === panel.id ? { ...state, sheet: null } : state;
  return state[panel.dock] === panel.id ? { ...state, [panel.dock]: null } : state;
}

export function reduceLayout(state: LayoutState, action: LayoutAction, panels: readonly PanelInfo[], narrow: boolean): LayoutState {
  if (action.type === 'close-top') {
    if (state.modal !== null) return { ...state, modal: null };
    return narrow && state.sheet !== null ? { ...state, sheet: null } : state;
  }
  const panel = panels.find((p) => p.id === action.id);
  if (!panel) return state;
  switch (action.type) {
    case 'open':
      return isOpen(state, panel.id, narrow) ? state : open(state, panel, narrow);
    case 'close':
      return close(state, panel, narrow);
    case 'toggle':
      return isOpen(state, panel.id, narrow) ? close(state, panel, narrow) : open(state, panel, narrow);
  }
}

/** What of a layout is worth remembering between visits. */
export function savedLayout(state: LayoutState): Pick<LayoutState, 'left' | 'right' | 'bottom'> {
  return { left: state.left, right: state.right, bottom: state.bottom };
}

// The guided panels the shell gives a way in to (plan T14 Rev 2): the tour (plan T29) and the
// missions (plan T30), each a panel found by the registry like any other. Pure.
//
// The one thing to know before changing anything: neither panel may exist in a build, and the
// shell must not name what is missing. So every way in (the top bar's buttons, the offer of the
// tour) is decided here from the registry's list, and an absent panel gives no button and no offer.
import { type PanelDef } from '../contracts/ui';
import { isOpen, type LayoutState } from '../ui/shell/layout';
import { type ShellPrefs } from './prefs';

/** Id of the tour's panel (plan T29). */
export const TOUR_PANEL_ID = 'tour';

/** The guided panels the top bar offers a button for, in this order, with the icon to use when a panel names none the kit has. */
export const GUIDE_PANELS: readonly { readonly id: string; readonly icon: 'play' | 'target' }[] = [
  { id: TOUR_PANEL_ID, icon: 'play' },
  { id: 'missions', icon: 'target' },
];

/** The guided panels this build has, in the top bar's order. */
export function guidesIn(panels: readonly PanelDef[]): { readonly def: PanelDef; readonly fallbackIcon: 'play' | 'target' }[] {
  return GUIDE_PANELS.flatMap((g) => {
    const def = panels.find((p) => p.id === g.id);
    return def ? [{ def, fallbackIcon: g.icon }] : [];
  });
}

/**
 * Whether to offer the tour now: the build has it, the visitor has neither taken nor turned
 * down the offer, the first-visit hint is out of the way, no sheet covers the picture and the
 * tour is not already open.
 */
export function offerTour(prefs: Pick<ShellPrefs, 'hintSeen' | 'tourOffered'>, panels: readonly PanelDef[], layout: LayoutState, narrow: boolean, sheetOpen: boolean): boolean {
  return prefs.hintSeen && !prefs.tourOffered && !sheetOpen && panels.some((p) => p.id === TOUR_PANEL_ID) && !isOpen(layout, TOUR_PANEL_ID, narrow);
}

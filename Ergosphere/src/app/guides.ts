// The guided panels the shell gives a way in to (plan T14 Rev 2): the tour (plan T29) and the
// missions (plan T30), each a panel found by the registry like any other. Pure.
//
// The one thing to know before changing anything: neither panel may exist in a build, and the
// shell must not name what is missing. So every way in (the top bar's buttons, the offer of the
// tour) is decided here from the registry's list, and an absent panel gives no button and no offer.
import { type Scene } from '../contracts/scene';
import { type PanelDef } from '../contracts/ui';
import { isOpen, type LayoutState } from '../ui/shell/layout';
import { type ShellPrefs } from './prefs';

/** Id of the tour's panel (plan T29). */
export const TOUR_PANEL_ID = 'tour';

/** The guided panels the top bar offers a button for, in this order, with the icon to use when a panel names none the kit has. */
export const GUIDE_PANELS: readonly { readonly id: string; readonly icon: 'play' | 'flag' }[] = [
  { id: TOUR_PANEL_ID, icon: 'play' },
  { id: 'missions', icon: 'flag' },
];

/** Id of the editor's panel (plan T15), which "Build your own" opens (Rev 9). */
export const EDITOR_PANEL_ID = 'editor';

/** True when the scenario is one of the 'build' group: the catalog's "Build your own" (plan T18). */
export function isBuildScenario(index: readonly { readonly id: string; readonly group: string }[], id: string): boolean {
  return index.some((s) => s.id === id && s.group === 'build');
}

/** The hole a visitor building a scene starts by changing: the scene's focus if it is a hole, else its heaviest hole, else null. */
export function holeToEdit(scene: Pick<Scene, 'bodies' | 'focus'>): string | null {
  const holes = scene.bodies.filter((b) => b.kind === 'blackhole');
  const focused = holes.find((b) => b.id === scene.focus);
  if (focused) return focused.id;
  let best: (typeof holes)[number] | null = null;
  for (const b of holes) if (!best || b.mass > best.mass) best = b;
  return best ? best.id : null;
}

/** The guided panels this build has, in the top bar's order. */
export function guidesIn(panels: readonly PanelDef[]): { readonly def: PanelDef; readonly fallbackIcon: 'play' | 'flag' }[] {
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

/**
 * The sheet a newly opened scene clears on the narrow layout (Rev 4), or null: whatever sheet is
 * up, unless it is a guided panel, whose card the scene is being opened for. On a wide window
 * the panels sit beside the picture and nothing is cleared.
 */
export function sheetClearedByScene(layout: Pick<LayoutState, 'sheet'>, narrow: boolean): string | null {
  if (!narrow || layout.sheet === null) return null;
  return GUIDE_PANELS.some((g) => g.id === layout.sheet) ? null : layout.sheet;
}

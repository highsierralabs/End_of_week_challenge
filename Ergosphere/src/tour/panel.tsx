// Plug-in point of the guided tour (plan T29): the registry (src/registry/panels.ts) finds this
// file by its name and the app shell docks the panel it lists, on the left, beside the catalog.
//
// The one thing to know before changing anything: the tour itself lives as long as the app,
// not as long as this panel. Closing the panel, or opening another sheet over it on a phone,
// leaves the tour where it stood; opening the panel again shows the same stop. Only "Explore
// from here", Escape in the card, or going back to the visitor's own scene ends it.
import { type AppServices, type PanelDef } from '../contracts/ui';
import { scenarios } from '../registry/scenarios';
import { BRANCHES } from './branches';
import { createTour, type Tour } from './engine';
import { announceCut, TOUR_PANEL_ID } from './shared';
import { STOPS } from './stops';
import { TourView } from './TourView';

const tours = new WeakMap<AppServices, Tour>();

function reducedMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'true') return true;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** On a phone every panel is one sheet, so a panel the tour opened would hide the tour's own card. */
function wideWindow(): boolean {
  return typeof matchMedia !== 'function' || !matchMedia('(max-width: 899px), (pointer: coarse) and (max-height: 500px)').matches;
}

/** The one tour of this app. */
export function tourFor(app: AppServices): Tour {
  let tour = tours.get(app);
  if (!tour) {
    tour = createTour(app, STOPS, {
      scenarios,
      now: () => performance.now(),
      reducedMotion,
      allowPanels: wideWindow,
      // On a phone the card is a sheet over the lower half of the picture.
      lookShift: () => (wideWindow() ? 0 : 0.6),
      distanceScale: () => (wideWindow() ? 1 : 1.6),
      onCut: announceCut,
      branches: BRANCHES,
    });
    tours.set(app, tour);
  }
  return tour;
}

function TourPanel({ app }: { readonly app: AppServices }) {
  return <TourView app={app} tour={tourFor(app)} />;
}

export const panels: PanelDef[] = [
  { id: TOUR_PANEL_ID, title: 'Tour', order: 15, dock: 'left', icon: 'play', component: TourPanel },
];

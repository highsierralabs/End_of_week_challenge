// What the tour's panel and card share (plan T29): the panel's id and the signal for the
// cross-fade that stands in for a camera move under reduced motion.
//
// The one thing to know before changing anything: this file exists so that panel.tsx and
// TourView.tsx do not import each other. Keep it free of Preact and of the DOM.

/** Id of the tour's panel: the shell's "Tour" button and first-visit offer open it by this. */
export const TOUR_PANEL_ID = 'tour';

const cutListeners = new Set<() => void>();

/** Hear each cut the tour makes under reduced motion. Returns the function that stops listening. */
export function onTourCut(fn: () => void): () => void {
  cutListeners.add(fn);
  return () => { cutListeners.delete(fn); };
}

export function announceCut(): void {
  for (const fn of cutListeners) fn();
}

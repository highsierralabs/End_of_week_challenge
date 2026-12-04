// Bringing a card or a note into view inside its panel (plan T18).
//
// The one thing to know before changing anything: this does not use `scrollIntoView`, on
// purpose. That call scrolls every ancestor it can, clipped ones included, and so it can shift
// a whole panel inside its frame or the page under the canvas. Here only the nearest box that
// really scrolls (the panel's body) is moved.

/** Space kept between the box's edge and the thing shown, in CSS px. */
const MARGIN = 8;

function scrollBox(from: HTMLElement): HTMLElement | null {
  for (let box = from.parentElement; box; box = box.parentElement) {
    const overflow = getComputedStyle(box).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && box.scrollHeight > box.clientHeight) return box;
  }
  return null;
}

/** True when the visitor, or the app's own setting, asked for less motion. */
export function reducedMotion(): boolean {
  return document.documentElement.dataset.reducedMotion === 'true' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Scroll the panel so `item` shows: 'start' puts its top at the top of the box; 'nearest' moves
 * only as far as needed, and not at all when it is already in view.
 */
export function scrollWithin(item: HTMLElement, where: 'start' | 'nearest'): void {
  const box = scrollBox(item);
  if (!box) return;
  const a = item.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  const toTop = a.top - b.top - MARGIN;
  let delta = 0;
  if (where === 'start' || a.top < b.top) delta = toTop;
  else if (a.bottom > b.bottom) delta = Math.min(toTop, a.bottom - b.bottom + MARGIN);
  if (delta !== 0) box.scrollTo({ top: box.scrollTop + delta, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

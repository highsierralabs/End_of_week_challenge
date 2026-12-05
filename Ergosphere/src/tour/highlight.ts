// A ring round one control of the page, found by its accessible name (plan T29), so a stop can
// point at the control it talks about without knowing how another plan built it.
//
// The one thing to know before changing anything: the ring is a data attribute styled in
// tour.css, never an element added to someone else's markup, and it is always taken off again
// (`clear`), so a control is never left marked after the tour moves on.

const ATTR = 'data-tour-ring';

/** The first shown control with this accessible name (Rev 4: also where focus goes back to when the tour is left). */
export function byName(name: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const all = document.querySelectorAll<HTMLElement>('[aria-label], button');
  for (const el of all) {
    const label = el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '';
    if (label === name && el.getClientRects().length > 0) return el;
  }
  return null;
}

/** Ring the first control found with one of these names; returns the function that takes it off. */
export function ring(names: readonly string[]): () => void {
  if (typeof document === 'undefined') return () => {};
  for (const name of names) {
    const el = byName(name);
    if (el) {
      el.setAttribute(ATTR, '');
      return () => el.removeAttribute(ATTR);
    }
  }
  return () => {};
}

/** Take every ring off. */
export function clearRings(): void {
  if (typeof document === 'undefined') return;
  for (const el of document.querySelectorAll(`[${ATTR}]`)) el.removeAttribute(ATTR);
}

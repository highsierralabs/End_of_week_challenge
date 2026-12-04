// Finding the tour's controls in the page by role and accessible name, as a screen reader or the
// smoke test would, so the tour needs no hooks inside the views it points at.
//
// Before changing it: `accessibleName` is a small subset of the real computation (aria-label,
// aria-labelledby, then text). It is enough for the controls in steps.ts; a control named some
// other way (a title only, a <label for>) is not found, and its step shows no ring.

import { type TargetSpec } from './steps';

/** CSS selectors for each role a TargetSpec may ask for: the explicit role and the implicit ones. */
const ROLE_SELECTORS: Record<TargetSpec['role'], string> = {
  button: 'button, [role="button"]',
  grid: '[role="grid"]',
  region: 'section[aria-label], section[aria-labelledby], [role="region"]',
  tabpanel: '[role="tabpanel"]',
  tab: '[role="tab"]',
  figure: 'figure, [role="figure"]',
};

function textOf(el: Element): string {
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** The element's accessible name: aria-label, else the text of aria-labelledby, else its text. */
export function accessibleName(el: Element): string {
  const label = el.getAttribute('aria-label');
  if (label && label.trim()) return label.trim();
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const doc = el.ownerDocument;
    const parts = by
      .split(/\s+/)
      .map((id) => doc.getElementById(id))
      .filter((n): n is HTMLElement => n !== null)
      .map(textOf);
    if (parts.length) return parts.join(' ');
  }
  return textOf(el);
}

/** True when the element takes up room on screen and is not hidden, inert or scrolled away entirely. */
export function isShown(el: Element): boolean {
  if (el.closest('[hidden], [inert]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const view = el.ownerDocument.defaultView;
  if (view && view.getComputedStyle(el).visibility === 'hidden') return false;
  return true;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The part of the element a visitor can see: its box cut by every ancestor that clips its
 * overflow (a pane that scrolls a grid wider than itself), so a ring never runs past the pane.
 */
export function visibleBox(el: Element): Box {
  const r = el.getBoundingClientRect();
  const box: Box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  const view = el.ownerDocument.defaultView;
  if (!view) return box;
  for (let p = el.parentElement; p && p !== el.ownerDocument.body; p = p.parentElement) {
    const s = view.getComputedStyle(p);
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
    const c = p.getBoundingClientRect();
    if (s.overflowX !== 'visible') {
      box.left = Math.max(box.left, c.left);
      box.right = Math.min(box.right, c.right);
    }
    if (s.overflowY !== 'visible') {
      box.top = Math.max(box.top, c.top);
      box.bottom = Math.min(box.bottom, c.bottom);
    }
  }
  box.right = Math.max(box.left, box.right);
  box.bottom = Math.max(box.top, box.bottom);
  return box;
}

/** The first shown element matching the spec, or null. `skip` leaves out the tour's own nodes. */
export function findTarget(root: ParentNode, spec: TargetSpec, skip?: Element | null): HTMLElement | null {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(ROLE_SELECTORS[spec.role]))) {
    if (skip && skip.contains(el)) continue;
    if (!spec.name.test(accessibleName(el))) continue;
    if (isShown(el)) return el;
  }
  return null;
}

/** The first spec in the list that finds a shown element. */
export function findFirst(root: ParentNode, specs: readonly TargetSpec[], skip?: Element | null): HTMLElement | null {
  for (const spec of specs) {
    const el = findTarget(root, spec, skip);
    if (el) return el;
  }
  return null;
}

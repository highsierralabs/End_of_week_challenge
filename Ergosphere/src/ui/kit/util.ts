// Small helpers shared by the kit's controls (plan T12): class names, reading a `Readable`, and
// finding what the keyboard can reach.
//
// The one thing to know before changing anything: `useReadable` takes the contract's `Readable`
// and not a signal, so a control re-renders by itself when its value changes and the kit never
// needs the caller to read `.value` in a parent (which would re-render the whole panel at the
// snapshot rate).
import { useEffect, useState } from 'preact/hooks';
import { type Readable } from '../../contracts/ui';

/** Class names joined, skipping what is false or empty. */
export function cx(...parts: readonly (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export const isReadable = <T,>(v: T | Readable<T>): v is Readable<T> =>
  typeof v === 'object' && v !== null && typeof (v as Readable<T>).subscribe === 'function' && typeof (v as Readable<T>).peek === 'function';

/** The current value of a plain value or a `Readable`, re-rendering this component when it changes. */
export function useReadable<T>(source: T | Readable<T>): T {
  const readable = isReadable(source) ? source : null;
  const [, bump] = useState(0);
  useEffect(() => {
    if (!readable) return undefined;
    let first = true;
    // A signal calls its subscriber once at once; that call needs no second render unless the
    // value moved between this render and the effect.
    let seen = readable.peek();
    return readable.subscribe((v) => {
      if (first) { first = false; if (Object.is(v, seen)) return; }
      seen = v;
      bump((n) => n + 1);
    });
  }, [readable]);
  return readable ? readable.peek() : (source as T);
}

const CANDIDATES = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]:not([contenteditable="false"])';

/** True when Tab can reach `el` now: in the tab order, enabled, not inert, and drawn. */
export function isTabbable(el: HTMLElement): boolean {
  if (el.tabIndex < 0) return false;
  if (el.matches(':disabled')) return false;
  if (el.closest('[inert], [hidden]')) return false;
  if (el.getClientRects().length === 0) return false;
  const view = el.ownerDocument.defaultView;
  return !view || view.getComputedStyle(el).visibility === 'visible';
}

/** The elements inside `root` that Tab can reach, in document order. */
export function tabbables(root: Element): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(CANDIDATES)).filter(isTabbable);
}

/**
 * Where popups (tooltips) render: inside the open dialog when the trigger is in one, because a
 * dialog makes the rest of the page inert; otherwise the page body.
 */
export function popupHost(from: Element | null): Element {
  return from?.closest('.ek-modal') ?? document.body;
}

/** Only web addresses and relative paths may become a link: a `javascript:` address from data must not. */
export function safeHref(href: string | null | undefined): string | null {
  if (!href) return null;
  const t = href.trim();
  if (/^https?:\/\//i.test(t)) return t;
  if (/^(\.{1,2}\/|#)/.test(t)) return t;
  return null;
}

/** The index reached from `i` in a list of `n` by an arrow, Home or End key; null for any other key. */
export function rovingIndex(key: string, i: number, n: number, vertical = false): number | null {
  if (n <= 0) return null;
  const next = vertical ? 'ArrowDown' : 'ArrowRight';
  const prev = vertical ? 'ArrowUp' : 'ArrowLeft';
  if (key === next || (!vertical && key === 'ArrowDown')) return (i + 1) % n;
  if (key === prev || (!vertical && key === 'ArrowUp')) return (i - 1 + n) % n;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return null;
}

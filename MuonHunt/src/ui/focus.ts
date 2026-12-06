// Keyboard focus: a trap for dialogs, and a way to move focus to a screen's heading.
import type { RefObject } from 'preact';
import { useEffect, useState } from 'preact/hooks';

const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])', 'select:not([disabled])',
  'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])',
].join(',');

const shown = (el: HTMLElement): boolean => typeof el.getClientRects !== 'function' || el.getClientRects().length > 0;

/** The controls inside `root` that a Tab can reach, in order. */
export function focusables(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.getAttribute('aria-hidden') !== 'true' && !el.closest('[inert]') && shown(el),
  );
}

export interface TrapOptions {
  /** hand focus back to what had it before (default yes) */
  restore?: boolean;
  /** a selector inside the dialog for the control that starts with focus, or 'root' for the dialog
   *  itself (it needs tabindex -1) */
  initial?: string;
  /** the trap works only while this is true (default true): for a dialog that appears later */
  active?: boolean;
}

/**
 * Keep Tab and Shift+Tab inside a dialog while it is on screen. Focus starts inside it and, when it
 * closes, goes back to what had it. The key is caught before anything else sees it, so the 3D
 * view behind never becomes a stop.
 */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, options: TrapOptions = {}): void {
  const active = options.active !== false;
  useEffect(() => {
    const root = ref.current;
    if (!root || !active) return;
    const opener = document.activeElement as HTMLElement | null;
    const wanted = options.initial === 'root' ? root : options.initial ? root.querySelector<HTMLElement>(options.initial) : null;
    const start = wanted ?? focusables(root)[0] ?? root;
    if (!root.contains(document.activeElement)) start.focus?.({ preventScroll: true });

    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Tab') return;
      const list = focusables(root);
      const first = list[0];
      const last = list[list.length - 1];
      if (!first || !last) {
        e.preventDefault();
        root.focus?.({ preventScroll: true });
        return;
      }
      const active = document.activeElement;
      if (!active || !root.contains(active)) {
        e.preventDefault();
        first.focus?.({ preventScroll: true });
      } else if (e.shiftKey && (active === first || active === root)) {
        e.preventDefault();
        last.focus?.({ preventScroll: true });
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus?.({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (options.restore === false) return;
      requestAnimationFrame(() => {
        // the page itself is no place to hand focus back to (a dialog opened from one that has just closed finds
        // nothing focused when it starts), and a control that has been taken away cannot have it
        if (opener && opener !== document.body && opener.isConnected) opener.focus?.({ preventScroll: true });
      });
    };
  }, [active]);
}

/** Move focus to a screen's heading (it carries tabindex -1): where a new screen starts. */
export function focusHeading(root: ParentNode | null): void {
  root?.querySelector<HTMLElement>('h1[tabindex="-1"]')?.focus?.({ preventScroll: true });
}

/**
 * A press that takes away the control that was pressed (Try again) must say where the keyboard goes, or it falls to
 * the page, and the level is the same one, so no change of screen does it. For a start over that is the screen's
 * heading, the same place a new screen starts. Call it in the press itself, while the control is still in the page,
 * so the screen it belongs to can be found.
 */
export function headingAfter(from: Element | null | undefined): void {
  const screen = from?.closest?.('.app') ?? null;
  requestAnimationFrame(() => focusHeading(screen));
}

/** Select all the text of a field. `select()` alone does nothing on iOS Safari when the field is read-only;
 *  a selection range does the job there, so both are asked for (and a browser that cannot select at all
 *  leaves the text to be selected by hand). */
export function selectText(input: HTMLInputElement | null | undefined): void {
  if (!input) return;
  try {
    input.select();
    input.setSelectionRange?.(0, input.value.length);
  } catch {
    // a field that cannot be selected: the visitor can still press and hold on the text
  }
}

/** Does the box scroll (its content is taller than it is)? A box that scrolls and holds nothing a Tab can reach
 *  must be a Tab stop itself, or a keyboard visitor cannot read what is below the fold. Kept up to date as the box
 *  or its content changes size. */
export function useScrolls(ref: RefObject<HTMLElement | null>): boolean {
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = (): void => setScrolls(box.scrollHeight > box.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    if (box.firstElementChild) observer.observe(box.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return scrolls;
}


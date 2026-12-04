// Dialog and Sheet: modal boxes. Focus moves in and is trapped there, Escape and the scrim
// close, the rest of the page is inert while open, and focus returns to where it was on close.
// A Sheet is the same box anchored to the bottom edge on narrow screens (pickers, export).
//
// Before changing it: the page behind is made inert by setting `inert` on every other child of
// <body>, so popups opened from inside a dialog must render inside it: Menu and Tooltip find
// their host through portalHost(), which returns the nearest open dialog. The focus trap cycles
// only through what a visitor can reach (focusables()); and when the focused control inside is
// removed, focus falls to <body>, outside the box's own key handler, so the document listens for
// Escape and Tab too and focus is put back in the box.

import { type ComponentChildren, createPortal } from 'preact';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import { IconButton } from './Button';
import './overlay.css';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ComponentChildren;
  /** Buttons along the bottom edge. */
  actions?: ComponentChildren;
  /** 'dialog' is centred; 'sheet' rises from the bottom on narrow screens. */
  variant?: 'dialog' | 'sheet';
  size?: 'sm' | 'md' | 'lg';
  /** Accessible name of the close button. */
  closeLabel?: string;
}

/** Everything that may take focus from the keyboard; isTabbable() decides which of them can now. */
const CANDIDATES =
  'a[href], area[href], button, input, select, textarea, iframe, summary, [contenteditable]:not([contenteditable="false"]), [tabindex]';

/** Inside a closed <details>, only its own first <summary> is shown. */
function inClosedDetails(el: Element): boolean {
  for (let c: Element = el, p = el.parentElement; p; c = p, p = p.parentElement) {
    if (p.tagName !== 'DETAILS' || (p as HTMLDetailsElement).open) continue;
    const summary = Array.from(p.children).find((k) => k.tagName === 'SUMMARY');
    if (c !== summary) return true;
  }
  return false;
}

/**
 * True when the keyboard can reach `el` by Tab: not taken out of the tab order (a negative tab
 * index), not disabled, not inert, not hidden (the `hidden` attribute, `display: none`,
 * `visibility: hidden`, the closed part of a `details`). A visually hidden element that keeps a
 * place in the tab order (a skip link) counts as reachable, as it is.
 */
export function isTabbable(el: HTMLElement): boolean {
  // An editable region without its own tabindex reports -1 but is in the tab order.
  const order = el.isContentEditable && !el.hasAttribute('tabindex') ? 0 : el.tabIndex;
  if (order < 0) return false;
  if (el.matches(':disabled')) return false;
  if (el.closest('[inert], [hidden]')) return false;
  if (el.getClientRects().length === 0) return false;
  const view = el.ownerDocument.defaultView;
  if (view && view.getComputedStyle(el).visibility !== 'visible') return false;
  if (inClosedDetails(el)) return false;
  // Where the browser can say so itself, it also knows content-visibility and the like.
  if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ visibilityProperty: true })) return false;
  return true;
}

/** The tabbable elements inside `root`, in document order. */
export function focusables(root: Element): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(CANDIDATES)).filter(isTabbable);
}

/**
 * Where Tab (or Shift+Tab) goes inside a trap of `list` from `active`: an element to focus, or
 * `null` to stay put (nothing is tabbable), or `undefined` to let the browser move as usual.
 * The trap wraps at both ends; from an element that is not in the list (the box itself, a
 * control with a negative tab index, the page) it wraps when nothing in the list lies further
 * that way. `follows(a, b)` is true when `a` comes after `b` in the document.
 */
export function trapStep<T>(list: readonly T[], active: T | null, shift: boolean, follows: (a: T, b: T) => boolean): T | null | undefined {
  const first = list[0];
  const last = list[list.length - 1];
  if (first === undefined || last === undefined) return null;
  const i = active === null ? -1 : list.indexOf(active);
  if (i >= 0) {
    if (shift && i === 0) return last;
    if (!shift && i === list.length - 1) return first;
    return undefined;
  }
  if (active === null) return shift ? last : first;
  if (shift) return list.some((el) => follows(active, el)) ? undefined : last;
  return list.some((el) => follows(el, active)) ? undefined : first;
}

const follows = (a: Node, b: Node): boolean => (b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

/** Move Tab or Shift+Tab inside `box`; called for keys the box sees and keys that missed it. */
function trapTab(box: HTMLElement, e: KeyboardEvent, from: HTMLElement | null): void {
  const to = trapStep(focusables(box), from, e.shiftKey, follows);
  if (to === undefined) return;
  e.preventDefault();
  to?.focus();
}

/** Run `fn` after Preact's effects for the current render (they run after the next frame). */
function afterEffects(fn: () => void): () => void {
  let done = false;
  let raf = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const run = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(fn);
  };
  raf = requestAnimationFrame(run);
  timer = setTimeout(run, 100);
  return () => {
    done = true;
    cancelAnimationFrame(raf);
    if (timer !== null) clearTimeout(timer);
  };
}

export function Dialog({ open, onClose, title, children, actions, variant = 'dialog', size = 'md', closeLabel = 'Close' }: DialogProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // A layout effect, so focus moves in and comes back in the same frame as the box appears.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement as HTMLElement | null;
    const made: Element[] = [];
    for (const el of Array.from(document.body.children)) {
      if (el !== root.current && !el.hasAttribute('inert')) {
        el.setAttribute('inert', '');
        made.push(el);
      }
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const b = box.current;
    if (b) {
      const auto = b.querySelector<HTMLElement>('[data-autofocus]');
      const first = auto ?? focusables(b.querySelector('.ag-dialog__body') ?? b)[0] ?? b;
      first.focus({ preventScroll: true });
    }

    // This dialog is the one in front unless a dialog opened from it has made it inert.
    const inFront = () => !!root.current && !root.current.closest('[inert]');
    const lost = () => {
      const a = document.activeElement;
      return !a || a === document.body || a === document.documentElement;
    };

    // Keys pressed while focus is outside the dialog (it fell to <body> when the focused control
    // was removed) never reach the box's handler: Escape still closes, Tab comes back in.
    const onDocKey = (e: KeyboardEvent) => {
      const r = root.current;
      const bx = box.current;
      if (!r || !bx || !inFront() || e.defaultPrevented) return;
      if (e.target instanceof Node && r.contains(e.target)) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
      } else if (e.key === 'Tab') {
        trapTab(bx, e, null);
      } else if (lost()) {
        bx.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onDocKey);

    // Focus lost because the focused control was removed: put it back on the box, after the
    // views' own effects have had their chance to focus what replaced it.
    let cancel: (() => void) | null = null;
    const restore = () => {
      cancel = null;
      if (b && b.isConnected && inFront() && lost()) b.focus({ preventScroll: true });
    };
    const watch = typeof MutationObserver === 'function' && b
      ? new MutationObserver(() => {
        if (cancel === null && lost()) cancel = afterEffects(restore);
      })
      : null;
    if (watch && b) watch.observe(b, { childList: true, subtree: true });

    return () => {
      document.removeEventListener('keydown', onDocKey);
      watch?.disconnect();
      cancel?.();
      for (const el of made) el.removeAttribute('inert');
      document.body.style.overflow = overflow;
      if (before && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close.current();
      return;
    }
    if (e.key !== 'Tab' || !box.current) return;
    const a = document.activeElement;
    trapTab(box.current, e, a instanceof HTMLElement && box.current.contains(a) ? a : null);
  };

  return createPortal(
    <div ref={root} class={`ag-modal ag-modal--${variant}`}>
      <div class="ag-modal__scrim" onClick={() => close.current()} />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
        class={`ag-dialog ag-dialog--${size}`}
        onKeyDown={onKeyDown}
      >
        <header class="ag-dialog__head">
          <h2 class="ag-dialog__title" id={`${id}-title`}>{title}</h2>
          <IconButton icon="close" label={closeLabel} variant="ghost" size="sm" onClick={() => close.current()} />
        </header>
        <div class="ag-dialog__body">{children}</div>
        {actions !== undefined && <footer class="ag-dialog__foot">{actions}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/** A Dialog that rises from the bottom edge on narrow screens. */
export function Sheet(props: Omit<DialogProps, 'variant'>) {
  return <Dialog {...props} variant="sheet" />;
}

// Dialog: a modal box. Focus moves in and stays in, Escape and a press outside close it, the
// page behind cannot be reached while it is open, and focus goes back to where it was (plan
// T12). On a narrow screen it is a sheet that rises from the bottom edge.
//
// The one thing to know before changing anything: when the focused control inside the dialog
// is removed (a row deleted, a step replaced), the browser drops focus on <body>, outside the
// box, and a key handler on the box never hears the next Escape or Tab. So the document
// listens too, and a MutationObserver puts focus back on the box. The page behind is made
// inert by setting `inert` on every other child of <body> except those marked data-ek-keep
// (the toast host), which is why a tooltip opened from a dialog renders inside it (util.ts,
// popupHost).
import { type ComponentChildren, createPortal } from 'preact';
import { useId, useLayoutEffect, useRef } from 'preact/hooks';
import { IconButton } from './Button';
import { cx, tabbables } from './util';
import './overlay.css';

export interface DialogProps {
  open: boolean;
  /** Asked for by Escape, the close button and a press outside the box. */
  onClose: () => void;
  title: string;
  children?: ComponentChildren;
  /** Buttons along the bottom edge. */
  actions?: ComponentChildren;
  /** Accessible name of the close button. */
  closeLabel?: string;
  class?: string;
}

const lostFocus = (): boolean => {
  const a = document.activeElement;
  return !a || a === document.body || a === document.documentElement;
};

/** Tab or Shift+Tab inside `box`, wrapping at both ends; from outside it, the first or last. */
function trapTab(box: HTMLElement, e: KeyboardEvent): void {
  const list = tabbables(box);
  const first = list[0];
  const last = list[list.length - 1];
  if (!first || !last) {
    e.preventDefault();
    box.focus({ preventScroll: true });
    return;
  }
  const a = document.activeElement;
  const inside = a instanceof HTMLElement && box.contains(a) && a !== box;
  if (e.shiftKey ? !inside || a === first : !inside || a === last) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
}

export function Dialog({ open, onClose, title, children, actions, closeLabel = 'Close', class: cls }: DialogProps) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // A layout effect, so focus moves in during the same frame the box appears.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const b = box.current;
    const r = root.current;
    if (!b || !r) return undefined;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const made: Element[] = [];
    for (const el of Array.from(document.body.children)) {
      if (el === r || el.hasAttribute('inert') || el.hasAttribute('data-ek-keep')) continue;
      el.setAttribute('inert', '');
      made.push(el);
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    (b.querySelector<HTMLElement>('[data-autofocus]') ?? tabbables(b.querySelector('.ek-dialog__body') ?? b)[0] ?? b).focus({ preventScroll: true });

    // This dialog is the one in front unless a dialog opened from it has made it inert.
    const inFront = () => !r.closest('[inert]');
    const onDocKey = (e: KeyboardEvent) => {
      if (!inFront() || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
      } else if (e.key === 'Tab') {
        trapTab(b, e);
      } else if (lostFocus()) {
        b.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', onDocKey);

    // Focus fell to <body> because the focused control was removed: bring it back to the box,
    // one task later so that whatever replaced the control may claim focus first.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const watch = new MutationObserver(() => {
      if (timer !== null || !lostFocus()) return;
      timer = setTimeout(() => {
        timer = null;
        if (b.isConnected && inFront() && lostFocus()) b.focus({ preventScroll: true });
      }, 0);
    });
    watch.observe(b, { childList: true, subtree: true });

    return () => {
      document.removeEventListener('keydown', onDocKey);
      watch.disconnect();
      if (timer !== null) clearTimeout(timer);
      for (const el of made) el.removeAttribute('inert');
      document.body.style.overflow = overflow;
      if (before && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div ref={root} class="ek-modal">
      <div class="ek-modal__scrim" onPointerDown={(e) => { if (e.pointerType !== 'mouse' || e.button === 0) close.current(); }} />
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} tabIndex={-1} class={cx('ek-dialog', cls)}>
        <header class="ek-dialog__head">
          <h2 id={`${id}-t`} class="ek-dialog__title">{title}</h2>
          <IconButton icon="close" label={closeLabel} onClick={() => close.current()} />
        </header>
        <div class="ek-dialog__body">{children}</div>
        {actions !== undefined && <footer class="ek-dialog__foot">{actions}</footer>}
      </div>
    </div>,
    document.body,
  );
}

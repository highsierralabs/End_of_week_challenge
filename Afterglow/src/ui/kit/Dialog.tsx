// Dialog and Sheet: modal boxes. Focus moves in and is trapped there, Escape and the scrim
// close, the rest of the page is inert while open, and focus returns to where it was on close.
// A Sheet is the same box anchored to the bottom edge on narrow screens (pickers, export).
//
// Before changing it: the page behind is made inert by setting `inert` on every other child of
// <body>, so popups opened from inside a dialog must render inside it: Menu and Tooltip find
// their host through portalHost(), which returns the nearest open dialog.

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

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The tabbable elements inside `root`, in order. */
export function focusables(root: Element): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.hasAttribute('inert') && el.getClientRects().length > 0);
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
    return () => {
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
    const list = focusables(box.current);
    const first = list[0];
    const last = list[list.length - 1];
    if (!first || !last) {
      e.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === box.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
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

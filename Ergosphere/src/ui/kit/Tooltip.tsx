// Tooltip: a short line of help that appears beside a control when the pointer rests on it or
// the keyboard focuses it, and goes on Escape, on a press, or when the pointer or focus leaves
// (plan T12).
//
// The one thing to know before changing anything: the floating box is for the eye only
// (aria-hidden). A screen reader gets the same words from a hidden element that is always in
// the page and is named by aria-describedby on the control, so the description works before the
// box has ever been shown and wherever the box is drawn. A touch does not open a tooltip: a
// control's name must never depend on one.
import { type ComponentChildren, createPortal } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { popupHost, tabbables } from './util';
import './overlay.css';

export interface TooltipProps {
  /** The help text: plain, one line or two. */
  text: string;
  /** The control. */
  children: ComponentChildren;
  /** False when the text only repeats the control's accessible name (an icon button's label). */
  describe?: boolean;
}

/** Milliseconds the pointer must rest before the tip shows; the keyboard gets it at once. */
const REST_MS = 450;
/** Gap between the control and the tip, and the least distance to the window's edge, in CSS px. */
const GAP = 6;
const MARGIN = 4;

export function Tooltip({ text, children, describe = true }: TooltipProps) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  openRef.current = open;

  useEffect(() => {
    const a = anchor.current;
    if (!a) return undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clear = () => { if (timer !== null) clearTimeout(timer); timer = null; };
    const show = (delay: number) => { clear(); timer = setTimeout(() => setOpen(true), delay); };
    const hide = () => { clear(); setOpen(false); };
    const onEnter = (e: PointerEvent) => { if (e.pointerType !== 'touch') show(REST_MS); };
    const onFocus = (e: FocusEvent) => {
      // Only keyboard focus: a click focuses a button too, and the pointer has its own rule.
      if (e.target instanceof Element && e.target.matches(':focus-visible')) show(0);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !openRef.current) return;
      // Escape puts the tip away and stops there, so it does not also close a dialog around it.
      e.stopPropagation();
      hide();
    };
    a.addEventListener('pointerenter', onEnter);
    a.addEventListener('pointerleave', hide);
    a.addEventListener('pointerdown', hide);
    a.addEventListener('focusin', onFocus);
    a.addEventListener('focusout', hide);
    a.addEventListener('keydown', onKey);
    return () => {
      clear();
      a.removeEventListener('pointerenter', onEnter);
      a.removeEventListener('pointerleave', hide);
      a.removeEventListener('pointerdown', hide);
      a.removeEventListener('focusin', onFocus);
      a.removeEventListener('focusout', hide);
      a.removeEventListener('keydown', onKey);
    };
  }, []);

  // Name the hidden description on the control itself: that is where a screen reader looks.
  useEffect(() => {
    const a = anchor.current;
    if (!a || !describe) return undefined;
    const target = tabbables(a)[0] ?? (a.firstElementChild instanceof HTMLElement ? a.firstElementChild : null);
    if (!target || target.hasAttribute('aria-describedby')) return undefined;
    target.setAttribute('aria-describedby', `${id}-d`);
    return () => target.removeAttribute('aria-describedby');
  }, [describe, id]);

  // Place the box above the control, or below when there is no room, and inside the window.
  useLayoutEffect(() => {
    const a = anchor.current;
    const t = tip.current;
    if (!open || !a || !t) return;
    const r = a.getBoundingClientRect();
    const box = t.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    let top = r.top - box.height - GAP;
    if (top < MARGIN) top = r.bottom + GAP;
    const left = Math.max(MARGIN, Math.min(vw - box.width - MARGIN, r.left + r.width / 2 - box.width / 2));
    t.style.left = `${Math.round(left)}px`;
    t.style.top = `${Math.round(top)}px`;
    t.dataset.placed = 'true';
  }, [open, text]);

  return (
    <span ref={anchor} class="ek-tip-anchor">
      {children}
      {describe && <span id={`${id}-d`} class="ek-sr">{text}</span>}
      {open && createPortal(<div ref={tip} class="ek-tip" aria-hidden="true">{text}</div>, popupHost(anchor.current))}
    </span>
  );
}

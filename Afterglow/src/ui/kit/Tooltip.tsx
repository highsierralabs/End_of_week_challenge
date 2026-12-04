// Tooltip: a short hint shown on hover (mouse and pen) and on keyboard focus, after a pause. The
// text is also the trigger's accessible description, so a screen reader hears it without the
// popup. Never put anything only here: touch users do not see tooltips.
//
// Before changing it: the trigger gets aria-describedby by cloning a single element child, or by
// calling a function child with the description id (for components such as Knob that take a
// `describedBy` prop). The popup is fixed-positioned in a portal so panels with overflow never
// clip it.

import { type ComponentChildren, type VNode, cloneElement, createPortal, isValidElement } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { portalHost } from './portal';
import './overlay.css';

export interface TooltipProps {
  text: string;
  /** One element, or a function given the description id. */
  children: VNode | ((describedBy: string) => ComponentChildren);
  placement?: 'top' | 'bottom';
  /** ms before showing on hover. */
  delay?: number;
}

const EDGE = 8;

export function Tooltip({ text, children, placement = 'top', delay = 450 }: TooltipProps) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [at, setAt] = useState<{ x: number; y: number; place: 'top' | 'bottom' } | null>(null);

  const clear = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  const show = (wait: number) => {
    clear();
    timer.current = setTimeout(() => {
      const el = (anchor.current?.firstElementChild as HTMLElement | null) ?? anchor.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const place = placement === 'top' && r.top < 48 ? 'bottom' : placement;
      setAt({ x: r.left + r.width / 2, y: place === 'top' ? r.top - 6 : r.bottom + 6, place });
    }, wait);
  };
  const hide = () => {
    clear();
    setAt(null);
  };
  useEffect(() => clear, []);

  // Keep the popup inside the viewport once its width is known.
  useLayoutEffect(() => {
    const el = tip.current;
    if (!el || !at) return;
    const w = el.offsetWidth;
    const left = Math.min(window.innerWidth - EDGE - w, Math.max(EDGE, at.x - w / 2));
    el.style.left = `${left}px`;
  }, [at]);

  useEffect(() => {
    if (!at) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hide, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hide, true);
    };
  }, [at]);

  const trigger = typeof children === 'function' ? children(id) : isValidElement(children) ? cloneElement(children, { 'aria-describedby': id }) : children;

  return (
    <span
      ref={anchor}
      class="ag-tip-anchor"
      onPointerEnter={(e) => e.pointerType !== 'touch' && show(delay)}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocusIn={(e) => {
        // Keyboard focus only: a click also focuses, and the hover path covers mice.
        if ((e.target as HTMLElement).matches(':focus-visible')) show(150);
      }}
      onFocusOut={hide}
    >
      {trigger}
      <span id={id} class="ag-visually-hidden">{text}</span>
      {at &&
        createPortal(
          <div ref={tip} class={`ag-tip ag-tip--${at.place}`} style={{ top: `${at.y}px`, left: `${at.x}px` }} aria-hidden="true">
            {text}
          </div>,
          portalHost(anchor.current),
        )}
    </span>
  );
}

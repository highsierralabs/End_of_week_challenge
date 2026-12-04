// Hooks shared by the panels: the width a panel has (to choose between the wide layout and the
// phone one), and the values of controls being moved before the store has them.
//
// Before changing it: a control being dragged calls nudgeParam (sound only), so the song does
// not hold its value until the gesture ends. useLiveValues keeps that value for drawing, tagged
// with the stored value it started from; as soon as the stored value changes (the commit, an
// undo) the live value is ignored, so a stale one can never hide the song.

import { type RefObject } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

/** Width of the element in CSS px, followed with a ResizeObserver; `guess` before the first measure. */
export function useWidth(ref: RefObject<HTMLElement | null>, guess: number): number {
  const [width, setWidth] = useState(guess);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w !== undefined && w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/** A first guess at a panel's width before it is measured: the window's. */
export function windowWidth(): number {
  return typeof window === 'undefined' ? 1024 : window.innerWidth;
}

interface Live {
  v: number;
  base: number;
}

export interface LiveValues {
  /** The value to draw: the live one while it belongs to the stored value, else the stored one. */
  value(id: string, stored: number): number;
  /** A control moved: remember its value against the stored value it started from. */
  input(id: string, v: number, stored: number): void;
  /** The gesture ended. */
  clear(id: string): void;
}

export function useLiveValues(): LiveValues {
  const [live, setLive] = useState<Record<string, Live>>({});
  const ref = useRef(live);
  ref.current = live;
  return {
    value(id, stored) {
      const l = ref.current[id];
      return l && l.base === stored ? l.v : stored;
    },
    input(id, v, stored) {
      setLive((m) => ({ ...m, [id]: { v, base: stored } }));
    },
    clear(id) {
      setLive((m) => {
        if (!(id in m)) return m;
        const next = { ...m };
        delete next[id];
        return next;
      });
    },
  };
}

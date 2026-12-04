// The pointer, key and wheel handling shared by Knob and Fader: drags with pointer capture, fine
// mode on Shift, double tap or double click to reset, and exactly one onCommit per gesture.
//
// Before changing it: views rely on the commit rule. onInput fires on every change (the host's
// fast path); onCommit fires once when a gesture ends and only if the value changed (pointer up,
// key up, or a pause after the wheel), because each commit becomes one undo step in the store.
// A gesture keeps the onCommit it began with and ends early, committing once, when the control
// unmounts or its parameter (spec.id) changes under it: the host has already heard the value, so
// dropping the commit would lose it from the song. Every way a gesture ends clears its record
// before committing, so no gesture can commit twice.

import { type TargetedKeyboardEvent, type TargetedPointerEvent, type TargetedWheelEvent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { type ParamSpec, clampParam, toNorm, fromNorm } from '../../contracts';
import { dragNorm, keyValue, wheelPixels, wheelValue } from './drag';

export type GestureAxis = 'dial' | 'vertical' | 'horizontal';

export interface ValueGestureOptions {
  spec: ParamSpec;
  value: number;
  onInput: (value: number) => void;
  onCommit?: (value: number) => void;
  axis: GestureAxis;
  /** Pixels for the full range, read when a drag starts (a fader measures its track). */
  pixels: (el: HTMLElement) => number;
  disabled?: boolean;
}

/** One gesture in progress: where it started, and what it commits to. */
interface Gesture {
  from: number;
  /** The onCommit prop when the gesture began: its target, even if the props move on. */
  onCommit: ((value: number) => void) | undefined;
  /** The parameter the gesture began on. */
  param: string;
}

interface DragState extends Gesture {
  id: number;
  x: number;
  y: number;
  norm: number;
  fine: boolean;
}

interface WheelState {
  gesture: Gesture | null;
  rest: number;
  timer: ReturnType<typeof setTimeout> | null;
}

const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_PX = 8;
const WHEEL_COMMIT_MS = 350;

export function useValueGesture(opts: ValueGestureOptions) {
  const o = useRef(opts);
  o.current = opts;
  const [active, setActive] = useState(false);
  const drag = useRef<DragState | null>(null);
  const last = useRef(opts.value);
  const key = useRef<Gesture | null>(null);
  const wheel = useRef<WheelState>({ gesture: null, rest: 0, timer: null });
  const tap = useRef({ t: 0, x: 0, y: 0 });

  // Outside a gesture the latest value is the prop.
  if (!drag.current && key.current === null && wheel.current.gesture === null) last.current = opts.value;

  const set = (v: number) => {
    const c = clampParam(o.current.spec, v);
    if (c === last.current) return;
    last.current = c;
    o.current.onInput(c);
  };
  const begin = (): Gesture => ({ from: last.current, onCommit: o.current.onCommit, param: o.current.spec.id });
  /** End a gesture whose record the caller has already cleared. */
  const finish = (g: Gesture) => {
    if (last.current !== g.from) g.onCommit?.(last.current);
  };

  /** End every gesture in progress now, each committing at most once. */
  const flush = () => {
    const d = drag.current;
    const k = key.current;
    const w = wheel.current;
    const g = w.gesture;
    if (!d && !k && !g) return;
    drag.current = null;
    key.current = null;
    w.gesture = null;
    w.rest = 0;
    if (w.timer !== null) {
      clearTimeout(w.timer);
      w.timer = null;
    }
    if (d) {
      setActive(false);
      finish(d);
    }
    if (k) finish(k);
    if (g) finish(g);
    // The gestures are over: from here the prop is the value again.
    last.current = o.current.value;
  };
  /** A gesture that began on another parameter ends before the next event starts a new one. */
  const settle = () => {
    const p = o.current.spec.id;
    const d = drag.current;
    const g = wheel.current.gesture;
    if ((d && d.param !== p) || (key.current && key.current.param !== p) || (g && g.param !== p)) flush();
  };

  // Unmount, or a new parameter under the same control: finish what is in progress against the
  // target it began with. The effect returns its cleanup on every path (some tests mock hooks).
  useEffect(() => flush, [opts.spec.id]);

  const onPointerDown = (e: TargetedPointerEvent<HTMLElement>) => {
    settle();
    if (o.current.disabled || e.button !== 0 || drag.current) return;
    const el = e.currentTarget;
    e.preventDefault();
    el.focus({ preventScroll: true });
    // Double tap or double click resets to the default: a gesture of its own.
    const now = e.timeStamp;
    const t = tap.current;
    if (now - t.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - t.x, e.clientY - t.y) < DOUBLE_TAP_PX) {
      tap.current = { t: 0, x: 0, y: 0 };
      const g = begin();
      set(o.current.spec.def);
      finish(g);
      return;
    }
    tap.current = { t: now, x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
    drag.current = { ...begin(), id: e.pointerId, x: e.clientX, y: e.clientY, norm: toNorm(o.current.spec, last.current), fine: e.shiftKey };
    setActive(true);
  };

  const onPointerMove = (e: TargetedPointerEvent<HTMLElement>) => {
    settle();
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const { spec, axis } = o.current;
    const pixels = o.current.pixels(e.currentTarget);
    const delta = (x: number, y: number) => (axis === 'dial' ? x - d.x - (y - d.y) : axis === 'vertical' ? d.y - y : x - d.x);
    // Shift pressed or released mid-drag: continue from here at the new speed.
    if (e.shiftKey !== d.fine) {
      d.norm = dragNorm(d.norm, delta(e.clientX, e.clientY), pixels, d.fine);
      d.x = e.clientX;
      d.y = e.clientY;
      d.fine = e.shiftKey;
    }
    const n = dragNorm(d.norm, delta(e.clientX, e.clientY), pixels, d.fine);
    if (Math.abs(e.clientX - tap.current.x) + Math.abs(e.clientY - tap.current.y) > DOUBLE_TAP_PX) tap.current.t = 0;
    set(fromNorm(spec, n));
  };

  const end = (e: TargetedPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setActive(false);
    finish(d);
  };

  const onKeyDown = (e: TargetedKeyboardEvent<HTMLElement>) => {
    settle();
    if (o.current.disabled) return;
    const v = keyValue(o.current.spec, last.current, e.key, e.shiftKey);
    if (v === null) return;
    e.preventDefault();
    if (key.current === null) key.current = begin();
    set(v);
  };
  const keyEnd = () => {
    const k = key.current;
    if (k === null) return;
    key.current = null;
    finish(k);
  };

  const onWheel = (e: TargetedWheelEvent<HTMLElement>) => {
    settle();
    if (o.current.disabled) return;
    e.preventDefault();
    const w = wheel.current;
    if (w.gesture === null) {
      w.gesture = begin();
      w.rest = 0;
    }
    if (w.timer !== null) clearTimeout(w.timer);
    const r = wheelValue(o.current.spec, last.current, wheelPixels(e.deltaY, e.deltaMode), e.shiftKey, w.rest);
    w.rest = r.rest;
    set(r.value);
    w.timer = setTimeout(() => {
      w.timer = null;
      const g = w.gesture;
      w.gesture = null;
      if (g) finish(g);
    }, WHEEL_COMMIT_MS);
  };

  return {
    active,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
      onKeyDown,
      onKeyUp: keyEnd,
      onBlur: keyEnd,
      onWheel,
    },
  };
}

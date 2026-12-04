// The pointer, key and wheel handling shared by Knob and Fader: drags with pointer capture, fine
// mode on Shift, double tap or double click to reset, and exactly one onCommit per gesture.
//
// Before changing it: views rely on the commit rule. onInput fires on every change (the host's
// fast path); onCommit fires once when a gesture ends and only if the value changed (pointer up,
// key up, or a pause after the wheel), because each commit becomes one undo step in the store.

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

interface DragState {
  id: number;
  x: number;
  y: number;
  norm: number;
  fine: boolean;
  startValue: number;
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
  const keyStart = useRef<number | null>(null);
  const wheel = useRef<{ start: number; rest: number; timer: ReturnType<typeof setTimeout> | null }>({ start: 0, rest: 0, timer: null });
  const tap = useRef({ t: 0, x: 0, y: 0 });

  // Outside a gesture the latest value is the prop.
  if (!drag.current && keyStart.current === null && wheel.current.timer === null) last.current = opts.value;

  const set = (v: number) => {
    const c = clampParam(o.current.spec, v);
    if (c === last.current) return;
    last.current = c;
    o.current.onInput(c);
  };
  const commit = (from: number) => {
    if (last.current !== from) o.current.onCommit?.(last.current);
  };

  useEffect(() => () => {
    const w = wheel.current;
    if (w.timer !== null) {
      clearTimeout(w.timer);
      w.timer = null;
    }
  }, []);

  const onPointerDown = (e: TargetedPointerEvent<HTMLElement>) => {
    if (o.current.disabled || e.button !== 0 || drag.current) return;
    const el = e.currentTarget;
    e.preventDefault();
    el.focus({ preventScroll: true });
    // Double tap or double click resets to the default: a gesture of its own.
    const now = e.timeStamp;
    const t = tap.current;
    if (now - t.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - t.x, e.clientY - t.y) < DOUBLE_TAP_PX) {
      tap.current = { t: 0, x: 0, y: 0 };
      const from = last.current;
      set(o.current.spec.def);
      commit(from);
      return;
    }
    tap.current = { t: now, x: e.clientX, y: e.clientY };
    el.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, norm: toNorm(o.current.spec, last.current), fine: e.shiftKey, startValue: last.current };
    setActive(true);
  };

  const onPointerMove = (e: TargetedPointerEvent<HTMLElement>) => {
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
    commit(d.startValue);
  };

  const onKeyDown = (e: TargetedKeyboardEvent<HTMLElement>) => {
    if (o.current.disabled) return;
    const v = keyValue(o.current.spec, last.current, e.key, e.shiftKey);
    if (v === null) return;
    e.preventDefault();
    if (keyStart.current === null) keyStart.current = last.current;
    set(v);
  };
  const keyEnd = () => {
    if (keyStart.current === null) return;
    const from = keyStart.current;
    keyStart.current = null;
    commit(from);
  };

  const onWheel = (e: TargetedWheelEvent<HTMLElement>) => {
    if (o.current.disabled) return;
    e.preventDefault();
    const w = wheel.current;
    if (w.timer === null) {
      w.start = last.current;
      w.rest = 0;
    } else clearTimeout(w.timer);
    const r = wheelValue(o.current.spec, last.current, wheelPixels(e.deltaY, e.deltaMode), e.shiftKey, w.rest);
    w.rest = r.rest;
    set(r.value);
    w.timer = setTimeout(() => {
      w.timer = null;
      commit(w.start);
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

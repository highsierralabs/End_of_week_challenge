// Slider: a value along a track, linear or logarithmic (plan T12). A logarithmic slider is how
// a range of many decades (a mass from 1 to 1e11 solar masses) fits in a panel's width; it
// shows a tick at every power of ten.
//
// The one thing to know before changing anything: this is not an <input type="range">, because
// that reports its position to a screen reader, and on a logarithmic track the position is not
// the value. Here aria-valuenow is the value itself, rounded to what is shown, and
// aria-valuetext says it with its unit. The arithmetic is in scale.ts and is tested there.
import { useId, useRef } from 'preact/hooks';
import { formatNumber } from './quantity-core';
import { type SliderScale, decadesOf, keyStepValue, roundSig, sliderFraction, sliderValue } from './scale';
import { cx } from './util';
import './controls.css';

export interface SliderProps {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  scale?: SliderScale;
  /** Accessible name; also the visible label unless `hideLabel`. */
  label: string;
  hideLabel?: boolean;
  /** The value as a visitor reads it ("4.3e6 solar masses"). Defaults to the number alone. */
  valueText?: (value: number) => string;
  /** Significant figures a drag lands on and a screen reader hears. */
  digits?: number;
  disabled?: boolean;
  /** Told when a drag starts and ends, so the owner can treat it as one change. */
  onGesture?: (active: boolean) => void;
  class?: string;
}

/** Fraction of the track one arrow key moves; Page Up and Page Down move ten times as far. */
const KEY_STEP = 0.01;

export function Slider({ value, onChange, min, max, scale = 'linear', label, hideLabel, valueText, digits = 3, disabled, onGesture, class: cls }: SliderProps) {
  const id = useId();
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const f = sliderFraction(value, min, max, scale);
  const shown = roundSig(Math.min(max, Math.max(min, Number.isFinite(value) ? value : min)), digits);
  const text = valueText ? valueText(shown) : formatNumber(shown, digits);
  const decades = decadesOf(min, max, scale);

  const set = (fraction: number) => {
    const next = sliderValue(fraction, min, max, scale, digits);
    if (next !== value) onChange(next);
  };
  const fromPointer = (e: PointerEvent) => {
    const t = track.current;
    if (!t) return;
    const r = t.getBoundingClientRect();
    if (r.width > 0) set((e.clientX - r.left) / r.width);
  };
  const end = (e: PointerEvent) => {
    if (!dragging.current) return;
    dragging.current = false;
    const el = e.currentTarget as HTMLElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    onGesture?.(false);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (disabled) return;
    const fine = e.shiftKey ? 0.1 : 1;
    // A step always changes the value (Rev 3): `keyStepValue` steps further where rounding would land on the same number.
    const by = (dir: 1 | -1, size: number): void => {
      const next = keyStepValue(value, dir, size, min, max, scale, digits);
      if (next !== value) onChange(next);
    };
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') by(1, KEY_STEP * fine);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') by(-1, KEY_STEP * fine);
    else if (e.key === 'PageUp') by(1, KEY_STEP * 10);
    else if (e.key === 'PageDown') by(-1, KEY_STEP * 10);
    else if (e.key === 'Home') set(0);
    else if (e.key === 'End') set(1);
    else return;
    e.preventDefault();
  };

  return (
    <div class={cx('ek-sliderfield', cls)}>
      <span id={`${id}-l`} class={hideLabel ? 'ek-sr' : 'ek-field__label'}>{label}</span>
      <div
        class="ek-slider"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-labelledby={`${id}-l`}
        aria-orientation="horizontal"
        aria-valuemin={roundSig(min, digits)}
        aria-valuemax={roundSig(max, digits)}
        aria-valuenow={shown}
        aria-valuetext={text}
        aria-disabled={disabled ? 'true' : undefined}
        style={{ '--f': String(f), '--decades': String(Math.max(1, decades)) }}
        data-ticks={decades >= 2 && decades <= 24 ? 'true' : undefined}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return;
          dragging.current = true;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          onGesture?.(true);
          fromPointer(e);
        }}
        onPointerMove={(e) => { if (dragging.current) fromPointer(e); }}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <div ref={track} class="ek-slider__track">
          <div class="ek-slider__fill" />
          <div class="ek-slider__thumb" />
        </div>
      </div>
      {!hideLabel && <span class="ek-sliderfield__value ek-num">{text}</span>}
    </div>
  );
}

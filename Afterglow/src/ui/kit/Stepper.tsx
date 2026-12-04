// Stepper: a number with minus and plus (tempo, bars, swing). Typeable; arrow keys step, Page
// keys step by ten; holding a button repeats. The field is a spinbutton for screen readers.
//
// Before changing it: typed text is only applied on Enter or blur, after clamping and rounding
// to `step`, so a half-typed "1" never sends a tempo of 1 to the engine.

import { useEffect, useRef, useState } from 'preact/hooks';
import { type TargetedKeyboardEvent, type TargetedPointerEvent } from 'preact';
import { Icon } from './icons';
import { type Tone, toneStyle } from './roles';
import { classes } from './Button';
import './controls.css';

export interface StepperProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  label: string;
  hideLabel?: boolean;
  /** Text after the number ("bpm", "bars"). */
  unit?: string;
  /** Digits after the point; default from `step`. */
  decimals?: number;
  tone?: Tone;
  disabled?: boolean;
  class?: string;
}

/** Clamp and round a typed or stepped number to the stepper's grid. */
export function snapStep(v: number, min: number, max: number, step: number): number {
  if (!Number.isFinite(v)) return min;
  const snapped = Math.round((v - min) / step) * step + min;
  const c = Math.min(max, Math.max(min, snapped));
  return Number(c.toFixed(10));
}

export function Stepper(props: StepperProps) {
  const { value, min, max, step = 1, onChange, label, hideLabel, unit, tone, disabled } = props;
  const decimals = props.decimals ?? (step < 1 ? Math.min(3, String(step).split('.')[1]?.length ?? 1) : 0);
  const show = (v: number) => v.toFixed(decimals);
  const [text, setText] = useState(show(value));
  const [editing, setEditing] = useState(false);
  const p = useRef(props);
  p.current = props;
  const repeat = useRef<{ t: ReturnType<typeof setTimeout> | null; v: number }>({ t: null, v: value });

  useEffect(() => {
    if (!editing) setText(show(value));
  }, [value, editing, decimals]);

  const stop = () => {
    if (repeat.current.t !== null) clearTimeout(repeat.current.t);
    repeat.current.t = null;
  };
  useEffect(() => stop, []);

  const bump = (dir: number, times = 1) => {
    const { min: lo, max: hi, step: st = 1 } = p.current;
    const next = snapStep(repeat.current.v + dir * st * times, lo, hi, st);
    repeat.current.v = next;
    if (next !== p.current.value) p.current.onChange(next);
  };

  const press = (dir: number) => (e: TargetedPointerEvent<HTMLButtonElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    repeat.current.v = p.current.value;
    bump(dir);
    stop();
    const loop = (delay: number) => {
      repeat.current.t = setTimeout(() => {
        bump(dir);
        loop(Math.max(40, delay * 0.85));
      }, delay);
    };
    loop(420);
  };

  const apply = () => {
    setEditing(false);
    const v = snapStep(Number.parseFloat(text), min, max, step);
    if (Number.isNaN(Number.parseFloat(text))) {
      setText(show(value));
      return;
    }
    setText(show(v));
    if (v !== value) onChange(v);
  };

  const onKeyDown = (e: TargetedKeyboardEvent<HTMLInputElement>) => {
    const k: Record<string, number> = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 };
    if (e.key === 'Enter') {
      apply();
      return;
    }
    if (e.key === 'Escape') {
      setEditing(false);
      setText(show(value));
      return;
    }
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const v = e.key === 'Home' ? min : max;
      setEditing(false);
      if (v !== value) onChange(v);
      return;
    }
    const d = k[e.key];
    if (d === undefined) return;
    e.preventDefault();
    setEditing(false);
    repeat.current.v = value;
    bump(Math.sign(d), Math.abs(d));
  };

  return (
    <div class={classes('ag-field', props.class)} style={toneStyle(tone)}>
      {!hideLabel && <span class="ag-field__label" aria-hidden="true">{label}</span>}
      <div class="ag-stepper" aria-disabled={disabled || undefined}>
        <button
          type="button"
          class="ag-stepper__btn"
          aria-label={`Decrease ${label.toLowerCase()}`}
          tabIndex={-1}
          disabled={disabled || value <= min}
          onPointerDown={press(-1)}
          onPointerUp={stop}
          onPointerCancel={stop}
          onPointerLeave={stop}
          onClick={(e) => {
            // Keyboard and assistive-technology activation arrive as a click with no pointer.
            if (e.detail === 0) {
              repeat.current.v = value;
              bump(-1);
            }
          }}
        >
          <Icon name="minus" size={16} />
        </button>
        <input
          class="ag-stepper__input ag-num"
          type="text"
          inputMode={step < 1 ? 'decimal' : 'numeric'}
          role="spinbutton"
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={unit ? `${show(value)} ${unit}` : show(value)}
          value={text}
          disabled={disabled}
          onFocus={(e) => e.currentTarget.select()}
          onInput={(e) => {
            setEditing(true);
            setText(e.currentTarget.value);
          }}
          onBlur={() => editing && apply()}
          onKeyDown={onKeyDown}
          size={Math.max(2, show(max).length)}
        />
        {unit && <span class="ag-stepper__unit" aria-hidden="true">{unit}</span>}
        <button
          type="button"
          class="ag-stepper__btn"
          aria-label={`Increase ${label.toLowerCase()}`}
          tabIndex={-1}
          disabled={disabled || value >= max}
          onPointerDown={press(1)}
          onPointerUp={stop}
          onPointerCancel={stop}
          onPointerLeave={stop}
          onClick={(e) => {
            if (e.detail === 0) {
              repeat.current.v = value;
              bump(1);
            }
          }}
        >
          <Icon name="plus" size={16} />
        </button>
      </div>
    </div>
  );
}

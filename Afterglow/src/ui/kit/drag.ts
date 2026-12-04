// The pure maths behind Knob and Fader: pointer movement, keys and the wheel turned into a new
// parameter value, and the slider attributes a screen reader gets. No DOM here, so Node tests
// cover it in full.
//
// Before changing it: everything moves in the normalised 0..1 domain of the contract's
// toNorm/fromNorm, so exp curves (cutoff, low cut) feel even across their range and stepped
// curves (int, enum, bool) are rounded by fromNorm alone. Keep it that way, or exp knobs will
// crawl at the bottom and leap at the top.

import { type ParamSpec, clampParam, formatParam, fromNorm, toNorm } from '../../contracts';

/** Pixels of knob drag for a continuous parameter's full range. */
export const KNOB_DRAG_PIXELS = 200;
/** Fine mode (Shift held) moves this much slower. */
export const FINE_FACTOR = 0.1;
/** Keyboard steps in the normalised domain for continuous curves. */
export const KEY_STEP = 0.01;
export const KEY_PAGE = 0.1;
/** Wheel pixels for a continuous parameter's full range (a mouse notch is about 100 px). */
export const WHEEL_PIXELS_PER_RANGE = 2000;
/** Wheel pixels per step for stepped curves. */
export const WHEEL_STEP_PIXELS = 50;

/** int, enum and bool move in whole steps. */
export function isStepped(spec: ParamSpec): boolean {
  return spec.curve === 'int' || spec.curve === 'enum' || spec.curve === 'bool';
}

/**
 * A range that crosses zero (pan, detune, envelope amount) is drawn from its centre. Levels in
 * dB are not: -60..+6 dB is a level that grows from the bottom, with 0 dB only a mark.
 */
export function isBipolar(spec: ParamSpec): boolean {
  return spec.curve === 'lin' && spec.min < 0 && spec.max > 0 && spec.unit !== 'dB';
}

/** Where the lit sweep of a knob or fader starts, 0..1: the zero point for bipolar ranges. */
export function originNorm(spec: ParamSpec): number {
  return isBipolar(spec) ? toNorm(spec, 0) : 0;
}

/**
 * Pixels of knob drag for the full range. Stepped parameters get a fixed distance per step
 * (between 96 and 240 px in all), so a three-way switch does not need a long throw and a
 * 0..127 integer is still reachable in one drag.
 */
export function dragPixels(spec: ParamSpec): number {
  if (!isStepped(spec)) return KNOB_DRAG_PIXELS;
  const steps = Math.max(1, Math.round(spec.max - spec.min));
  return Math.min(240, Math.max(96, steps * 28));
}

/**
 * The normalised position after a drag: `delta` pixels of movement (positive turns up) from a
 * gesture that started at `startNorm`, over `pixels` for the full range. Clamped to 0..1.
 */
export function dragNorm(startNorm: number, delta: number, pixels: number, fine: boolean): number {
  const scale = fine ? FINE_FACTOR : 1;
  const n = startNorm + (delta / Math.max(1, pixels)) * scale;
  return Math.min(1, Math.max(0, n));
}

/** The value after a drag: dragNorm, mapped through the spec's curve. */
export function dragValue(spec: ParamSpec, startNorm: number, delta: number, pixels: number, fine: boolean): number {
  return fromNorm(spec, dragNorm(startNorm, delta, pixels, fine));
}

/** The value after one step up (dir 1) or down (dir -1), small or a page. */
export function stepValue(spec: ParamSpec, value: number, dir: 1 | -1, page: boolean, fine: boolean): number {
  if (isStepped(spec)) {
    const range = spec.max - spec.min;
    const big = spec.curve === 'int' ? Math.max(1, Math.round(range / 10)) : 1;
    return clampParam(spec, Math.round(value) + dir * (page ? big : 1));
  }
  const step = (page ? KEY_PAGE : KEY_STEP) * (fine ? FINE_FACTOR : 1);
  return fromNorm(spec, toNorm(spec, value) + dir * step);
}

/**
 * The value a key press asks for, or null when the key is not a slider key. Arrows step (Shift
 * for fine), Page keys take big steps, Home and End go to the ends, Delete and Backspace go back
 * to the default.
 */
export function keyValue(spec: ParamSpec, value: number, key: string, shift: boolean): number | null {
  switch (key) {
    case 'ArrowUp':
    case 'ArrowRight':
      return stepValue(spec, value, 1, false, shift);
    case 'ArrowDown':
    case 'ArrowLeft':
      return stepValue(spec, value, -1, false, shift);
    case 'PageUp':
      return stepValue(spec, value, 1, true, false);
    case 'PageDown':
      return stepValue(spec, value, -1, true, false);
    case 'Home':
      return spec.min;
    case 'End':
      return spec.max;
    case 'Delete':
    case 'Backspace':
      return spec.def;
    default:
      return null;
  }
}

/** A WheelEvent's deltaY in pixels, whatever its deltaMode (0 pixels, 1 lines, 2 pages). */
export function wheelPixels(deltaY: number, deltaMode: number): number {
  if (deltaMode === 1) return deltaY * 16;
  if (deltaMode === 2) return deltaY * 400;
  return deltaY;
}

/**
 * The value after a wheel movement of `px` pixels (positive is down, which turns down), and the
 * pixels left over. Stepped curves keep a remainder so a trackpad's small deltas add up to one
 * step at a time; pass the returned `rest` back in with the next event.
 */
export function wheelValue(spec: ParamSpec, value: number, px: number, fine: boolean, rest = 0): { value: number; rest: number } {
  if (isStepped(spec)) {
    let acc = rest + px;
    // A change of direction drops what was saved for the other way.
    if (rest !== 0 && Math.sign(rest) !== Math.sign(px)) acc = px;
    const steps = Math.trunc(acc / WHEEL_STEP_PIXELS);
    return { value: clampParam(spec, Math.round(value) - steps), rest: acc - steps * WHEEL_STEP_PIXELS };
  }
  const n = toNorm(spec, value) - (px / WHEEL_PIXELS_PER_RANGE) * (fine ? FINE_FACTOR : 1);
  return { value: fromNorm(spec, n), rest: 0 };
}

/** The ARIA attributes of a slider bound to a parameter: the value as shown, and its text. */
export interface SliderAria {
  role: 'slider';
  'aria-valuemin': number;
  'aria-valuemax': number;
  'aria-valuenow': number;
  'aria-valuetext': string;
}

/**
 * The value rounded to the digits the control shows for it (formatParam's rule: whole steps for
 * int, enum and bool; none from 100 up, one from 10 up, two below), kept inside the range. A
 * screen reader reads aria-valuenow when there is no text, and 52.123288042056075 says nothing
 * the control can show.
 */
export function shownValue(spec: ParamSpec, value: number): number {
  const v = clampParam(spec, value);
  const abs = Math.abs(v);
  const digits = isStepped(spec) ? 0 : abs >= 100 ? 0 : abs >= 10 ? 1 : 2;
  const r = Number(v.toFixed(digits));
  // Adding zero turns -0 into 0; the clamp keeps a rounded end inside a range like 0.001..1.
  return Math.min(spec.max, Math.max(spec.min, r)) + 0;
}

export function sliderAria(spec: ParamSpec, value: number): SliderAria {
  const v = clampParam(spec, value);
  return {
    role: 'slider',
    'aria-valuemin': spec.min,
    'aria-valuemax': spec.max,
    'aria-valuenow': shownValue(spec, v),
    'aria-valuetext': formatParam(spec, v),
  };
}

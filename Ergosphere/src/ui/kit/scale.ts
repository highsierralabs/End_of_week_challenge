// Where a value sits along a slider, linear or logarithmic, and the points of a sparkline: the
// pure arithmetic behind Slider and Sparkline (plan T12). No DOM.
//
// The one thing to know before changing anything: a logarithmic scale needs both ends above
// zero. With an end at or below zero these functions fall back to a linear scale instead of
// returning NaN, because no NaN may leave a function (AGENTS.md).

export type SliderScale = 'linear' | 'log';

const usableLog = (min: number, max: number): boolean => min > 0 && max > 0;

/** `x` rounded to `digits` significant figures. */
export function roundSig(x: number, digits: number): number {
  if (!Number.isFinite(x) || x === 0) return 0;
  return Number(x.toPrecision(Math.min(17, Math.max(1, Math.round(digits)))));
}

/** How far along the track `value` sits, from 0 to 1. Values outside the range sit at an end. */
export function sliderFraction(value: number, min: number, max: number, scale: SliderScale = 'linear'): number {
  if (!Number.isFinite(value) || !(max > min)) return 0;
  const v = Math.min(max, Math.max(min, value));
  const f = scale === 'log' && usableLog(min, max) ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min);
  return Math.min(1, Math.max(0, f));
}

/**
 * The value at fraction `f` of the track, rounded to `digits` significant figures so that what
 * a drag lands on is a number worth reading, and held inside the range after rounding.
 */
export function sliderValue(f: number, min: number, max: number, scale: SliderScale = 'linear', digits = 3): number {
  if (!(max > min)) return Number.isFinite(min) ? min : 0;
  const t = Number.isFinite(f) ? Math.min(1, Math.max(0, f)) : 0;
  if (t === 0) return min;
  if (t === 1) return max;
  const raw = scale === 'log' && usableLog(min, max) ? min * (max / min) ** t : min + (max - min) * t;
  // A linear range that does not start at zero is rounded in its span, not in its value, or a
  // slider from 1000 to 1001 would have two positions.
  const rounded = scale === 'log' && usableLog(min, max) ? roundSig(raw, digits) : min + roundSig(raw - min, digits);
  return Math.min(max, Math.max(min, rounded));
}

/**
 * The value one key press moves to: `step` of the track in direction `dir` (+1 or -1) from
 * `value`, rounded as `sliderValue` rounds. Where that rounds back to the value shown (a log
 * slider with 2 digits near 1 moves 0.01 of the track to the same two figures), the step grows
 * until the value changes or the end is reached, so a key press always moves (Rev 3).
 */
export function keyStepValue(value: number, dir: 1 | -1, step: number, min: number, max: number, scale: SliderScale = 'linear', digits = 3): number {
  if (!(max > min)) return Number.isFinite(min) ? min : 0;
  const v = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
  const shown = roundSig(v, digits);
  const f = sliderFraction(v, min, max, scale);
  const size = Number.isFinite(step) && step > 0 ? step : 0.01;
  for (let k = 1; k <= 1000; k++) {
    const t = f + dir * size * k;
    const next = sliderValue(t, min, max, scale, digits);
    if (dir * (next - v) > 0 && next !== shown) return next;
    if (t <= 0 || t >= 1) return next;
  }
  return dir > 0 ? max : min;
}

/** How many powers of ten a logarithmic range spans (0 for a linear or unusable one). */
export function decadesOf(min: number, max: number, scale: SliderScale): number {
  return scale === 'log' && usableLog(min, max) && max > min ? Math.log10(max / min) : 0;
}

/**
 * The points of a sparkline: `values` spread across `width`, scaled so the least value sits
 * `pad` above the bottom and the greatest `pad` below the top. A value that is not a number
 * breaks the line: each run of numbers is returned as its own list of x, y pairs. A series
 * that never changes is drawn through the middle.
 */
export function sparklineRuns(values: ArrayLike<number>, width: number, height: number, pad = 1): number[][] {
  const n = values.length;
  const runs: number[][] = [];
  if (n === 0 || !(width > 0) || !(height > 0)) return runs;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = values[i]!;
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (lo > hi) return runs;
  const span = hi - lo;
  const inner = Math.max(0, height - 2 * pad);
  let run: number[] | null = null;
  for (let i = 0; i < n; i++) {
    const v = values[i]!;
    if (!Number.isFinite(v)) { run = null; continue; }
    if (!run) { run = []; runs.push(run); }
    const x = n === 1 ? width / 2 : (i / (n - 1)) * width;
    const y = span > 0 ? pad + (1 - (v - lo) / span) * inner : height / 2;
    run.push(x, y);
  }
  return runs;
}

// Axes of the wave panel's plots (plan T27): an auto-ranging strain axis labelled in real strain,
// a time axis in the observer's seconds (or minutes, hours, years), and a logarithmic frequency
// axis in hertz with SI prefixes. Pure: Node tests import this file directly.
//
// The one thing to know before changing anything: every function here takes and returns plain
// SI numbers (strain is dimensionless; seconds; hertz). The plot code only places what these
// functions decide, so a label can be tested without a canvas.
import { YEAR_S } from '../../contracts/units';
import { formatNumber } from '../kit/quantity-core';

const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const MINUS = '−';

/** `10` with `e` as a superscript: "10⁻²¹". */
export function powerOfTen(e: number): string {
  const digits = String(Math.abs(e)).split('').map((d) => SUPER[Number(d)]).join('');
  return `10${e < 0 ? '⁻' : ''}${digits}`;
}

/** A number for a tick: up to three significant figures, no trailing zeros, a real minus sign. */
export function tickNumber(x: number): string {
  if (x === 0 || Math.abs(x) < 1e-12) return '0';
  const s = formatNumber(x, 3);
  return s.startsWith('-') ? `${MINUS}${s.slice(1)}` : s;
}

/** Steps a "nice" axis may use, in units of a power of ten. */
const NICE = [1, 2, 2.5, 5, 10] as const;

/** A step of 1, 2, 2.5 or 5 times a power of ten that cuts `span` into about `target` pieces. */
export function niceStep(span: number, target: number): number {
  if (!(span > 0) || !Number.isFinite(span)) return 1;
  const raw = span / Math.max(1, target);
  const e = Math.floor(Math.log10(raw));
  const base = Math.pow(10, e);
  const m = raw / base;
  const pick = NICE.find((n) => n >= m - 1e-9) ?? 10;
  return pick * base;
}

export interface StrainAxis {
  /** The axis runs from -limit to +limit. */
  readonly limit: number;
  readonly ticks: readonly number[];
  /** Power of ten the tick labels are in ("10⁻²¹"), and the labels themselves. */
  readonly exponent: number;
  readonly unitLabel: string;
  readonly labels: readonly string[];
}

/** Least strain an axis is ever drawn for, so that a silent trace still has a labelled axis. */
export const STRAIN_FLOOR = 1e-40;

/**
 * A symmetric strain axis that holds `peak` (the largest |h| shown) with a little room: ticks
 * every 1, 2, 2.5 or 5 times a power of ten, two to four on each side of zero, labelled as
 * multiples of one power of ten that the axis title names.
 */
export function strainAxis(peak: number): StrainAxis {
  const m = Math.max(Number.isFinite(peak) ? Math.abs(peak) : 0, STRAIN_FLOOR) * 1.08;
  const step = niceStep(m, 3);
  const limit = Math.ceil(m / step - 1e-9) * step;
  const exponent = Math.floor(Math.log10(limit) + 1e-9);
  const unit = Math.pow(10, exponent);
  const ticks: number[] = [];
  const steps = Math.round(limit / step);
  for (let k = -steps; k <= steps; k++) ticks.push(k * step);
  return { limit, ticks, exponent, unitLabel: powerOfTen(exponent), labels: ticks.map((t) => tickNumber(t / unit)) };
}

/** Time units the axis may be written in, smallest first, in seconds. */
export const TIME_UNITS: readonly (readonly [string, number])[] = [
  ['µs', 1e-6],
  ['ms', 1e-3],
  ['s', 1],
  ['min', 60],
  ['h', 3600],
  ['days', 86_400],
  ['years', YEAR_S],
];

export interface TimeAxis {
  /** Unit of the labels and its size in seconds. */
  readonly unit: string;
  readonly unitSeconds: number;
  /** Tick positions in seconds before now (zero or negative), oldest first, and their labels. */
  readonly ticks: readonly number[];
  readonly labels: readonly string[];
}

/**
 * A time axis for the last `span` seconds, ending at zero (now). The unit is the largest in
 * which the span is at least two of it, so half a second reads "500 ms" and three years
 * "3 years"; the ticks fall on round values of that unit, four to eight of them.
 */
export function timeAxis(span: number): TimeAxis {
  const s = Number.isFinite(span) && span > 0 ? span : 1;
  let chosen = TIME_UNITS[0]!;
  for (const u of TIME_UNITS) if (s >= 2 * u[1]) chosen = u;
  const [unit, unitSeconds] = chosen;
  const inUnit = s / unitSeconds;
  const step = niceStep(inUnit, 5);
  const ticks: number[] = [];
  const labels: string[] = [];
  for (let k = Math.floor(inUnit / step + 1e-9); k >= 0; k--) {
    const v = -k * step;
    ticks.push(v * unitSeconds);
    labels.push(tickNumber(v));
  }
  return { unit, unitSeconds, ticks, labels };
}

const PREFIXES: readonly (readonly [string, number])[] = [
  ['nHz', 1e-9],
  ['µHz', 1e-6],
  ['mHz', 1e-3],
  ['Hz', 1],
  ['kHz', 1e3],
  ['MHz', 1e6],
];

/** A frequency in hertz with an SI prefix that keeps the number between 1 and 1000: "250 Hz", "3.2 mHz". */
export function formatHertz(f: number, digits = 3): string {
  if (!Number.isFinite(f) || f <= 0) return '—';
  let chosen = PREFIXES[0]!;
  for (const p of PREFIXES) if (f >= p[1] * (1 - 1e-12)) chosen = p;
  return `${formatNumber(f / chosen[1], digits)} ${chosen[0]}`;
}

export interface LogTick {
  readonly f: number;
  readonly label: string;
  /** True on a power of ten: drawn stronger. */
  readonly major: boolean;
}

/**
 * Ticks for a logarithmic frequency axis from `fMin` to `fMax` hertz: every power of ten, and
 * when the axis spans less than about two and a half decades also 2 and 5 times each.
 */
export function logTicks(fMin: number, fMax: number): LogTick[] {
  if (!(fMin > 0) || !(fMax > fMin) || !Number.isFinite(fMax)) return [];
  const lo = Math.floor(Math.log10(fMin));
  const hi = Math.ceil(Math.log10(fMax));
  const fine = Math.log10(fMax / fMin) < 2.5;
  const out: LogTick[] = [];
  for (let e = lo; e <= hi; e++) {
    for (const m of fine ? [1, 2, 5] : [1]) {
      const f = m * Math.pow(10, e);
      if (f < fMin * (1 - 1e-9) || f > fMax * (1 + 1e-9)) continue;
      out.push({ f, label: formatHertz(f, 2), major: m === 1 });
    }
  }
  return out;
}

/** A duration in seconds in the largest unit that keeps it at one or more: "0.16 s", "3.4 hours", "300 million years". */
export function formatDuration(seconds: number, digits = 2): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const years = seconds / YEAR_S;
  if (years >= 1e9) return `${formatNumber(years / 1e9, digits)} billion years`;
  if (years >= 1e6) return `${formatNumber(years / 1e6, digits)} million years`;
  if (years >= 1e3) return `${formatNumber(years / 1e3, digits)} thousand years`;
  const units: readonly (readonly [string, string, number])[] = [
    ['years', 'year', YEAR_S], ['days', 'day', 86_400], ['hours', 'hour', 3600], ['minutes', 'minute', 60], ['s', 's', 1], ['ms', 'ms', 1e-3], ['µs', 'µs', 1e-6],
  ];
  for (const [many, one, size] of units) {
    if (seconds >= size || size === 1e-6) {
      const n = formatNumber(seconds / size, digits);
      return `${n} ${n === '1' ? one : many}`;
    }
  }
  return '0 s';
}

/** A strain as a visitor reads it: "1.9 × 10⁻²¹". */
export function formatStrain(h: number, digits = 2): string {
  if (!Number.isFinite(h)) return '—';
  if (h === 0) return '0';
  return formatNumber(h, digits, { notation: 'times' });
}

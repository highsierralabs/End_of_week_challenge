// The time bar's words (plan T14): a stretch of time as a visitor reads it, the time warp as
// "1 second = 3.2 days", and the line that says the simulation is not keeping up. Pure.
//
// The one thing to know before changing anything: the warp of the contracts is simulation
// SECONDS per wall second (confirmed by plans T08 and T13), while a snapshot's `t` is in sim
// time units; `SIM_TIME_S` converts. Everything here takes seconds, so the caller converts
// once, at the edge.
import { type Limiter } from '../contracts/sim';

const MINUTE = 60;
const HOUR = 3600;
const DAY = 86_400;
const YEAR = 31_557_600;

interface Step {
  /** Use this unit below this many seconds. */
  readonly below: number;
  readonly seconds: number;
  readonly one: string;
  readonly many: string;
}

const STEPS: readonly Step[] = [
  { below: 1e-3, seconds: 1e-6, one: 'microsecond', many: 'microseconds' },
  { below: 1, seconds: 1e-3, one: 'millisecond', many: 'milliseconds' },
  { below: 2 * MINUTE, seconds: 1, one: 'second', many: 'seconds' },
  { below: 2 * HOUR, seconds: MINUTE, one: 'minute', many: 'minutes' },
  { below: 2 * DAY, seconds: HOUR, one: 'hour', many: 'hours' },
  { below: 2 * YEAR, seconds: DAY, one: 'day', many: 'days' },
  { below: 1e4 * YEAR, seconds: YEAR, one: 'year', many: 'years' },
  { below: 1e6 * YEAR, seconds: 1e3 * YEAR, one: 'thousand years', many: 'thousand years' },
  { below: 1e9 * YEAR, seconds: 1e6 * YEAR, one: 'million years', many: 'million years' },
  { below: Infinity, seconds: 1e9 * YEAR, one: 'billion years', many: 'billion years' },
];

/** `x` to `digits` significant figures, without trailing zeros and never in exponent form for the sizes used here. */
function sig(x: number, digits: number): string {
  const rounded = Number(x.toPrecision(digits));
  return Math.abs(rounded) >= 1e15 ? rounded.toExponential(digits - 1) : String(rounded);
}

/** A stretch of time in seconds as words: "3.2 days", "1 second", "4.5 million years". */
export function durationText(seconds: number, digits = 3): string {
  if (!Number.isFinite(seconds)) return 'an unknown time';
  const mag = Math.abs(seconds);
  if (mag === 0) return '0 seconds';
  if (mag < 1e-9) return `${sig(seconds * 1e6, digits)} microseconds`;
  const step = STEPS.find((s) => mag < s.below) ?? STEPS[STEPS.length - 1]!;
  const number = sig(seconds / step.seconds, digits);
  return `${number} ${number === '1' || number === '-1' ? step.one : step.many}`;
}

/** The time warp as the time bar shows it. `warp` is simulation seconds per wall second. */
export function warpText(warp: number): string {
  if (!Number.isFinite(warp) || warp <= 0) return 'Time is stopped';
  if (Math.abs(warp - 1) < 1e-9) return 'Real time';
  return `1 second = ${durationText(warp, 2)}`;
}

/** Fraction by which the warp reached may fall short of the warp asked for before the time bar says so. */
export const SHORTFALL = 0.1;

/**
 * The line under the warp when the simulation is not keeping up, or null when it is (or is
 * paused). `achieved` and `warp` are simulation seconds per wall second.
 */
export function shortfallText(warp: number, achieved: number, limiter: Limiter, paused: boolean): string | null {
  if (paused || limiter === 'paused' || limiter === 'none') return null;
  if (!(warp > 0) || !Number.isFinite(achieved) || achieved >= warp * (1 - SHORTFALL)) return null;
  const why = limiter === 'fluid' ? 'the gas needs small steps' : 'the orbits need small steps';
  return `Reaching about ${durationText(Math.max(achieved, 0), 2)} per second: ${why}`;
}

/** A large ratio in words: "40", "400,000", "4 million", "about 10 to the 18". */
export function factorText(f: number): string {
  if (!Number.isFinite(f) || f <= 0) return 'many';
  if (f < 1e6) return Number(f.toPrecision(2)).toLocaleString('en-US');
  const names: readonly (readonly [number, string])[] = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
  for (const [size, name] of names) {
    if (f >= size && f < size * 1000) return `${sig(f / size, 2)} ${name}`;
  }
  return `about 10 to the ${Math.round(Math.log10(f))}`;
}

/** What the store's warp advice says (src/state/warp-advice.ts, plan T13 Rev 6), as the time bar shows it. */
export interface AdviceLike {
  readonly reason: { readonly kind: 'throw'; readonly waitS: number; readonly name: string } | { readonly kind: 'mass'; readonly factor: number; readonly name: string };
  readonly warp: number;
  readonly previous: number;
  readonly applied: boolean;
}

/** The sentence beside the advice's buttons. Seconds and warps in simulation seconds (per wall second). */
export function adviceText(a: AdviceLike): string {
  const text = warpText(a.warp);
  const to = text === 'Real time' ? 'real time' : text;
  if (a.reason.kind === 'throw') {
    const name = a.reason.name;
    const wallNow = a.reason.waitS / a.previous;
    const wallNew = a.reason.waitS / a.warp;
    if (a.applied) {
      return a.warp > a.previous
        ? `Time sped up to ${to}, so ${name} comes closest in about ${durationText(wallNew, 2)} instead of ${durationText(wallNow, 2)}.`
        : `Time slowed to ${to}, so ${name} comes closest in about ${durationText(wallNew, 2)}.`;
    }
    return a.warp > a.previous
      ? `At this speed ${name} comes closest in about ${durationText(wallNow, 2)}. Speed time up to ${to}?`
      : `${name} comes closest in ${durationText(wallNow, 2)}. Slow time to ${to} to watch it?`;
  }
  const f = a.reason.factor;
  const heavier = f > 1;
  const what = `${a.reason.name} is now ${heavier ? 'heavier' : 'lighter'}, so time near it runs about ${factorText(heavier ? f : 1 / f)} times ${heavier ? 'slower' : 'faster'}.`;
  if (a.applied) return `${what} The clock was ${heavier ? 'sped up' : 'slowed'} to match: ${to}.`;
  return `${what} ${heavier ? 'Speed' : 'Slow'} the clock to match, ${to}?`;
}

/** Simulation time since the scene was loaded, as the time bar shows it. Seconds in. */
export function elapsedText(seconds: number): string {
  return durationText(Math.max(seconds, 0), 3);
}

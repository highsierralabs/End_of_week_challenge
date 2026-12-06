// The tour's step logic, with no DOM, no store and no clock: what has to change in the game to get
// from what it shows now to what a stop wants, where the "patch" is, and how the tour moves along.
import type { Body, ImageMode, Peak, Vec3 } from '../contracts';
import { finalWant, type TourStep, type Want } from './steps';

/** What the real game shows, as far as the tour cares. */
export interface Snapshot {
  telescope: boolean;
  /** days the telescope has counted */
  days: number;
  imageMode: ImageMode;
  beams: boolean;
  marker: boolean;
  open: boolean;
}

export type Action =
  | { kind: 'removeTelescope' }
  | { kind: 'placeTelescope' }
  | { kind: 'resetCounts' }
  | { kind: 'expose'; days: number }
  | { kind: 'imageMode'; mode: ImageMode }
  | { kind: 'beams'; on: boolean }
  | { kind: 'startMarker' }
  | { kind: 'cancelMarker' }
  | { kind: 'open' }
  | { kind: 'close' };

/**
 * The actions that take the game from `now` to `want`, in the order to do them. Closing the stone
 * and lifting the marker come before a telescope is taken away; a telescope is placed before it
 * counts; counts that are too many are cleared and counted again; fewer are only added to.
 */
export function plan(now: Snapshot, want: Want): Action[] {
  const out: Action[] = [];
  if (!want.open && now.open) out.push({ kind: 'close' });
  if (!want.marker && now.marker) out.push({ kind: 'cancelMarker' });
  if (!want.telescope && now.telescope) out.push({ kind: 'removeTelescope' });
  if (want.telescope && !now.telescope) out.push({ kind: 'placeTelescope' });
  // what the picture shows is set first, so a count that takes seconds is watched in that mode
  if (want.imageMode !== now.imageMode) out.push({ kind: 'imageMode', mode: want.imageMode });
  if (want.beams !== now.beams) out.push({ kind: 'beams', on: want.beams });
  if (want.telescope) {
    let days = now.telescope ? now.days : 0;
    if (want.days < days) {
      out.push({ kind: 'resetCounts' });
      days = 0;
    }
    if (want.days > days) out.push({ kind: 'expose', days: want.days - days });
  }
  if (want.marker && !now.marker && want.telescope) out.push({ kind: 'startMarker' });
  if (want.open && !now.open) out.push({ kind: 'open' });
  return out;
}

/** The want of a stop at `elapsedS` seconds into it: its own, and each beat that has happened. */
export function wantAt(step: TourStep, elapsedS: number): Want {
  let want = { ...step.want };
  for (const beat of step.beats ?? []) if (beat.atS <= elapsedS) want = { ...want, ...beat.want };
  return want;
}

export { finalWant };

/**
 * Where the strongest line of sight of the radiograph (the one for more muons than expected)
 * crosses the height the old drawings give. Null when there is none that rises, then the caller
 * uses a fallback. This is the reading the level teaches: one direction, plus one outside fact.
 */
export function patchPoint(peaks: readonly Peak[], heightM: number): Vec3 | null {
  let best: Peak | null = null;
  for (const peak of peaks) if (peak.sign > 0 && (!best || peak.sigma > best.sigma)) best = peak;
  if (!best) return null;
  const dy = best.direction[1];
  if (!(dy > 1e-6)) return null;
  const t = (heightM - best.origin[1]) / dy;
  if (!(t > 0) || !Number.isFinite(t)) return null;
  return [best.origin[0] + best.direction[0] * t, heightM, best.origin[2] + best.direction[2] * t];
}

/** The middle of a hidden body, or null for a shape without one that the tour knows. */
export function centerOf(body: Body | undefined): Vec3 | null {
  const shape = body?.shape as { center?: unknown } | undefined;
  const c = shape?.center;
  return Array.isArray(c) && c.length === 3 && c.every((n) => Number.isFinite(n)) ? [c[0], c[1], c[2]] : null;
}

export const distance3 = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Index of the stop after / before `i`, never leaving the list. */
export const nextIndex = (i: number, count: number): number => Math.min(count - 1, Math.max(0, i + 1));
export const prevIndex = (i: number): number => Math.max(0, i - 1);

/** True when a stop is the last one, where the tour waits for the visitor instead of moving on. */
export const isLast = (i: number, count: number): boolean => i >= count - 1;

/** What the timeline does in `dtS` seconds of a stop. */
export interface Timeline {
  elapsedS: number;
  paused: boolean;
  /** the real game has caught up with what the stop wants */
  settled: boolean;
}

/** Advance a stop's clock. Time passes only while the tour plays; a stop ends when its hold is up
 *  and the game has settled; the last stop never ends by itself. */
export function stepClock(
  t: Timeline, dtS: number, step: TourStep, index: number, count: number,
): { timeline: Timeline; advance: boolean; progress: number } {
  const elapsedS = t.paused ? t.elapsedS : t.elapsedS + Math.max(0, dtS);
  const hold = Math.max(0.001, step.holdS);
  const last = isLast(index, count);
  return {
    timeline: { ...t, elapsedS },
    advance: !t.paused && !last && t.settled && elapsedS >= hold,
    progress: last ? 1 : Math.min(1, elapsedS / hold),
  };
}

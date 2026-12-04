// Time for the clip editors: the grid snap settings, snapping, positions and lengths said in
// words (for screen readers and hints), and where the playhead sits inside a clip.
//
// Before changing it: pure, no DOM, tested in Node (tests/ui/editors). A clip loops inside its
// section, so the playhead is the section position modulo the clip's length, and it is shown only
// while the section that is playing plays this very clip on this track.

import { TICKS_PER_BAR, TICKS_PER_BEAT, TICKS_PER_STEP, type Position, type Song } from '../../contracts';

/** Grid snap choices for the piano roll, in ticks (6 = a 16th). */
export const SNAP_OPTIONS = [
  { ticks: 12, label: '1/8', name: 'Eighth notes' },
  { ticks: 6, label: '1/16', name: 'Sixteenth notes' },
  { ticks: 3, label: '1/32', name: 'Thirty-second notes' },
  { ticks: 8, label: '1/8 T', name: 'Eighth-note triplets' },
  { ticks: 4, label: '1/16 T', name: 'Sixteenth-note triplets' },
] as const;
export type SnapTicks = (typeof SNAP_OPTIONS)[number]['ticks'];
export const DEFAULT_SNAP: SnapTicks = 6;

export function isSnap(x: unknown): x is SnapTicks {
  return SNAP_OPTIONS.some((o) => o.ticks === x);
}

/** The grid line at or before `tick`. */
export function snapFloor(tick: number, grid: number): number {
  return Math.floor(tick / grid + 1e-9) * grid;
}

/** The nearest grid line; a tie goes later. */
export function snapRound(tick: number, grid: number): number {
  return Math.round(tick / grid) * grid;
}

export function clipTicks(clip: { bars: number }): number {
  return clip.bars * TICKS_PER_BAR;
}

/** "bar 2, beat 3", "bar 1, beat 1, step 3", "bar 1, beat 2, step 2 and 3 ticks". One-based. */
export function positionLabel(tick: number): string {
  const t = Math.max(0, Math.round(tick));
  const bar = Math.floor(t / TICKS_PER_BAR) + 1;
  const beat = Math.floor((t % TICKS_PER_BAR) / TICKS_PER_BEAT) + 1;
  const step = Math.floor((t % TICKS_PER_BEAT) / TICKS_PER_STEP) + 1;
  const rest = t % TICKS_PER_STEP;
  let s = `bar ${bar}, beat ${beat}`;
  if (step > 1 || rest) s += `, step ${step}`;
  if (rest) s += ` and ${rest} ${rest === 1 ? 'tick' : 'ticks'}`;
  return s;
}

/** "1 step", "3 steps", "1 beat", "2 bars", "4 ticks": the plainest whole unit that fits. */
export function lengthLabel(ticks: number): string {
  const t = Math.max(1, Math.round(ticks));
  const unit = (n: number, one: string) => `${n} ${n === 1 ? one : one + 's'}`;
  if (t % TICKS_PER_BAR === 0) return unit(t / TICKS_PER_BAR, 'bar');
  if (t % TICKS_PER_BEAT === 0) return unit(t / TICKS_PER_BEAT, 'beat');
  if (t % TICKS_PER_STEP === 0) return unit(t / TICKS_PER_STEP, 'step');
  return unit(t, 'tick');
}

/**
 * The playhead's tick inside the clip, or null when it should not be drawn: the transport is
 * stopped, or the section playing does not play this clip on this track.
 */
export function clipPlayhead(pos: Position, song: Song, trackId: string, clipId: string, length: number): number | null {
  if (!pos.playing || !(length > 0) || !Number.isFinite(pos.tick)) return null;
  const section = song.sections[pos.section];
  if (!section || section.clips[trackId] !== clipId) return null;
  const t = pos.tick % length;
  return t < 0 ? t + length : t;
}

/**
 * What to tell the visitor when a change of length removed notes past the clip's new end, or
 * null when it removed none (a longer clip, or nothing past the end). Undo brings them back, and
 * the toast says so, because the notes are gone from view with no other sign.
 */
export function shortenNotice(bars: number, removed: number, drums: boolean): string | null {
  if (!(removed > 0)) return null;
  const what = drums ? (removed === 1 ? 'hit' : 'hits') : removed === 1 ? 'note' : 'notes';
  const them = removed === 1 ? 'it' : 'them';
  return `Shortened to ${bars} ${bars === 1 ? 'bar' : 'bars'}: ${removed} ${what} past the end ${removed === 1 ? 'was' : 'were'} removed. Undo brings ${them} back.`;
}

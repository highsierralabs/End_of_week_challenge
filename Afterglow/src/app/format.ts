// Small pure helpers the shell shows or computes: the bar.beat readout, tap tempo, the key
// names. Pure so they are tested in Node (tests/app/format.test.ts).
//
// Before changing it: positions are straight ticks inside a section (contracts/music.ts), and the
// readout counts bars and beats from 1, as musicians do.

import { BPM_MAX, BPM_MIN, NOTE_NAMES, SCALE_LABELS, TICKS_PER_BAR, TICKS_PER_BEAT, type ScaleId } from '../contracts';

/** "3.2" for the second beat of the third bar. Ticks before 0 read as 1.1. */
export function formatBarBeat(tick: number): string {
  const t = Number.isFinite(tick) && tick > 0 ? tick : 0;
  const bar = Math.floor(t / TICKS_PER_BAR) + 1;
  const beat = Math.floor((t % TICKS_PER_BAR) / TICKS_PER_BEAT) + 1;
  return `${bar}.${beat}`;
}

/** The beat count since the section began (0-based), for pulsing in time. */
export function beatIndex(tick: number): number {
  return Number.isFinite(tick) && tick > 0 ? Math.floor(tick / TICKS_PER_BEAT) : 0;
}

/** Taps further apart than this start a new count. */
export const TAP_RESET_MS = 2000;
/** At most this many taps are averaged, so a tempo change is followed within a few beats. */
export const TAP_WINDOW = 6;

/**
 * Keep the taps that belong to the current count: drop everything before a gap longer than
 * TAP_RESET_MS, and keep at most TAP_WINDOW taps. Returns a new array.
 */
export function pushTap(taps: readonly number[], now: number): number[] {
  const last = taps[taps.length - 1];
  const kept = last !== undefined && now - last <= TAP_RESET_MS && now > last ? [...taps, now] : [now];
  return kept.slice(-TAP_WINDOW);
}

/** The tempo the taps describe (mean interval), rounded and clamped to the studio's range; null under two taps. */
export function tapTempo(taps: readonly number[]): number | null {
  if (taps.length < 2) return null;
  const first = taps[0]!;
  const last = taps[taps.length - 1]!;
  const mean = (last - first) / (taps.length - 1);
  if (!(mean > 0)) return null;
  return Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(60000 / mean)));
}

/** The twelve key roots for a select, C first. */
export const KEY_ROOTS: readonly { value: number; label: string }[] = NOTE_NAMES.map((n, i) => ({ value: i, label: n }));

/** The scales for a select, in the contract's order. */
export const SCALE_OPTIONS: readonly { value: ScaleId; label: string }[] = (Object.keys(SCALE_LABELS) as ScaleId[]).map((s) => ({ value: s, label: SCALE_LABELS[s] }));

/** "A minor", "F# dorian". */
export function keyName(root: number, scale: ScaleId): string {
  return `${NOTE_NAMES[((root % 12) + 12) % 12]} ${SCALE_LABELS[scale].toLowerCase()}`;
}

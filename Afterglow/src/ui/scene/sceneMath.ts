// Pure helpers for the scene views: which scene a song's stored id means, the next scene in the
// list, and where in the song the transport is, as play mode's progress line and time read it.
//
// Before changing: a song may name a scene this build does not have (an old link, a typo in a
// file); the views show the stage's fallback, the first scene, and these helpers must agree.

import { type Position, type Song, TICKS_PER_BAR } from '../../contracts';
import { formatTime, songSeconds } from '../export/format';

/** The scene id a song's `viz.scene` resolves to: itself if known, else the first id. */
export function resolveScene(id: string, ids: readonly string[]): string {
  return ids.includes(id) ? id : (ids[0] ?? id);
}

/** The scene after `id`, wrapping at the end. */
export function nextScene(id: string, ids: readonly string[]): string {
  if (ids.length === 0) return id;
  const i = ids.indexOf(id);
  return ids[(i + 1) % ids.length]!;
}

/** Wrap a palette index into 0..count-1, as the stage does. */
export function wrapPalette(index: number, count: number): number {
  if (count <= 0) return 0;
  const i = Number.isFinite(index) ? Math.floor(index) : 0;
  return ((i % count) + count) % count;
}

export interface PlayProgress {
  /** 0..1 through the song. */
  fraction: number;
  elapsed: number;
  total: number;
  /** "0:42 / 2:10". */
  time: string;
  /** The section under the playhead, or "" when the song has none. */
  section: string;
}

/** Where the transport is in the song, for play mode's progress line and its time. */
export function playProgress(song: Song, pos: Position): PlayProgress {
  const total = songSeconds(song);
  const totalTicks = song.sections.reduce((n, s) => n + Math.max(0, Math.floor(s.bars)) * TICKS_PER_BAR, 0);
  const ticks = Number.isFinite(pos.songTick) ? Math.min(Math.max(0, pos.songTick), totalTicks) : 0;
  const fraction = totalTicks > 0 ? ticks / totalTicks : 0;
  const elapsed = fraction * total;
  const section = song.sections[pos.section]?.name ?? song.sections[0]?.name ?? '';
  return { fraction, elapsed, total, time: `${formatTime(elapsed)} / ${formatTime(total)}`, section };
}

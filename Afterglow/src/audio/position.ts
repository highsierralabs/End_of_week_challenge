// The transport position carried forward in time between engine frames, so a playhead drawn at
// 60 fps moves smoothly although frames arrive only about 45 times a second. Pure: the host feeds
// it the song, the loop setting and a time difference; tests feed it the same.
//
// Before changing: it must move exactly as the engine does. The engine runs at a constant rate in
// swung ticks (swingTick in contracts/music.ts) and reports straight ticks, so this function goes
// to swung time, adds, wraps at section ends by the engine's rules (loop section, next non-empty
// section, wrap to the top, or stop at the end with `once`, which outranks the loop), and comes
// back.

import { BPM_MAX, BPM_MIN, type Position, SWING_MAX, type Song, TICKS_PER_BAR, TICKS_PER_BEAT, swingTick } from '../contracts';

/** Straight tick from a swung one: the inverse of swingTick (the engine has the same function). */
export function unswing(y: number, swing: number): number {
  if (swing <= 0) return y;
  const pair = 12;
  const base = Math.floor(y / pair) * pair;
  const x = y - base;
  const mid = 6 * (1 + swing);
  return base + (x < mid ? (x * 6) / mid : 6 + ((x - mid) * 6) / (pair - mid));
}

/** The song's timing as the engine reads it: tempo and swing clamped, section lengths in ticks. */
export interface Timing {
  bpm: number;
  swing: number;
  lengths: number[];
  starts: number[];
  total: number;
}

export function songTiming(song: Song | null): Timing {
  const bpm = song && Number.isFinite(song.bpm) ? Math.min(BPM_MAX, Math.max(BPM_MIN, song.bpm)) : 120;
  const swing = song && Number.isFinite(song.swing) ? Math.min(SWING_MAX, Math.max(0, song.swing)) : 0;
  const lengths: number[] = [];
  const starts: number[] = [];
  let total = 0;
  for (const s of song?.sections ?? []) {
    const bars = Math.floor(s.bars);
    const len = bars > 0 ? bars * TICKS_PER_BAR : 0;
    starts.push(total);
    lengths.push(len);
    total += len;
  }
  return { bpm, swing, lengths, starts, total };
}

/** Swung ticks per second at a tempo. */
export function ticksPerSecond(bpm: number): number {
  return (bpm * TICKS_PER_BEAT) / 60;
}

/**
 * The position `seconds` after `from` (negative goes back, but never before the top of the
 * section `from` is in). `out` is filled and returned, so a caller at 60 fps allocates nothing.
 */
export function carryPosition(from: Position, seconds: number, t: Timing, loop: number | null, once: boolean, out: Position): Position {
  out.playing = from.playing;
  out.section = from.section;
  out.tick = from.tick;
  out.songTick = from.songTick;
  const count = t.lengths.length;
  if (!from.playing || count === 0 || !Number.isFinite(seconds)) return out;
  let section = Math.min(count - 1, Math.max(0, from.section));
  let len = t.lengths[section]!;
  let swung = swingTick(Math.min(len, Math.max(0, from.tick)), t.swing) + seconds * ticksPerSecond(t.bpm);
  if (swung < 0) swung = 0;
  // A play once goes through the song and stops at its end whatever loop is selected, as the
  // engine does (engine review finding 10).
  const loopAt = !once && loop !== null && loop >= 0 && loop < count ? loop : null;
  for (let guard = 0; swung >= len && guard < 4 * count + 4; guard++) {
    let next = loopAt ?? section + 1;
    let found = -1;
    for (let tries = 0; tries <= count; tries++) {
      if (next >= count) {
        if (once) break;
        next = 0;
      }
      if (t.lengths[next]! > 0) {
        found = next;
        break;
      }
      next++;
    }
    if (found < 0) {
      // The end of a song played once: the engine stops on the last sample.
      swung = len;
      break;
    }
    swung -= len;
    section = found;
    len = t.lengths[section]!;
  }
  let tick = unswing(swung, t.swing);
  if (tick > len) tick = len;
  out.section = section;
  out.tick = tick;
  out.songTick = (t.starts[section] ?? 0) + tick;
  return out;
}

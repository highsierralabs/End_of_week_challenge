// Pure helpers for the export dialog: how long a song and its exports last, how big a WAV will
// be, and how times, sizes and counts are written for a visitor ("2:14", "12.3 MB", "1,840").
//
// Before changing: lengths here must agree with what the engine renders. Swing moves notes
// inside a pair of steps but never changes a bar's length, so a song lasts its ticks times the
// seconds per tick at its tempo, and a WAV adds the engine's tail (4 s unless the render says).

import { BPM_MAX, BPM_MIN, type Song, TICKS_PER_BAR, secondsPerTick } from '../../contracts';

/** WAV exports: 48 kHz, two channels, two bytes a sample, a 44-byte header. */
export const WAV_RATE = 48000;
export const WAV_TAIL_SECONDS = 4;
const WAV_HEADER = 44;

function bpmOf(song: Song): number {
  return Number.isFinite(song.bpm) ? Math.min(BPM_MAX, Math.max(BPM_MIN, song.bpm)) : 120;
}

function barsOf(bars: number): number {
  const b = Math.floor(bars);
  return Number.isFinite(b) && b > 0 ? b : 0;
}

/** Seconds from the top of the song to the end of its last bar. */
export function songSeconds(song: Song): number {
  let bars = 0;
  for (const s of song.sections) bars += barsOf(s.bars);
  return bars * TICKS_PER_BAR * secondsPerTick(bpmOf(song));
}

/** Seconds one section lasts, or 0 when there is no such section. */
export function sectionSeconds(song: Song, index: number): number {
  const s = song.sections[index];
  return s ? barsOf(s.bars) * TICKS_PER_BAR * secondsPerTick(bpmOf(song)) : 0;
}

/** What an export covers: the whole song, or one section looped a number of times. */
export type ExportRange = { kind: 'song' } | { kind: 'section'; section: number; loops: number };

/** Clamp a loop count to what the dialog offers (1 to 16). */
export function clampLoops(loops: number): number {
  return Number.isFinite(loops) ? Math.min(16, Math.max(1, Math.round(loops))) : 1;
}

/** Seconds of music in a range, before any tail. */
export function rangeSeconds(song: Song, range: ExportRange): number {
  return range.kind === 'song' ? songSeconds(song) : sectionSeconds(song, range.section) * clampLoops(range.loops);
}

/** Seconds a WAV of the range lasts, the tail included. */
export function wavSeconds(song: Song, range: ExportRange, tail = WAV_TAIL_SECONDS): number {
  return rangeSeconds(song, range) + tail;
}

/** Bytes of a 16-bit stereo 48 kHz WAV of that many seconds. */
export function wavBytes(seconds: number): number {
  return WAV_HEADER + Math.max(0, Math.round(seconds * WAV_RATE)) * 4;
}

/**
 * The one size limit for song files, in bytes, for saving and for opening alike: a file the
 * studio saves, it can open again. A full eight-track song is under 300 KB; the largest songs
 * the review could build (24 clips of 2,048 notes) are about 6 MB. The limit only guards against
 * reading something huge that cannot be a song.
 */
export const SONG_FILE_MAX_BYTES = 32_000_000;

/** True when a song file of this many bytes is over the limit (and is neither saved nor read). */
export function songFileTooLarge(bytes: number): boolean {
  return !(Number.isFinite(bytes) && bytes >= 0 && bytes <= SONG_FILE_MAX_BYTES);
}

/** "0:07", "2:14", "1:02:03". Rounds to the nearest second; negatives and NaN read as 0:00. */
export function formatTime(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** "a few seconds", "about 20 seconds", "about 2 minutes": a spoken length for estimates. */
export function aboutTime(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  if (s < 5) return 'a few seconds';
  if (s < 60) return `about ${Math.round(s / 5) * 5} seconds`;
  const minutes = Math.round(s / 30) / 2;
  if (minutes === 1) return 'about a minute';
  return `about ${minutes % 1 === 0 ? minutes : minutes.toFixed(1)} minutes`;
}

/** "980 bytes", "842 KB", "12.3 MB". Decimal units, as file managers on phones show them. */
export function formatBytes(bytes: number): string {
  const b = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (b < 1000) return `${Math.round(b)} bytes`;
  if (b < 1_000_000) return `${Math.round(b / 1000)} KB`;
  if (b < 10_000_000) return `${(b / 1_000_000).toFixed(1)} MB`;
  return `${Math.round(b / 1_000_000)} MB`;
}

/** "1,840": a count with thousands separators, the same in every locale. */
export function formatCount(n: number): string {
  const v = Number.isFinite(n) ? Math.round(n) : 0;
  return String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',').replace(/^/, v < 0 ? '-' : '');
}

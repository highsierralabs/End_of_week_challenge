// Pure helpers for video export: the sizes a visitor can choose, the bit rate for each, the file
// extension a recorder's MIME type calls for, and how long a recording will take.
//
// Before changing: the recorder writes whatever container the browser offers (MP4 or WebM, see
// src/audio/recorder.ts), so the file extension must come from the MIME type actually used, never
// be assumed. Sizes are even numbers in both directions, as video encoders require.

/** Frames per second written to the file. 30 keeps a 1080p encode in real time on a phone. */
export const VIDEO_FPS = 30;
/** Seconds recorded after the song's last bar so delays and reverbs ring out. */
export const VIDEO_TAIL_SECONDS = 2;
/** Seconds the title card stays on screen at the start of a video. */
export const TITLE_CARD_SECONDS = 4;

export interface VideoSize {
  readonly id: string;
  readonly label: string;
  /** Longer description for the option's accessible name and the summary line. */
  readonly detail: string;
  readonly width: number;
  readonly height: number;
  readonly bitsPerSecond: number;
}

export const VIDEO_SIZES: readonly VideoSize[] = Object.freeze([
  { id: '720p', label: '720p', detail: 'Wide, 1280 by 720', width: 1280, height: 720, bitsPerSecond: 6_000_000 },
  { id: '1080p', label: '1080p', detail: 'Wide, 1920 by 1080', width: 1920, height: 1080, bitsPerSecond: 10_000_000 },
  { id: 'square', label: 'Square', detail: 'Square, 1080 by 1080', width: 1080, height: 1080, bitsPerSecond: 7_000_000 },
  { id: 'vertical', label: 'Vertical', detail: 'Vertical 9:16, 1080 by 1920', width: 1080, height: 1920, bitsPerSecond: 10_000_000 },
]);

/** The size with this id, or 720p. */
export function videoSize(id: string): VideoSize {
  return VIDEO_SIZES.find((s) => s.id === id) ?? VIDEO_SIZES[0]!;
}

/** "mp4" or "webm" (the default) from a MIME type such as "video/webm;codecs=vp9,opus". */
export function videoExtension(mimeType: string): 'mp4' | 'webm' {
  const base = mimeType.split(';', 1)[0]!.trim().toLowerCase();
  return base === 'video/mp4' || base === 'video/quicktime' ? 'mp4' : 'webm';
}

/** Rough size of a recording in bytes: the video and audio bit rates over its length. */
export function videoBytes(size: VideoSize, seconds: number): number {
  const s = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  return Math.round(((size.bitsPerSecond + 192_000) / 8) * s);
}

/**
 * The opacity of the title card at `t` seconds into the video: in over 0.4 s, held, out over the
 * last 0.8 s of TITLE_CARD_SECONDS, then gone.
 */
export function titleCardAlpha(t: number): number {
  if (!Number.isFinite(t) || t < 0 || t >= TITLE_CARD_SECONDS) return 0;
  const fadeIn = 0.4;
  const fadeOut = 0.8;
  if (t < fadeIn) return t / fadeIn;
  if (t > TITLE_CARD_SECONDS - fadeOut) return (TITLE_CARD_SECONDS - t) / fadeOut;
  return 1;
}

/**
 * Where the title card sits and how large its type is, for a frame of this size: a lower third
 * placed in from the left edge, scaled by the frame's shorter side so it reads the same in a wide,
 * square or vertical video.
 */
export function titleCardLayout(width: number, height: number): { x: number; y: number; titlePx: number; subPx: number; rule: number; gap: number } {
  const unit = Math.min(width, height);
  const titlePx = Math.round(unit * 0.07);
  const subPx = Math.round(unit * 0.026);
  const x = Math.round(unit * 0.07);
  const y = Math.round(height - unit * 0.12);
  return { x, y, titlePx, subPx, rule: Math.max(2, Math.round(unit * 0.004)), gap: Math.round(unit * 0.022) };
}

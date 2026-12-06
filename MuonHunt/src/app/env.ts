// What the page tells the app about itself: quality, today's date, storage, WebGL2. Each takes
// what it reads as an argument, so a test can stand in for the browser.
import type { StoreDeps } from '../contracts';

export type Quality = 'high' | 'low';

export interface QualityProbe {
  /** `(pointer: coarse)` matched: a finger, not a mouse */
  coarsePointer: boolean;
  /** CSS pixels */
  innerWidth: number;
}

/** Narrower than this is the phone layout (the UI's compact query uses the same number). */
export const NARROW_PX = 760;

/** 'low' on a coarse pointer or a narrow window, else 'high'. Decided once, at boot. */
export function pickQuality(probe: QualityProbe): Quality {
  return probe.coarsePointer || probe.innerWidth < NARROW_PX ? 'low' : 'high';
}

export function readQuality(win: Pick<Window, 'matchMedia' | 'innerWidth'> = window): Quality {
  let coarse = false;
  try {
    coarse = !!win.matchMedia?.('(pointer: coarse)').matches;
  } catch {
    coarse = false;
  }
  return pickQuality({ coarsePointer: coarse, innerWidth: win.innerWidth });
}

/** Today's date as YYYY-MM-DD in UTC, so everyone shares one daily hunt. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** localStorage, or null where the browser refuses it (private modes, sandboxed frames). Even
 *  reading `window.localStorage` can throw, and so can a write later: the store survives both. */
export function openStorage(win: { localStorage?: Storage } = window): StoreDeps['storage'] {
  try {
    const storage = win.localStorage;
    if (!storage) return null;
    storage.getItem('muonhunt:probe');
    return storage;
  } catch {
    return null;
  }
}

/** True when a fresh canvas hands out a WebGL2 context. The probe canvas is never attached. */
export function hasWebGL2(make: () => HTMLCanvasElement = () => document.createElement('canvas')): boolean {
  try {
    const gl = make().getContext('webgl2');
    if (!gl) return false;
    // give the context back at once: the stage canvas will make its own
    (gl as WebGL2RenderingContext).getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** A line of text safe to print and to show: printable ASCII only, one line, bounded. */
export function plainText(value: unknown, max = 160): string {
  const text = value instanceof Error ? value.message : String(value);
  return text.replace(/[^\x20-\x7e]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

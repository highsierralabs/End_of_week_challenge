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

/** What `?quality=` says: a fixed best (`high`), a fixed cheapest (`low`), or let the scene watch
 *  its frame times and decide (`auto`, also what no query and any other word mean). */
export type QualitySetting = 'auto' | 'high' | 'low';

export function parseQualitySetting(search: string): QualitySetting {
  try {
    const value = new URLSearchParams(search).get('quality')?.trim().toLowerCase();
    return value === 'high' || value === 'low' ? value : 'auto';
  } catch {
    return 'auto';
  }
}

/** What the page tells the scene (createScene's options) about how to keep its picture affordable. */
export interface SceneQuality {
  /** the build: high (a desktop) or low (a phone: lighter geometry and shaders) */
  quality: Quality;
  /** 'auto' lets the scene's frame-time governor choose; 'top' and 'floor' fix the best and the cheapest level */
  adapt: 'auto' | 'top' | 'floor';
  /** a phone-class device: auto starts one level down */
  phone: boolean;
  setting: QualitySetting;
}

/**
 * `?quality=high` is the full picture and stays there; `?quality=low` is the cheapest and stays
 * there; otherwise (the default) the build is picked from the device as before, and the governor
 * steps the picture down when frames are slow and up again when they are not, a phone beginning one
 * step down.
 */
export function readSceneQuality(win: Pick<Window, 'matchMedia' | 'innerWidth' | 'location'> = window): SceneQuality {
  const setting = parseQualitySetting(win.location?.search ?? '');
  if (setting === 'high') return { quality: 'high', adapt: 'top', phone: false, setting };
  if (setting === 'low') return { quality: 'low', adapt: 'floor', phone: false, setting };
  const quality = readQuality(win);
  return { quality, adapt: 'auto', phone: quality === 'low', setting };
}

/** Today's date as YYYY-MM-DD on the visitor's own calendar (their time zone): the daily hunt
 *  changes at their midnight, and the date on screen is the one on their wall. */
export function todayLocal(now: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "5 Dec" for an ISO date (YYYY-MM-DD); the date itself when it is not one. */
export function plainDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${Number(m[3])} ${month}` : iso;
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

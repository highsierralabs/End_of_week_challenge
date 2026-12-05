// What the shell itself remembers between visits (plan T14): whether this is a first visit,
// whether the hint and the tour's offer were answered, which panels were open, reduced motion
// and the debug display. Units, the quality tier, the
// warp and the scene are the store's (plan T13) and are not kept here.
//
// The one thing to know before changing anything: storage is a convenience. It may be missing
// (a private window, a sandboxed frame) or hold anything at all (an older build, a hand edit),
// so every read is checked field by field and every write may fail quietly. Nothing here may
// throw: the app boots the same with no storage as with a full one.

export const SHELL_STORAGE_KEY = 'ergosphere.shell.v1';

export interface ShellPrefs {
  /** False until the visitor has been here before. */
  readonly visited: boolean;
  /** True once the first-visit hint has been dismissed. */
  readonly hintSeen: boolean;
  /** True once the visitor took or turned down the offer of the tour (plan T29): it is not made again. */
  readonly tourOffered: boolean;
  /** The visitor's own switch; the browser's preference is honoured as well. */
  readonly reducedMotion: boolean;
  readonly hud: boolean;
  readonly panels: { readonly left: string | null; readonly right: string | null; readonly bottom: string | null } | null;
}

export const DEFAULT_PREFS: ShellPrefs = { visited: false, hintSeen: false, tourOffered: false, reducedMotion: false, hud: false, panels: null };

/** The least of `Storage` this file uses. */
export interface PrefStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The browser's storage, or null where there is none or it refuses. */
export function browserPrefStorage(): PrefStorage | null {
  try {
    const s = globalThis.localStorage;
    return s && typeof s.getItem === 'function' ? s : null;
  } catch {
    return null;
  }
}

const idOrNull = (x: unknown): string | null => (typeof x === 'string' && x.length > 0 && x.length < 64 ? x : null);

/** Preferences from whatever text storage holds; anything unreadable gives the defaults. */
export function parsePrefs(text: string | null): ShellPrefs {
  if (!text) return DEFAULT_PREFS;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return DEFAULT_PREFS;
  }
  if (typeof raw !== 'object' || raw === null) return DEFAULT_PREFS;
  const r = raw as Record<string, unknown>;
  const p = typeof r.panels === 'object' && r.panels !== null ? (r.panels as Record<string, unknown>) : null;
  return {
    visited: r.visited === true,
    hintSeen: r.hintSeen === true,
    tourOffered: r.tourOffered === true,
    reducedMotion: r.reducedMotion === true,
    hud: r.hud === true,
    panels: p ? { left: idOrNull(p.left), right: idOrNull(p.right), bottom: idOrNull(p.bottom) } : null,
  };
}

export function readPrefs(storage: PrefStorage | null): ShellPrefs {
  if (!storage) return DEFAULT_PREFS;
  try {
    return parsePrefs(storage.getItem(SHELL_STORAGE_KEY));
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Write the preferences. False when storage is missing or refused. */
export function writePrefs(storage: PrefStorage | null, prefs: ShellPrefs): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SHELL_STORAGE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

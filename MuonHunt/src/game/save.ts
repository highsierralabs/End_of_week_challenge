// Progress and settings in the visitor's browser. Every storage call may throw (private mode,
// full quota, blocked cookies); the game plays on without saving.
//
// Two tabs of the game can be open at once, each holding what it read at startup. A write is
// therefore never "my copy replaces the stored one": the store reads what is stored first and
// merges (`mergeSaves`), so the best stars and every wrong-claim count in either tab survive.
import type { StoreDeps } from '../contracts';

export const SAVE_KEY = 'muon-hunt:v1';

/** The most keys read back from each table. Keys are validated first; if more than this are
 *  valid, the game's own come first (see `chooseKeys`). */
export const MAX_KEYS = 600;

export interface SaveData {
  /** best stars per level id */
  stars: Record<string, number>;
  /** wrong claims per level id */
  wrong: Record<string, number>;
  muted: boolean;
}

const emptySave = (): SaveData => ({ stars: {}, wrong: {}, muted: false });

/** Which of the valid keys to keep when there are more than `MAX_KEYS`: the campaign's levels
 *  first, then daily hunts (the newest first), then anything else in the order it was stored.
 *  What the game itself writes is therefore never pushed out by unrelated keys. */
function chooseKeys(keys: string[], known: ReadonlySet<string>): string[] {
  if (keys.length <= MAX_KEYS) return keys;
  const ours = keys.filter((k) => known.has(k));
  const daily = keys.filter((k) => !known.has(k) && k.startsWith('daily-')).sort().reverse();
  const rest = keys.filter((k) => !known.has(k) && !k.startsWith('daily-'));
  return [...ours, ...daily, ...rest].slice(0, MAX_KEYS);
}

function counts(value: unknown, max: number, known: ReadonlySet<string>): Record<string, number> {
  const out: Record<string, number> = {};
  if (!value || typeof value !== 'object') return out;
  // every key is checked first; only then is a cap applied, so a long run of bad keys cannot
  // hide a good one that comes after it
  const valid: Array<[string, number]> = [];
  for (const [key, n] of Object.entries(value as Record<string, unknown>)) {
    if (key.length > 64 || key === '__proto__') continue;
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0) valid.push([key, Math.min(n, max)]);
  }
  const values = new Map(valid);
  for (const key of chooseKeys(valid.map(([k]) => k), known)) out[key] = values.get(key)!;
  return out;
}

/** What is stored, or null when nothing usable is (nothing saved yet, unreadable, or not ours). */
export function readSave(storage: StoreDeps['storage'], known: Iterable<string> = []): SaveData | null {
  try {
    const text = storage?.getItem(SAVE_KEY);
    if (!text) return null;
    const raw = JSON.parse(text) as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return null;
    const ids = new Set(known);
    return { stars: counts(raw.stars, 3, ids), wrong: counts(raw.wrong, 99, ids), muted: raw.muted === true };
  } catch {
    return null;
  }
}

export function loadSave(storage: StoreDeps['storage'], known: Iterable<string> = []): SaveData {
  return readSave(storage, known) ?? emptySave();
}

const mostOf = (a: Record<string, number>, b: Record<string, number>): Record<string, number> => {
  const out: Record<string, number> = { ...a };
  for (const [key, n] of Object.entries(b)) out[key] = Math.max(out[key] ?? 0, n);
  return out;
};

/** Two copies of one visitor's save, merged: the best stars, the most wrong claims (a cap earned
 *  in one tab stays earned), and the settings of `newer`. */
export function mergeSaves(older: SaveData, newer: SaveData): SaveData {
  return { stars: mostOf(older.stars, newer.stars), wrong: mostOf(older.wrong, newer.wrong), muted: newer.muted };
}

export function writeSave(storage: StoreDeps['storage'], data: SaveData): void {
  try {
    storage?.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // saving is a convenience: nothing else depends on it
  }
}

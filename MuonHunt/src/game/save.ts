// Progress and settings in the visitor's browser. Every storage call may throw (private mode,
// full quota, blocked cookies); the game plays on without saving.
import type { StoreDeps } from '../contracts';

export const SAVE_KEY = 'muon-hunt:v1';

export interface SaveData {
  /** best stars per level id */
  stars: Record<string, number>;
  /** wrong claims per level id */
  wrong: Record<string, number>;
  muted: boolean;
}

const emptySave = (): SaveData => ({ stars: {}, wrong: {}, muted: false });

function counts(value: unknown, max: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (!value || typeof value !== 'object') return out;
  for (const [key, n] of Object.entries(value as Record<string, unknown>).slice(0, 500)) {
    if (key.length > 64 || key === '__proto__') continue;
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0) out[key] = Math.min(n, max);
  }
  return out;
}

export function loadSave(storage: StoreDeps['storage']): SaveData {
  try {
    const text = storage?.getItem(SAVE_KEY);
    if (!text) return emptySave();
    const raw = JSON.parse(text) as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return emptySave();
    return { stars: counts(raw.stars, 3), wrong: counts(raw.wrong, 99), muted: raw.muted === true };
  } catch {
    return emptySave();
  }
}

export function writeSave(storage: StoreDeps['storage'], data: SaveData): void {
  try {
    storage?.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // saving is a convenience: nothing else depends on it
  }
}

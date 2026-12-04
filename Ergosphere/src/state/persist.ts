// What survives a reload: the visitor's preferences and the last scene, as one JSON value under
// one versioned key in `localStorage`.
//
// The one thing to know before changing anything: storage is as untrusted as a share link (a
// visitor, an extension or an older build may have written it) and may be missing, full or
// forbidden. So reading never throws and always gives a whole, valid value, falling back to
// defaults field by field; writing never throws and reports whether it worked. Booting must
// never wait on, or fail because of, anything in this file.
import { QUALITY_TIERS } from '../contracts/render';
import { validateScene, type Scene } from '../contracts/scene';
import { type UnitPrefs } from '../contracts/ui';
import { clampWarp } from './time';
import { type SoundPrefs, type TierChoice } from './types';
import { DEFAULT_UNITS, mergeUnitPrefs } from './units';

/** The one key this build writes. A change of shape that old code could not read takes a new key. */
export const STORAGE_KEY = 'ergosphere.v1';

/** The part of `Storage` that is used, so a test can pass a plain object. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Saved {
  readonly units: UnitPrefs;
  readonly tier: TierChoice;
  readonly sound: SoundPrefs;
  readonly warp: number;
  /** The scene of the last session, or null. */
  readonly scene: Scene | null;
  /** Id of the scenario that scene was opened from, or null. */
  readonly scenario: string | null;
}

export const DEFAULT_SOUND: SoundPrefs = { muted: false, volume: 0.7 };

export const DEFAULT_SAVED: Saved = { units: DEFAULT_UNITS, tier: 'auto', sound: DEFAULT_SOUND, warp: 1, scene: null, scenario: null };

/** The browser's storage, or null where there is none or it may not be touched (a privacy mode throws on access). */
export function browserStorage(): StorageLike | null {
  try {
    const s = (globalThis as { localStorage?: StorageLike }).localStorage;
    return s && typeof s.getItem === 'function' && typeof s.setItem === 'function' ? s : null;
  } catch {
    return null;
  }
}

export function sanitizeTier(x: unknown, fallback: TierChoice = 'auto'): TierChoice {
  return x === 'auto' || (QUALITY_TIERS as readonly unknown[]).includes(x) ? (x as TierChoice) : fallback;
}

export function sanitizeSound(x: unknown, fallback: SoundPrefs = DEFAULT_SOUND): SoundPrefs {
  if (typeof x !== 'object' || x === null) return fallback;
  const s = x as Record<string, unknown>;
  return {
    muted: typeof s.muted === 'boolean' ? s.muted : fallback.muted,
    volume: typeof s.volume === 'number' && Number.isFinite(s.volume) ? Math.min(Math.max(s.volume, 0), 1) : fallback.volume,
  };
}

/** A whole, valid `Saved` from whatever text was stored. Never throws. */
export function parseSaved(text: string | null): Saved {
  if (text === null) return DEFAULT_SAVED;
  try {
    const raw: unknown = JSON.parse(text);
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return DEFAULT_SAVED;
    const r = raw as Record<string, unknown>;
    let scene: Scene | null = null;
    if (r.scene !== null && r.scene !== undefined) {
      const checked = validateScene(r.scene);
      if (checked.usable) scene = checked.scene;
    }
    return {
      units: mergeUnitPrefs(DEFAULT_UNITS, r.units),
      tier: sanitizeTier(r.tier),
      sound: sanitizeSound(r.sound),
      warp: typeof r.warp === 'number' ? clampWarp(r.warp) : DEFAULT_SAVED.warp,
      scene,
      scenario: scene && typeof r.scenario === 'string' && r.scenario.length <= 80 ? r.scenario : null,
    };
  } catch {
    return DEFAULT_SAVED;
  }
}

/** What is stored, or the defaults. Never throws. */
export function readSaved(storage: StorageLike | null): Saved {
  if (!storage) return DEFAULT_SAVED;
  try {
    return parseSaved(storage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_SAVED;
  }
}

/** Store the value. False when there is no storage or it refused (full, forbidden). Never throws. */
export function writeSaved(storage: StorageLike | null, saved: Saved): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, ...saved }));
    return true;
  } catch {
    return false;
  }
}

// The touch controls' reducer and stored preferences (plan T31).
import { describe, expect, it } from 'vitest';
import { FLY_ID } from '../../../src/camera/fly';
import { SHIP_RIG_ID } from '../../../src/ship/pilot';
import {
  DEFAULT_TOUCH_PREFS,
  FLY_RIG_ID,
  TOUCH_PREFS_KEY,
  initTouch,
  modeFor,
  prefsOf,
  readTouchPrefs,
  reduceTouch,
  writeTouchPrefs,
  type PrefStorage,
} from '../../../src/ui/touch/state';

const memory = (init: Record<string, string> = {}): PrefStorage & { data: Record<string, string> } => {
  const data = { ...init };
  return { data, getItem: (k) => (k in data ? data[k]! : null), setItem: (k, v) => { data[k] = v; } };
};

describe('modeFor', () => {
  it('follows the camera rig ids of T11 and T19', () => {
    expect(FLY_RIG_ID).toBe(FLY_ID);
    expect(modeFor(FLY_ID)).toBe('fly');
    expect(modeFor(SHIP_RIG_ID)).toBe('ship');
    expect(modeFor('orbit')).toBe('look');
    expect(modeFor('something-new')).toBe('look');
  });
});

describe('reduceTouch', () => {
  it('shows help the first time a mode is used, and not again once closed', () => {
    let s = initTouch('orbit');
    expect(s.mode).toBe('look');
    expect(s.help).toBeNull(); // the shell's first-visit hint covers looking round
    s = reduceTouch(s, { type: 'rig', rig: 'fly' });
    expect(s.help).toBe('fly');
    s = reduceTouch(s, { type: 'dismiss-help' });
    expect(s.help).toBeNull();
    expect(s.helpSeen).toContain('fly');
    s = reduceTouch(s, { type: 'rig', rig: 'orbit' });
    s = reduceTouch(s, { type: 'rig', rig: 'fly' });
    expect(s.help).toBeNull();
    s = reduceTouch(s, { type: 'rig', rig: 'ship' });
    expect(s.help).toBe('ship');
  });

  it('hides an unseen card when the visitor changes mode without closing it, and shows it again on return', () => {
    let s = reduceTouch(initTouch('orbit'), { type: 'rig', rig: 'fly' });
    s = reduceTouch(s, { type: 'rig', rig: 'orbit' });
    expect(s.help).toBeNull();
    s = reduceTouch(s, { type: 'rig', rig: 'fly' });
    expect(s.help).toBe('fly');
  });

  it('shows the help of the present mode on request', () => {
    let s = initTouch('ship', { helpSeen: ['look', 'fly', 'ship'], padsFolded: false });
    expect(s.help).toBeNull();
    s = reduceTouch(s, { type: 'show-help' });
    expect(s.help).toBe('ship');
  });

  it('returns the same object when nothing changes', () => {
    const s = initTouch('orbit');
    expect(reduceTouch(s, { type: 'rig', rig: 'orbit' })).toBe(s);
    expect(reduceTouch(s, { type: 'dismiss-help' })).toBe(s);
    expect(reduceTouch(s, { type: 'fold', folded: false })).toBe(s);
  });

  it('folds and unfolds the pads', () => {
    const s = reduceTouch(initTouch('ship'), { type: 'fold', folded: true });
    expect(s.padsFolded).toBe(true);
    expect(prefsOf(s).padsFolded).toBe(true);
  });
});

describe('stored preferences', () => {
  it('round-trips', () => {
    const st = memory();
    writeTouchPrefs(st, { helpSeen: ['look', 'ship'], padsFolded: true });
    expect(readTouchPrefs(st)).toEqual({ helpSeen: ['look', 'ship'], padsFolded: true });
  });

  it('falls back to the defaults for nothing, nonsense and a storage that throws', () => {
    expect(readTouchPrefs(null)).toBe(DEFAULT_TOUCH_PREFS);
    expect(readTouchPrefs(memory())).toBe(DEFAULT_TOUCH_PREFS);
    expect(readTouchPrefs(memory({ [TOUCH_PREFS_KEY]: '{oops' }))).toBe(DEFAULT_TOUCH_PREFS);
    expect(readTouchPrefs(memory({ [TOUCH_PREFS_KEY]: '{"helpSeen":["fly","bogus"],"padsFolded":"yes"}' }))).toEqual({ helpSeen: ['fly'], padsFolded: false });
    const broken: PrefStorage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(readTouchPrefs(broken)).toBe(DEFAULT_TOUCH_PREFS);
    expect(() => writeTouchPrefs(broken, DEFAULT_TOUCH_PREFS)).not.toThrow();
  });
});

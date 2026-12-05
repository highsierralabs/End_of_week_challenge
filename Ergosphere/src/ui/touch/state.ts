// What the touch controls remember (plan T31): which control set the camera's rig calls for,
// which first-use help cards the visitor has seen, and whether the ship's pads are folded. A
// reducer, pure, plus the few lines that keep it in the browser's storage.
//
// The one thing to know before changing anything: the mode follows the camera's rig; it is not
// a switch of its own. The shell's camera switch (orbit, fly, ship) already floats above the
// time bar on a phone, and a second switch here would let the two disagree. Help for looking
// round starts as seen, because the shell's first-visit hint already says it.
import { SHIP_RIG_ID } from '../../ship/pilot';

/** Which on-screen controls are shown. */
export type TouchMode = 'look' | 'fly' | 'ship';

export const TOUCH_MODES: readonly TouchMode[] = ['look', 'fly', 'ship'];

/** The fly rig's id (src/camera/fly.ts, `FLY_ID`); written here so this file stays free of the camera's code. */
export const FLY_RIG_ID = 'fly';

export interface TouchState {
  readonly mode: TouchMode;
  /** Modes whose help card the visitor has closed. */
  readonly helpSeen: readonly TouchMode[];
  /** The help card on screen, or null. */
  readonly help: TouchMode | null;
  /** The ship's pads folded down to one button. */
  readonly padsFolded: boolean;
}

export type TouchAction =
  | { readonly type: 'rig'; readonly rig: string }
  | { readonly type: 'dismiss-help' }
  | { readonly type: 'show-help' }
  | { readonly type: 'fold'; readonly folded: boolean };

export function modeFor(rig: string): TouchMode {
  if (rig === FLY_RIG_ID) return 'fly';
  if (rig === SHIP_RIG_ID) return 'ship';
  return 'look';
}

/** What is kept between visits. */
export interface TouchPrefs {
  readonly helpSeen: readonly TouchMode[];
  readonly padsFolded: boolean;
}

export const DEFAULT_TOUCH_PREFS: TouchPrefs = { helpSeen: ['look'], padsFolded: false };

export function initTouch(rig: string, prefs: TouchPrefs = DEFAULT_TOUCH_PREFS): TouchState {
  const mode = modeFor(rig);
  return { mode, helpSeen: prefs.helpSeen, help: prefs.helpSeen.includes(mode) ? null : mode, padsFolded: prefs.padsFolded };
}

export function reduceTouch(state: TouchState, action: TouchAction): TouchState {
  switch (action.type) {
    case 'rig': {
      const mode = modeFor(action.rig);
      if (mode === state.mode) return state;
      // Help shows the first time a mode is used, and only for that mode.
      return { ...state, mode, help: state.helpSeen.includes(mode) ? null : mode };
    }
    case 'dismiss-help': {
      if (state.help === null) return state;
      const seen = state.helpSeen.includes(state.help) ? state.helpSeen : [...state.helpSeen, state.help];
      return { ...state, help: null, helpSeen: seen };
    }
    case 'show-help':
      return state.help === state.mode ? state : { ...state, help: state.mode };
    case 'fold':
      return state.padsFolded === action.folded ? state : { ...state, padsFolded: action.folded };
  }
}

export function prefsOf(state: TouchState): TouchPrefs {
  return { helpSeen: state.helpSeen, padsFolded: state.padsFolded };
}

/** The storage key; versioned, so a change of shape starts clean instead of misreading old data. */
export const TOUCH_PREFS_KEY = 'ergosphere.touch.v1';

/** The part of `Storage` used here; tests pass a map. */
export interface PrefStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The stored preferences, or the defaults for anything missing, malformed or unreadable. */
export function readTouchPrefs(storage: PrefStorage | null): TouchPrefs {
  if (!storage) return DEFAULT_TOUCH_PREFS;
  try {
    const raw = storage.getItem(TOUCH_PREFS_KEY);
    if (raw === null) return DEFAULT_TOUCH_PREFS;
    const data = JSON.parse(raw) as unknown;
    if (typeof data !== 'object' || data === null) return DEFAULT_TOUCH_PREFS;
    const d = data as Record<string, unknown>;
    const seen = Array.isArray(d.helpSeen) ? TOUCH_MODES.filter((m) => (d.helpSeen as unknown[]).includes(m)) : DEFAULT_TOUCH_PREFS.helpSeen;
    return { helpSeen: seen, padsFolded: d.padsFolded === true };
  } catch {
    return DEFAULT_TOUCH_PREFS;
  }
}

/** Keep the preferences; a storage that refuses (private mode, full) is ignored. */
export function writeTouchPrefs(storage: PrefStorage | null, prefs: TouchPrefs): void {
  if (!storage) return;
  try {
    storage.setItem(TOUCH_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Nothing to do: the controls work the same, the help just shows again next visit.
  }
}

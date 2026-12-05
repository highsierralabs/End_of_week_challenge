// The touch controls' front door (plan T31). The app shell mounts `TouchControls` once, in its
// foot above the camera switch, with the app's services and the camera controller; it shows
// itself on a coarse pointer only.
//
// The one thing to know before changing anything: this folder adds no input path to the canvas.
// The stick reaches the camera through T11's `setStick`, the ship's pads through T19's pilot
// store, and every gesture on the picture is still T11's to read.
export { type TouchCamera, type TouchControlsProps, TouchControls } from './TouchControls';
export { HAPTICS, HAPTIC_GAP_MS, createBuzzer, hapticFor, type HapticPattern, type VibrateHost } from './haptics';
export {
  DEFAULT_TOUCH_PREFS,
  FLY_RIG_ID,
  TOUCH_MODES,
  TOUCH_PREFS_KEY,
  initTouch,
  modeFor,
  prefsOf,
  readTouchPrefs,
  reduceTouch,
  writeTouchPrefs,
  type PrefStorage,
  type TouchAction,
  type TouchMode,
  type TouchPrefs,
  type TouchState,
} from './state';
export { STICK_DEAD, STICK_REST, stickFromKeys, stickFromOffset, stickVector, type StickReading } from './stick';

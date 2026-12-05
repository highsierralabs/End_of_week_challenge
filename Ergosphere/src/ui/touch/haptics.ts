// A short buzz on a phone at the moments worth feeling (plan T31): something captured by a
// hole, the peak of a merger, the end of a ship's ride. Pure mapping plus a rate-limited caller
// that is handed the browser's `navigator` (or a fake in tests).
//
// The one thing to know before changing anything: Chrome refuses `vibrate` until the visitor
// has touched the page, and logs a warning each time it is called too early, so the buzzer asks
// `userActivation` first where the browser has it. Browsers without `vibrate` (Safari, desktop
// Firefox) get nothing, which is the right fallback: the caption already says what happened.
import { type SimEvent } from '../../contracts/sim';

/** Milliseconds of buzz and pause, as `navigator.vibrate` takes them. */
export type HapticPattern = readonly number[];

export const HAPTICS: Readonly<Record<'capture' | 'merger-peak' | 'probe-lost', HapticPattern>> = {
  capture: [18],
  'merger-peak': [30, 50, 30, 50, 90],
  'probe-lost': [60],
};

/** The pattern for an event, or null for one that is not felt. */
export function hapticFor(event: SimEvent): HapticPattern | null {
  switch (event.type) {
    case 'capture':
    case 'merger-peak':
    case 'probe-lost':
      return HAPTICS[event.type];
    default:
      return null;
  }
}

/** The part of `navigator` the buzzer uses. */
export interface VibrateHost {
  vibrate?(pattern: number | number[]): boolean;
  readonly userActivation?: { readonly hasBeenActive: boolean };
}

/** Two buzzes closer than this are one: a shower of captures should not rattle the phone. */
export const HAPTIC_GAP_MS = 400;

/** A function that buzzes for an event when it should. `now` is a clock in milliseconds. */
export function createBuzzer(host: VibrateHost | null, now: () => number): (event: SimEvent) => boolean {
  let last = -Infinity;
  return (event) => {
    const pattern = hapticFor(event);
    if (!pattern || !host || typeof host.vibrate !== 'function') return false;
    if (host.userActivation && !host.userActivation.hasBeenActive) return false;
    const t = now();
    // The peak of a merger always gets through; lesser events wait their turn.
    if (event.type !== 'merger-peak' && t - last < HAPTIC_GAP_MS) return false;
    last = t;
    try {
      return host.vibrate([...pattern]);
    } catch {
      return false;
    }
  };
}

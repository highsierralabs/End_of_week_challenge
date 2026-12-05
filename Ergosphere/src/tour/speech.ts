// Reading a stop's caption aloud with the browser's own speech synthesis (plan T29). Off by
// default; a browser without it simply has no switch.
//
// The one thing to know before changing anything: speech is an extra, never the only way a
// caption reaches the visitor, and it must never throw. Every call is guarded, because some
// browsers expose the object and then fail on use.

const PREF_KEY = 'ergosphere.tour.v1';

export function speechAvailable(): boolean {
  try {
    return typeof globalThis.speechSynthesis !== 'undefined' && typeof globalThis.SpeechSynthesisUtterance === 'function';
  } catch {
    return false;
  }
}

export function speak(text: string): void {
  if (!speechAvailable()) return;
  try {
    globalThis.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1;
    globalThis.speechSynthesis.speak(u);
  } catch {
    // No voice is not an error.
  }
}

export function hush(): void {
  if (!speechAvailable()) return;
  try {
    globalThis.speechSynthesis.cancel();
  } catch {
    // Nothing to stop.
  }
}

/** The visitor's choice, kept in this browser only. */
export function readSpeechPref(): boolean {
  try {
    const raw = globalThis.localStorage?.getItem(PREF_KEY);
    return raw !== null && raw !== undefined && (JSON.parse(raw) as { speech?: unknown }).speech === true;
  } catch {
    return false;
  }
}

export function writeSpeechPref(on: boolean): void {
  try {
    globalThis.localStorage?.setItem(PREF_KEY, JSON.stringify({ speech: on }));
  } catch {
    // A browser that keeps nothing forgets the choice; the switch still works for this visit.
  }
}

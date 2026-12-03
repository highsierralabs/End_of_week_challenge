// The audio session, kept apart from the engine so the page can ask for it inside the click,
// before the engine's code has loaded.

/**
 * Ask Safari for the `playback` audio session. Its default for Web Audio is ambient, which the
 * iPhone's Ring/Silent switch mutes, so with the switch on silent the bath made no sound.
 * Playback plays through the switch, as a video does, and pauses other apps' audio while it
 * plays. Only Safari 16.4 and later have `navigator.audioSession`; elsewhere this does nothing.
 * Never throws.
 */
export function preferPlayback(nav: unknown): void {
  try {
    const session = (nav as { audioSession?: { type: string } } | null | undefined)?.audioSession;
    if (session && session.type !== 'playback') session.type = 'playback';
  } catch {
    // A browser that refuses the setting keeps its default; the sound still starts.
  }
}

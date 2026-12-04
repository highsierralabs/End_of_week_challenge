// Taking the transport from the studio and giving it back. Play mode and a video recording both
// play the song from the top with no section loop, whatever the studio had set; when they let go,
// the studio's own loop setting (the "Loop section" toggle and the selected section) goes back to
// the host.
//
// Before changing: the store pushes its loop to the host only when the setting changes, so a loop
// cleared here stays cleared until `restoreStudioLoop` puts it back. Every path that calls
// `playWholeSong` must end in `restoreStudioLoop`, or the studio's loop is silently lost.

import { type AppLike } from './app';

/** The section the studio loops, or null when it does not loop. */
export function studioLoop(app: Pick<AppLike, 'store'>): number | null {
  const { store } = app;
  const index = store.song.peek().sections.findIndex((s) => s.id === store.selection.peek().sectionId);
  return store.loopSection.peek() && index >= 0 ? index : null;
}

/** Give the studio's loop setting back to the host. */
export function restoreStudioLoop(app: AppLike): void {
  app.host.setLoop(studioLoop(app));
}

/** Play the whole song from the top: the studio's section loop is lifted first. */
export function playWholeSong(host: Pick<AppLike['host'], 'setLoop' | 'play'>): void {
  host.setLoop(null);
  host.play(0, 0);
}

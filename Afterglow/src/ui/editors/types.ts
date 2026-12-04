// The shapes the editors take. `AppLike` is the part of the app the clip editor needs (the
// store and the audio host); the app's own App type satisfies it.
//
// Before changing it: AudioHost is imported as a type only, so neither Node tests nor the dev
// page pull in the host's worklet and worker bundles through these files.

import type { AudioHost } from '../../audio';
import { type Clip, type Position, type Song, type Track } from '../../contracts';
import { type Store } from '../../state';

export interface AppLike {
  store: Store;
  host: AudioHost;
}

/** What StepGrid and PianoRoll are handed by ClipEditor (or a page that mounts one directly). */
export interface GridProps {
  store: Store;
  song: Song;
  track: Track;
  clip: Clip;
  /** The section the editor is showing: its chords are drawn, its playback moves the playhead. */
  sectionId: string;
  /** Play what is placed or moved. */
  preview: boolean;
  /** The transport position now, for the playhead; omit for none. */
  positionNow?: () => Position;
}

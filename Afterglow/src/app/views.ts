// The views the shell lays out but does not draw itself: the clip editor (T15), the instrument,
// mixer and effects panels (T16), and the scene, play mode and export (T17). The shell takes them
// as components through this one record (src/app/wiring.ts fills it).
//
// Before changing it: the other builders type their props structurally as
// `{ app: { store: Store; host: AudioHost } }`, so App must keep those two members, and a view
// here must accept `{ app: App }` (plus `open` and `onClose` for the two overlays). The studio has
// one export dialog and one play mode, the shell's: the dock and the scene view are handed
// callbacks that open those, so a WAV rendering in the background outlives a change of tab.

import { type ComponentType } from 'preact';
import { type App } from './app';

/** What every view receives. */
export interface ViewProps {
  app: App;
}

/** What the two overlays receive: they render nothing while `open` is false. */
export interface OverlayViewProps extends ViewProps {
  open: boolean;
  onClose(): void;
}

/** The export dialog's cards, by the one whose main button takes the keyboard on open. */
export type ExportCard = 'sound' | 'video' | 'link' | 'file';

export interface ExportViewProps extends OverlayViewProps {
  /** Which card takes the keyboard on open; the sound card's by default. */
  focus?: ExportCard;
}

export interface SceneDockViewProps extends ViewProps {
  /** Open the scene view (the shell shows it in a dialog); without it the dock opens its own. */
  onOpen?: () => void;
  /** Open the shell's play mode; without it the dock opens its own. */
  onPlayMode?: () => void;
}

export interface SceneViewViewProps extends ViewProps {
  /** Open the shell's play mode; without it the view opens its own. */
  onPlayMode?: () => void;
  /** Open the shell's export dialog at its video card; without it the view opens its own. */
  onRecord?: () => void;
}

export interface Views {
  /** The selected clip's editor: step grid for drums, piano roll for the rest. */
  ClipEditor: ComponentType<ViewProps>;
  /** The selected track's instrument. */
  InstrumentPanel: ComponentType<ViewProps>;
  MixerPanel: ComponentType<ViewProps>;
  FxPanel: ComponentType<ViewProps>;
  /** The small scene in the corner of a wide screen. */
  SceneDock: ComponentType<SceneDockViewProps>;
  /** The scene as a full view (the phone's Scene tab). */
  SceneView: ComponentType<SceneViewViewProps>;
  ExportDialog: ComponentType<ExportViewProps>;
  PlayMode: ComponentType<OverlayViewProps>;
}

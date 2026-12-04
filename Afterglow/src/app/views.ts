// The views the shell lays out but does not draw itself: the clip editor (T15), the instrument,
// mixer and effects panels (T16), and the scene, play mode and export (T17). The shell takes them
// as components through this one record, so it builds and runs with placeholders before they land.
//
// Before changing it: the other builders type their props structurally as
// `{ app: { store: Store; host: AudioHost } }`, so App must keep those two members, and a view
// here must accept `{ app: App }` (plus `open` and `onClose` for the two overlays).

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

export interface Views {
  /** The selected clip's editor: step grid for drums, piano roll for the rest. */
  ClipEditor: ComponentType<ViewProps>;
  /** The selected track's instrument. */
  InstrumentPanel: ComponentType<ViewProps>;
  MixerPanel: ComponentType<ViewProps>;
  FxPanel: ComponentType<ViewProps>;
  /** The small scene in the corner of a wide screen. */
  SceneDock: ComponentType<ViewProps>;
  /** The scene as a full view (the phone's Scene tab). */
  SceneView: ComponentType<ViewProps>;
  ExportDialog: ComponentType<OverlayViewProps>;
  PlayMode: ComponentType<OverlayViewProps>;
}

// Which component fills each slot of the shell. This is the one file the orchestrator edits to
// plug in the real views as they land; today every slot holds its placeholder.
//
// Before changing it: replace a placeholder by importing the real view and naming it here, e.g.
//
//   import { ClipEditor } from '../ui/editors';
//   import { InstrumentPanel, MixerPanel, FxPanel } from '../ui/panels';
//   import { SceneDock, SceneView, PlayMode } from '../ui/scene';
//   import { ExportDialog } from '../ui/export';
//   export const VIEWS: Views = { ClipEditor, InstrumentPanel, MixerPanel, FxPanel, SceneDock, SceneView, ExportDialog, PlayMode };
//
// Each must accept `{ app }` (the two overlays also `open` and `onClose`); see views.ts.

import { ClipEditor } from '../ui/editors';
import { ExportDialog } from '../ui/export';
import { FxPanel, InstrumentPanel, MixerPanel } from '../ui/panels';
import { PlayMode, SceneDock, SceneView } from '../ui/scene';
import { type Views } from './views';

export const VIEWS: Views = {
  ClipEditor,
  InstrumentPanel,
  MixerPanel,
  FxPanel,
  SceneDock,
  SceneView,
  ExportDialog,
  PlayMode,
};

// Which component fills each slot of the shell: the one place where the shell meets the views.
// The shell knows the views only through the types in views.ts, and the views do not import the
// shell or each other, so this file is the only thing that changes when a view is replaced.
//
// Before changing it: each view must accept the props views.ts gives its slot (`{ app }`, and
// for the dock, the scene view and the two overlays the callbacks and `open`/`onClose` listed
// there). The shell owns the one play mode and the one export dialog and hands the dock and the
// scene view the callbacks that open them. The clip editor is given the composer's two buttons
// ("Write this part", "Vary this part") in its toolbar slot; they act on the selected clip and
// show nothing when none is selected.

import { h } from 'preact';
import { PartActions } from '../ui/compose';
import { ClipEditor } from '../ui/editors';
import { ExportDialog } from '../ui/export';
import { FxPanel, InstrumentPanel, MixerPanel } from '../ui/panels';
import { PlayMode, SceneDock, SceneView } from '../ui/scene';
import { type Views } from './views';

type ClipEditorSlot = Views['ClipEditor'];

/** The clip editor with the composer's part actions in its toolbar. */
const ClipEditorWithActions: ClipEditorSlot = (props) =>
  h(ClipEditor, { ...props, toolbarExtra: h(PartActions, { app: props.app }) });

export const VIEWS: Views = {
  ClipEditor: ClipEditorWithActions,
  InstrumentPanel,
  MixerPanel,
  FxPanel,
  SceneDock,
  SceneView,
  ExportDialog,
  PlayMode,
};

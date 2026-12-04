// The clip editors (plan T15): `ClipEditor` shows the clip selected in the store as a step grid
// (drum tracks) or a piano roll (the rest). The app mounts it as
//
//   <ClipEditor app={{ store, host }} toolbarExtra={<WriteThisPart />} />
//
// in a box with a height (it fills that box). StepGrid and PianoRoll can be mounted directly with
// GridProps for a page that brings its own toolbar.
//
// Before changing it: other views import only from here; add, do not rename.

export { ClipEditor, type ClipEditorProps } from './ClipEditor';
export { StepGrid } from './StepGrid';
export { PianoRoll, type PianoRollProps, type RollTool } from './PianoRoll';
export { type AppLike, type GridProps } from './types';
export { SNAP_OPTIONS, DEFAULT_SNAP, type SnapTicks } from './time';

// The scene views' public face (plan T17). The shell mounts them like this:
//
//   <SceneDock app={app} />                                  // a corner of the studio
//   <SceneView app={app} />                                  // the phone's Scene tab
//   <PlayMode app={app} open={open} onClose={() => setOpen(false)} />
//
// Each takes the store and the host as `app` (AppLike: the shell's App fits). Only one of their
// stages animates at a time (arbiter.ts), whichever is the largest one showing.
//
// Before changing: the shell imports only from this file and from src/ui/export.

export { SceneDock, type SceneDockProps } from './SceneDock';
export { SceneView, type SceneViewProps } from './SceneView';
export { PlayMode, type PlayModeProps } from './PlayMode';
export { PalettePicker, type PalettePickerProps } from './PalettePicker';
export { type AppLike } from './app';
export { stageArbiter, type StageKind } from './arbiter';
export { liveStages } from './useStage';

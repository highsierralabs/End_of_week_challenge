// The visualizer's public face (architecture section 8). A view mounts it like this:
//
//   const stage = createStage(canvas, () => host.vizFrame(), { scene: 'horizon' });
//   stage.start();            // draws every animation frame until stop() or dispose()
//   stage.setScene('scope');  // or setPalette(n), or setPalette(null) to follow the song
//   stage.dispose();          // when the view unmounts
//
// Before changing: other plans import only from this file; keep these names stable.

export { createStage, type Stage, type StageOptions } from './stage';
export { SCENES, type SceneEntry } from './scenes';
export { PALETTES, paletteForSong } from './palettes';
export { createFakeFrames, type FakeFrames, type FakeFramesOptions } from './fake';

// The engine's public face: the live engine (AudioWorklet, tests), the offline render (export
// worker) and the section compiler (tests, validation page). Import from here, not from the files.
//
// Before changing: the AudioWorklet bundles everything reachable from here, so nothing exported
// may touch the DOM, a clock or Math.random.

export { createEngine, Engine, FRAME_SAMPLES, unswingTick } from './engine';
export { renderSong } from './render';
export { compileSection, type CompiledSection, type CompiledTrack } from './compile';

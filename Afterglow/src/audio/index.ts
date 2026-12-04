// The audio host's public face (plan T07). The app creates one host at boot, hands it to the
// store, and calls `start()` from the visitor's first gesture:
//
//   const host = createAudioHost();
//   store.attachHost(host);
//   startButton.onclick = () => void host.start();
//
// Before changing: only this file imports browser.ts, which carries the bundled worklet and
// worker URLs; tests import the other modules directly so Node never meets those URL imports.

import { browserEnv } from './browser';
import { type AudioHost, createHost } from './host';

export { type AudioHost, type HostEnv, ENGINE_STOPPED, createHost } from './host';
export { type RenderWavOptions, EXPORT_SAMPLE_RATE } from './render';
export { encodeWav, decodeWav, decodeWavHeader, type WavHeader } from './wav';
export { recordVideo, canRecordVideo, pickVideoType, type RecordVideoOptions, type VideoRecording } from './recorder';
export { saveBlob, fileNameFor } from './download';
export { advanceViz, applyAnalyser, createVizState, type VizState, type EngineFrame } from './vizFrame';
export { carryPosition, songTiming } from './position';

/** The audio host for this page. Make one; `start()` it from a user gesture. */
export function createAudioHost(): AudioHost {
  return createHost(browserEnv());
}

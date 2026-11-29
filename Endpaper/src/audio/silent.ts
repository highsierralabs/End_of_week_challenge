// An audio engine that makes no sound: what the bench talks to until the real engine has
// loaded, and for good where the browser has no Web Audio.

import { type AudioEngine } from './api';

export function createSilentAudio(): AudioEngine {
  const nothing = (): void => {};
  return {
    resume: () => Promise.resolve(),
    suspend: nothing,
    running: false,
    setFoley: nothing,
    setScore: nothing,
    setVolume: nothing,
    setPalette: nothing,
    drop: nothing,
    sprinkle: nothing,
    strokeStart: nothing,
    strokeMove: nothing,
    strokeEnd: nothing,
    swirl: nothing,
    paperLay: nothing,
    paperLift: nothing,
    reveal: nothing,
    clear: nothing,
    ui: nothing,
    dispose: nothing,
  };
}

// Adaptive quality (architecture 7). A moving average of frame time that stays above the limit for one
// second steps down: first the pixel ratio to 1, then the bird count by a quarter at a time to a floor.
// It never steps up by itself.

export const QUALITY = {
  limitMs: 22,
  holdMs: 1000,
  floorBirds: 600,
  startBirds: 4000,
  startBirdsCoarse: 1500,
  maxPixelRatio: 2,
} as const;

export type QualityStep = { kind: 'none' } | { kind: 'pixelRatio'; pixelRatio: number } | { kind: 'birds'; birds: number };

const NONE: QualityStep = { kind: 'none' };

export interface Quality {
  pixelRatio: number;
  /** Feed one frame time; `birds` is the count in use. Returns the step to apply, if any. */
  sample(frameMs: number, birds: number): QualityStep;
  /** Forget the measurement, as after the visitor moves the Birds slider. */
  reset(): void;
}

export function createQuality(devicePixelRatio: number): Quality {
  let average = 0;
  let over = 0;
  const quality: Quality = {
    pixelRatio: Math.max(1, Math.min(QUALITY.maxPixelRatio, devicePixelRatio)),
    sample(frameMs, birds) {
      // A frame this long is a tab switch or a stall, not the scene's cost.
      if (frameMs > 250) return NONE;
      average = average === 0 ? frameMs : average + (frameMs - average) * 0.1;
      over = average > QUALITY.limitMs ? over + frameMs : 0;
      if (over < QUALITY.holdMs) return NONE;
      quality.reset();
      if (quality.pixelRatio > 1) {
        quality.pixelRatio = 1;
        return { kind: 'pixelRatio', pixelRatio: 1 };
      }
      if (birds > QUALITY.floorBirds) {
        return { kind: 'birds', birds: Math.max(QUALITY.floorBirds, Math.round((birds * 0.75) / 100) * 100) };
      }
      return NONE;
    },
    reset() {
      average = 0;
      over = 0;
    },
  };
  return quality;
}

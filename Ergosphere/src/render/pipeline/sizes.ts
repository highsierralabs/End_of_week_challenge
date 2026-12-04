// The sizes of the canvas and of the lens target, in device pixels. Pure.
//
// The one thing to know before changing anything: the tier caps the device pixel ratio
// (architecture.md section 7). A phone that reports a ratio of 3 would otherwise ask for nine
// times the pixels of its CSS size, and the lens stage's cost is per pixel.
import { type TierBudget } from '../../contracts/render';

export interface CanvasSize {
  readonly width: number;
  readonly height: number;
  /** The ratio really used: the device's, capped by the tier and by the GPU's largest texture. */
  readonly pixelRatio: number;
}

/**
 * The drawing-buffer size for a canvas of `cssWidth` by `cssHeight` CSS pixels on a display
 * with `devicePixelRatio`. Never less than one pixel or more than `maxTextureSize` on a side.
 */
export function canvasSize(cssWidth: number, cssHeight: number, devicePixelRatio: number, budget: TierBudget, maxTextureSize: number): CanvasSize {
  const w = Number.isFinite(cssWidth) && cssWidth > 0 ? cssWidth : 1;
  const h = Number.isFinite(cssHeight) && cssHeight > 0 ? cssHeight : 1;
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const limit = Math.max(1, Math.floor(maxTextureSize));
  const pixelRatio = Math.min(dpr, budget.maxPixelRatio, limit / w, limit / h);
  return {
    width: Math.max(1, Math.min(limit, Math.round(w * pixelRatio))),
    height: Math.max(1, Math.min(limit, Math.round(h * pixelRatio))),
    pixelRatio,
  };
}

/** One side of the lens target for a canvas side and a lens scale. */
export function lensSide(canvasSide: number, scale: number): number {
  const s = Number.isFinite(scale) ? Math.min(1, Math.max(0.05, scale)) : 1;
  return Math.max(1, Math.round(canvasSide * s));
}

// Contract: a visualizer scene. Scenes draw with WebGL2 on a canvas they are handed and read
// nothing but the VizFrame. Frozen (see music.ts).

import { type VizFrame } from './engine';

/** Colours of one palette, linear-ish sRGB triples 0..1. Scenes take all their colour from here. */
export interface VizPalette {
  readonly id: string;
  readonly label: string;
  readonly background: readonly [number, number, number];
  readonly horizon: readonly [number, number, number];
  readonly primary: readonly [number, number, number];
  readonly secondary: readonly [number, number, number];
  readonly accent: readonly [number, number, number];
  readonly glow: readonly [number, number, number];
}

export interface VizScene {
  readonly id: string;
  readonly label: string;
  /** Compile programs and allocate buffers. Called once, and again after a lost context. */
  init(gl: WebGL2RenderingContext): void;
  /** Draw one frame into the default framebuffer at the given drawing-buffer size. */
  render(gl: WebGL2RenderingContext, frame: VizFrame, palette: VizPalette, width: number, height: number): void;
  /** Free everything init made. */
  dispose(gl: WebGL2RenderingContext): void;
}

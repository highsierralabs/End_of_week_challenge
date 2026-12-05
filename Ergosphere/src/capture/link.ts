// Where the photo and clip feature (plan T32) finds the picture: the canvas, the pipeline's
// capture and the post stage's exposure. A panel is handed `AppServices` only, which has none of
// them, so the app shell hands them over once at boot with `linkCapture`, as it does for the gas
// layer (`linkGas`, plan T23) and the tools' drawing layer (`setToolOverlayHost`, plan T20).
//
// The one thing to know before changing anything: this module is loaded in Node by the registry's
// scan (through panel.tsx), so it may not touch the page when it loads, and every part of the host
// is typed by its shape, not by importing the pipeline: the pipeline as it is today (a capture of
// the whole picture only) fits, and so does one that can draw a window of a larger picture
// (requested of T06 as its Rev 6), which says so with `canCaptureWindows`.
import { signal } from '@preact/signals';
import { type CapturedFrame } from '../contracts/hook';
import { type Readable } from '../contracts/ui';

/** What a capture may ask of the pipeline beyond its size (T06 Rev 6, requested). */
export interface CaptureWindowOptions {
  /** The whole picture this capture is a window of. Left out: the capture is the whole picture. */
  readonly whole?: { readonly width: number; readonly height: number };
  /** The window's top-left corner in the whole picture, pixels from its top-left corner. */
  readonly x?: number;
  readonly y?: number;
  /** Ray-step cap of the lens stage for this capture; the tier's when left out. */
  readonly maxSteps?: number;
  /** Lens scale for this capture; the tier's best when left out. */
  readonly lensScale?: number;
}

/** The pipeline as this feature uses it. */
export interface CapturePipeline {
  capture(width: number, height: number, options?: CaptureWindowOptions): Promise<CapturedFrame>;
  /** True when `capture` honours `CaptureWindowOptions` (T06 Rev 6). Absent today. */
  readonly canCaptureWindows?: boolean;
  /**
   * Keep the frame drawn now (snapshot, camera, view) for every capture until the returned
   * function is called, so that the tiles of one photo show one instant (T06 Rev 6). Absent today.
   */
  holdFrame?(): () => void;
}

/** The post stage's exposure controls as this feature uses them (`postControls`, plan T06). */
export interface CaptureExposure {
  readonly exposureStops: number;
  readonly locked: boolean;
  lockExposure(stops?: number): void;
  unlockExposure(): void;
}

export interface CaptureHost {
  readonly canvas: HTMLCanvasElement;
  readonly gfx: { readonly caps: { readonly maxTextureSize: number } };
  readonly pipeline: CapturePipeline;
  readonly post: CaptureExposure;
}

const host = signal<CaptureHost | null>(null);

/** The host the app shell gave, or null before it has (or in a build whose shell does not). */
export const captureHost: Readable<CaptureHost | null> = host;

/** Called by the app shell once the pipeline exists; null when it goes away. */
export function linkCapture(next: CaptureHost | null): void {
  host.value = next;
}

/** The canvas of the picture: the host's, or failing that the page's, found by the class the entry point gives it. */
export function pictureCanvas(): HTMLCanvasElement | null {
  const linked = host.peek();
  if (linked) return linked.canvas;
  if (typeof document === 'undefined') return null;
  const found = document.querySelector('canvas.eg-view');
  return found instanceof HTMLCanvasElement ? found : null;
}

// Saving the print as a picture. The picture is traced afresh at the size asked for, block by
// block, every sample run back through every operation, and written straight into a PNG without
// ever being held whole: so a phone can save a picture far larger than any canvas it could make.

import { createPngEncoder, partsToBlob } from '../core/fab/png';
import { type Bench } from './bench';

export interface PictureOptions {
  /** Pixels along the longer side of the picture. */
  longSide: number;
  /** Paper grain, 0 or 1. */
  grain: number;
  /** Dots per inch to record in the file, for printing. */
  dpi?: number;
  /** Width over height to crop the sheet to, from its middle. Omit for the whole sheet. */
  aspect?: number;
  /** Samples per pixel along each axis. */
  samples?: number;
}

export interface PictureJob {
  readonly width: number;
  readonly height: number;
  /** Resolves to the PNG, or null if cancelled. */
  readonly done: Promise<Blob | null>;
  cancel(): void;
}

const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

/** The part of the sheet a picture of the given proportions shows: x, y, w, h in sheet units. */
export function cropFor(sheet: { w: number; h: number }, aspect?: number): [number, number, number, number] {
  if (!aspect) return [0, 0, sheet.w, sheet.h];
  const own = sheet.w / sheet.h;
  if (aspect >= own) {
    const h = sheet.w / aspect;
    return [0, (sheet.h - h) / 2, sheet.w, h];
  }
  const w = sheet.h * aspect;
  return [(sheet.w - w) / 2, 0, w, sheet.h];
}

export function pictureSize(sheet: { w: number; h: number }, o: PictureOptions): { width: number; height: number } {
  const [, , w, h] = cropFor(sheet, o.aspect);
  const s = o.longSide / Math.max(w, h);
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

export function tracePicture(bench: Bench, o: PictureOptions, onProgress: (fraction: number) => void): PictureJob {
  const sheet = bench.piece.sheet;
  const crop = cropFor(sheet, o.aspect);
  const { width, height } = pictureSize(sheet, o);
  const samples = o.samples ?? (o.longSide > 5000 ? 2 : 3);
  const r = bench.renderer;
  const revision = bench.revision;
  let cancelled = false;

  const run = async (): Promise<Blob | null> => {
    const png = createPngEncoder({ width, height, channels: 3, dpi: o.dpi });
    // Blocks are kept small enough that one draw never holds the GPU for long: the size adapts
    // to how long the last block took.
    let blockPixels = Math.max(1024, Math.min(512 * 512, Math.floor(1.2e8 / r.costOf(1, samples))));
    const sx = crop[2] / width;
    const sy = crop[3] / height;
    let y = 0;
    while (y < height) {
      const bandH = Math.min(height - y, Math.max(8, Math.min(256, Math.floor(Math.sqrt(blockPixels)))));
      const band = new Uint8Array(width * bandH * 3);
      let x = 0;
      while (x < width) {
        if (cancelled) return null;
        if (r.isLost) throw new Error('The graphics card stopped answering. Try a smaller picture.');
        // Every block must be of the same paper.
        if (bench.revision !== revision) throw new Error('The paper changed while its picture was being traced. Save it again.');
        const bw = Math.min(width - x, 2048, Math.max(8, Math.floor(blockPixels / bandH)));
        const t0 = performance.now();
        const px = r.tracePrint([crop[0] + x * sx, crop[1] + y * sy, bw * sx, bandH * sy], bw, bandH, { samples, grain: o.grain });
        const ms = performance.now() - t0;
        for (let j = 0; j < bandH; j++) {
          let s = j * bw * 4;
          let d = (j * width + x) * 3;
          for (let i = 0; i < bw; i++) {
            band[d] = px[s]!; band[d + 1] = px[s + 1]!; band[d + 2] = px[s + 2]!;
            s += 4; d += 3;
          }
        }
        x += bw;
        // Aim for about 30 ms a block.
        if (ms > 60) blockPixels = Math.max(256, Math.floor(blockPixels * 0.6));
        else if (ms < 16) blockPixels = Math.min(1024 * 1024, Math.floor(blockPixels * 1.5));
        onProgress((y * width + x * bandH) / (width * height));
        await frame();
      }
      await png.write(band);
      y += bandH;
    }
    onProgress(1);
    const parts = await png.finish();
    // Cancelled, or the paper changed, while the last rows were being packed: no file.
    if (cancelled) return null;
    if (bench.revision !== revision) throw new Error('The paper changed while its picture was being traced. Save it again.');
    return partsToBlob(parts);
  };
  return { width, height, done: run(), cancel: () => { cancelled = true; } };
}

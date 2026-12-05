// Taking a photo (plan T32, backlog E6): the current view drawn again at the chosen size, in tiles
// when the pipeline can draw a window of a larger picture, written to a PNG a band at a time.
//
// The one thing to know before changing anything: every tile of one photo must show the same
// instant at the same exposure, or the seams show. So the exposure is locked at the value on
// screen for the whole shot (and given back as it was found), the pipeline is asked to hold the
// frame it drew last (`holdFrame`, T06 Rev 6), and each tile is drawn with a margin that is thrown
// away, so the bloom near a tile's edge sees the light beyond it. The lens stage draws each tile
// at scale 1 with the ultra tier's step cap, whatever the tier on screen.
import { TIER_BUDGET } from '../contracts/render';
import { type CaptureHost } from './link';
import { createPngWriter } from './png';
import { SINGLE_CAPTURE_MAX_SIDE } from './sizes';
import { planTiles, placeTile } from './tiles';

/** Side of the window one tile draws, margin included, on a desktop and on a phone. */
export const TILE_SIDE = 2048;
export const TILE_SIDE_PHONE = 1024;
/**
 * Pixels drawn round each tile's core and thrown away. The bloom moves about 2 percent of a
 * pixel's light beyond 2 px and its share beyond r falls as 1/r (plan T06 Rev 4), so beyond 160
 * px about 3e-4 of it is missing at a tile's edge, under one code value below a source a hundred
 * times over white.
 */
export const TILE_MARGIN = 160;

export interface PhotoRequest {
  readonly host: CaptureHost;
  readonly width: number;
  readonly height: number;
  /** True on a touch-first device: smaller tiles. */
  readonly coarse: boolean;
  /** tEXt entries for the PNG (scene, time). */
  readonly text: Readonly<Record<string, string>>;
  readonly onProgress?: (done: number, total: number) => void;
  readonly signal?: AbortSignal;
}

export interface PhotoResult {
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
  readonly tiles: number;
  /** HDR texels that were NaN or infinite, summed over the tiles' captures. Should be 0. */
  readonly badTexels: number;
  readonly milliseconds: number;
  /** True when it was drawn in tiles with the ultra step cap; false for one capture at the tier's settings. */
  readonly tiled: boolean;
}

const aborted = (): DOMException => new DOMException('The photo was cancelled.', 'AbortError');

/** Let the page draw and answer between tiles. */
const breathe = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export async function takePhoto(req: PhotoRequest): Promise<PhotoResult> {
  const { host } = req;
  const start = performance.now();
  const W = Math.max(1, Math.round(req.width));
  const H = Math.max(1, Math.round(req.height));
  const tiled = host.pipeline.canCaptureWindows === true;
  if (!tiled && Math.max(W, H) > SINGLE_CAPTURE_MAX_SIDE) throw new Error('This build can only draw photos up to 4096 pixels across.');

  const wasLocked = host.post.locked;
  if (!wasLocked) host.post.lockExposure();
  const release = host.pipeline.holdFrame?.() ?? ((): void => {});
  const png = createPngWriter(W, H, req.text);
  let badTexels = 0;
  let count = 0;
  try {
    if (!tiled) {
      req.onProgress?.(0, 1);
      const frame = await host.pipeline.capture(W, H);
      if (frame.width !== W || frame.height !== H) throw new Error(`The picture came back ${frame.width} x ${frame.height}, not ${W} x ${H}.`);
      badTexels = frame.badTexels;
      count = 1;
      const rowsPer = 256;
      const band = new Uint8Array(W * rowsPer * 3);
      for (let y = 0; y < H; y += rowsPer) {
        if (req.signal?.aborted) throw aborted();
        const rows = Math.min(rowsPer, H - y);
        const src = frame.data;
        for (let i = 0, s = y * W * 4, n = rows * W; i < n; i++, s += 4) {
          band[i * 3] = src[s]!;
          band[i * 3 + 1] = src[s + 1]!;
          band[i * 3 + 2] = src[s + 2]!;
        }
        await png.push(band, rows);
      }
      req.onProgress?.(1, 1);
    } else {
      const side = Math.min(req.coarse ? TILE_SIDE_PHONE : TILE_SIDE, host.gfx.caps.maxTextureSize);
      const plan = planTiles(W, H, side, Math.min(TILE_MARGIN, Math.floor(side / 8)));
      const maxSteps = TIER_BUDGET.ultra.maxSteps;
      req.onProgress?.(0, plan.tiles.length);
      let i = 0;
      for (let b = 0; b < plan.bands; b++) {
        const tiles = plan.tiles.filter((t) => t.band === b);
        const bandY = tiles[0]!.y;
        const bandH = tiles[0]!.height;
        const band = new Uint8Array(W * bandH * 3);
        for (const tile of tiles) {
          if (req.signal?.aborted) throw aborted();
          const frame = await host.pipeline.capture(tile.drawWidth, tile.drawHeight, {
            whole: { width: W, height: H },
            x: tile.drawX,
            y: tile.drawY,
            maxSteps,
            lensScale: 1,
          });
          if (frame.width !== tile.drawWidth || frame.height !== tile.drawHeight) {
            throw new Error(`A tile came back ${frame.width} x ${frame.height}, not ${tile.drawWidth} x ${tile.drawHeight}.`);
          }
          badTexels += frame.badTexels;
          placeTile(tile, frame.data, band, W, bandY);
          req.onProgress?.(++i, plan.tiles.length);
          await breathe();
        }
        await png.push(band, bandH);
      }
      count = plan.tiles.length;
    }
    const blob = await png.finish();
    return { blob, width: W, height: H, tiles: count, badTexels, milliseconds: performance.now() - start, tiled };
  } catch (e) {
    png.abort();
    throw e;
  } finally {
    release();
    if (!wasLocked) host.post.unlockExposure();
  }
}

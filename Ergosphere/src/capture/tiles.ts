// How a large photo is cut into tiles, and what each tile's window of the whole picture means for
// the camera (plan T32). Pure arithmetic, tested in Node (tests/capture/tiles.test.ts).
//
// The one thing to know before changing anything: every pixel of the photo belongs to exactly one
// tile's core, and a tile is drawn with a margin round its core that is thrown away. The margin
// is there for the bloom: near a tile's edge it must see the light beyond the edge, or the seam
// shows. Rows are counted from the top, as in a PNG; the GL window is counted from the bottom.

export interface Tile {
  /** The core: the pixels this tile puts in the photo, from the photo's top-left corner. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The window drawn: the core and its margin, kept inside the photo. */
  readonly drawX: number;
  readonly drawY: number;
  readonly drawWidth: number;
  readonly drawHeight: number;
  /** Index of the band (row of tiles) it belongs to, from the top. */
  readonly band: number;
}

export interface TilePlan {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly Tile[];
  /** Number of bands; the tiles of band b are contiguous in `tiles`, left to right. */
  readonly bands: number;
}

/**
 * Cut a photo of `width` x `height` into tiles whose drawn window (core and margin) is at most
 * `maxSide` on a side. The cores are as equal as whole pixels allow.
 */
export function planTiles(width: number, height: number, maxSide: number, margin: number): TilePlan {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const m = Math.max(0, Math.floor(margin));
  const core = Math.max(16, Math.floor(maxSide) - 2 * m);
  const cols = Math.ceil(w / core);
  const rows = Math.ceil(h / core);
  const tiles: Tile[] = [];
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor((r * h) / rows);
    const y1 = Math.floor(((r + 1) * h) / rows);
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * w) / cols);
      const x1 = Math.floor(((c + 1) * w) / cols);
      const dx0 = Math.max(0, x0 - m);
      const dy0 = Math.max(0, y0 - m);
      const dx1 = Math.min(w, x1 + m);
      const dy1 = Math.min(h, y1 + m);
      tiles.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, drawX: dx0, drawY: dy0, drawWidth: dx1 - dx0, drawHeight: dy1 - dy0, band: r });
    }
  }
  return { width: w, height: h, tiles, bands: rows };
}

/** What drawing one window of a picture asks of each stage. */
export interface WindowView {
  /** Vertical field of view of a camera whose whole picture is just the window, radians. */
  readonly fovY: number;
  /**
   * Shift of the window's centre from the whole picture's centre in pixels, x right and y up (GL).
   * The lens stage adds it to `gl_FragCoord`, with the narrower field of view, as it adds its
   * sub-pixel jitter.
   */
  readonly shiftX: number;
  readonly shiftY: number;
  /** The GL viewport for the rasterized stages: the whole picture placed so that the window falls on the target. */
  readonly viewportX: number;
  readonly viewportY: number;
}

/**
 * The window (x, y, w, h; y from the top) of a whole picture W x H drawn with vertical field of
 * view `fovY`. A pixel of the whole picture at offsets (u, v) from its centre looks along
 * `forward + u t / (H/2) right + v t / (H/2) up` with t = tan(fovY / 2) (contracts: render.ts,
 * `CameraState.tetrad`): one pixel spans 2t / H at the centre whatever the picture's width. A
 * window drawn as a picture of its own keeps that if its own t is t h / H, and its pixels then
 * land on the whole picture's if its grid is shifted by the window centre's offset.
 */
export function windowView(wholeWidth: number, wholeHeight: number, fovY: number, x: number, y: number, w: number, h: number): WindowView {
  const W = Math.max(1, wholeWidth);
  const H = Math.max(1, wholeHeight);
  const t = Math.tan(Math.min(Math.max(fovY, 1e-6), Math.PI - 1e-6) / 2);
  const glY = H - (y + h);
  return {
    fovY: 2 * Math.atan((t * h) / H),
    shiftX: x + w / 2 - W / 2,
    shiftY: glY + h / 2 - H / 2,
    viewportX: -x,
    viewportY: -glY,
  };
}

/**
 * Copy the core of a captured tile (RGBA, top row first, `drawWidth` x `drawHeight`) into a band
 * buffer that holds whole rows of the photo (RGB, `photoWidth` wide, starting at photo row
 * `bandY`). The alpha is dropped: the picture is opaque.
 */
export function placeTile(tile: Tile, rgba: ArrayLike<number>, band: Uint8Array, photoWidth: number, bandY: number): void {
  const ox = tile.x - tile.drawX;
  const oy = tile.y - tile.drawY;
  for (let row = 0; row < tile.height; row++) {
    let src = ((oy + row) * tile.drawWidth + ox) * 4;
    let dst = ((tile.y - bandY + row) * photoWidth + tile.x) * 3;
    for (let col = 0; col < tile.width; col++) {
      band[dst] = rgba[src]!;
      band[dst + 1] = rgba[src + 1]!;
      band[dst + 2] = rgba[src + 2]!;
      src += 4;
      dst += 3;
    }
  }
}

// Before a pattern is cut or printed, no four of its shapes may meet at a single point.
//
// In a label image a pixel corner is such a point when all four pixels round it differ from
// their neighbours across each of the four edges: a checkerboard corner (A B over B A), four
// different inks, or two inks meeting diagonally against the outside. As paper it does not
// matter. As a solid it does: two parts of one colour would touch along a line with no
// thickness, and a printer's slicer, which joins points that coincide, would find an edge
// shared by four faces. Moving one pixel (a fifth of a millimetre at most) opens every such
// corner, and what is left can be raised into solids that are sound.

import { OUTSIDE, type LabelImage } from './types';

/** True when four boundary edges meet at the corner between pixels (x, y) and (x + 1, y + 1). */
function crosses(d: Uint8Array, w: number, h: number, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x + 1 >= w || y + 1 >= h) return false;
  const i = y * w + x;
  const a = d[i]!;
  const b = d[i + 1]!;
  const c = d[i + w]!;
  const e = d[i + w + 1]!;
  return a !== b && c !== e && a !== c && b !== e;
}

/** How many pixel corners of the image have four boundary edges meeting at them. */
export function crossings(img: LabelImage): number {
  let n = 0;
  for (let y = 0; y + 1 < img.height; y++) {
    for (let x = 0; x + 1 < img.width; x++) if (crosses(img.data, img.width, img.height, x, y)) n++;
  }
  return n;
}

/** Crossings among the four corners of pixel (px, py). */
function around(d: Uint8Array, w: number, h: number, px: number, py: number): number {
  return (crosses(d, w, h, px - 1, py - 1) ? 1 : 0) + (crosses(d, w, h, px, py - 1) ? 1 : 0)
    + (crosses(d, w, h, px - 1, py) ? 1 : 0) + (crosses(d, w, h, px, py) ? 1 : 0);
}

/**
 * A copy of the image with such corners opened, each by changing one of its four pixels to the
 * label of a pixel beside it (or, where that is the outside, taking it out of the piece; the
 * outside itself never gains a pixel of ink). Of the moves that would open a corner the one
 * that leaves fewest such corners round the changed pixel is made, so every move lowers their
 * number and the work must end. `changed` is the number of pixels altered and `left` the
 * corners that no single move would open, which is 0 for every picture tried.
 */
export function uncross(img: LabelImage): { image: LabelImage; changed: number; left: number } {
  const w = img.width;
  const h = img.height;
  const d = img.data.slice();
  let changed = 0;
  // Every move removes at least one crossing, so the passes are bounded by their first count.
  for (let moved = true; moved;) {
    moved = false;
    for (let y = 0; y + 1 < h; y++) {
      for (let x = 0; x + 1 < w; x++) {
        if (!crosses(d, w, h, x, y)) continue;
        let bestGain = 0;
        let bestAt = -1;
        let bestLabel = 0;
        // The four pixels of the corner, each tried with the label of its two neighbours there.
        const cells: [number, number, number, number][] = [
          [x, y, x + 1, y], [x, y, x, y + 1], [x + 1, y, x, y], [x + 1, y, x + 1, y + 1],
          [x, y + 1, x, y], [x, y + 1, x + 1, y + 1], [x + 1, y + 1, x + 1, y], [x + 1, y + 1, x, y + 1],
        ];
        for (const [px, py, qx, qy] of cells) {
          const at = py * w + px;
          const was = d[at]!;
          const to = d[qy * w + qx]!;
          if (was === OUTSIDE || to === was) continue;
          const before = around(d, w, h, px, py);
          d[at] = to;
          // Losing a pixel to the outside is the last resort: it counts for a little less.
          const gain = before - around(d, w, h, px, py) - (to === OUTSIDE ? 0.5 : 0);
          d[at] = was;
          if (gain > bestGain) { bestGain = gain; bestAt = at; bestLabel = to; }
        }
        if (bestAt >= 0) {
          d[bestAt] = bestLabel;
          changed++;
          moved = true;
        }
      }
    }
  }
  const image: LabelImage = { width: w, height: h, data: d };
  return { image, changed, left: crossings(image) };
}

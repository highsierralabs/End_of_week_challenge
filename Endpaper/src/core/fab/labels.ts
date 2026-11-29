// Label-image preparation before tracing: cut the sheet to the piece's outline, remove features
// too thin to cut or print, and absorb specks too small to handle.

import { OUTSIDE, type LabelImage } from '../types';

export interface MaskShape {
  /** 'rect' keeps the whole image; 'ellipse' is inscribed in it (a circle when it is square). */
  readonly kind: 'rect' | 'roundRect' | 'ellipse';
  /** Corner radius in px for 'roundRect'; clamped to half the shorter side. */
  readonly radius?: number;
  /** A circular hole (bookmark tassel, key ring): centre and radius in px. */
  readonly hole?: { readonly cx: number; readonly cy: number; readonly r: number };
}

/** 4-connected components of equal label. */
export interface Components {
  /** Component index of each pixel, or -1 for a skipped pixel. */
  readonly ids: Int32Array;
  readonly count: number;
  /** Label of each component. */
  readonly labels: Uint8Array;
  /** Pixel count of each component. */
  readonly areas: Int32Array;
  /** Pixel indices grouped by component: component c owns `order[starts[c] .. starts[c] + areas[c])`. */
  readonly order: Int32Array;
  readonly starts: Int32Array;
}

/**
 * Label the 4-connected components of `data` in raster order of their first pixel. With
 * `skipOutside`, OUTSIDE pixels belong to no component; otherwise OUTSIDE is a label like any other.
 */
export function connectedComponents(data: Uint8Array, width: number, height: number, skipOutside: boolean): Components {
  const n = width * height;
  const ids = new Int32Array(n).fill(-1);
  // Breadth-first fill with `order` as the queue, so each component's pixels end up contiguous.
  const order = new Int32Array(n);
  const labels: number[] = [];
  const starts: number[] = [];
  const areas: number[] = [];
  let tail = 0;
  for (let p0 = 0; p0 < n; p0++) {
    if (ids[p0] !== -1) continue;
    const label = data[p0]!;
    if (skipOutside && label === OUTSIDE) continue;
    const c = labels.length;
    const start = tail;
    let head = tail;
    order[tail++] = p0;
    ids[p0] = c;
    while (head < tail) {
      const p = order[head++]!;
      const x = p % width;
      if (x > 0 && ids[p - 1] === -1 && data[p - 1] === label) {
        ids[p - 1] = c;
        order[tail++] = p - 1;
      }
      if (x < width - 1 && ids[p + 1] === -1 && data[p + 1] === label) {
        ids[p + 1] = c;
        order[tail++] = p + 1;
      }
      if (p >= width && ids[p - width] === -1 && data[p - width] === label) {
        ids[p - width] = c;
        order[tail++] = p - width;
      }
      if (p + width < n && ids[p + width] === -1 && data[p + width] === label) {
        ids[p + width] = c;
        order[tail++] = p + width;
      }
    }
    labels.push(label);
    starts.push(start);
    areas.push(tail - start);
  }
  return {
    ids,
    count: labels.length,
    labels: Uint8Array.from(labels),
    areas: Int32Array.from(areas),
    order,
    starts: Int32Array.from(starts),
  };
}

/**
 * A copy of the image with every pixel whose centre lies outside the shape set to OUTSIDE.
 * Pixels that are already OUTSIDE stay so.
 */
export function applyMask(img: LabelImage, shape: MaskShape): LabelImage {
  const { width: w, height: h } = img;
  const data = img.data.slice();
  const r = shape.kind === 'roundRect' ? Math.max(0, Math.min(shape.radius ?? 0, w / 2, h / 2)) : 0;
  const hole = shape.hole;
  const holeR2 = hole ? hole.r * hole.r : 0;
  for (let y = 0; y < h; y++) {
    const py = y + 0.5;
    for (let x = 0; x < w; x++) {
      const px = x + 0.5;
      let inside = true;
      if (shape.kind === 'ellipse') {
        const nx = (px - w / 2) / (w / 2);
        const ny = (py - h / 2) / (h / 2);
        inside = nx * nx + ny * ny <= 1;
      } else if (r > 0) {
        // Distance to the nearest point of the rectangle inset by r: beyond r only in the corners.
        const cx = px < r ? r : px > w - r ? w - r : px;
        const cy = py < r ? r : py > h - r ? h - r : py;
        const dx = px - cx;
        const dy = py - cy;
        inside = dx * dx + dy * dy <= r * r;
      }
      if (inside && hole) {
        const dx = px - hole.cx;
        const dy = py - hole.cy;
        if (dx * dx + dy * dy < holeR2) inside = false;
      }
      if (!inside) data[y * w + x] = OUTSIDE;
    }
  }
  return { width: w, height: h, data };
}

/** Pixel count per label value: `counts[BARE]`, `counts[OUTSIDE]`, `counts[inkIndex]`. */
export function labelCounts(img: LabelImage): Uint32Array {
  const counts = new Uint32Array(256);
  const data = img.data;
  for (let i = 0; i < data.length; i++) counts[data[i]!]!++;
  return counts;
}

/**
 * Majority filter: each pixel takes the commonest label within a disc of `radius` px around it.
 * A straight band disappears when it fills less than half the disc, which is a little under
 * the radius in width (2 px at radius 3, 4 px at radius 5); corners are rounded by about as much.
 * OUTSIDE pixels never change and never vote, so the outline of the piece is kept. A tie goes to
 * the pixel's own label if it is among the leaders, else to the lowest label value.
 */
export function modeFilter(img: LabelImage, radius: number): LabelImage {
  const { width: w, height: h } = img;
  const src = img.data;
  const data = src.slice();
  const r = Math.floor(radius);
  if (!(r >= 1)) return { width: w, height: h, data };

  // Half-width of the disc on each of its rows.
  const half = new Int32Array(2 * r + 1);
  for (let dy = -r; dy <= r; dy++) half[dy + r] = Math.floor(Math.sqrt(radius * radius - dy * dy));

  const present: number[] = [];
  const counts = labelCounts(img);
  for (let l = 0; l < 256; l++) if (l !== OUTSIDE && counts[l]! > 0) present.push(l);

  const hist = new Int32Array(256);
  for (let y = 0; y < h; y++) {
    hist.fill(0);
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h - 1, y + r);
    for (let yy = y0; yy <= y1; yy++) {
      const hw = half[yy - y + r]!;
      const row = yy * w;
      for (let xx = 0; xx <= Math.min(w - 1, hw); xx++) hist[src[row + xx]!]!++;
    }
    for (let x = 0; x < w; x++) {
      const own = src[y * w + x]!;
      if (own !== OUTSIDE) {
        let best = own;
        let bestCount = hist[own]!;
        for (let k = 0; k < present.length; k++) {
          const l = present[k]!;
          if (hist[l]! > bestCount) {
            best = l;
            bestCount = hist[l]!;
          }
        }
        data[y * w + x] = best;
      }
      // Slide the window one pixel right: one pixel leaves and one enters on each disc row.
      for (let yy = y0; yy <= y1; yy++) {
        const hw = half[yy - y + r]!;
        const row = yy * w;
        const out = x - hw;
        const inn = x + 1 + hw;
        if (out >= 0) hist[src[row + out]!]!--;
        if (inn < w) hist[src[row + inn]!]!++;
      }
    }
  }
  return { width: w, height: h, data };
}

/** The k-th 4-neighbour of pixel p (left, right, up, down), or -1 beyond the image. */
function neighbour(p: number, k: number, w: number, n: number): number {
  if (k === 0) return p % w > 0 ? p - 1 : -1;
  if (k === 1) return p % w < w - 1 ? p + 1 : -1;
  if (k === 2) return p - w;
  return p + w < n ? p + w : -1;
}

/**
 * Absorb every 4-connected component smaller than `minArea` px into the neighbouring label it
 * shares the longest border with (pixel edges; ties go to the lowest label value). OUTSIDE is
 * never a target and never changes. Smallest specks go first and the pass repeats until none is
 * left that can be absorbed; a speck with no neighbour except OUTSIDE or the frame stays.
 */
export function mergeSpecks(img: LabelImage, minArea: number): LabelImage {
  const { width: w, height: h } = img;
  const data = img.data.slice();
  const n = w * h;
  const border = new Int32Array(256);
  const touched: number[] = [];
  // Every pass that absorbs anything lowers the component count, so the loop ends.
  for (;;) {
    const cc = connectedComponents(data, w, h, true);
    const specks: number[] = [];
    for (let c = 0; c < cc.count; c++) if (cc.areas[c]! < minArea) specks.push(c);
    if (specks.length === 0) break;
    specks.sort((a, b) => cc.areas[a]! - cc.areas[b]! || a - b);
    // A component that something was absorbed into this pass has grown; judge it afresh next pass.
    const grown = new Uint8Array(cc.count);
    let absorbed = 0;
    for (const c of specks) {
      if (grown[c]) continue;
      const own = cc.labels[c]!;
      const start = cc.starts[c]!;
      const end = start + cc.areas[c]!;
      touched.length = 0;
      for (let i = start; i < end; i++) {
        const p = cc.order[i]!;
        for (let k = 0; k < 4; k++) {
          const q = neighbour(p, k, w, n);
          if (q < 0) continue;
          const l = data[q]!;
          if (l === own || l === OUTSIDE) continue;
          if (border[l]!++ === 0) touched.push(l);
        }
      }
      let best = -1;
      let bestLen = 0;
      for (const l of touched) {
        const len = border[l]!;
        if (len > bestLen || (len === bestLen && l < best)) {
          best = l;
          bestLen = len;
        }
        border[l] = 0;
      }
      if (best < 0) continue;
      for (let i = start; i < end; i++) data[cc.order[i]!] = best;
      for (let i = start; i < end; i++) {
        const p = cc.order[i]!;
        for (let k = 0; k < 4; k++) {
          const q = neighbour(p, k, w, n);
          if (q < 0) continue;
          const id = cc.ids[q]!;
          if (id >= 0 && id !== c && data[q] === best) grown[id] = 1;
        }
      }
      absorbed++;
    }
    if (absorbed === 0) break;
  }
  return { width: w, height: h, data };
}

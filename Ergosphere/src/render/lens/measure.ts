// Measuring the shadow in a rendered picture (plan T04): the dark patch a hole leaves on a lit
// background, as a width, a height, an area and a centre in pixels. The tests of this plan and
// the smoke test (plan T17) turn those into gravitational radii and compare with sqrt(27) M.
//
// The one thing to know before changing anything: the measurement is only as good as the
// background is bright. Against the star map most of the sky is as dark as the shadow, so the
// picture to measure is one drawn with the debug view 'branch' or 'grid' (debug.ts), where
// everything that is not the hole has colour. The function knows nothing of that: it finds the
// connected dark region that holds the seed point and reports its size.

export interface ShadowMeasure {
  /** False when no dark pixel was found at or near the seed. */
  readonly found: boolean;
  /** Extent of the dark region in pixels, along the picture's rows and columns. */
  readonly width: number;
  readonly height: number;
  /** The first and last column and row the region reaches, as pixel edges: `maxX - minX` is `width`. */
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  /** Pixels in the region. */
  readonly area: number;
  /** Diameter of the circle with that area: good to a fraction of a pixel for a round shadow. */
  readonly diameter: number;
  /** Centre of area, in pixels from the picture's first column and first row (pixel centres are at half integers). */
  readonly centerX: number;
  readonly centerY: number;
  /** True when the region touches the edge of the picture, so its size is a lower bound. */
  readonly clipped: boolean;
}

export interface ShadowOptions {
  /** A pixel is dark when its brightest channel is at or below this. Default 8 for 8-bit data, 0.02 for floats. */
  readonly threshold?: number;
  /** Where to look for the shadow, in pixels. Default: the middle of the picture. */
  readonly seedX?: number;
  readonly seedY?: number;
  /** How far from the seed, in pixels, a first dark pixel is searched for. Default: a sixteenth of the shorter side. */
  readonly search?: number;
}

const NOT_FOUND: ShadowMeasure = { found: false, width: 0, height: 0, minX: 0, maxX: 0, minY: 0, maxY: 0, area: 0, diameter: 0, centerX: 0, centerY: 0, clipped: false };

/**
 * The dark region at the seed of an RGBA picture (`4 * width * height` numbers, rows in either
 * order). A pixel belongs to it when it is dark and joined to the seed's dark pixel through
 * dark pixels that share an edge. Values that are not numbers count as bright.
 */
export function measureShadow(pixels: ArrayLike<number>, width: number, height: number, options: ShadowOptions = {}): ShadowMeasure {
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (!(w > 0) || !(h > 0) || pixels.length < 4 * w * h) return NOT_FOUND;
  const isFloat = pixels instanceof Float32Array || pixels instanceof Float64Array;
  const threshold = options.threshold ?? (isFloat ? 0.02 : 8);
  const dark = (i: number): boolean => {
    const r = pixels[4 * i]!;
    const g = pixels[4 * i + 1]!;
    const b = pixels[4 * i + 2]!;
    return r <= threshold && g <= threshold && b <= threshold;
  };

  const sx = Math.min(w - 1, Math.max(0, Math.floor(options.seedX ?? w / 2)));
  const sy = Math.min(h - 1, Math.max(0, Math.floor(options.seedY ?? h / 2)));
  const reach = Math.max(0, Math.floor(options.search ?? Math.min(w, h) / 16));
  let seed = -1;
  // Rings of growing size round the seed, so the nearest dark pixel is the one taken.
  for (let ring = 0; ring <= reach && seed < 0; ring++) {
    for (let dy = -ring; dy <= ring && seed < 0; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const x = sx + dx;
        const y = sy + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        if (dark(y * w + x)) {
          seed = y * w + x;
          break;
        }
      }
    }
  }
  if (seed < 0) return NOT_FOUND;

  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  stack[top++] = seed;
  seen[seed] = 1;
  let area = 0;
  let sumX = 0;
  let sumY = 0;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  while (top > 0) {
    const i = stack[--top]!;
    const x = i % w;
    const y = (i - x) / w;
    area++;
    sumX += x + 0.5;
    sumY += y + 0.5;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (x > 0 && !seen[i - 1] && dark(i - 1)) {
      seen[i - 1] = 1;
      stack[top++] = i - 1;
    }
    if (x < w - 1 && !seen[i + 1] && dark(i + 1)) {
      seen[i + 1] = 1;
      stack[top++] = i + 1;
    }
    if (y > 0 && !seen[i - w] && dark(i - w)) {
      seen[i - w] = 1;
      stack[top++] = i - w;
    }
    if (y < h - 1 && !seen[i + w] && dark(i + w)) {
      seen[i + w] = 1;
      stack[top++] = i + w;
    }
  }
  return {
    found: true,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
    minX,
    maxX: maxX + 1,
    minY,
    maxY: maxY + 1,
    area,
    diameter: 2 * Math.sqrt(area / Math.PI),
    centerX: sumX / area,
    centerY: sumY / area,
    clipped: minX === 0 || minY === 0 || maxX === w - 1 || maxY === h - 1,
  };
}

/**
 * Pixels per gravitational radius at the hole, for a camera `distanceM` gravitational radii
 * away looking straight at it with vertical field of view `fovY`, in a picture `height` pixels
 * tall: a length L at the hole spans L / distance radians, and a pixel spans
 * 2 tan(fovY / 2) / height at the centre of the picture.
 */
export function pixelsPerM(distanceM: number, fovY: number, height: number): number {
  const pixel = (2 * Math.tan(fovY / 2)) / Math.max(1, height);
  return distanceM > 0 && pixel > 0 ? 1 / (distanceM * pixel) : 0;
}

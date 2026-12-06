// Radiograph values, colors and drawing. Array layout as src/contracts/detector.ts states:
// bins*bins long, index iy*bins + ix, ix = 0 left (u = -uMax), iy = 0 bottom (v = -uMax).
import { COLORS, MATERIALS, SIGNAL_SIGMA, type DetectorImage, type ImageMode, type Peak, type SiteDef } from '../contracts';
import { int, meters } from './format';

export type Rgb = [number, number, number];

/** the sigma at which the difference colors saturate */
export const SIGMA_FULL = 6;
/** bins at or beyond this carry the sign mark (ring or slash) as well as the color */
export const MARK_SIGMA = 3;

const NEUTRAL: Rgb = [31, 27, 40];
const VOID_STOPS: Rgb[] = [NEUTRAL, [24, 98, 122], [89, 224, 255], [214, 250, 255]];
const DENSE_STOPS: Rgb[] = [NEUTRAL, [112, 34, 98], [255, 95, 210], [255, 214, 244]];
const DUSK_STOPS: Rgb[] = [
  [18, 15, 26], [40, 35, 80], [88, 46, 94], [168, 76, 84], [224, 129, 74], [240, 190, 118], [255, 243, 218],
];
export const NO_DATA: Rgb = [13, 11, 18];

function mix(stops: Rgb[], t: number): Rgb {
  const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(x));
  const f = x - i;
  const a = stops[i]!;
  const b = stops[i + 1]!;
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

/** Cyan for more muons than expected, magenta for fewer; dim near zero so noise stays quiet. */
export function sigmaColor(z: number): Rgb {
  const t = Math.min(1, Math.abs(z) / SIGMA_FULL);
  // two thirds of the ramp reaches the full hue; the last third lifts toward white
  const ramp = Math.pow(t, 1.15) * 0.86;
  return mix(z >= 0 ? VOID_STOPS : DENSE_STOPS, ramp);
}

export const duskColor = (t: number): Rgb => mix(DUSK_STOPS, t);

export const rgb = (c: Rgb): string => `rgb(${c[0]},${c[1]},${c[2]})`;

/** The colors of a mode's legend bar, left to right. */
export const gradientStops = (mode: ImageMode): Rgb[] =>
  Array.from({ length: 13 }, (_, i) => i / 12).map((t) => {
    if (mode === 'sigma') return sigmaColor((t * 2 - 1) * SIGMA_FULL);
    // for thickness, little rock is bright: more muons get through
    return duskColor(mode === 'thickness' ? 1 - t : t);
  });

export const gradientCss = (mode: ImageMode): string => `linear-gradient(90deg, ${gradientStops(mode).map(rgb).join(', ')})`;

/** The rock a thickness is quoted in: the first solid body of the site's known structure. */
export function hostRock(site: SiteDef): { name: string; density: number } {
  const body = site.known.find((b) => b.material !== 'air');
  const material = MATERIALS[body?.material ?? 'rock'];
  return { name: material.label, density: material.density };
}

/** Meters of the host rock with this opacity (g/cm^2). */
export const rockMeters = (opacity: number, density: number): number => opacity / (density * 100);

/** The value each bin shows in a mode; NaN where there is nothing to show. */
export function binValues(image: DetectorImage, mode: ImageMode, density: number): Float32Array {
  const n = image.bins * image.bins;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const below = Number.isNaN(image.opacity[i]!);
    let value = NaN;
    if (!below && image.days > 0) {
      if (mode === 'sigma') value = image.sigma[i]!;
      else if (mode === 'counts') value = image.counts[i]!;
      else if (mode === 'expected') value = image.expected[i]!;
      else value = rockMeters(image.impliedOpacity[i]!, density);
    }
    out[i] = value;
  }
  return out;
}

export interface Scale { min: number; max: number }

/** Counted and expected share one scale so they can be compared; thickness follows the known
 *  structure so the colors hold still while counts come in. */
export function scaleFor(image: DetectorImage, mode: ImageMode, density: number): Scale {
  if (mode === 'sigma') return { min: -SIGMA_FULL, max: SIGMA_FULL };
  if (mode === 'thickness') {
    const known: number[] = [];
    for (const x of image.opacity) if (Number.isFinite(x)) known.push(rockMeters(x, density));
    known.sort((a, b) => a - b);
    const high = known[Math.floor(known.length * 0.98)] ?? 1;
    return { min: 0, max: Math.max(1, high * 1.1) };
  }
  let max = 1;
  for (let i = 0; i < image.counts.length; i++) {
    max = Math.max(max, image.counts[i]!, image.expected[i]!);
  }
  return { min: 0, max };
}

/** The three words under a legend bar: its low end, its meaning and its high end. */
export function legendLabels(image: DetectorImage | null, mode: ImageMode, density: number, rock: string): [string, string, string] {
  const scale = image ? scaleFor(image, mode, density) : { min: 0, max: 0 };
  return mode === 'sigma'
    ? [`−${SIGMA_FULL}σ denser`, 'as expected', `emptier +${SIGMA_FULL}σ`]
    : mode === 'thickness'
      ? ['0 m', `meters of ${rock}`, image ? meters(scale.max) : '']
      : ['0', 'muons per square', image && image.days > 0 ? int(scale.max) : ''];
}

export function colorOf(value: number, mode: ImageMode, scale: Scale): Rgb {
  if (!Number.isFinite(value)) return NO_DATA;
  if (mode === 'sigma') return sigmaColor(value);
  const t = (value - scale.min) / (scale.max - scale.min);
  if (mode === 'thickness') return duskColor(1 - t);
  return duskColor(Math.pow(Math.max(0, t), 0.8));
}

export interface Cell { ix: number; iy: number }

/** The bin under a point of a square picture drawn `size` wide (y down from the top). */
export function cellAt(x: number, y: number, size: number, bins: number): Cell {
  const clampBin = (n: number): number => Math.max(0, Math.min(bins - 1, n));
  return { ix: clampBin(Math.floor((x / size) * bins)), iy: clampBin(bins - 1 - Math.floor((y / size) * bins)) };
}

/** The radiograph coordinates of a bin's middle. */
export function cellUv(cell: Cell, bins: number, uMax: number): { u: number; v: number } {
  const step = (2 * uMax) / bins;
  return { u: -uMax + (cell.ix + 0.5) * step, v: -uMax + (cell.iy + 0.5) * step };
}

export const offAxisDeg = (u: number, v: number): number => (Math.atan(Math.hypot(u, v)) * 180) / Math.PI;

export interface Totals {
  counted: number;
  expected: number;
  /** counted against expected over the whole picture, percent */
  percent: number;
  /** one standard deviation of chance in that figure, percent: 100 / sqrt(expected) */
  uncertainty: number;
}

/** All directions together, above the horizon: a uniform offset (the weather) shows here when no
 *  single square could show it. */
export function totals(image: DetectorImage): Totals | null {
  if (image.days <= 0) return null;
  let counted = 0;
  let expected = 0;
  for (let i = 0; i < image.counts.length; i++) {
    if (Number.isNaN(image.opacity[i]!)) continue;
    counted += image.counts[i]!;
    expected += image.expected[i]!;
  }
  if (!(expected > 0)) return null;
  return { counted, expected, percent: (counted / expected - 1) * 100, uncertainty: 100 / Math.sqrt(expected) };
}

/** A rectangle on a picture, in the canvas's own pixels. */
export interface Box { x: number; y: number; w: number; h: number }

export interface PeakLabel extends Box { text: string; sign: 1 | -1 }

const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * Where the labels of the strongest patches go ("+30.7σ"): above the patch, or below it near the top
 * edge, clear of the N, S, E, W letters in the middle of each edge, of each other, and of the `avoid`
 * boxes (a marker's cross). One function, so the page, the saved picture and the outlines drawn over
 * the picture (which leave the labels alone) all agree on where they are. `measure` gives a text's width.
 */
export function peakLabels(
  measure: (text: string) => number,
  size: number,
  uMax: number,
  peaks: readonly Peak[],
  ratio: number,
  avoid: readonly Box[] = [],
): PeakLabel[] {
  const out: PeakLabel[] = [];
  const h = 18 * ratio;
  const letters: Array<Box & { side: string }> = [
    { x: size / 2 - 16 * ratio, y: 0, w: 32 * ratio, h: 24 * ratio, side: 'top' },
    { x: size / 2 - 16 * ratio, y: size - 24 * ratio, w: 32 * ratio, h: 24 * ratio, side: 'bottom' },
    { x: 0, y: size / 2 - 12 * ratio, w: 32 * ratio, h: 24 * ratio, side: 'left' },
    { x: size - 32 * ratio, y: size / 2 - 12 * ratio, w: 32 * ratio, h: 24 * ratio, side: 'right' },
  ];
  for (const peak of peaks) {
    const x = ((peak.u + uMax) / (2 * uMax)) * size;
    const y = ((uMax - peak.v) / (2 * uMax)) * size;
    const text = `${peak.sign > 0 ? '+' : '−'}${peak.sigma.toFixed(peak.sigma >= 100 ? 0 : 1)}σ`;
    const w = measure(text) + 10 * ratio;
    let left = Math.min(size - w - 2 * ratio, Math.max(2 * ratio, x - w / 2));
    let top = y > 34 * ratio ? y - 28 * ratio : y + 12 * ratio;
    for (const box of letters) {
      if (!overlaps({ x: left, y: top, w, h }, box)) continue;
      if (box.side === 'left') left = box.x + box.w + 2 * ratio;
      else if (box.side === 'right') left = box.x - w - 2 * ratio;
      else if (box.side === 'top') top = box.y + box.h + 2 * ratio;
      else top = box.y - h - 2 * ratio;
    }
    // off whatever is in the way: the other side of it, above or below (a few passes, for a crowd)
    for (let pass = 0; pass < 6; pass++) {
      let moved = false;
      for (const other of [...avoid, ...out]) {
        if (!overlaps({ x: left, y: top, w, h }, other)) continue;
        const above = other.y - h - 2 * ratio;
        const below = other.y + other.h + 2 * ratio;
        const up = top + h / 2 < other.y + other.h / 2;
        // the side that is inside the picture, if the nearer one is not
        const choice = up ? (above >= 2 * ratio ? above : below) : (below <= size - h - 2 * ratio ? below : above);
        top = Math.min(size - h - 2 * ratio, Math.max(2 * ratio, choice));
        moved = true;
      }
      if (!moved) break;
    }
    out.push({ x: left, y: top, w, h, text, sign: peak.sign });
  }
  return out;
}

export interface DrawOptions {
  mode: ImageMode;
  density: number;
  /** guide rings, sign marks, outlines and peak labels (off for thumbnails) */
  detail: boolean;
  cursor?: Cell | null;
  peaks?: Peak[];
  /** device pixels per CSS pixel, for line widths and text */
  ratio: number;
  /** boxes the patch labels keep clear of (the marker's cross, after a dig) */
  avoid?: Box[];
}

/** Draw a radiograph into a square canvas context `size` device pixels wide, one crisp block per
 *  bin. */
export function drawRadiograph(
  ctx: CanvasRenderingContext2D,
  size: number,
  image: DetectorImage,
  options: DrawOptions,
): void {
  const { mode, density, detail, cursor, peaks, ratio } = options;
  const bins = image.bins;
  const values = binValues(image, mode, density);
  const scale = scaleFor(image, mode, density);
  const edge = (i: number): number => Math.round((i * size) / bins);

  ctx.clearRect(0, 0, size, size);
  for (let iy = 0; iy < bins; iy++) {
    const y0 = edge(bins - 1 - iy);
    const y1 = edge(bins - iy);
    for (let ix = 0; ix < bins; ix++) {
      const x0 = edge(ix);
      ctx.fillStyle = rgb(colorOf(values[iy * bins + ix]!, mode, scale));
      ctx.fillRect(x0, y0, edge(ix + 1) - x0, y1 - y0);
    }
  }
  if (!detail) return;

  const cell = size / bins;
  const centre = (ix: number, iy: number): [number, number] => [(ix + 0.5) * cell, (bins - iy - 0.5) * cell];
  const flagged = (ix: number, iy: number, sign: number): boolean => {
    if (ix < 0 || iy < 0 || ix >= bins || iy >= bins) return false;
    const z = values[iy * bins + ix]!;
    return Number.isFinite(z) && z * sign >= SIGNAL_SIGMA;
  };

  // a telescope that looks sideways has a band of squares below the horizon: say what it is
  let dark = 0;
  while (dark < bins) {
    let all = true;
    for (let ix = 0; ix < bins && all; ix++) all = Number.isNaN(image.opacity[dark * bins + ix]!);
    if (!all) break;
    dark++;
  }
  if (dark / bins > 0.12) {
    ctx.save();
    ctx.font = `${12 * ratio}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(243,230,204,0.5)';
    ctx.fillText('below the horizon: no muons', size / 2, size - (dark * cell) / 2);
    ctx.restore();
  }

  // guide rings: 20 and 40 degrees off the telescope's axis
  ctx.save();
  ctx.strokeStyle = 'rgba(243,230,204,0.17)';
  ctx.lineWidth = ratio;
  ctx.setLineDash([2 * ratio, 4 * ratio]);
  ctx.fillStyle = 'rgba(243,230,204,0.5)';
  ctx.font = `${12 * ratio}px system-ui, sans-serif`;
  for (const deg of [20, 40]) {
    const radius = (Math.tan((deg * Math.PI) / 180) / (2 * image.uMax)) * size;
    if (radius * 1.1 > size / 2) continue;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText(`${deg}°`, size / 2 + radius * 0.72, size / 2 + radius * 0.72 + 10 * ratio);
  }
  ctx.beginPath();
  ctx.moveTo(size / 2 - 5 * ratio, size / 2);
  ctx.lineTo(size / 2 + 5 * ratio, size / 2);
  ctx.moveTo(size / 2, size / 2 - 5 * ratio);
  ctx.lineTo(size / 2, size / 2 + 5 * ratio);
  ctx.setLineDash([]);
  ctx.stroke();
  ctx.restore();

  if (mode === 'sigma') {
    // the sign as a shape: a ring where something is missing, a slash where something is extra
    ctx.save();
    ctx.strokeStyle = 'rgba(14,10,18,0.78)';
    ctx.lineWidth = Math.max(ratio, cell * 0.11);
    for (let iy = 0; iy < bins; iy++) {
      for (let ix = 0; ix < bins; ix++) {
        const z = values[iy * bins + ix]!;
        if (!Number.isFinite(z) || Math.abs(z) < MARK_SIGMA) continue;
        const [x, y] = centre(ix, iy);
        ctx.beginPath();
        if (z > 0) ctx.arc(x, y, cell * 0.22, 0, Math.PI * 2);
        else {
          ctx.moveTo(x - cell * 0.32, y + cell * 0.32);
          ctx.lineTo(x + cell * 0.32, y - cell * 0.32);
        }
        ctx.stroke();
      }
    }
    // an ivory outline around everything past the signal threshold
    ctx.strokeStyle = 'rgba(255,248,232,0.92)';
    ctx.lineWidth = 1.25 * ratio;
    ctx.beginPath();
    for (const sign of [1, -1]) {
      for (let iy = 0; iy < bins; iy++) {
        for (let ix = 0; ix < bins; ix++) {
          if (!flagged(ix, iy, sign)) continue;
          const x0 = edge(ix);
          const x1 = edge(ix + 1);
          const y0 = edge(bins - 1 - iy);
          const y1 = edge(bins - iy);
          if (!flagged(ix - 1, iy, sign)) { ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); }
          if (!flagged(ix + 1, iy, sign)) { ctx.moveTo(x1, y0); ctx.lineTo(x1, y1); }
          if (!flagged(ix, iy + 1, sign)) { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); }
          if (!flagged(ix, iy - 1, sign)) { ctx.moveTo(x0, y1); ctx.lineTo(x1, y1); }
        }
      }
    }
    ctx.stroke();
    ctx.restore();

    // the strongest patches, labelled with their significance
    ctx.save();
    ctx.font = `600 ${12 * ratio}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';
    for (const label of peakLabels((t) => ctx.measureText(t).width, size, image.uMax, peaks ?? [], ratio, options.avoid ?? [])) {
      ctx.fillStyle = 'rgba(14,10,18,0.86)';
      ctx.fillRect(label.x, label.y, label.w, label.h);
      ctx.fillStyle = label.sign > 0 ? COLORS.void : COLORS.dense;
      ctx.fillRect(label.x, label.y, 2 * ratio, label.h);
      ctx.fillStyle = '#fff6e4';
      ctx.fillText(label.text, label.x + 6 * ratio, label.y + label.h / 2 + ratio);
    }
    ctx.restore();
  }

  if (cursor) {
    const x0 = edge(cursor.ix);
    const x1 = edge(cursor.ix + 1);
    const y0 = edge(bins - 1 - cursor.iy);
    const y1 = edge(bins - cursor.iy);
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;
    ctx.save();
    ctx.strokeStyle = 'rgba(243,230,204,0.55)';
    ctx.lineWidth = ratio;
    ctx.beginPath();
    ctx.moveTo(0, my); ctx.lineTo(x0, my);
    ctx.moveTo(x1, my); ctx.lineTo(size, my);
    ctx.moveTo(mx, 0); ctx.lineTo(mx, y0);
    ctx.moveTo(mx, y1); ctx.lineTo(mx, size);
    ctx.stroke();
    ctx.strokeStyle = '#100c16';
    ctx.lineWidth = 3.5 * ratio;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeStyle = '#fff6e4';
    ctx.lineWidth = 1.5 * ratio;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.restore();
  }
}

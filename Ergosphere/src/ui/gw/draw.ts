// Canvas 2D drawing of the wave panel's two plots (plan T27, architecture.md section 2): the
// strain trace above and the spectrogram below, on one shared time axis, in the style of the
// published detection figures.
//
// The one thing to know before changing anything: these functions only place what the pure
// modules decided (axis.ts for ticks, trace.ts and spectrogram.ts for the numbers, bands.ts for
// the detectors). They allocate nothing per frame except the spectrogram's image, which is
// made again only when the plot's size or the number of columns changes. Colours come from the
// theme's tokens, read once per size change by `readPlotColours`.
import { type GwHistory } from '../../contracts/gw';
import { SIM_TIME_S } from '../../contracts/units';
import { formatHertz, logTicks, strainAxis, timeAxis } from './axis';
import { DETECTOR_BANDS } from './bands';
import { COLORMAP_SIZE, colormapTable } from './colormap';
import { type Spectrogram, WINDOW_SAMPLES } from './spectrogram';
import { type TraceBuffers } from './trace';

export interface PlotColours {
  readonly text: string;
  readonly dim: string;
  readonly faint: string;
  readonly rule: string;
  readonly plus: string;
  readonly cross: string;
  readonly marker: string;
  readonly well: string;
  readonly font: string;
}

/** The theme's colours for the plots, from the custom properties on `el`. */
export function readPlotColours(el: Element): PlotColours {
  const s = getComputedStyle(el);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    text: v('--c-text', 'white'),
    dim: v('--c-text-dim', 'silver'),
    faint: v('--c-text-faint', 'gray'),
    rule: v('--c-rule', 'gray'),
    // h+ in the accent's amber and hx in the sky blue of the overlay palette: Okabe and Ito's
    // orange and sky blue, told apart with any colour vision; the legend also names them.
    plus: v('--c-accent', 'orange'),
    cross: v('--ov-ergosphere', 'skyblue'),
    marker: v('--c-focus', 'lightblue'),
    well: v('--c-well', 'black'),
    font: v('--font-mono', 'monospace'),
  };
}

/** Margins of both plots, CSS pixels: room for the strain labels on the left and the time labels below. */
export const PLOT_LEFT = 46;
export const PLOT_RIGHT = 10;
export const PLOT_TOP = 6;
export const PLOT_BOTTOM = 18;

/** The window of time both plots show, in seconds before the newest sample, and how a time maps to x. */
export interface TimeFrame {
  /** Seconds of the oldest and newest samples relative to the newest (negative, zero). */
  readonly start: number;
  readonly end: number;
  readonly secondsPerSample: number;
  /** Source time of the newest sample, sim units. */
  readonly tNewest: number;
}

export function timeFrame(history: GwHistory, count: number): TimeFrame {
  const secondsPerSample = history.dt * SIM_TIME_S;
  const total = Math.min(history.count, Math.floor(history.q2.length / 6));
  return { start: -Math.max(1, count - 1) * secondsPerSample, end: 0, secondsPerSample, tNewest: history.t0 + (total - 1) * history.dt };
}

const xOf = (frame: TimeFrame, t: number, left: number, width: number) => left + ((t - frame.start) / (frame.end - frame.start)) * width;

/** Prepare a canvas for drawing at `w` x `h` CSS pixels and the screen's pixel ratio. */
export function fitCanvas(canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
  const pw = Math.max(1, Math.round(w * dpr));
  const ph = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

function drawTimeTicks(ctx: CanvasRenderingContext2D, frame: TimeFrame, w: number, h: number, c: PlotColours, labels: boolean): void {
  const axis = timeAxis(frame.end - frame.start);
  const left = PLOT_LEFT;
  const width = w - PLOT_LEFT - PLOT_RIGHT;
  const bottom = h - PLOT_BOTTOM;
  ctx.strokeStyle = c.rule;
  ctx.lineWidth = 1;
  ctx.fillStyle = c.faint;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i < axis.ticks.length; i++) {
    const x = Math.round(xOf(frame, axis.ticks[i]!, left, width)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, PLOT_TOP);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    if (labels) ctx.fillText(axis.labels[i]!, Math.min(Math.max(x, left + 8), w - PLOT_RIGHT - 8), bottom + 4);
  }
  if (labels) {
    ctx.textAlign = 'left';
    ctx.fillText(axis.unit, 4, bottom + 4);
  }
}

/** A vertical dashed line across the plot at time `t` (seconds before the newest), with a label. */
function drawMarker(ctx: CanvasRenderingContext2D, frame: TimeFrame, t: number, w: number, h: number, colour: string, label: string | null): void {
  if (!(t >= frame.start && t <= frame.end)) return;
  const x = Math.round(xOf(frame, t, PLOT_LEFT, w - PLOT_LEFT - PLOT_RIGHT)) + 0.5;
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(x, PLOT_TOP);
  ctx.lineTo(x, h - PLOT_BOTTOM);
  ctx.stroke();
  ctx.restore();
  if (label) {
    ctx.fillStyle = colour;
    ctx.textBaseline = 'top';
    ctx.textAlign = x > w - 60 ? 'right' : 'left';
    ctx.fillText(label, x + (x > w - 60 ? -4 : 4), PLOT_TOP + 2);
  }
}

export interface TraceDraw {
  readonly trace: TraceBuffers;
  readonly frame: TimeFrame;
  /** The largest |h| the axis must hold (the peak of the history shown). */
  readonly peak: number;
  /** Time of the merger's peak, seconds before the newest sample, or null. */
  readonly mergerAt: number | null;
}

/** The strain trace: hx under h+, a zero line, the strain axis on the left, the time axis below. */
export function drawTrace(ctx: CanvasRenderingContext2D, w: number, h: number, d: TraceDraw, c: PlotColours): void {
  const fontPx = 10;
  ctx.font = `${fontPx}px ${c.font}`;
  const left = PLOT_LEFT;
  const width = Math.max(1, w - PLOT_LEFT - PLOT_RIGHT);
  const top = PLOT_TOP;
  const height = Math.max(1, h - PLOT_TOP - PLOT_BOTTOM);
  const axis = strainAxis(d.peak);
  const yOf = (v: number) => top + height * 0.5 * (1 - v / axis.limit);

  ctx.fillStyle = c.well;
  ctx.fillRect(left, top, width, height);
  drawTimeTicks(ctx, d.frame, w, h, c, true);
  // Strain ticks and their labels, in units of the power of ten named at the top.
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < axis.ticks.length; i++) {
    const y = Math.round(yOf(axis.ticks[i]!)) + 0.5;
    ctx.strokeStyle = axis.ticks[i] === 0 ? c.faint : c.rule;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + width, y);
    ctx.stroke();
    if (y > top + 14 || axis.ticks[i] === 0) {
      ctx.fillStyle = c.faint;
      ctx.fillText(axis.labels[i]!, left - 4, y);
    }
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = c.dim;
  ctx.fillText(`× ${axis.unitLabel}`, 4, top);

  const n = d.trace.count;
  if (n >= 2) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, width, height);
    ctx.clip();
    series(ctx, d.trace.cross, n, left, width, yOf, c.cross, 1);
    series(ctx, d.trace.plus, n, left, width, yOf, c.plus, 1.4);
    ctx.restore();
  }
  if (d.mergerAt !== null) drawMarker(ctx, d.frame, d.mergerAt, w, h, c.marker, 'merger');
  // "Now": the right edge, where new signal arrives; at the foot, clear of the merger's label.
  ctx.fillStyle = c.dim;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillText('now', left + width - 2, top + height - 2);
}

/** One series: a polyline when there are fewer samples than pixels, else the min-max band of each pixel column. */
function series(ctx: CanvasRenderingContext2D, v: Float64Array, n: number, left: number, width: number, yOf: (v: number) => number, colour: string, lineWidth: number): void {
  ctx.strokeStyle = colour;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (n <= width * 1.5) {
    for (let i = 0; i < n; i++) {
      const x = left + (i / (n - 1)) * width;
      const y = yOf(v[i]!);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  } else {
    const cols = Math.max(1, Math.floor(width));
    for (let px = 0; px < cols; px++) {
      const a = Math.floor((px / cols) * (n - 1));
      const b = Math.max(a + 1, Math.floor(((px + 1) / cols) * (n - 1)));
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = a; i <= b && i < n; i++) { const x = v[i]!; if (x < lo) lo = x; if (x > hi) hi = x; }
      const x = left + px + 0.5;
      if (px === 0) ctx.moveTo(x, yOf(hi));
      else ctx.lineTo(x, yOf(hi));
      ctx.lineTo(x, yOf(lo));
    }
  }
  ctx.stroke();
}

/** The dynamic range of the spectrogram's brightness, decibels below its loudest bin. */
export const SPECTRO_RANGE_DB = 48;

/** Frequency range of the spectrogram's axis for a history spacing `secondsPerSample` and window `n`: a little beyond the bins. */
export function spectroRange(secondsPerSample: number, n: number): { fMin: number; fMax: number } {
  const nyquist = 0.5 / secondsPerSample;
  const lowest = 1 / (n * secondsPerSample);
  return { fMin: lowest / 2, fMax: nyquist * 1.25 };
}

export interface SpectroDraw {
  readonly spec: Spectrogram;
  readonly frame: TimeFrame;
  /** Index (in the trace's samples) of the oldest sample, so the columns line up with the trace. */
  readonly firstSample: number;
  /** Wave frequency now, Hz, for the marker on the right; 0 for none. */
  readonly waveHz: number;
  readonly mergerAt: number | null;
}

/** Work space of the spectrogram's image, kept between frames. */
export interface SpectroImage {
  canvas: HTMLCanvasElement | null;
  data: ImageData | null;
  /** Each bin's place on the colour map, 0 to 1, reused between frames. */
  levels?: Float32Array;
}

/**
 * The spectrogram: amplitude as brightness on the colour map against a logarithmic frequency
 * axis, the detector bands named at their heights, the time axis shared with the trace.
 */
export function drawSpectrogram(ctx: CanvasRenderingContext2D, w: number, h: number, d: SpectroDraw, c: PlotColours, image: SpectroImage): void {
  ctx.font = `10px ${c.font}`;
  const left = PLOT_LEFT;
  const width = Math.max(1, w - PLOT_LEFT - PLOT_RIGHT);
  const top = PLOT_TOP;
  const height = Math.max(1, h - PLOT_TOP - PLOT_BOTTOM);
  const { spec, frame } = d;
  // Rev 6: the axis follows the usual window, not this spectrogram's, so it does not jump when a
  // history with the harmonics switches to the longer window.
  const { fMin, fMax } = spectroRange(frame.secondsPerSample, WINDOW_SAMPLES);
  const lMin = Math.log10(fMin);
  const lSpan = Math.log10(fMax) - lMin;
  const yOf = (f: number) => top + height * (1 - (Math.log10(f) - lMin) / lSpan);

  ctx.fillStyle = c.well;
  ctx.fillRect(left, top, width, height);

  if (spec.cols > 0 && spec.max > 0) {
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const rows = Math.max(1, Math.round(height * dpr));
    if (!image.canvas) image.canvas = document.createElement('canvas');
    if (!image.data || image.data.width !== spec.cols || image.data.height !== rows) {
      image.canvas.width = spec.cols;
      image.canvas.height = rows;
      image.data = new ImageData(spec.cols, rows);
    }
    const px = image.data.data;
    const lut = colormapTable();
    const binHz = 1 / (spec.n * frame.secondsPerSample);
    // Each bin's level on the colour map, once per bin (decibels below the loudest, scaled to
    // 0..1); the rows then only interpolate between two levels, with no logarithm per pixel.
    const cells = spec.cols * spec.bins;
    if (!image.levels || image.levels.length < cells) image.levels = new Float32Array(cells);
    const levels = image.levels;
    const inv = 1 / spec.max;
    const dbScale = 20 / SPECTRO_RANGE_DB;
    for (let i = 0; i < cells; i++) {
      const a = spec.amp[i]! * inv;
      levels[i] = a > 0 ? Math.min(1, Math.max(0, 1 + dbScale * Math.log10(a))) : 0;
    }
    const top255 = COLORMAP_SIZE - 1;
    for (let r = 0; r < rows; r++) {
      const f = Math.pow(10, lMin + lSpan * (1 - (r + 0.5) / rows));
      const kf = f / binHz;
      const k0 = Math.floor(kf);
      const t = kf - k0;
      const rowBase = 4 * r * spec.cols;
      if (k0 < 0 || k0 + 1 >= spec.bins) {
        px.fill(0, rowBase, rowBase + 4 * spec.cols);
        continue;
      }
      for (let col = 0; col < spec.cols; col++) {
        const o = rowBase + 4 * col;
        const b = col * spec.bins + k0;
        const u = levels[b]! * (1 - t) + levels[b + 1]! * t;
        const li = 4 * ((u * top255 + 0.5) | 0);
        px[o] = lut[li]!; px[o + 1] = lut[li + 1]!; px[o + 2] = lut[li + 2]!; px[o + 3] = 255;
      }
    }
    image.canvas.getContext('2d')?.putImageData(image.data, 0, 0);
    // Column c covers the hop around its window's centre: line it up with the trace's time axis.
    const tOf = (sample: number) => frame.start + (sample - d.firstSample) * frame.secondsPerSample;
    const half = 0.5 * spec.hop;
    const x0 = xOf(frame, tOf(spec.centre[0]! - half), left, width);
    const x1 = xOf(frame, tOf(spec.centre[spec.cols - 1]! + half), left, width);
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, width, height);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(image.canvas, x0, top, Math.max(1, x1 - x0), height);
    ctx.restore();
  }

  drawTimeTicks(ctx, frame, w, h, c, true);
  if (spec.cols === 0) {
    ctx.fillStyle = c.faint;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Gathering four wave cycles for the first column', left + width / 2, top + height / 2);
  }

  // Detector bands: a soft bar at the right edge and the name, at the heights where they lie.
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  for (const b of DETECTOR_BANDS) {
    const y0 = yOf(Math.min(b.fMax, fMax));
    const y1 = yOf(Math.max(b.fMin, fMin));
    if (!(y1 > top) || !(y0 < top + height) || b.fMax < fMin || b.fMin > fMax) continue;
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = c.dim;
    ctx.fillRect(left + width - 4, y0, 4, y1 - y0);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = c.dim;
    ctx.setLineDash([2, 4]);
    for (const [f, y] of [[b.fMin, y1], [b.fMax, y0]] as const) {
      if (f <= fMin || f >= fMax) continue;
      ctx.beginPath();
      ctx.moveTo(left, Math.round(y) + 0.5);
      ctx.lineTo(left + width, Math.round(y) + 0.5);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    const yl = Math.max(top + 2, Math.min(y0 + 2, top + height - 14));
    ctx.font = `10px ${c.font}`;
    const tw = ctx.measureText(b.name).width;
    ctx.fillStyle = c.well;
    ctx.globalAlpha = 0.75;
    ctx.fillRect(left + width - tw - 12, yl - 1, tw + 6, 13);
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.text;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(b.name, left + width - 8, yl);
  }
  ctx.restore();

  // Frequency ticks on the left.
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const ticks = logTicks(fMin, fMax);
  let lastY = -Infinity;
  for (const t of ticks) {
    const y = yOf(t.f);
    if (y < top + 4 || y > top + height - 4) continue;
    ctx.strokeStyle = c.faint;
    ctx.beginPath();
    ctx.moveTo(left - (t.major ? 4 : 2), Math.round(y) + 0.5);
    ctx.lineTo(left, Math.round(y) + 0.5);
    ctx.stroke();
    if (Math.abs(y - lastY) >= 12) {
      ctx.fillStyle = c.faint;
      ctx.fillText(t.label.replace(' ', ' '), left - 6, y);
      lastY = y;
    }
  }

  // The wave's frequency now, as a small mark at the right edge.
  if (d.waveHz > fMin && d.waveHz < fMax) {
    const y = yOf(d.waveHz);
    ctx.fillStyle = c.plus;
    ctx.beginPath();
    ctx.moveTo(left + width, y);
    ctx.lineTo(left + width + 7, y - 4);
    ctx.lineTo(left + width + 7, y + 4);
    ctx.closePath();
    ctx.fill();
  }
  if (d.mergerAt !== null) drawMarker(ctx, frame, d.mergerAt, w, h, c.marker, null);
}

/** Label of the frequency now, for the plot's text alternative. */
export function frequencyText(hz: number): string {
  return hz > 0 ? formatHertz(hz, 3) : 'none';
}

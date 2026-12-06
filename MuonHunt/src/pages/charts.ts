// Canvas charts for the evidence pages (plan T08). No libraries.
//
// Look: thin marks, one hairline grid, text in the ivory ink (never in a series color), a 2 px
// surface ring on dots, 10 % wash under bands. Series colors come from a one-hue ramp for an
// ordered quantity and one warm accent for the quantity the story is about (validated against the
// page surface with the dataviz skill's validator). Every chart has a text alternative and a
// table next to it (dom.ts); the hover readout only repeats values that table already holds.
import { superscript } from './format';

export type XY = readonly [number, number];

export const INK = {
  text: '#f3e6cc',
  muted: 'rgba(243, 230, 204, 0.74)',
  faint: 'rgba(243, 230, 204, 0.66)', // lettering too (the dome's scale, the second row of ticks): 4.5:1 on the panel
  grid: 'rgba(243, 230, 204, 0.09)',
  minor: 'rgba(243, 230, 204, 0.03)',
  axis: 'rgba(243, 230, 204, 0.32)',
  surface: '#1a1522',
  wash: 'rgba(243, 230, 204, 0.06)',
} as const;

/** One hue, light to dark, for an ordered quantity (momentum, zenith angle). */
export const RAMP = ['#b6d5f8', '#84b9f3', '#519ced', '#2370cd'] as const;
/** The warm accent: what the telescope sees, or the fit. */
export const ACCENT = '#e0814a';
/** Reference curves and published points. */
export const REFERENCE = '#f3e6cc';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export interface AxisSpec {
  min: number;
  max: number;
  log?: boolean;
  title: string;
  ticks?: readonly number[];
  format?: (v: number) => string;
}

export interface LineSeries {
  type: 'line';
  name: string;
  color: string;
  points: readonly XY[];
  width?: number;
  dash?: readonly number[];
  /** parts of the line where this returns true are drawn dashed: values outside the range a formula was stated for */
  extrapolated?: (x: number) => boolean;
  /** the line is broken, not joined, where two points are further apart in x than this (a missing record) */
  breakGap?: number;
  /** a short name written beside the last point (or the first, with labelAt: 'start') */
  label?: string;
  labelAt?: 'start' | 'end';
  /** a dot with a surface ring at every point */
  dots?: boolean;
}

export interface PointSeries {
  type: 'points';
  name: string;
  color: string;
  points: readonly XY[];
  /** half-length of an error bar on y, one per point */
  errors?: readonly number[];
  radius?: number;
  hollow?: boolean;
  /** the tooltip lines of point i */
  describe?: (i: number) => string[];
}

/** A shaded region between two y values at each x. */
export interface BandSeries {
  type: 'band';
  name: string;
  color: string;
  points: readonly (readonly [number, number, number])[];
  label?: string;
}

export interface RuleSeries {
  type: 'rule';
  axis: 'x' | 'y';
  value: number;
  label: string;
  color?: string;
  /** which side of a vertical rule the label stands on */
  side?: 'left' | 'right';
  /** where along a vertical rule the label stands (default: bottom) */
  at?: 'top' | 'bottom';
}

export interface RegionSeries {
  type: 'region';
  from: number;
  to: number;
  label: string;
}

export type Series = LineSeries | PointSeries | BandSeries | RuleSeries | RegionSeries;

export interface ChartSpec {
  x: AxisSpec;
  y: AxisSpec;
  series: readonly Series[];
  /** width / height */
  aspect?: number;
  minHeight?: number;
  /** x: a crosshair that reads every line at one x; nearest: the closest point; none */
  hover?: 'x' | 'nearest' | 'none';
  readoutX?: (v: number) => string;
  readoutY?: (v: number) => string;
  /** a second row of labels under the x axis: the same quantity in another unit */
  extraX?: { title: string; ticks: readonly { value: number; label: string }[] };
  /** leave this much room on the right for end labels */
  rightMargin?: number;
  /** draw after the grid and before the series (shaded regions use it) */
  beneath?: (ctx: CanvasRenderingContext2D, plot: Plot) => void;
  /** hide the x axis labels and title (a panel stacked over another) */
  hideXLabels?: boolean;
}

export interface Plot {
  l: number;
  t: number;
  w: number;
  h: number;
  x(v: number): number;
  y(v: number): number;
}

/** Evenly spaced round numbers covering [min, max]. */
export function niceTicks(min: number, max: number, target = 6): number[] {
  const range = max - min;
  if (!(range > 0)) return [min];
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + step * 1e-9; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

function logTicks(min: number, max: number): { major: number[]; minor: number[] } {
  const major: number[] = [];
  const minor: number[] = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) {
    for (let m = 1; m <= 9; m++) {
      const v = m * 10 ** e;
      if (v < min * (1 - 1e-9) || v > max * (1 + 1e-9)) continue;
      (m === 1 ? major : minor).push(v);
    }
  }
  return { major, minor };
}

export function formatNumber(v: number): string {
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e5 || a < 1e-2) {
    const e = Math.floor(Math.log10(a) + 1e-9);
    const m = v / 10 ** e;
    return Math.abs(m - 1) < 1e-9 ? `10${superscript(e)}` : `${m.toPrecision(2)}×10${superscript(e)}`;
  }
  return String(Number(v.toPrecision(6)));
}

/** Tick labels of a log axis: 1, 10, 100, 1000, then powers of ten (0.1 is 10 to the minus 1). */
export function formatLog(v: number): string {
  const e = Math.round(Math.log10(v));
  if (Math.abs(v / 10 ** e - 1) > 1e-9) return formatNumber(v);
  return e >= 0 && e <= 3 ? String(10 ** e) : `10${superscript(e)}`;
}

function fitCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  // the width is the wrapper's (CSS); only the height is ours, so a narrower window can shrink the chart
  canvas.style.width = '100%';
  canvas.style.height = `${height}px`;
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

/** A small tooltip that sits inside the canvas's wrapper. Text only. */
class Tip {
  private readonly el: HTMLDivElement;
  constructor(wrap: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'tip';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.hidden = true;
    wrap.appendChild(this.el);
  }
  show(lines: readonly { text: string; color?: string; strong?: boolean }[], x: number, y: number, bounds: { w: number; h: number }): void {
    this.el.textContent = '';
    for (const line of lines) {
      const row = document.createElement('div');
      row.className = line.strong ? 'tip-head' : 'tip-row';
      if (line.color) {
        const key = document.createElement('span');
        key.className = 'tip-key';
        key.style.background = line.color;
        row.appendChild(key);
      }
      row.appendChild(document.createTextNode(line.text));
      this.el.appendChild(row);
    }
    this.el.hidden = false;
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const left = x + 14 + w > bounds.w ? x - 14 - w : x + 14;
    const top = Math.min(Math.max(0, y - h / 2), Math.max(0, bounds.h - h));
    this.el.style.left = `${Math.max(0, left)}px`;
    this.el.style.top = `${top}px`;
  }
  hide(): void {
    this.el.hidden = true;
  }
}

export class Chart {
  private width = 0;
  private height = 0;
  private plot: Plot = { l: 0, t: 0, w: 1, h: 1, x: () => 0, y: () => 0 };
  private hoverX: number | null = null;
  private hoverPoint: { series: number; index: number } | null = null;
  private readonly tip: Tip;
  private readonly observer: ResizeObserver;

  constructor(private readonly canvas: HTMLCanvasElement, private spec: ChartSpec) {
    this.tip = new Tip(canvas.parentElement!);
    this.observer = new ResizeObserver(() => this.draw());
    this.observer.observe(canvas.parentElement!);
    if (spec.hover !== 'none') {
      canvas.addEventListener('pointermove', (e) => this.pointer(e));
      canvas.addEventListener('pointerleave', () => this.leave());
      canvas.addEventListener('pointerdown', (e) => this.pointer(e));
    }
    this.draw();
  }

  update(spec: ChartSpec): void {
    this.spec = spec;
    this.draw();
  }

  destroy(): void {
    this.observer.disconnect();
  }

  /* -------------------------------- drawing -------------------------------- */

  draw(): void {
    const wrap = this.canvas.parentElement!;
    const width = Math.floor(wrap.clientWidth);
    if (width < 40) return;
    const { spec } = this;
    // a phone is narrow and tall: give the plot more height than a desktop's wide aspect would
    const aspect = width < 520 ? Math.min(spec.aspect ?? 1.9, 1.3) : spec.aspect ?? 1.9;
    const height = Math.round(Math.max(spec.minHeight ?? 220, width / aspect, width < 520 && spec.minHeight ? spec.minHeight * 1.25 : 0));
    this.width = width;
    this.height = height;
    const ctx = fitCanvas(this.canvas, width, height);

    const labelRoom = spec.hideXLabels ? 8 : spec.extraX ? 58 : 40;
    // room for the widest y label and the rotated title beside it
    ctx.font = `11.5px ${FONT}`;
    const yFormat0 = spec.y.format ?? (spec.y.log ? formatLog : formatNumber);
    const widest = Math.max(...this.axisTicks(spec.y).major.map((v) => ctx.measureText(yFormat0(v)).width));
    const left = Math.max(44, Math.ceil(widest) + 7 + 24);
    const right = spec.rightMargin ?? 12;
    const top = 12;
    const plot: Plot = {
      l: left,
      t: top,
      w: Math.max(10, width - left - right),
      h: Math.max(10, height - top - labelRoom),
      x: () => 0,
      y: () => 0,
    };
    plot.x = (v) => plot.l + this.fraction(spec.x, v) * plot.w;
    plot.y = (v) => plot.t + (1 - this.fraction(spec.y, v)) * plot.h;
    this.plot = plot;

    this.drawGrid(ctx, plot);
    spec.beneath?.(ctx, plot);
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.l, plot.t, plot.w, plot.h);
    ctx.clip();
    for (const s of spec.series) if (s.type === 'region') this.drawRegion(ctx, plot, s);
    for (const s of spec.series) if (s.type === 'band') this.drawBand(ctx, plot, s);
    for (const s of spec.series) if (s.type === 'rule') this.drawRule(ctx, plot, s);
    for (const s of spec.series) if (s.type === 'line') this.drawLine(ctx, plot, s);
    spec.series.forEach((s) => {
      if (s.type === 'points') this.drawPoints(ctx, plot, s);
    });
    ctx.restore();
    // labels sit on top of the clip
    for (const s of spec.series) {
      if (s.type === 'rule') this.drawRuleLabel(ctx, plot, s);
      if (s.type === 'region') this.drawRegionLabel(ctx, plot, s);
      if (s.type === 'line' && s.label) this.drawEndLabel(ctx, plot, s);
      if (s.type === 'band' && s.label) this.drawBandLabel(ctx, plot, s);
    }
    this.drawOverlay(ctx, plot);
  }

  private fraction(axis: AxisSpec, v: number): number {
    if (axis.log) {
      const a = Math.log10(axis.min);
      return (Math.log10(Math.max(v, axis.min * 1e-9)) - a) / (Math.log10(axis.max) - a);
    }
    return (v - axis.min) / (axis.max - axis.min);
  }

  private drawGrid(ctx: CanvasRenderingContext2D, plot: Plot): void {
    const { spec } = this;
    ctx.font = `11.5px ${FONT}`;
    ctx.lineWidth = 1;
    const xs = this.axisTicks(spec.x);
    const ys = this.axisTicks(spec.y);
    // minor lines first, then major
    for (const v of xs.minor) this.line(ctx, plot.x(v), plot.t, plot.x(v), plot.t + plot.h, INK.minor);
    for (const v of ys.minor) this.line(ctx, plot.l, plot.y(v), plot.l + plot.w, plot.y(v), INK.minor);
    for (const v of xs.major) this.line(ctx, plot.x(v), plot.t, plot.x(v), plot.t + plot.h, INK.grid);
    for (const v of ys.major) this.line(ctx, plot.l, plot.y(v), plot.l + plot.w, plot.y(v), INK.grid);
    this.line(ctx, plot.l, plot.t + plot.h, plot.l + plot.w, plot.t + plot.h, INK.axis);
    this.line(ctx, plot.l, plot.t, plot.l, plot.t + plot.h, INK.axis);

    ctx.fillStyle = INK.muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const yFormat = spec.y.format ?? (spec.y.log ? formatLog : formatNumber);
    let lastY = Infinity;
    for (const v of ys.major) {
      const py = plot.y(v);
      if (py < plot.t - 1 || py > plot.t + plot.h + 1 || Math.abs(py - lastY) < 13) continue;
      ctx.fillText(yFormat(v), plot.l - 7, py);
      lastY = py;
    }
    if (!spec.hideXLabels) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const xFormat = spec.x.format ?? (spec.x.log ? formatLog : formatNumber);
      let lastRight = -Infinity;
      for (const v of xs.major) {
        const label = xFormat(v);
        const half = ctx.measureText(label).width / 2;
        const at = plot.x(v);
        // keep the label inside the canvas: the last tick can sit on the right edge
        const px = Math.min(this.width - 2 - half, Math.max(2 + half, at));
        if (px - half < lastRight + 6 || at < plot.l - 1 || at > plot.l + plot.w + 1) continue;
        ctx.fillText(label, px, plot.t + plot.h + 6);
        lastRight = px + half;
      }
      let rowBottom = plot.t + plot.h + 6 + 14;
      if (spec.extraX) {
        ctx.fillStyle = INK.faint;
        let last = -Infinity;
        for (const tick of spec.extraX.ticks) {
          const px = plot.x(tick.value);
          const half = ctx.measureText(tick.label).width / 2;
          if (px - half < last + 6 || px < plot.l || px > plot.l + plot.w) continue;
          this.line(ctx, px, plot.t + plot.h, px, plot.t + plot.h + 4, INK.axis);
          ctx.fillText(tick.label, px, rowBottom + 3);
          last = px + half;
        }
        rowBottom += 17;
      }
      ctx.fillStyle = INK.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      let title = spec.extraX ? `${spec.x.title}  ·  second row: ${spec.extraX.title}` : spec.x.title;
      // the title is centered on the plot, which is not the middle of the canvas
      const centre = plot.l + plot.w / 2;
      if (ctx.measureText(title).width > 2 * Math.min(centre, this.width - centre) - 8) title = spec.x.title;
      ctx.fillText(title, plot.l + plot.w / 2, rowBottom + 2);
    }
    // y title, rotated
    ctx.save();
    ctx.translate(11, plot.t + plot.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = INK.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(spec.y.title, 0, -4);
    ctx.restore();
  }

  private axisTicks(axis: AxisSpec): { major: number[]; minor: number[] } {
    if (axis.ticks) return { major: [...axis.ticks], minor: [] };
    if (axis.log) {
      const t = logTicks(axis.min, axis.max);
      // the minor lines of a wide log axis are a haze, not a guide
      if (Math.log10(axis.max / axis.min) > 5) t.minor = [];
      return t;
    }
    return { major: niceTicks(axis.min, axis.max, this.width < 420 ? 4 : 6), minor: [] };
  }

  private line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string): void {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const o = 0.5;
    ctx.moveTo(Math.round(x0) + o, Math.round(y0) + o);
    ctx.lineTo(Math.round(x1) + o, Math.round(y1) + o);
    ctx.stroke();
  }

  private drawRegion(ctx: CanvasRenderingContext2D, plot: Plot, s: RegionSeries): void {
    ctx.fillStyle = INK.wash;
    const a = Math.max(plot.l, plot.x(s.from));
    const b = Math.min(plot.l + plot.w, plot.x(s.to));
    ctx.fillRect(a, plot.t, Math.max(0, b - a), plot.h);
  }

  private drawRegionLabel(ctx: CanvasRenderingContext2D, plot: Plot, s: RegionSeries): void {
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = INK.faint;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const a = Math.max(plot.l, plot.x(s.from));
    ctx.fillText(s.label, a + 6, plot.t + 5);
  }

  private drawBand(ctx: CanvasRenderingContext2D, plot: Plot, s: BandSeries): void {
    if (s.points.length < 2) return;
    ctx.fillStyle = withAlpha(s.color, 0.14);
    ctx.beginPath();
    s.points.forEach(([x, lo], i) => (i ? ctx.lineTo(plot.x(x), plot.y(lo)) : ctx.moveTo(plot.x(x), plot.y(lo))));
    for (let i = s.points.length - 1; i >= 0; i--) ctx.lineTo(plot.x(s.points[i]![0]), plot.y(s.points[i]![2]));
    ctx.closePath();
    ctx.fill();
  }

  private drawBandLabel(ctx: CanvasRenderingContext2D, plot: Plot, s: BandSeries): void {
    const last = s.points[s.points.length - 1]!;
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = INK.muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(s.label ?? '', plot.x(last[0]) - 6, plot.y(last[1]) - 4);
  }

  private drawRule(ctx: CanvasRenderingContext2D, plot: Plot, s: RuleSeries): void {
    ctx.strokeStyle = s.color ?? INK.axis;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    if (s.axis === 'x') {
      const px = Math.round(plot.x(s.value)) + 0.5;
      ctx.moveTo(px, plot.t);
      ctx.lineTo(px, plot.t + plot.h);
    } else {
      const py = Math.round(plot.y(s.value)) + 0.5;
      ctx.moveTo(plot.l, py);
      ctx.lineTo(plot.l + plot.w, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawRuleLabel(ctx: CanvasRenderingContext2D, plot: Plot, s: RuleSeries): void {
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = INK.muted;
    ctx.textBaseline = 'top';
    if (s.axis === 'x') {
      const px = plot.x(s.value);
      const w = ctx.measureText(s.label).width;
      let right = (s.side ?? 'right') === 'right';
      // keep the label on the canvas: turn it round when it would run off an edge
      if (right && px + 5 + w > this.width - 2) right = false;
      else if (!right && px - 5 - w < plot.l) right = true;
      ctx.textAlign = right ? 'left' : 'right';
      ctx.fillText(s.label, px + (right ? 5 : -5), s.at === 'top' ? plot.t + 22 : plot.t + plot.h - 17);
    } else {
      ctx.textAlign = 'right';
      ctx.fillText(s.label, plot.l + plot.w - 5, plot.y(s.value) + 4);
    }
  }

  private drawLine(ctx: CanvasRenderingContext2D, plot: Plot, s: LineSeries): void {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width ?? 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const pts = s.points;
    if (pts.length < 2) return;
    // split into runs of one style, so extrapolated stretches are dashed
    let run: XY[] = [];
    let runDashed = s.extrapolated ? s.extrapolated(pts[0]![0]) : false;
    const flush = (): void => {
      if (run.length > 1) {
        ctx.setLineDash(runDashed ? [5, 4] : s.dash ? [...s.dash] : []);
        ctx.beginPath();
        run.forEach(([x, y], i) => (i ? ctx.lineTo(plot.x(x), plot.y(y)) : ctx.moveTo(plot.x(x), plot.y(y))));
        ctx.stroke();
      }
    };
    for (let i = 0; i < pts.length; i++) {
      const dashed = s.extrapolated ? s.extrapolated(pts[i]![0]) : false;
      if (s.breakGap !== undefined && i > 0 && pts[i]![0] - pts[i - 1]![0] > s.breakGap) {
        flush(); // a missing record: the line stops here and starts again
        run = [pts[i]!];
        runDashed = dashed;
      } else if (dashed !== runDashed) {
        run.push(pts[i]!); // share the joint
        flush();
        run = [pts[i]!];
        runDashed = dashed;
      } else run.push(pts[i]!);
    }
    flush();
    ctx.setLineDash([]);
    if (s.dots) for (const [x, y] of pts) this.dot(ctx, plot.x(x), plot.y(y), 3.2, s.color, false);
  }

  private drawEndLabel(ctx: CanvasRenderingContext2D, plot: Plot, s: LineSeries): void {
    // on a phone the legend carries the names; labels beside the lines would pile up
    if (this.width < 480) return;
    const inside = s.points.filter(([x]) => x >= this.spec.x.min && x <= this.spec.x.max);
    ctx.font = `11.5px ${FONT}`;
    ctx.fillStyle = INK.text;
    if (s.labelAt === 'start') {
      const first = inside[0];
      if (!first) return;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(s.label!, plot.x(first[0]) + 8, plot.y(first[1]) - 5);
      return;
    }
    const last = inside[inside.length - 1];
    if (!last) return;
    ctx.textBaseline = 'middle';
    const px = plot.x(last[0]);
    const py = plot.y(last[1]);
    const w = ctx.measureText(s.label!).width;
    if (px + 6 + w <= this.width - 2) {
      ctx.textAlign = 'left';
      ctx.fillText(s.label!, px + 6, py);
    } else {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(s.label!, px - 4, py - 5);
    }
  }

  private dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, hollow: boolean): void {
    ctx.beginPath();
    ctx.arc(x, y, r + 1.5, 0, Math.PI * 2);
    ctx.fillStyle = INK.surface; // the 2 px surface ring
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (hollow) {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = color;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  private drawPoints(ctx: CanvasRenderingContext2D, plot: Plot, s: PointSeries): void {
    const r = s.radius ?? 3.5;
    if (s.errors) {
      ctx.strokeStyle = withAlpha(s.color, 0.55);
      ctx.lineWidth = 1.25;
      s.points.forEach(([x, y], i) => {
        const e = s.errors![i] ?? 0;
        const px = plot.x(x);
        ctx.beginPath();
        ctx.moveTo(px, plot.y(y - e));
        ctx.lineTo(px, plot.y(y + e));
        ctx.stroke();
      });
    }
    for (const [x, y] of s.points) this.dot(ctx, plot.x(x), plot.y(y), r, s.color, !!s.hollow);
  }

  /* -------------------------------- hover -------------------------------- */

  private pointer(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const { plot, spec } = this;
    if (px < plot.l || px > plot.l + plot.w || py < plot.t || py > plot.t + plot.h) return this.leave();
    if (spec.hover === 'nearest') {
      let best: { series: number; index: number; d: number } | null = null;
      for (let si = 0; si < spec.series.length; si++) {
        const s = spec.series[si]!;
        if (s.type !== 'points') continue;
        for (let i = 0; i < s.points.length; i++) {
          const [x, y] = s.points[i]!;
          const d = Math.hypot(plot.x(x) - px, plot.y(y) - py);
          if (d < 26 && (best === null || d < best.d)) best = { series: si, index: i, d };
        }
      }
      this.hoverPoint = best === null ? null : { series: (best as { series: number }).series, index: (best as { index: number }).index };
      this.hoverX = null;
    } else {
      this.hoverX = this.invertX(px);
      this.hoverPoint = null;
    }
    this.draw();
    this.showTip(px, py);
  }

  private leave(): void {
    if (this.hoverX === null && this.hoverPoint === null) return;
    this.hoverX = null;
    this.hoverPoint = null;
    this.tip.hide();
    this.draw();
  }

  private invertX(px: number): number {
    const { x } = this.spec;
    const t = (px - this.plot.l) / this.plot.w;
    return x.log ? 10 ** (Math.log10(x.min) + t * (Math.log10(x.max) - Math.log10(x.min))) : x.min + t * (x.max - x.min);
  }

  private showTip(px: number, py: number): void {
    const { spec } = this;
    const fx = spec.readoutX ?? spec.x.format ?? formatNumber;
    const fy = spec.readoutY ?? spec.y.format ?? formatNumber;
    const bounds = { w: this.width, h: this.height };
    if (this.hoverPoint) {
      const s = spec.series[this.hoverPoint.series] as PointSeries;
      const i = this.hoverPoint.index;
      const [x, y] = s.points[i]!;
      const lines = s.describe ? s.describe(i) : [`${fx(x)}`, `${fy(y)}`];
      this.tip.show(lines.map((text, k) => ({ text, strong: k === 0 })), px, py, bounds);
      return;
    }
    if (this.hoverX === null) return this.tip.hide();
    const rows: { text: string; color?: string; strong?: boolean }[] = [];
    let any = false;
    for (const s of spec.series) {
      if (s.type !== 'line') continue;
      // every series is read at the same x: the one under the pointer, not each series' nearest sample
      const y = this.valueAt(s, this.hoverX);
      any = true;
      rows.push({ text: y === null ? `no record  ${s.name}` : `${fy(y)}  ${s.name}`, color: s.color });
    }
    if (!any) return this.tip.hide();
    this.tip.show([{ text: fx(this.hoverX), strong: true }, ...rows], px, py, bounds);
  }

  /** A line's value at x, by linear interpolation between its neighbors; null outside it or across a break. */
  private valueAt(s: LineSeries, x: number): number | null {
    const pts = s.points;
    if (!pts.length || x < pts[0]![0] || x > pts[pts.length - 1]![0]) return null;
    const key = (v: number): number => (this.spec.x.log ? Math.log10(v) : v);
    for (let i = 1; i < pts.length; i++) {
      const [x1, y1] = pts[i]!;
      if (x > x1) continue;
      const [x0, y0] = pts[i - 1]!;
      if (s.breakGap !== undefined && x1 - x0 > s.breakGap) return null;
      const f = (key(x) - key(x0)) / (key(x1) - key(x0) || 1);
      return this.spec.y.log && y0 > 0 && y1 > 0 ? Math.exp(Math.log(y0) + f * (Math.log(y1) - Math.log(y0))) : y0 + f * (y1 - y0);
    }
    return pts[pts.length - 1]![1];
  }

  private drawOverlay(ctx: CanvasRenderingContext2D, plot: Plot): void {
    const { spec } = this;
    if (this.hoverPoint) {
      const s = spec.series[this.hoverPoint.series] as PointSeries;
      const [x, y] = s.points[this.hoverPoint.index]!;
      ctx.beginPath();
      ctx.arc(plot.x(x), plot.y(y), (s.radius ?? 3.5) + 4, 0, Math.PI * 2);
      ctx.strokeStyle = INK.text;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      return;
    }
    if (this.hoverX === null) return;
    for (const s of spec.series) {
      if (s.type !== 'line') continue;
      const y = this.valueAt(s, this.hoverX);
      if (y !== null) this.dot(ctx, plot.x(this.hoverX), plot.y(y), 4, s.color, false);
    }
    this.line(ctx, plot.x(this.hoverX), plot.t, plot.x(this.hoverX), plot.t + plot.h, INK.axis);
  }
}

/** '#rrggbb' to an rgba() string. */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/* ------------------------------------------------------------------------------------------ */
/* The sky dome: intensity against zenith angle on a half circle                                */
/* ------------------------------------------------------------------------------------------ */

export interface DomeSeries {
  name: string;
  color: string;
  width?: number;
  dash?: readonly number[];
  /** [zenith angle in degrees, intensity relative to the vertical] */
  points: readonly XY[];
  /** from this angle on the curve is drawn dashed: the formula is used outside its fitted range */
  extrapolatedFrom?: number;
  label?: string;
}

/** The last angle the dome's curves are drawn to, degrees: the sky between this and the horizon is not drawn. */
export const DOME_LIMIT_DEG = 85;

export interface DomeSpec {
  series: readonly DomeSeries[];
  /** the largest relative intensity drawn at the rim */
  rMax: number;
}

/** The half-sky seen from a telescope lying flat: radius is intensity relative to straight up. */
export class DomeChart {
  private width = 0;
  private height = 0;
  private hoverDeg: number | null = null;
  private readonly tip: Tip;
  private readonly observer: ResizeObserver;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly spec: DomeSpec) {
    this.tip = new Tip(canvas.parentElement!);
    this.observer = new ResizeObserver(() => this.draw());
    this.observer.observe(canvas.parentElement!);
    canvas.addEventListener('pointermove', (e) => this.pointer(e));
    canvas.addEventListener('pointerdown', (e) => this.pointer(e));
    canvas.addEventListener('pointerleave', () => {
      this.hoverDeg = null;
      this.tip.hide();
      this.draw();
    });
    this.draw();
  }

  destroy(): void {
    this.observer.disconnect();
  }

  private geometry(): { cx: number; cy: number; R: number } {
    const R = Math.max(40, Math.min((this.width - 64) / 2, this.height - 46));
    return { cx: this.width / 2, cy: this.height - 26, R };
  }

  private at(point: XY): { x: number; y: number } {
    const { cx, cy, R } = this.geometry();
    const rad = (point[0] * Math.PI) / 180;
    const r = (point[1] / this.spec.rMax) * R;
    return { x: cx + r * Math.sin(rad), y: cy - r * Math.cos(rad) };
  }

  private interpolate(points: readonly XY[], deg: number): number {
    for (let i = 1; i < points.length; i++) {
      const [a, ya] = points[i - 1]!;
      const [b, yb] = points[i]!;
      if (deg <= b) return ya + ((yb - ya) * (deg - a)) / (b - a || 1);
    }
    return points[points.length - 1]![1];
  }

  draw(): void {
    const wrap = this.canvas.parentElement!;
    const width = Math.floor(wrap.clientWidth);
    if (width < 40) return;
    this.width = width;
    this.height = Math.round(Math.max(230, Math.min(width * 0.58, 420)));
    const ctx = fitCanvas(this.canvas, this.width, this.height);
    const { cx, cy, R } = this.geometry();
    ctx.font = `11.5px ${FONT}`;

    // radial scale: rings at 0.25 steps of the vertical intensity
    ctx.lineWidth = 1;
    for (let r = 0.25; r <= this.spec.rMax + 1e-9; r += 0.25) {
      ctx.beginPath();
      ctx.arc(cx, cy, (r / this.spec.rMax) * R, Math.PI, 2 * Math.PI);
      ctx.strokeStyle = Math.abs(r - 1) < 1e-9 ? INK.axis : INK.grid;
      ctx.stroke();
    }
    for (let d = -90; d <= 90; d += 30) {
      const rad = (d * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + R * Math.sin(rad), cy - R * Math.cos(rad));
      ctx.strokeStyle = INK.grid;
      ctx.stroke();
      ctx.fillStyle = INK.muted;
      ctx.textBaseline = d === 0 ? 'bottom' : 'middle';
      ctx.textAlign = d === 0 ? 'center' : d < 0 ? 'right' : 'left';
      const lx = cx + (R + 6) * Math.sin(rad);
      const ly = cy - (R + 6) * Math.cos(rad);
      ctx.fillText(d === 0 ? 'overhead' : `${Math.abs(d)}°`, lx + (d === 0 ? 0 : d < 0 ? -2 : 2), d === 0 || Math.abs(d) < 90 ? ly : ly - 2);
    }
    // ground line and the telescope
    ctx.beginPath();
    ctx.moveTo(cx - R - 4, cy + 0.5);
    ctx.lineTo(cx + R + 4, cy + 0.5);
    ctx.strokeStyle = INK.axis;
    ctx.stroke();
    ctx.fillStyle = '#d9a45b';
    ctx.fillRect(cx - 9, cy + 1, 18, 4);
    // the radial scale, under the ground line: intensity relative to straight up
    ctx.fillStyle = INK.faint;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const r of [0.5, 1]) {
      const px = cx + (r / this.spec.rMax) * R;
      this.tick(ctx, px, cy);
      ctx.fillText(r === 1 ? '1' : '0.5', px, cy + 8);
    }

    // curves, drawn on both sides of the sky
    for (const s of this.spec.series) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width ?? 2;
      ctx.lineJoin = 'round';
      const styleOf = (dashed: boolean): number[] => (dashed ? [4, 4] : s.dash ? [...s.dash] : []);
      for (const side of [1, -1]) {
        // runs of one style: dashed where the fit is used outside its range
        let run: XY[] = [];
        let runDashed = false;
        const flush = (): void => {
          if (run.length < 2) return;
          ctx.setLineDash(styleOf(runDashed));
          ctx.beginPath();
          run.forEach((p, i) => {
            const pt = this.at([side * p[0], p[1]]);
            if (i) ctx.lineTo(pt.x, pt.y);
            else ctx.moveTo(pt.x, pt.y);
          });
          ctx.stroke();
        };
        s.points.forEach((p, i) => {
          const dashed = s.extrapolatedFrom !== undefined && p[0] > s.extrapolatedFrom;
          if (i === 0) runDashed = dashed;
          if (dashed !== runDashed) {
            run.push(p);
            flush();
            run = [p];
            runDashed = dashed;
          } else run.push(p);
        });
        flush();
        ctx.setLineDash([]);
      }
    }

    if (this.hoverDeg !== null) {
      const rad = (this.hoverDeg * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + R * Math.sin(rad), cy - R * Math.cos(rad));
      ctx.strokeStyle = INK.axis;
      ctx.stroke();
      const mirrored = Math.abs(this.hoverDeg);
      for (const s of this.spec.series) {
        const r = this.interpolate(s.points, mirrored);
        const pt = this.at([Math.sign(this.hoverDeg) * mirrored, r]);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = INK.surface;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = s.color;
        ctx.fill();
      }
    }
  }

  private tick(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, y);
    ctx.lineTo(Math.round(x) + 0.5, y + 5);
    ctx.strokeStyle = INK.axis;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  private pointer(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const { cx, cy } = this.geometry();
    const dx = px - cx;
    const dy = cy - py;
    if (dy < 0) {
      this.hoverDeg = null;
      this.tip.hide();
      this.draw();
      return;
    }
    const deg = (Math.atan2(Math.abs(dx), dy) * 180) / Math.PI;
    if (deg > DOME_LIMIT_DEG) {
      // the curves end at 85 degrees: past it there is nothing to report
      this.hoverDeg = null;
      this.tip.hide();
      this.draw();
      return;
    }
    this.hoverDeg = Math.sign(dx || 1) * deg;
    this.draw();
    this.tip.show([
      { text: `${deg.toFixed(0)}° from straight up`, strong: true },
      ...this.spec.series.map((s) => ({ text: `${this.interpolate(s.points, deg).toFixed(2)}  ${s.name}`, color: s.color })),
    ], px, py, { w: this.width, h: this.height });
  }
}

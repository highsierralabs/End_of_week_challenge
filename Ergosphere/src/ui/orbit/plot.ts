// The orbit explorer's plot (plan T35), drawn with Canvas 2D: the effective potential (or the
// radial function) against radius on a log scale, the energy line, the allowed region shaded
// between the turning points, the special radii and the body.
//
// The one thing to know before changing anything: no colour or font is written here. The view
// reads the theme's tokens from the canvas element and passes them in (`PlotStyle`), so the plot
// follows src/ui/kit/theme.css and the overlay colours and dashes of src/ui/kit/overlays.ts, as
// the overlays in the picture do. Everything in the plot is also said in words beside it.
import { type OverlayKey, OVERLAY_STYLES } from '../kit/overlays';
import { energyText, innerEdge, plotValue, type Marker, type OrbitReady, type PlotFrame, type PlotMode } from './model';

export interface PlotStyle {
  readonly text: string;
  readonly dim: string;
  readonly faint: string;
  readonly rule: string;
  readonly accent: string;
  readonly accentStrong: string;
  readonly wash: string;
  readonly ground: string;
  readonly font: string;
  /** Overlay colours by key, from their tokens. */
  readonly overlay: Readonly<Record<OverlayKey, string>>;
}

export interface Axes {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  x(r: number): number;
  y(v: number): number;
  /** The plotted value at a height in CSS pixels. */
  valueAt(py: number): number;
}

export function axesFor(frame: PlotFrame, mass: number, width: number, height: number): Axes {
  const left = 50;
  const right = width - 8;
  const top = 30;
  const bottom = height - 26;
  const sx = (right - left) / (frame.xHi - frame.xLo);
  const sy = (bottom - top) / (frame.yHi - frame.yLo);
  return {
    left, right, top, bottom,
    x: (r) => left + (Math.log10(r / mass) - frame.xLo) * sx,
    y: (v) => bottom - (v - frame.yLo) * sy,
    valueAt: (py) => frame.yLo + (bottom - py) / sy,
  };
}

/** The overlay whose colour and dash each special radius borrows; a surface has none. */
export const MARKER_STYLE: Readonly<Record<Marker['key'], OverlayKey | null>> = {
  horizon: 'horizon', photonOrbit: 'photonOrbit', isco: 'isco', marginal: 'orbitPaths', surface: null,
};

/** Tick values: about `n` round numbers covering [lo, hi]. */
function ticks(lo: number, hi: number, n: number): number[] {
  const span = hi - lo;
  if (!(span > 0)) return [];
  const raw = span / n;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  const step = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9 * step; v += step) out.push(Math.abs(v) < 1e-9 * step ? 0 : v);
  return out;
}

/** A tick's value with as many digits as the tick spacing `step` needs to tell neighbours apart. */
function tickText(v: number, step: number): string {
  if (v === 0) return '0';
  const s = Math.floor(Math.log10(step));
  if (Math.abs(v) >= 0.01 && Math.abs(v) < 1000) return v.toFixed(Math.max(0, -s));
  return v.toExponential(Math.max(1, Math.floor(Math.log10(Math.abs(v))) - s));
}
/** m times ten to the k, short: "2", "50", "500", "2e6". */
const decadeText = (k: number, m = 1): string => (k >= 0 && k <= 2 ? String(m * 10 ** k) : `${m}e${k}`);

/** Draw the whole plot. `width` and `height` are CSS pixels; the context is already scaled for the device. */
export function drawOrbitPlot(ctx: CanvasRenderingContext2D, width: number, height: number, o: OrbitReady, mode: PlotMode, s: PlotStyle): Axes {
  const frame = o.frames[mode];
  const M = o.hole.mass;
  const ax = axesFor(frame, M, width, height);
  const edge = innerEdge(o);
  const rAt = (px: number): number => M * Math.pow(10, frame.xLo + ((px - ax.left) / (ax.right - ax.left)) * (frame.xHi - frame.xLo));
  ctx.clearRect(0, 0, width, height);
  ctx.font = s.font;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';

  // Grid and ticks.
  ctx.strokeStyle = s.rule;
  ctx.lineWidth = 1;
  ctx.fillStyle = s.faint;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'center';
  // Decades; over a narrow range also 2 and 5 times each, so the axis is never bare.
  // A label that would touch the one before it is left out; its grid line stays.
  const steps = frame.xHi - frame.xLo < 2.5 ? [1, 2, 5] : [1];
  let lastLabel = -Infinity;
  for (let k = Math.floor(frame.xLo); k <= Math.floor(frame.xHi); k++) {
    for (const m of steps) {
      const x = k + Math.log10(m);
      if (x < frame.xLo || x > frame.xHi) continue;
      const px = ax.left + ((x - frame.xLo) / (frame.xHi - frame.xLo)) * (ax.right - ax.left);
      ctx.beginPath(); ctx.moveTo(px, ax.top); ctx.lineTo(px, ax.bottom); ctx.stroke();
      const text = decadeText(k, m);
      const w = ctx.measureText(text).width;
      if (px - w / 2 > lastLabel + 6 && px + w / 2 < width) {
        ctx.fillText(text, px, ax.bottom + 4);
        lastLabel = px + w / 2;
      }
    }
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const yt = ticks(frame.yLo, frame.yHi, 4);
  const yStep = yt.length > 1 ? yt[1]! - yt[0]! : Math.abs(frame.yHi - frame.yLo);
  for (const v of yt) {
    const py = ax.y(v);
    ctx.beginPath(); ctx.moveTo(ax.left, py); ctx.lineTo(ax.right, py); ctx.stroke();
    ctx.fillText(tickText(v, yStep), ax.left - 4, py);
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText(mode === 'veff' ? 'V - 1' : 'R / r^4', 2, height);
  ctx.textAlign = 'right';
  ctx.fillText('r in M, log scale', ax.right, height);

  ctx.save();
  ctx.beginPath();
  ctx.rect(ax.left, ax.top, ax.right - ax.left, ax.bottom - ax.top);
  ctx.clip();

  const level = mode === 'veff' ? o.shown.energy - 1 : 0;
  const curve = (c: typeof o.shown): Array<[number, number] | null> => {
    const pts: Array<[number, number] | null> = [];
    for (let px = ax.left; px <= ax.right; px += 1.5) {
      const v = plotValue(mode, rAt(px), c, o.hole, edge);
      pts.push(Number.isFinite(v) ? [px, Math.max(-1e5, Math.min(1e5, ax.y(v)))] : null);
    }
    return pts;
  };
  const shownPts = curve(o.shown);

  // The allowed region of the motion that holds the body, between its turning points.
  const an = o.analysis;
  if (an.verdict !== 'forbidden' && an.verdict !== 'inside') {
    const lo = an.periapsis !== null ? ax.x(an.periapsis) : ax.x(edge);
    const hi = an.apoapsis !== null ? ax.x(an.apoapsis) : ax.right;
    const yl = ax.y(level);
    ctx.fillStyle = s.wash;
    ctx.beginPath();
    let started = false;
    const back: [number, number][] = [];
    for (const p of shownPts) {
      if (!p || p[0] < lo || p[0] > hi) continue;
      // Potential: from the energy line down to the curve. Radial function: from zero up to the curve.
      const yc = mode === 'veff' ? Math.max(p[1], yl) : Math.min(p[1], yl);
      if (!started) { ctx.moveTo(p[0], yl); started = true; }
      ctx.lineTo(p[0], yl);
      back.push([p[0], yc]);
    }
    for (let i = back.length - 1; i >= 0; i--) ctx.lineTo(back[i]![0], back[i]![1]);
    ctx.closePath();
    if (started) ctx.fill();
  }

  // Special radii.
  const labels: Array<[number, string, string]> = [];
  for (const m of o.markers) {
    const px = ax.x(m.r);
    if (px < ax.left - 1 || px > ax.right + 1) continue;
    const key = MARKER_STYLE[m.key];
    const colour = key ? s.overlay[key] : s.dim;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.5;
    ctx.setLineDash(key ? [...OVERLAY_STYLES[key].dash] : []);
    ctx.beginPath(); ctx.moveTo(px, ax.top); ctx.lineTo(px, ax.bottom); ctx.stroke();
    labels.push([px, m.label, colour]);
  }
  ctx.setLineDash([]);

  // The body's own curve before a "what if", for comparison.
  const path = (pts: Array<[number, number] | null>): void => {
    ctx.beginPath();
    let pen = false;
    for (const p of pts) {
      if (!p) { pen = false; continue; }
      if (pen) ctx.lineTo(p[0], p[1]);
      else { ctx.moveTo(p[0], p[1]); pen = true; }
    }
    ctx.stroke();
  };
  if (o.changed) {
    ctx.strokeStyle = s.faint;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    path(curve(o.live));
    if (mode === 'veff') {
      const py = ax.y(o.live.energy - 1);
      ctx.beginPath(); ctx.moveTo(ax.left, py); ctx.lineTo(ax.right, py); ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = s.text;
  ctx.lineWidth = 1.75;
  path(shownPts);

  // The energy line (or R = 0), and the turning points on it.
  const yl = ax.y(level);
  ctx.strokeStyle = s.accent;
  ctx.lineWidth = mode === 'veff' ? 2 : 1;
  ctx.beginPath(); ctx.moveTo(ax.left, yl); ctx.lineTo(ax.right, yl); ctx.stroke();
  ctx.fillStyle = s.accent;
  for (const tp of [an.periapsis, an.apoapsis]) {
    if (tp === null) continue;
    ctx.beginPath(); ctx.arc(ax.x(tp), yl, 3.5, 0, 2 * Math.PI); ctx.fill();
  }
  // The body, now.
  if (an.verdict !== 'inside') {
    const bx = ax.x(o.r);
    const by = mode === 'veff' ? yl : ax.y(plotValue(mode, o.r, o.shown, o.hole, edge));
    ctx.fillStyle = s.accentStrong;
    ctx.strokeStyle = s.ground;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(bx, Number.isFinite(by) ? by : yl, 5.5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
  }
  ctx.restore();

  // Labels of the special radii, staggered so that neighbours do not overlap.
  ctx.textBaseline = 'bottom';
  labels.sort((a, b) => a[0] - b[0]);
  // Two rows; a label with room in neither is left to the legend below the plot.
  const rowRight = [-Infinity, -Infinity];
  for (const [px, text, colour] of labels) {
    const w = ctx.measureText(text).width;
    const leftEdge = Math.min(Math.max(px - w / 2, ax.left), ax.right - w);
    const row = leftEdge > rowRight[0]! + 6 ? 0 : leftEdge > rowRight[1]! + 6 ? 1 : -1;
    if (row < 0) continue;
    rowRight[row] = leftEdge + w;
    ctx.fillStyle = colour;
    ctx.textAlign = 'left';
    ctx.fillText(text, leftEdge, ax.top - 2 - row * 13);
  }
  // The energy's value just above its line at the left, where the potential is usually off the top.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = s.accent;
  if (mode === 'veff') ctx.fillText(`E = ${energyText(o.shown.energy)}`, ax.left + 4, Math.min(Math.max(yl - 3, ax.top + 12), ax.bottom - 2));
  return ax;
}

// The return-rate plot of the disruption panel (plan T23): the rate measured from the gas and the
// t^(-5/3) law on log axes, with the first return and the Eddington rate marked. Canvas 2D.
//
// The one thing to know before changing anything: no colour is written here. The canvas reads
// its colours from CSS custom properties of the kit's theme on its own element (tde.css sets
// them), so the plot follows the theme like every other control.
import { useEffect, useRef } from 'preact/hooks';
import { logPlace, type RatePlot as Plot } from './model';

export interface RatePlotProps {
  readonly plot: Plot;
  /** For screen readers: what the plot says in one sentence. */
  readonly label: string;
  readonly height?: number;
}

/** Tick values on a log axis between lo and hi: powers of ten, or every power of ten for a wide range. */
function decades(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let e = Math.ceil(Math.log10(lo)); e <= Math.floor(Math.log10(hi)); e++) out.push(Math.pow(10, e));
  return out;
}

const pow10Text = (v: number): string => {
  const e = Math.round(Math.log10(v));
  return e >= -2 && e <= 3 ? String(Number(v.toPrecision(1))) : `1e${e}`;
};

export function RatePlot({ plot, label, height = 168 }: RatePlotProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const width = c.clientWidth || 280;
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    if (c.width !== Math.round(width * dpr) || c.height !== Math.round(height * dpr)) {
      c.width = Math.round(width * dpr);
      c.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const css = getComputedStyle(c);
    const tone = (name: string): string => css.getPropertyValue(name).trim() || css.color;
    const left = 34;
    const right = 6;
    const top = 6;
    const bottom = 20;
    const w = width - left - right;
    const h = height - top - bottom;
    const x = (days: number): number => left + w * logPlace(days, plot.days[0], plot.days[1]);
    const y = (rate: number): number => top + h * (1 - logPlace(rate, plot.rates[0], plot.rates[1]));
    ctx.font = `10px ${css.fontFamily}`;
    ctx.lineWidth = 1;

    // Axes and decades.
    ctx.strokeStyle = tone('--tde-rule');
    ctx.fillStyle = tone('--tde-faint');
    for (const d of decades(plot.days[0], plot.days[1])) {
      const px = x(d);
      ctx.beginPath();
      ctx.moveTo(px, top);
      ctx.lineTo(px, top + h);
      ctx.stroke();
      ctx.fillText(pow10Text(d), px - 6, height - 6);
    }
    for (const r of decades(plot.rates[0], plot.rates[1])) {
      const py = y(r);
      ctx.beginPath();
      ctx.moveTo(left, py);
      ctx.lineTo(left + w, py);
      ctx.stroke();
      ctx.fillText(pow10Text(r), 2, py + 3);
    }

    // The Eddington rate and the first return.
    ctx.setLineDash([2, 3]);
    ctx.strokeStyle = tone('--tde-eddington');
    ctx.beginPath();
    ctx.moveTo(left, y(plot.eddington));
    ctx.lineTo(left + w, y(plot.eddington));
    ctx.stroke();
    if (Number.isFinite(x(plot.firstReturnDays))) {
      ctx.strokeStyle = tone('--tde-first');
      ctx.beginPath();
      ctx.moveTo(x(plot.firstReturnDays), top);
      ctx.lineTo(x(plot.firstReturnDays), top + h);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (plot.nowDays !== null && plot.nowDays > plot.days[0] && plot.nowDays < plot.days[1]) {
      ctx.strokeStyle = tone('--tde-now');
      ctx.beginPath();
      ctx.moveTo(x(plot.nowDays), top);
      ctx.lineTo(x(plot.nowDays), top + h);
      ctx.stroke();
    }

    // The law, then the measured rate over it.
    ctx.strokeStyle = tone('--tde-law');
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    plot.law.forEach((p, i) => (i === 0 ? ctx.moveTo(x(p.days), y(p.rate)) : ctx.lineTo(x(p.days), y(p.rate))));
    ctx.stroke();
    ctx.fillStyle = tone('--tde-measured');
    for (const p of plot.measured) {
      const px = x(p.days);
      const py = y(p.rate);
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, 2 * Math.PI);
      ctx.fill();
    }
  });
  return <canvas ref={ref} class="tde-plot" role="img" aria-label={label} style={{ height: `${height}px` }} />;
}

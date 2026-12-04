// The small live drawings that make a group explain itself: an envelope's shape, the filter's
// response curve, an oscillator's or LFO's waveform. Drawn on a canvas from parameter values
// alone, so they move while a knob turns and need no audio.
//
// Before changing it: colours come from the theme tokens resolved on the canvas itself (so the
// track's hue applies), geometry from helpers.ts. A drawing is redrawn only when its values or
// its size change, never on a timer.

import { useLayoutEffect, useRef } from 'preact/hooks';
import { type ParamSpec, formatParam, paramValue } from '../../contracts';
import { type DisplayKind, envelopePoints, filterResponseDb, hitPoints, logFrequencies, waveSample } from './helpers';

interface Palette {
  hue: string;
  dim: string;
  rule: string;
  faint: string;
  well: string;
}

function palette(el: Element): Palette {
  const cs = getComputedStyle(el);
  const get = (n: string) => cs.getPropertyValue(n).trim();
  return { hue: get('--hue'), dim: get('--hue-dim'), rule: get('--rule-strong'), faint: get('--text-faint'), well: get('--s2') };
}

/** A canvas sized to its box at the device's pixel ratio, redrawn when `key` or its size changes. */
function Scope({ draw, drawKey, label, class: cls }: { draw: (ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette) => void; drawKey: string; label: string; class?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const paint = () => {
    const c = ref.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.round(r.width * dpr);
    const h = Math.round(r.height * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    drawRef.current(ctx, r.width, r.height, palette(c));
  };
  useLayoutEffect(paint, [drawKey]);
  useLayoutEffect(() => {
    const c = ref.current;
    if (!c || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => paint());
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  return <canvas ref={ref} class={`agp-scope ${cls ?? ''}`} role="img" aria-label={label} />;
}

const PAD = 4;

function grid(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette, cols: number) {
  ctx.strokeStyle = p.rule;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 1; i < cols; i++) {
    const x = Math.round((i / cols) * w) + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function strokeAndFill(ctx: CanvasRenderingContext2D, pts: [number, number][], baseY: number, p: Palette) {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], baseY);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(pts[pts.length - 1]![0], baseY);
  ctx.closePath();
  ctx.fillStyle = p.dim;
  ctx.globalAlpha = 0.55;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = p.hue;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function spec(specs: readonly ParamSpec[], id: string): ParamSpec | undefined {
  return specs.find((s) => s.id === id);
}

function val(specs: readonly ParamSpec[], values: Readonly<Record<string, number>>, id: string | undefined, fallback: number): number {
  if (!id) return fallback;
  const s = spec(specs, id);
  return s ? paramValue(s, values) : fallback;
}

function text(specs: readonly ParamSpec[], values: Readonly<Record<string, number>>, id: string): string {
  const s = spec(specs, id);
  return s ? formatParam(s, paramValue(s, values)) : '';
}

export interface DisplayProps {
  display: DisplayKind;
  specs: readonly ParamSpec[];
  values: Readonly<Record<string, number>>;
  /** What the drawing shows, for its accessible name ("Amp envelope"). */
  title: string;
  class?: string;
}

/** The drawing a group's DisplayKind asks for. */
export function Display({ display, specs, values, title, class: cls }: DisplayProps) {
  if (display.kind === 'env') {
    const a = val(specs, values, display.a, 0.01);
    const d = val(specs, values, display.d, 0.3);
    const s = val(specs, values, display.s, 0.5);
    const r = val(specs, values, display.r, 0.3);
    const label = `${title} shape: attack ${text(specs, values, display.a)}, decay ${text(specs, values, display.d)}, sustain ${text(specs, values, display.s)}, release ${text(specs, values, display.r)}`;
    return (
      <Scope
        class={cls}
        label={label}
        drawKey={`${a}|${d}|${s}|${r}`}
        draw={(ctx, w, h, p) => {
          const pts = envelopePoints(a, d, s, r).map(([x, y]) => [PAD + x * (w - 2 * PAD), h - PAD - y * (h - 2 * PAD)] as [number, number]);
          grid(ctx, w, h, p, 4);
          strokeAndFill(ctx, pts, h - PAD, p);
          // Joints of the four stages.
          ctx.fillStyle = p.hue;
          const joints = [pts[1], pts[pts.length / 2 | 0], pts[pts.length - 1]];
          for (const j of joints) if (j) ctx.fillRect(j[0] - 2, j[1] - 2, 4, 4);
        }}
      />
    );
  }
  if (display.kind === 'hit') {
    const ds = spec(specs, display.decay);
    const decay = val(specs, values, display.decay, 0.5);
    const max = ds?.max ?? 2;
    return (
      <Scope
        class={cls}
        label={`${title} decay: ${text(specs, values, display.decay)}`}
        drawKey={`${decay}|${max}`}
        draw={(ctx, w, h, p) => {
          grid(ctx, w, h, p, 4);
          const pts = hitPoints(decay, max).map(([x, y]) => [PAD + x * (w - 2 * PAD), h - PAD - y * (h - 2 * PAD)] as [number, number]);
          strokeAndFill(ctx, pts, h - PAD, p);
        }}
      />
    );
  }
  if (display.kind === 'filter') {
    const cutoff = val(specs, values, display.cutoff, 1000);
    const res = val(specs, values, display.res, 0);
    const slope24 = val(specs, values, display.slope, 0) < 0.5;
    const label = `${title} response: cutoff ${text(specs, values, display.cutoff)}, resonance ${text(specs, values, display.res)}`;
    return (
      <Scope
        class={cls}
        label={label}
        drawKey={`${cutoff}|${res}|${slope24}`}
        draw={(ctx, w, h, p) => {
          const top = 18;
          const bottom = -42;
          const freqs = logFrequencies(Math.max(32, Math.round(w / 2)));
          const yOf = (db: number) => PAD + ((top - Math.max(bottom, Math.min(top, db))) / (top - bottom)) * (h - 2 * PAD);
          grid(ctx, w, h, p, 3);
          // 0 dB line.
          ctx.strokeStyle = p.faint;
          ctx.globalAlpha = 0.5;
          ctx.setLineDash([2, 3]);
          ctx.beginPath();
          ctx.moveTo(0, Math.round(yOf(0)) + 0.5);
          ctx.lineTo(w, Math.round(yOf(0)) + 0.5);
          ctx.stroke();
          // Cutoff marker.
          const xc = PAD + (Math.log(cutoff / 20) / Math.log(1000)) * (w - 2 * PAD);
          ctx.beginPath();
          ctx.moveTo(Math.round(xc) + 0.5, 0);
          ctx.lineTo(Math.round(xc) + 0.5, h);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
          const pts = freqs.map((f, i) => [PAD + (i / (freqs.length - 1)) * (w - 2 * PAD), yOf(filterResponseDb(cutoff, res, slope24, f))] as [number, number]);
          strokeAndFill(ctx, pts, h - PAD, p);
        }}
      />
    );
  }
  const shapeSpec = spec(specs, display.shape);
  const shape = shapeSpec ? (shapeSpec.options?.[Math.round(paramValue(shapeSpec, values))] ?? 'Sine') : 'Sine';
  const pw = val(specs, values, display.pw, 0.5);
  return (
    <Scope
      class={cls}
      label={`${title} waveform: ${shape}`}
      drawKey={`${shape}|${pw}`}
      draw={(ctx, w, h, p) => {
        grid(ctx, w, h, p, 2);
        ctx.strokeStyle = p.faint;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(0, Math.round(h / 2) + 0.5);
        ctx.lineTo(w, Math.round(h / 2) + 0.5);
        ctx.stroke();
        ctx.globalAlpha = 1;
        const n = Math.max(64, Math.round(w));
        const amp = (h - 2 * PAD - 4) / 2;
        const pts: [number, number][] = [];
        for (let i = 0; i <= n; i++) {
          const ph = (i / n) * 2;
          pts.push([PAD + (i / n) * (w - 2 * PAD), h / 2 - amp * waveSample(shape, ph, pw)]);
        }
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.strokeStyle = p.hue;
        ctx.lineWidth = 2;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }}
    />
  );
}

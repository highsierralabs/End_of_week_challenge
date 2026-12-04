// The canvas plumbing both editors share: a canvas sized to its box at the device pixel ratio and
// redrawn at most once a frame when asked, the theme colours resolved for drawing, and the
// pointer kind (fine or coarse) the layout adapts to.
//
// Before changing it: drawing happens only after request() (the views call it when their data
// changed), never on a timer, so an idle editor costs nothing. Colours are read from the theme
// tokens once, and again only when the document's theme attributes change: never per frame.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { type TrackRole } from '../../contracts';
import { readToken, roleColors } from '../kit';

export interface Palette {
  s1: string;
  s2: string;
  s3: string;
  s4: string;
  groundDeep: string;
  rule: string;
  ruleStrong: string;
  ruleBright: string;
  text: string;
  textDim: string;
  textFaint: string;
  textOnHue: string;
  scrim: string;
  focus: string;
  accent: string;
  danger: string;
  hue: string;
  hueDim: string;
  hueGlow: string;
  fontUi: string;
  fontMono: string;
  fontDisplay: string;
}

export function readPalette(role: TrackRole): Palette {
  const r = roleColors(role);
  const t = (n: string) => readToken(n);
  return {
    s1: t('--s1'),
    s2: t('--s2'),
    s3: t('--s3'),
    s4: t('--s4'),
    groundDeep: t('--ground-deep'),
    rule: t('--rule'),
    ruleStrong: t('--rule-strong'),
    ruleBright: t('--rule-bright'),
    text: t('--text'),
    textDim: t('--text-dim'),
    textFaint: t('--text-faint'),
    textOnHue: t('--text-on-hue'),
    scrim: t('--scrim'),
    focus: t('--focus'),
    accent: t('--accent'),
    danger: t('--danger'),
    hue: r.base,
    hueDim: r.dim,
    hueGlow: r.glow,
    fontUi: t('--font-ui'),
    fontMono: t('--font-mono'),
    fontDisplay: t('--font-display'),
  };
}

/** The palette for a role, re-read when the document's class, style or theme attribute changes. */
export function usePalette(role: TrackRole): Palette {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const obs = new MutationObserver(() => setVersion((v) => v + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    return () => obs.disconnect();
  }, []);
  const cache = useRef<{ key: string; palette: Palette } | null>(null);
  const key = `${role}:${version}`;
  if (cache.current?.key !== key) cache.current = { key, palette: readPalette(role) };
  return cache.current.palette;
}

/** True on a coarse pointer (a phone or tablet): bigger rows and cells. */
export function useCoarse(): boolean {
  const query = '(pointer: coarse)';
  const [coarse, setCoarse] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const on = () => setCoarse(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return coarse;
}

export interface Surface {
  canvasRef: { current: HTMLCanvasElement | null };
  /** Ask for a redraw on the next frame (several asks make one draw). */
  request: () => void;
  /** CSS pixel size of the canvas, as last measured. */
  size: { current: { w: number; h: number } };
}

/**
 * A canvas that fills its CSS box at the device pixel ratio. `draw` gets a context already scaled
 * so it draws in CSS pixels; it is called after request(), after a resize and on a DPR change.
 */
export function useSurface(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, onResize?: (w: number, h: number) => void): Surface {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const resizeRef = useRef(onResize);
  resizeRef.current = onResize;
  const size = useRef({ w: 0, h: 0 });
  const frame = useRef(0);

  const paint = useCallback(() => {
    const c = canvasRef.current;
    if (!c || size.current.w <= 0 || size.current.h <= 0) return;
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const pw = Math.round(size.current.w * dpr);
    const ph = Math.round(size.current.h * dpr);
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawRef.current(ctx, size.current.w, size.current.h);
  }, []);

  const request = useCallback(() => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      paint();
    });
  }, [paint]);

  useLayoutEffect(() => {
    const c = canvasRef.current;
    if (!c) return undefined;
    const measure = () => {
      const r = c.getBoundingClientRect();
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      if (w === size.current.w && h === size.current.h) return false;
      size.current = { w, h };
      resizeRef.current?.(w, h);
      return true;
    };
    measure();
    paint();
    const ro = new ResizeObserver(() => {
      // Draw at once: resizing a canvas clears it, and waiting a frame would flash.
      if (measure()) paint();
    });
    ro.observe(c);
    let mq: MediaQueryList | null = null;
    const onDpr = () => {
      paint();
      watchDpr();
    };
    const watchDpr = () => {
      mq?.removeEventListener('change', onDpr);
      mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      mq.addEventListener('change', onDpr);
    };
    watchDpr();
    return () => {
      ro.disconnect();
      mq?.removeEventListener('change', onDpr);
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [paint]);

  return { canvasRef, request, size };
}

/** A colour with an alpha, from a #rrggbb token; other forms are returned as they are. */
export function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color.trim());
  if (!m) return color;
  return `rgba(${parseInt(m[1]!, 16)}, ${parseInt(m[2]!, 16)}, ${parseInt(m[3]!, 16)}, ${alpha})`;
}

/** A rounded rectangle path (roundRect where the browser has it). */
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, rr);
  else ctx.rect(x, y, w, h);
}

/** Runs `tick` every animation frame while mounted (for the playhead); it touches no signals. */
export function useFrameLoop(tick: (() => void) | null): void {
  const ref = useRef(tick);
  ref.current = tick;
  const active = tick !== null;
  useEffect(() => {
    if (!active) return undefined;
    let id = 0;
    const loop = () => {
      ref.current?.();
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [active]);
}

/** Scroll the nearest scrollable ancestor (or the page) by dy: a two-finger drag on a grid. */
export function scrollAncestor(el: Element, dx: number, dy: number): void {
  let p = el.parentElement;
  while (p) {
    const s = getComputedStyle(p);
    const canY = /(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight;
    const canX = /(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth;
    if (canY || canX) {
      p.scrollBy(canX ? dx : 0, canY ? dy : 0);
      return;
    }
    p = p.parentElement;
  }
  window.scrollBy(dx, dy);
}

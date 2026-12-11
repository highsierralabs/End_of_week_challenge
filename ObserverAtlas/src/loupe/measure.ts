import { DAY } from '../contracts.ts';
import type { Planet } from '../contracts.ts';
import { calendarAngle } from '../tabletop/calendar.ts';
import { unproject } from '../tabletop/projection.ts';
import type { Quad, XY } from '../tabletop/projection.ts';

export const SUN: XY = { x: 320, y: 320 };
const fiducialStart = 40,
  fiducialSpan = 560,
  rad = Math.PI / 180;
const wrap = (v: number) => ((v % 360) + 360) % 360;
export function paperMap(quad: Quad) {
  const [a, b, c, d] = quad;
  const dx1 = b.x - c.x,
    dx2 = d.x - c.x,
    dy1 = b.y - c.y,
    dy2 = d.y - c.y;
  const qx = a.x - b.x + c.x - d.x,
    qy = a.y - b.y + c.y - d.y,
    det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(det) < 1e-9) return null;
  const g = (qx * dy2 - dx2 * qy) / det,
    h = (dx1 * qy - qx * dy1) / det;
  const bx = b.x - a.x + g * b.x,
    by = b.y - a.y + g * b.y,
    dx = d.x - a.x + h * d.x,
    dy = d.y - a.y + h * d.y;
  function forward(p: XY): XY {
    const u = (p.x - fiducialStart) / fiducialSpan,
      v = (p.y - fiducialStart) / fiducialSpan,
      k = 1 + g * u + h * v;
    return { x: (a.x + bx * u + dx * v) / k, y: (a.y + by * u + dy * v) / k };
  }
  function inverse(p: XY): XY | null {
    const uv = unproject(p, quad);
    return uv
      ? { x: fiducialStart + fiducialSpan * uv.x, y: fiducialStart + fiducialSpan * uv.y }
      : null;
  }
  function pixelScale(p: XY): number {
    const u = (p.x - fiducialStart) / fiducialSpan,
      v = (p.y - fiducialStart) / fiducialSpan,
      k = (1 + g * u + h * v) * fiducialSpan;
    const hit = forward(p);
    const xu = (bx - g * hit.x) / k,
      yu = (by - g * hit.y) / k,
      xv = (dx - h * hit.x) / k,
      yv = (dy - h * hit.y) / k;
    // The square root of the local area scale gives one honest magnification for a rectified, foreshortened plate.
    return Math.sqrt(Math.abs(xu * yv - xv * yu));
  }
  return { forward, inverse, pixelScale };
}
export type PaperMap = NonNullable<ReturnType<typeof paperMap>>;
export function bounded(p: XY): XY {
  const x = p.x - 320,
    y = p.y - 320,
    r = Math.hypot(x, y);
  return r > 315.5 ? { x: 320 + (x * 315.5) / r, y: 320 + (y * 315.5) / r } : p;
}
export function polar(radius: number, deg: number): XY {
  return { x: 320 + radius * Math.cos(deg * rad), y: 320 - radius * Math.sin(deg * rad) };
}
export function calendarTick(p: XY, time: number): number {
  const year = new Date(time).getUTCFullYear(),
    start = Date.UTC(year, 0, 1),
    days = (Date.UTC(year + 1, 0, 1) - start) / DAY;
  const clockwise = Math.atan2(p.x - 320, 320 - p.y) / rad;
  const index = Math.round((wrap(calendarAngle(time) - clockwise) * days) / 360) % days;
  return start + index * DAY;
}
export function adjacentMark(p: XY, time: number, reading: Reading, step: -1 | 1): XY | null {
  if (reading.kind === 'calendar') {
    const y = new Date(time).getUTCFullYear(),
      start = Date.UTC(y, 0, 1),
      len = (Date.UTC(y + 1, 0, 1) - start) / DAY;
    const day = (Math.round((reading.date - start) / DAY) + step + len) % len;
    return polar(309, 90 + (360 * day) / len - calendarAngle(time));
  }
  if (reading.kind === 'degree') return polar(262, reading.degree + step);
  if (reading.kind === 'sign')
    return polar(Math.hypot(p.x - 320, p.y - 320), reading.degree + 30 * step);
  return null;
}
export interface Medal extends XY {
  name: Planet;
  radius: number;
}
export interface RuleMarks {
  sunRadius: number;
  witness: (XY & { degree: number }) | null;
  inset: { x: number; y: number; width: number; height: number } | null;
}
export type Reading =
  | { kind: 'sun' }
  | { kind: 'world'; name: Planet }
  | { kind: 'calendar'; date: number }
  | { kind: 'degree'; degree: number }
  | { kind: 'sign'; name: string; degree: number }
  | { kind: 'paper'; degree: number }
  | { kind: 'witness'; degree: number }
  | { kind: 'inset' };
const signs = [
  'Aries',
  'Taurus',
  'Gemini',
  'Cancer',
  'Leo',
  'Virgo',
  'Libra',
  'Scorpio',
  'Sagittarius',
  'Capricorn',
  'Aquarius',
  'Pisces',
];
export function readPaper(
  p: XY,
  time: number,
  medals: readonly Medal[],
  rule?: RuleMarks,
): Reading {
  const r = Math.hypot(p.x - 320, p.y - 320),
    deg = wrap(Math.atan2(320 - p.y, p.x - 320) / rad);
  if (rule?.inset) {
    const b = rule.inset;
    if (p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height)
      return { kind: 'inset' };
  }
  const witness = rule?.witness;
  if (witness && Math.hypot(p.x - witness.x, p.y - witness.y) <= 6)
    return { kind: 'witness', degree: witness.degree };
  if (r >= 298.5) return { kind: 'calendar', date: calendarTick(p, time) };
  if (r >= 268.5) return { kind: 'sign', name: signs[Math.floor(deg / 30)], degree: deg };
  if (r >= 247) return { kind: 'degree', degree: Math.round(deg) % 360 };
  let chosen: Medal | undefined,
    nearest = Infinity;
  for (const m of medals) {
    const d = Math.hypot(m.x - p.x, m.y - p.y);
    if (d <= m.radius + (rule ? 0.8 : 3) && d < nearest) {
      chosen = m;
      nearest = d;
    }
  }
  if (chosen) return { kind: 'world', name: chosen.name };
  if (r <= (rule?.sunRadius ?? 34.5)) return { kind: 'sun' };
  return { kind: 'paper', degree: deg };
}
export function dock(w: number, h: number, size: number, focus: XY, previous: number) {
  const pad = Math.min(9, w * 0.02),
    a = size / 2 + pad;
  const points = [
    { x: a, y: a },
    { x: w - a, y: a },
    { x: a, y: h - a },
    { x: w - a, y: h - a },
  ];
  const distance = (i: number) => Math.hypot(focus.x - points[i].x, focus.y - points[i].y);
  let index = previous;
  if (index < 0 || distance(index) < size * 0.66 + 6) {
    index = points.reduce((best, _, i) => (distance(i) > distance(best) ? i : best), 0);
  }
  return { index, centre: points[index] };
}

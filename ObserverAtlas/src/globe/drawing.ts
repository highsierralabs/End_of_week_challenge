import type { Planet, Sight, Star } from '../contracts.ts';
import { asterisms } from '../sky/asterisms.ts';
import { greatCircle } from '../chart/model.ts';
import type { Direction, Field } from '../register-map/geometry.ts';
import { board, cradle, drawEngravings, horizonRing, stud } from './craft.ts';
import type { Engraving } from './craft.ts';
import { RAD, ecliptic, frame, sample, vector, visibleChord } from './geometry.ts';
import type { Frame, Point, Side, Vec } from './geometry.ts';

type Ctx = CanvasRenderingContext2D;
export interface Span {
  points: { t: number; v: Vec }[];
  stations: Vec[];
}
export interface GlobeInk {
  aim: Direction;
  side: Side;
  field: Field;
  symbol: string;
  globeStars: readonly { star: Star; v: Vec }[];
  selectedStar: Star | null;
  sight: Sight | null;
  planet: Planet;
  time: number;
  trail: Span | null;
  engravings: readonly Engraving[];
  showArt: boolean;
  rearGrid: boolean;
  zoom: number;
}
export interface CanvasPlane {
  cx: number;
  cy: number;
  r: number;
}
export interface Drawing {
  marks: { x: number; y: number; item: Star }[];
  plane: CanvasPlane;
  underBrass: (x: number, y: number) => boolean;
}
const tau = 2 * Math.PI;
const parallels = Array.from({ length: 11 }, (_, i) =>
  sample(0, 360, 3, (ra) => vector({ ra, dec: (i - 5) * 15 })),
);
const meridians = Array.from({ length: 24 }, (_, i) =>
  sample(-90, 90, 3, (dec) => vector({ ra: i * 15, dec })),
);
const eclipticLine = sample(0, 360, 2, ecliptic);
const joins = asterisms.map(([a, b]) => greatCircle(a, b).map(vector));
const regionLines = new WeakMap<Field, Vec[][]>();
function boundaries(field: Field) {
  let lines = regionLines.get(field);
  if (!lines) {
    lines = field.loops.map((loop) => (loop.length ? [...loop, loop[0]].map(vector) : []));
    regionLines.set(field, lines);
  }
  return lines;
}
export function globePlane(w: number, h: number, zoom = 1): CanvasPlane {
  const r = Math.min(w * 0.408, (h - 26) / 2.47);
  return { cx: w / 2, cy: (h - 2.37 * r) / 2 + 1.04 * r, r: r * zoom };
}
function path(c: Ctx, lines: readonly (readonly Vec[])[], f: Frame, p: CanvasPlane, back = false) {
  c.beginPath();
  for (const run of lines) {
    if (run.length < 2) continue;
    let a = f.project(run[0]),
      continuing = false;
    for (let i = 1; i < run.length; i++) {
      const b = f.project(run[i]),
        part = visibleChord(a, b, back);
      if (part) {
        const [u, v] = part;
        if (!continuing) c.moveTo(p.cx + p.r * u.x, p.cy + p.r * u.y);
        c.lineTo(p.cx + p.r * v.x, p.cy + p.r * v.y);
      }
      continuing = Boolean(part && (back ? b.z < 0 : b.z >= 0));
      a = b;
    }
  }
}
function stroke(
  c: Ctx,
  lines: readonly (readonly Vec[])[],
  f: Frame,
  p: CanvasPlane,
  ink: string,
  width: number,
  back = false,
) {
  path(c, lines, f, p, back);
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.stroke();
}
function globeBody(c: Ctx, p: CanvasPlane, side: Side) {
  const { cx, cy, r } = p;
  const body = c.createRadialGradient(
    cx - 0.4 * r,
    cy - 0.4 * r,
    0.045 * r,
    cx + 0.14 * r,
    cy + 0.1 * r,
    1.22 * r,
  );
  if (side === 'outside') {
    body.addColorStop(0, '#ffefc7');
    body.addColorStop(0.32, '#e9d5a6');
    body.addColorStop(0.64, '#d6bf91');
    body.addColorStop(0.84, '#b6a178');
    body.addColorStop(0.97, '#897956');
    body.addColorStop(1, '#736344');
  } else {
    body.addColorStop(0, '#142e43');
    body.addColorStop(0.62, '#203f51');
    body.addColorStop(0.85, '#314f59');
    body.addColorStop(1, '#536361');
  }
  c.fillStyle = body;
  c.beginPath();
  c.arc(cx, cy, r, 0, tau);
  c.fill();
  c.strokeStyle = '#4c503b';
  c.lineWidth = 2;
  c.stroke();
}
function globeMount(c: Ctx, p: CanvasPlane, f: Frame, aim: Direction, front: boolean) {
  const { cx, cy, r } = p;
  // The graduated hoop lies in a celestial meridian plane. Its far arcs pass behind the opaque shell.
  const ringRA = aim.ra + 88;
  const arc = (theta: number, rr: number) => {
    const t = theta * RAD,
      a = ringRA * RAD,
      v: Vec = [Math.cos(a) * Math.cos(t), Math.sin(a) * Math.cos(t), Math.sin(t)];
    const q = f.project(v);
    return { x: cx + rr * r * q.x, y: cy + rr * r * q.y, z: q.z };
  };
  const colors = ['#585038', '#9b804f', '#e4cd92', '#ccb07a', '#927646', '#625238'];
  const radii = [1.017, 1.02, 1.024, 1.044, 1.049, 1.054, 1.058];
  for (let j = 0; j < colors.length; j++) {
    c.beginPath();
    for (let n = 0; n < 360; n += 2) {
      if (arc(n + 1, 1).z >= 0 !== front) continue;
      const a = arc(n, radii[j]),
        b = arc(n + 2, radii[j]),
        d = arc(n, radii[j + 1]),
        e = arc(n + 2, radii[j + 1]);
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.lineTo(e.x, e.y);
      c.lineTo(d.x, d.y);
      c.closePath();
    }
    c.fillStyle = colors[j];
    c.fill();
  }
  c.beginPath();
  for (let k = 0; k < 360; k += 2) {
    const a = arc(k, 1.025),
      b = arc(k, k % 10 === 0 ? 1.05 : 1.039);
    if (a.z >= 0 !== front) continue;
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
  }
  c.strokeStyle = '#615637';
  c.lineWidth = Math.max(0.55, r * 0.003);
  c.stroke();
  for (const n of [90, 270]) {
    const q = arc(n, 1.038);
    if (q.z >= 0 === front) stud(c, q.x, q.y, Math.max(2.6, r * 0.025));
  }
}
function diamond(c: Ctx, x: number, y: number, r: number, stroke: string) {
  c.beginPath();
  c.moveTo(x, y - r);
  c.lineTo(x + r, y);
  c.lineTo(x, y + r);
  c.lineTo(x - r, y);
  c.closePath();
  c.fillStyle = '#294352';
  c.fill();
  c.strokeStyle = stroke;
  c.lineWidth = 1.1;
  c.stroke();
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const clashes = (a: Box, b: Box) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
function lettering(
  c: Ctx,
  p: CanvasPlane,
  marks: { x: number; y: number; item: Star }[],
  chosen: Star | null,
  symbol: string,
  avoid: Box[],
  outside: boolean,
) {
  const size = Math.max(11.5, Math.min(15, p.r * 0.067));
  c.font = 'italic ' + size + 'px "EB Garamond",Georgia';
  const sorted = marks.filter(
    (m) => m.item.name && (m.item.mag < 3.1 || m.item === chosen || m.item.group === symbol),
  );
  sorted.sort(
    (a, b) =>
      Number(b.item === chosen) - Number(a.item === chosen) ||
      Number(b.item.group === symbol) - Number(a.item.group === symbol) ||
      a.item.mag - b.item.mag,
  );
  c.textBaseline = 'middle';
  c.textAlign = 'left';
  const placed: { x: number; y: number }[] = [];
  for (const m of sorted) {
    if (placed.length >= 7) break;
    if (placed.some((o) => Math.hypot(o.x - m.x, o.y - m.y) < p.r * 0.22)) continue;
    const text = m.item.name,
      w = c.measureText(text).width,
      h = size + 2;
    for (const [dx, dy] of [
      [5, -6],
      [5, 8],
      [-w - 5, -7],
      [-w - 5, 8],
    ]) {
      const x = m.x + dx,
        y = m.y + dy,
        box = { x: x - 2, y: y - h / 2, w: w + 4, h };
      const fits = [box.x, box.x + box.w].every((tx) =>
        [box.y, box.y + box.h].every((ty) => Math.hypot(tx - p.cx, ty - p.cy) < p.r - 7),
      );
      if (!fits || avoid.some((b) => clashes(b, box))) continue;
      c.strokeStyle = outside ? '#f2dfb2' : '#183345';
      c.lineWidth = 2.8;
      c.lineJoin = 'round';
      c.strokeText(text, x, y);
      c.fillStyle = outside ? '#253f47' : '#fff1cf';
      c.fillText(text, x, y);
      avoid.push(box);
      placed.push(m);
      break;
    }
  }
}
function stars(c: Ctx, ink: GlobeInk, f: Frame, p: CanvasPlane) {
  const marks: { x: number; y: number; item: Star }[] = [],
    bins: { x: number; y: number }[][] = Array.from({ length: 5 }, () => []);
  for (const { star, v } of ink.globeStars) {
    const q = f.project(v);
    if (q.z < 0) continue;
    const x = p.cx + p.r * q.x,
      y = p.cy + p.r * q.y;
    const bin =
      star.mag < 1.25 ? 0 : star.mag < 2.65 ? 1 : star.mag < 3.85 ? 2 : star.mag < 5 ? 3 : 4;
    bins[bin].push({ x, y });
    marks.push({ x, y, item: star });
  }
  const size = Math.min(1.25, Math.max(0.8, p.r / 190));
  for (let i = 4; i >= 0; i--) {
    c.fillStyle = (
      ink.side === 'outside'
        ? ['#273b42', '#30454d', '#41483e', '#515446', '#66624f']
        : ['#fff0b3', '#f8df9c', '#ead6ac', '#d9ceae', '#c2c2a9']
    )[i];
    c.globalAlpha = [1, 0.98, 0.9, 0.74, 0.61][i];
    const r = [1.78, 1.38, 1.02, 0.77, 0.56][i] * size;
    c.beginPath();
    for (const m of bins[i]) {
      c.moveTo(m.x + r, m.y);
      c.arc(m.x, m.y, r, 0, tau);
    }
    c.fill();
    if (i < 2) {
      c.beginPath();
      for (const { x, y } of bins[i]) {
        c.moveTo(x, y - r * 2.8);
        c.lineTo(x + r * 0.53, y - r * 0.5);
        c.lineTo(x + r * 2.15, y);
        c.lineTo(x + r * 0.5, y + r * 0.55);
        c.lineTo(x, y + r * 2.8);
        c.lineTo(x - r * 0.55, y + r * 0.54);
        c.lineTo(x - r * 2.15, y);
        c.lineTo(x - r * 0.52, y - r * 0.5);
        c.closePath();
      }
      c.fill();
    }
  }
  c.globalAlpha = 1;
  return marks;
}
export function drawGlobe(c: Ctx, w: number, h: number, ink: GlobeInk): Drawing {
  const p = globePlane(w, h, ink.zoom),
    f = frame(ink.aim, ink.side),
    { cx, cy, r } = p;
  const outside = ink.side === 'outside';
  c.clearRect(0, 0, w, h);
  board(c, w, h);
  if (outside) {
    cradle(c, cx, cy, r);
    horizonRing(c, cx, cy, r, false);
    globeMount(c, p, f, ink.aim, false);
  }
  globeBody(c, p, ink.side);
  c.save();
  c.beginPath();
  c.arc(cx, cy, r, 0, tau);
  c.clip();
  if (ink.showArt) drawEngravings(c, ink.engravings, f, cx, cy, r, ink.symbol);
  if (ink.rearGrid) {
    c.setLineDash([2, 4]);
    stroke(c, [...parallels, ...meridians], f, p, outside ? '#665d4957' : '#cfbf9c62', 0.7, true);
    c.setLineDash([]);
  }
  stroke(c, parallels, f, p, outside ? '#6c746e87' : '#bead8375', 0.73);
  stroke(c, meridians, f, p, outside ? '#74785f89' : '#d2bc8b82', 0.72);
  stroke(c, [parallels[5]], f, p, outside ? '#4d6260' : '#d7c79a', 1.18);
  const outlines = boundaries(ink.field);
  c.save();
  for (const loop of outlines)
    if (loop.every((v) => f.project(v).z >= 0)) {
      path(c, [loop], f, p);
      c.fillStyle = '#d5b65a18';
      c.fill();
    }
  c.restore();
  stroke(c, joins, f, p, outside ? '#58757b98' : '#c6cdac91', 0.88);
  stroke(c, outlines, f, p, outside ? '#e8d29c' : '#213d48', 3.1);
  stroke(c, outlines, f, p, outside ? '#8f6a25' : '#e3ba65', 1.65);
  stroke(c, [eclipticLine], f, p, outside ? '#ead4a87a' : '#f7cca674', 2.65);
  c.setLineDash([5, 3]);
  stroke(c, [eclipticLine], f, p, outside ? '#ad5436' : '#ed9670', 1.65);
  c.setLineDash([]);
  const marks = stars(c, ink, f, p);
  const sight = ink.sight ? f.project(vector(ink.sight)) : null;
  let pin: null | { x: number; y: number } = null;
  if (ink.trail) {
    const past = ink.trail.points.filter((v) => v.t < ink.time).map((v) => v.v),
      next = ink.trail.points.filter((v) => v.t > ink.time).map((v) => v.v);
    if (ink.sight) {
      const here = vector(ink.sight);
      past.push(here);
      next.unshift(here);
    }
    stroke(c, [past, next], f, p, outside ? '#e5c68d' : '#25404c', 4.25);
    stroke(c, [past], f, p, outside ? '#324f59' : '#f9df9d', 2.25);
    c.setLineDash([2.5, 2.3]);
    stroke(c, [next], f, p, outside ? '#375560' : '#f7d79b', 1.85);
    c.setLineDash([]);
    for (const v of ink.trail.stations) {
      const q = f.project(v);
      if (q.z >= 0) diamond(c, cx + r * q.x, cy + r * q.y, 2.9, '#f2d393');
    }
  }
  const avoid: Box[] = [];
  if (sight && sight.z >= 0) {
    pin = { x: cx + r * sight.x, y: cy + r * sight.y };
    const { x, y } = pin;
    c.beginPath();
    c.arc(x, y, 5.5, 0, tau);
    c.fillStyle = '#b65e3c';
    c.fill();
    c.strokeStyle = '#fee7ad';
    c.lineWidth = 1.8;
    c.stroke();
    c.beginPath();
    c.arc(x - 1, y - 1.4, 1.5, 0, tau);
    c.fillStyle = '#ffe3a0';
    c.fill();
    c.font = '600 ' + Math.max(11, r * 0.064) + 'px "EB Garamond",Georgia';
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    const width = c.measureText(ink.planet).width;
    const tx = x > cx + r * 0.6 ? x - 9 - width : x + 9;
    c.lineWidth = 3;
    c.strokeStyle = outside ? '#f1dbaf' : '#173746';
    c.strokeText(ink.planet, tx, y - 9);
    c.fillStyle = outside ? '#763b28' : '#ffdfa8';
    c.fillText(ink.planet, tx, y - 9);
    avoid.push({ x: tx - 3, y: y - 18, w: width + 6, h: 17 });
  }
  if (ink.selectedStar) {
    const a = f.project(vector(ink.selectedStar));
    if (a.z >= 0) {
      c.strokeStyle = '#f8d887';
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(cx + r * a.x, cy + r * a.y, 6.25, 0, tau);
      c.stroke();
    }
  }
  lettering(c, p, marks, ink.selectedStar, ink.symbol, avoid, outside);
  c.restore();
  if (outside) {
    globeMount(c, p, f, ink.aim, true);
    horizonRing(c, cx, cy, r, true);
  } else {
    for (const [factor, width] of [
      [1.012, 1.3],
      [1.035, 0.7],
      [1.067, 1.25],
    ]) {
      c.beginPath();
      c.arc(cx, cy, r * factor, 0, tau);
      c.lineWidth = width;
      c.strokeStyle = '#9b8151';
      c.stroke();
    }
    c.beginPath();
    for (let i = 0; i < 360; i += 2) {
      const a = i * RAD,
        s = Math.sin(a),
        t = Math.cos(a),
        end = i % 10 === 0 ? 1.06 : 1.043;
      c.moveTo(cx + r * 1.023 * s, cy - r * 1.023 * t);
      c.lineTo(cx + r * end * s, cy - r * end * t);
    }
    c.strokeStyle = '#967d52';
    c.lineWidth = 0.7;
    c.stroke();
    c.font = 'italic ' + Math.max(13, r * 0.078) + 'px "EB Garamond",Georgia';
    c.textAlign = 'center';
    c.fillStyle = '#715d42';
    c.fillText('The observer at Earth', cx, cy + r * 1.22);
  }
  c.font = '600 ' + Math.max(11, r * 0.061) + 'px Cinzel,Georgia';
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.fillStyle = '#574d36';
  const delta = Math.min(w / 2 - 11, r * 1.12);
  if (Math.abs(ink.aim.dec) < 89.99999) {
    if (delta < r) {
      c.fillStyle = outside ? '#f2dfb6' : '#294858';
      for (const sx of [-1, 1]) c.fillRect(cx + sx * delta - 9, cy - 9, 18, 18);
    }
    c.fillStyle = delta < r && !outside ? '#f7ddb0' : '#574d36';
    c.fillText(outside ? 'W' : 'E', cx - delta, cy);
    c.fillText(outside ? 'E' : 'W', cx + delta, cy);
  }
  function underBrass(x: number, y: number) {
    if (!outside) return false;
    const sx = (x - cx) / r,
      sy = (y - cy) / r,
      ringY = sy - 0.38;
    if (ringY >= 0) {
      const a = 1.13,
        b = 0.175,
        ell = Math.hypot(sx / a, ringY / b);
      const grad = Math.hypot(sx / (a * a), ringY / (b * b));
      if (grad > 0 && Math.abs((ell * (ell - 1)) / grad) < 0.02) return true;
    }
    const a = (ink.aim.ra + 88) * RAD,
      ca = Math.cos(a),
      sa = Math.sin(a);
    for (let k = 0; k < 360; k += 1) {
      const t = k * RAD,
        ct = Math.cos(t),
        pt = f.project([ca * ct, sa * ct, Math.sin(t)]);
      if (pt.z >= 0 && Math.hypot(sx - 1.037 * pt.x, sy - 1.037 * pt.y) < 0.022) return true;
    }
    return false;
  }
  return { marks, plane: p, underBrass };
}

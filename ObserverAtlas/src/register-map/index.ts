import type { Astronomy, Planet, Sight, Star } from '../contracts.ts';
import { asterisms } from '../sky/asterisms.ts';
import { field, projection } from './geometry.ts';
import type { Direction, Field, XY } from './geometry.ts';
export { region, regionName, findCrossing } from './geometry.ts';

const cx = 280,
  cy = 249,
  r = 210,
  deg = Math.PI / 180;
const short = (n: number) => Number(n.toFixed(2));
const esc = (v: string) =>
  v
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const svgNS = 'http://www.w3.org/2000/svg';
const line = (x1: number, y1: number, x2: number, y2: number) =>
  'M' + short(x1) + ',' + short(y1) + 'L' + short(x2) + ',' + short(y2);
const xy = (p: XY) => short(p.x) + ',' + short(p.y);
const inDisc = (p: XY, margin = 0) => Math.hypot(p.x - cx, p.y - cy) <= r - margin;
interface Mark {
  star: Star;
  p: XY;
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
function screen(f: Field) {
  const map = projection(f.centre).forward;
  return (p: Direction): XY | null => {
    const q = map(p);
    return q ? { x: cx + (r * q.x) / f.radius, y: cy + (r * q.y) / f.radius } : null;
  };
}
/** Only emit short, local strokes; SVG clips the last few pixels at the graticule ends. */
function trace(points: Direction[], project: (p: Direction) => XY | null) {
  let d = '',
    previous: XY | null = null,
    pen = false;
  for (const point of points) {
    const p = project(point);
    if (
      p &&
      previous &&
      (inDisc(p, -25) || inDisc(previous, -25)) &&
      Math.hypot(p.x - previous.x, p.y - previous.y) < r
    ) {
      if (!pen) d += 'M' + xy(previous);
      d += 'L' + xy(p);
      pen = true;
    } else pen = false;
    previous = p;
  }
  return d;
}
const series = (start: number, end: number, step: number, fn: (n: number) => Direction) =>
  Array.from({ length: Math.floor((end - start) / step) + 1 }, (_, i) => fn(start + i * step));
function ecliptic(lon: number): Direction {
  const l = lon * deg,
    e = 23.4392911 * deg;
  return {
    ra: Math.atan2(Math.sin(l) * Math.cos(e), Math.cos(l)) / deg,
    dec: Math.asin(Math.sin(l) * Math.sin(e)) / deg,
  };
}
function rosette(x: number, y: number, angle: number) {
  return (
    '<g transform="translate(' +
    x +
    ' ' +
    y +
    ') rotate(' +
    angle +
    ')" fill="none" stroke="#bd9d64" stroke-width=".8"><path d="M0 31V0H31M5 21V5H21M9 17Q17 17 17 9M0 0L15 15M8 10Q1 19 4 25Q12 21 10 10M10 8Q19 1 25 4Q21 12 10 10"/><circle cx="15" cy="15" r="2.2" fill="#cfaf75"/></g>'
  );
}
function plate(id: string) {
  let ticks = '';
  for (let i = 0; i < 180; i++) {
    const a = i * 2 * deg,
      len = i % 15 === 0 ? 9 : i % 5 === 0 ? 6 : 3;
    ticks += line(
      cx + (r + 9) * Math.sin(a),
      cy - (r + 9) * Math.cos(a),
      cx + (r + 9 + len) * Math.sin(a),
      cy - (r + 9 + len) * Math.cos(a),
    );
  }
  return (
    '<svg xmlns="' +
    svgNS +
    '" viewBox="0 0 560 526" preserveAspectRatio="xMidYMid meet" style="display:block;width:100%;height:auto;touch-action:manipulation;background:#142c39" aria-label="Measured constellation star chart" role="img">' +
    '<defs><clipPath id="' +
    id +
    '"><circle cx="' +
    cx +
    '" cy="' +
    cy +
    '" r="' +
    r +
    '"/></clipPath>' +
    '<radialGradient id="' +
    id +
    'sea"><stop stop-color="#264b59"/><stop offset=".7" stop-color="#1a394b"/><stop offset="1" stop-color="#112b3e"/></radialGradient>' +
    '<linearGradient id="' +
    id +
    'gold" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#997846"/><stop offset=".25" stop-color="#f7db95"/><stop offset=".53" stop-color="#af8a50"/><stop offset=".85" stop-color="#d6b984"/><stop offset="1" stop-color="#8e7046"/></linearGradient>' +
    '<pattern id="' +
    id +
    'etch" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0" stroke="#bad2c0" stroke-width=".45" opacity=".19"/></pattern></defs>' +
    '<rect x="4" y="4" width="552" height="518" fill="none" stroke="#b39665" opacity=".62"/><rect x="8" y="8" width="544" height="510" fill="none" stroke="#b39665" opacity=".32"/>' +
    rosette(16, 16, 0) +
    rosette(544, 16, 90) +
    rosette(544, 510, 180) +
    rosette(16, 510, 270) +
    '<circle cx="' +
    cx +
    '" cy="' +
    cy +
    '" r="' +
    (r + 19) +
    '" stroke="#a88a54" fill="none"/><circle cx="' +
    cx +
    '" cy="' +
    cy +
    '" r="' +
    (r + 13) +
    '" fill="none" stroke="#ad925c" opacity=".48"/>' +
    '<circle cx="' +
    cx +
    '" cy="' +
    cy +
    '" r="' +
    (r + 6) +
    '" fill="none" stroke="url(#' +
    id +
    'gold)" stroke-width="3.6"/><path d="' +
    ticks +
    '" fill="none" stroke="#c3a36b" stroke-width=".9"/>' +
    '<circle cx="' +
    cx +
    '" cy="' +
    cy +
    '" r="' +
    r +
    '" fill="url(#' +
    id +
    'sea)" stroke="#ccb37a" stroke-width="1.75"/>' +
    '<g fill="#e2ca93" font-family="var(--caps,Georgia),serif" font-size="14" text-anchor="middle"><text x="280" y="17">N</text><text x="280" y="493">S</text><text x="38" y="254">E</text><text x="522" y="254">W</text></g>' +
    '<g data-map="fixed" clip-path="url(#' +
    id +
    ')"></g><g data-map="ink" clip-path="url(#' +
    id +
    ')"></g>' +
    '<g data-map="scale" fill="#e8d4a5" font-family="var(--serif,Georgia),serif" font-size="16"></g></svg>'
  );
}
function inkLabel(s: string, p: XY, anchor = 'start', colour = '#f3e8ce', fontSize = 16.5) {
  return (
    '<text x="' +
    short(p.x) +
    '" y="' +
    short(p.y) +
    '" fill="' +
    colour +
    '" text-anchor="' +
    anchor +
    '" font-family="var(--serif,Georgia),serif" font-style="italic" font-size="' +
    fontSize +
    '" stroke="#153244" stroke-width="3.4" stroke-linejoin="round" paint-order="stroke">' +
    esc(s) +
    '</text>'
  );
}
function overlap(a: Box, b: Box) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
function labels(
  marks: Mark[],
  symbol: string,
  focus: Star | null,
  obstacles: Box[],
  fontSize: number,
) {
  let result = '',
    count = 0;
  const named = marks
    .filter((m) => m.star.name && inDisc(m.p, 12))
    .sort(
      (a, b) =>
        Number(b.star === focus) - Number(a.star === focus) ||
        Number(b.star.group === symbol) - Number(a.star.group === symbol) ||
        a.star.mag - b.star.mag,
    );
  for (const { star, p } of named) {
    if (count >= (fontSize > 18 ? 6 : 8)) break;
    const w = star.name.length * fontSize * 0.46 + 2;
    for (const [side, up] of [
      [1, -5],
      [-1, -5],
      [1, fontSize],
      [-1, fontSize],
    ]) {
      const box = {
        x: side > 0 ? p.x + 7 : p.x - 7 - w,
        y: p.y + up - fontSize * 0.79,
        w,
        h: fontSize + 1,
      };
      if (
        !inDisc({ x: box.x, y: box.y }, 4) ||
        !inDisc({ x: box.x + w, y: box.y + box.h }, 4) ||
        obstacles.some((other) => overlap(box, other))
      )
        continue;
      result +=
        '<g data-map-star="' +
        marks.findIndex((m) => m.star === star) +
        '">' +
        inkLabel(
          star.name,
          { x: p.x + 7 * side, y: p.y + up },
          side > 0 ? 'start' : 'end',
          star.group === symbol ? '#f7e8c6' : '#bfd2ca',
          fontSize,
        ) +
        '</g>';
      obstacles.push(box);
      count++;
      break;
    }
  }
  return result;
}
let serial = 0;
export function mountRegionMap(
  host: HTMLElement,
  astro: Astronomy,
  onStar: (s: Star | null) => void,
) {
  const id = 'reg-sky-' + ++serial;
  host.innerHTML = plate(id);
  const svg = host.querySelector('svg')!,
    fixed = svg.querySelector('[data-map="fixed"]')!,
    ink = svg.querySelector('[data-map="ink"]')!,
    scale = svg.querySelector('[data-map="scale"]')!;
  svg.style.cursor = 'crosshair';
  let current = '',
    f: Field | null = null,
    marks: Mark[] = [],
    focus: Star | null = null,
    sight: Sight | null = null,
    planet: Planet = 'Mars';
  let fontSize = 16.5;
  function engrave(symbol: string, model: Field) {
    const project = screen(model);
    const boundary = model.loops
      .map((loop) => 'M' + loop.map((d) => xy(project(d)!)).join('L') + 'Z')
      .join('');
    let grid = '',
      joins = '';
    for (let ra = 0; ra < 360; ra += 15)
      grid += trace(
        series(-90, 90, 1, (dec) => ({ ra, dec })),
        project,
      );
    for (let dec = -80; dec <= 80; dec += 10)
      grid += trace(
        series(0, 360, 1, (ra) => ({ ra, dec })),
        project,
      );
    for (const [a, b] of asterisms) {
      const p = project(a),
        q = project(b);
      if (p && q && (inDisc(p, -20) || inDisc(q, -20)) && Math.hypot(q.x - p.x, q.y - p.y) < r)
        joins += line(p.x, p.y, q.x, q.y);
    }
    let points = '',
      rays = '';
    marks = [];
    for (const star of astro.stars) {
      const p = project(star);
      if (!p || !inDisc(p, 1)) continue;
      marks.push({ star, p });
      const size = Math.max(0.77, 3.15 - 0.44 * star.mag),
        bright = star.mag < 2.25,
        alpha = star.group === symbol ? 1 : 0.74;
      points +=
        '<circle cx="' +
        short(p.x) +
        '" cy="' +
        short(p.y) +
        '" r="' +
        short(size) +
        '" fill="' +
        (bright ? '#fff0bd' : '#f5e5bf') +
        '" opacity="' +
        alpha +
        '"/>';
      if (bright) {
        rays +=
          line(p.x - 2 * size, p.y, p.x + 2 * size, p.y) +
          line(p.x, p.y - 2 * size, p.x, p.y + 2 * size);
      }
    }
    const eclip = trace(series(0, 360, 1, ecliptic), project);
    fixed.innerHTML =
      '<path d="' +
      boundary +
      '" fill="#70968d" fill-opacity=".23"/><path d="' +
      boundary +
      '" fill="url(#' +
      id +
      'etch)"/>' +
      '<path d="' +
      grid +
      '" fill="none" stroke="#bbbfad" stroke-opacity=".23" stroke-width=".7"/>' +
      '<path d="' +
      boundary +
      '" fill="none" stroke="#0d2636" stroke-width="3"/><path data-map-boundary="" d="' +
      boundary +
      '" fill="none" stroke="#dbb681" stroke-width="1.65" stroke-linejoin="round"/>' +
      '<path d="' +
      eclip +
      '" fill="none" stroke="#ed9875" stroke-width="1.75" stroke-dasharray="7 4"/>' +
      '<path d="' +
      joins +
      '" fill="none" stroke="#d6c799" stroke-opacity=".65" stroke-width="1"/>' +
      '<path d="' +
      rays +
      '" fill="none" stroke="#f4dca2" stroke-width=".83"/>' +
      points;
    const radiusDegrees = (2 * Math.atan(model.radius / 2)) / deg;
    const step = [1, 2, 5, 10, 15, 20, 30].filter((n) => n <= radiusDegrees * 0.42).at(-1) ?? 1;
    const length = (4 * r * Math.tan((step * deg) / 4)) / model.radius;
    scale.innerHTML =
      '<g stroke="#d5bb82" fill="none"><path d="' +
      line(35, 493, 35 + length, 493) +
      line(35, 489, 35, 497) +
      line(35 + length, 489, 35 + length, 497) +
      '"/></g>' +
      '<text x="35" y="480">' +
      step +
      '° at centre</text><g font-size="16"><path d="M414 465h21" stroke="#dbb681" stroke-width="2"/><text x="440" y="470">IAU boundary</text><path d="M414 485h21" stroke="#ed9875" stroke-width="2" stroke-dasharray="6 3"/><text x="440" y="490">Ecliptic</text></g>' +
      '<g text-anchor="middle" font-size="14" letter-spacing=".5"><text x="280" y="513">J2000 · STEREOGRAPHIC · ' +
      short(2 * radiusDegrees).toFixed(1) +
      '° FIELD</text></g>';
  }
  function mark() {
    if (!f) return;
    const project = screen(f),
      target = sight ? project(sight) : null,
      chosen = focus ? project(focus) : null;
    const occupied: Box[] = marks
      .filter((m) => m.star.mag < 2.4 || m.star === focus)
      .map(({ p }) => ({ x: p.x - 4, y: p.y - 4, w: 8, h: 8 }));
    let accent = '';
    if (target && inDisc(target)) {
      const { x, y } = target,
        size = 8;
      occupied.push({ x: x - 12, y: y - 11, w: 24, h: 22 });
      const right = x < cx + 90;
      const anchor = { x: x + (right ? 12 : -12), y: y + 6 };
      if (inDisc({ x: anchor.x + (right ? 1 : -1) * planet.length * 8, y: anchor.y }, 4)) {
        occupied.push({
          x: right ? anchor.x : anchor.x - planet.length * 8,
          y: anchor.y - 14,
          w: planet.length * 8,
          h: 18,
        });
        accent += inkLabel(planet, anchor, right ? 'start' : 'end', '#ffd2a1', fontSize);
      }
      accent +=
        '<g data-map-target="' +
        planet +
        '" stroke="#ffbd8a" fill="none"><circle cx="' +
        short(x) +
        '" cy="' +
        short(y) +
        '" r="' +
        size +
        '"/><circle cx="' +
        short(x) +
        '" cy="' +
        short(y) +
        '" r="3.3" fill="#ed9364" stroke="#482d29"/><path d="' +
        line(x - 12, y, x - 7, y) +
        line(x + 7, y, x + 12, y) +
        line(x, y - 12, x, y - 7) +
        line(x, y + 7, x, y + 12) +
        '"/></g>';
    }
    if (chosen && inDisc(chosen)) {
      const { x, y } = chosen;
      accent +=
        '<g data-map-focus="" fill="none" stroke="#fbdd88" stroke-width="1.2"><circle cx="' +
        short(x) +
        '" cy="' +
        short(y) +
        '" r="7.5"/><circle cx="' +
        short(x) +
        '" cy="' +
        short(y) +
        '" r="11.3" stroke-dasharray="2 5"/></g>';
    }
    ink.innerHTML = labels(marks, current, focus, occupied, fontSize) + accent;
  }
  function show(symbol: string, next: Sight | null, world: Planet, star: Star | null = null) {
    sight = next;
    planet = world;
    focus = star;
    if (current !== symbol || !f) {
      current = symbol;
      f = field(symbol);
      if (!f) {
        fixed.replaceChildren();
        ink.replaceChildren();
        scale.textContent = 'Region unavailable';
        marks = [];
        return;
      }
      svg.setAttribute(
        'aria-label',
        f.name +
          ' · stereographic star field, north up and east left. The gold outline is the IAU boundary. The dashed red curve is the ecliptic.',
      );
      engrave(symbol, f);
    }
    mark();
  }
  function click(ev: MouseEvent) {
    if (!f) return;
    const label = (ev.target as Element).closest('[data-map-star]');
    if (label) {
      focus = marks[Number(label.getAttribute('data-map-star'))].star;
      mark();
      onStar(focus);
      return;
    }
    const transform = svg.getScreenCTM();
    if (!transform) return;
    const point = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(transform.inverse());
    if (!inDisc(point)) return;
    let closest: Mark | null = null,
      best = Math.min(26, 10 / Math.max(0.1, Math.hypot(transform.a, transform.b)));
    for (const item of marks) {
      const d = Math.hypot(item.p.x - point.x, item.p.y - point.y);
      if (d < best) {
        best = d;
        closest = item;
      }
    }
    focus = closest?.star ?? null;
    mark();
    onStar(focus);
  }
  svg.addEventListener('click', click);
  const resize = new ResizeObserver(([entry]) => {
    const width = entry.contentRect.width;
    if (!width) return;
    const next = Math.max(16.5, Math.min(23, (11.5 * 560) / width));
    if (next !== fontSize) {
      fontSize = next;
      mark();
    }
  });
  resize.observe(host);
  return {
    show,
    destroy() {
      resize.disconnect();
      svg.removeEventListener('click', click);
      host.replaceChildren();
      marks = [];
      f = null;
    },
  };
}

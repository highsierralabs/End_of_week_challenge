import { DAY } from '../contracts.ts';
import type { Star } from '../contracts.ts';
import { gridStep, wrapAngle } from './model.ts';
import type { Point, Projection, Trail } from './model.ts';

const SVG = 'http://www.w3.org/2000/svg';
type SvgTag = keyof SVGElementTagNameMap;
export function svg<K extends SvgTag>(
  tag: K,
  attrs: Record<string, string | number> = {},
  content?: string,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (content !== undefined) el.textContent = content;
  return el;
}
export const ink = (n: number) => Number(n.toFixed(2));
export function pathD(points: readonly Point[]) {
  return points.map((p, i) => (i ? 'L' : 'M') + ink(p.x) + ' ' + ink(p.y)).join(' ');
}
function line(
  layer: SVGElement,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  attrs: Record<string, string | number> = {},
) {
  layer.append(svg('line', { x1, y1, x2, y2, ...attrs }));
}

export const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
export const fullDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export class Labels {
  used: Box[] = [];
  private rect: Projection['rect'];
  private readonly measure: CanvasRenderingContext2D | null;
  private readonly curve: Point[];
  constructor(rect: Projection['rect'], curve: Point[] = []) {
    this.rect = rect;
    this.curve = curve;
    this.measure = document.createElement('canvas').getContext('2d');
  }
  print(
    layer: SVGElement,
    point: Point,
    text: string,
    kind: 'star' | 'station' | 'date',
    preferred: number = 0,
  ) {
    if (this.measure)
      this.measure.font =
        kind === 'star' ? 'italic 13px "EB Garamond", Georgia' : '11px "EB Garamond", Georgia';
    const width = (this.measure?.measureText(text).width ?? text.length * 5.4) + 3;
    const offsets = [
      [5, -5],
      [5, 14],
      [-width - 4, -5],
      [-width - 4, 14],
      [5, -16],
      [-width - 4, -16],
    ];
    const order = Array.from(offsets.keys()).map((i) => (i + preferred) % offsets.length);
    const slots: { dx: number; dy: number; box: Box; crowding: number }[] = [];
    for (const i of order) {
      const [dx, dy] = offsets[i];
      const b = { x: point.x + dx - 1, y: point.y + dy - 10, w: width, h: 14 };
      if (
        b.x < this.rect.x + 3 ||
        b.y < this.rect.y + 2 ||
        b.x + b.w > this.rect.x + this.rect.width - 2 ||
        b.y + b.h > this.rect.y + this.rect.height - 2
      )
        continue;
      if (
        this.used.some(
          (a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h,
        )
      )
        continue;
      const crowding = this.curve.reduce(
        (n, p) =>
          n + Number(p.x > b.x - 1 && p.x < b.x + b.w + 1 && p.y > b.y - 1 && p.y < b.y + b.h + 1),
        0,
      );
      slots.push({ dx, dy, box: b, crowding });
      if (!crowding) break;
    }
    const slot = slots.sort((a, b) => a.crowding - b.crowding)[0];
    if (slot && (!slot.crowding || kind === 'station')) {
      this.used.push(slot.box);
      layer.append(
        svg(
          'text',
          { x: ink(point.x + slot.dx), y: ink(point.y + slot.dy), class: 'sky-letter sky-' + kind },
          text,
        ),
      );
    }
  }
}

function raMark(degrees: number, step: number): string {
  const total = Math.round(wrapAngle(degrees) * 4) % 1440;
  const hours = Math.floor(total / 60),
    minutes = total % 60;
  return step >= 15 || minutes === 0
    ? hours + 'ʰ'
    : hours + 'ʰ' + String(minutes).padStart(2, '0') + 'ᵐ';
}

export function printFrame(
  root: SVGSVGElement,
  proj: Projection,
  id: string,
  width: number,
  height: number,
) {
  const { rect } = proj;
  const defs = svg('defs');
  const clip = svg('clipPath', { id: id + '-clip' });
  clip.append(svg('rect', { x: rect.x, y: rect.y, width: rect.width, height: rect.height }));
  const graduated = svg('radialGradient', { id: id + '-ink', cx: '42%', cy: '34%', r: '76%' });
  for (const [offset, color] of [
    ['0%', '#244b5c'],
    ['66%', '#19394d'],
    ['100%', '#112b40'],
  ]) {
    graduated.append(svg('stop', { offset, 'stop-color': color }));
  }
  const hatch = svg('pattern', {
    id: id + '-hatch',
    width: 4,
    height: 4,
    patternUnits: 'userSpaceOnUse',
  });
  hatch.append(
    svg('path', { d: 'M0 3.5H4', stroke: '#edd39b', 'stroke-opacity': 0.045, 'stroke-width': 0.6 }),
  );
  defs.append(clip, graduated, hatch);
  root.append(
    defs,
    svg('rect', { width, height, fill: 'url(#' + id + '-ink)' }),
    svg('rect', { width, height, fill: 'url(#' + id + '-hatch)' }),
  );
  const ruled = svg('g', { class: 'sky-rules' });
  root.append(ruled);
  for (const inset of [2.5, 5])
    ruled.append(
      svg('rect', {
        x: inset,
        y: inset,
        width: width - 2 * inset,
        height: height - 2 * inset,
        fill: 'none',
        stroke: '#d2b77c',
        'stroke-opacity': inset === 5 ? 0.55 : 0.8,
        'stroke-width': inset === 5 ? 0.55 : 0.8,
      }),
    );
  ruled.append(
    svg('rect', {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      stroke: '#e2cda4',
      'stroke-opacity': 0.38,
      'stroke-width': 0.6,
      fill: 'none',
    }),
  );
  for (const [x, y, xf, yf] of [
    [9, 9, 1, 1],
    [width - 9, 9, -1, 1],
    [9, height - 9, 1, -1],
    [width - 9, height - 9, -1, -1],
  ]) {
    ruled.append(
      svg('path', {
        d: 'M-4 0L0 -3L4 0L0 3Z',
        transform: `translate(${x} ${y}) scale(${xf} ${yf})`,
        fill: '#daca9e',
      }),
    );
  }

  const grid = svg('g', { class: 'sky-grid', 'clip-path': 'url(#' + id + '-clip)' });
  root.append(grid);
  const raSpan = rect.width / proj.pixelsPerRa,
    decSpan = rect.height / proj.pixelsPerDec;
  const raStep = gridStep(
    raSpan,
    Math.max(3, Math.floor(rect.width / 66)),
    [0.25, 0.5, 1.25, 2.5, 3.75, 7.5, 15, 30, 45, 60, 90, 180],
  );
  const decStep = gridStep(
    decSpan,
    Math.max(2, Math.floor(rect.height / 45)),
    [0.25, 0.5, 1, 2, 5, 10, 15, 30, 45],
  );
  for (
    let i = Math.ceil((proj.centreRA - raSpan / 2) / (raStep / 4));
    i <= (proj.centreRA + raSpan / 2) / (raStep / 4);
    i++
  ) {
    const ra = (i * raStep) / 4;
    // For wide inner-planet views, use unwrapped drawing coordinates at the borders.
    const x = ink(rect.x + rect.width / 2 - (ra - proj.centreRA) * proj.pixelsPerRa);
    const major = i % 4 === 0;
    line(ruled, x, rect.y, x, rect.y - (major ? 4 : 2), {
      stroke: '#c9b790',
      'stroke-width': 0.65,
    });
    line(ruled, x, rect.y + rect.height, x, rect.y + rect.height + (major ? 4 : 2), {
      stroke: '#c9b790',
      'stroke-width': 0.65,
    });
    if (major) {
      line(grid, x, rect.y, x, rect.y + rect.height, {
        stroke: '#c5c4a4',
        'stroke-opacity': 0.28,
        'stroke-width': 0.65,
      });
      if (x > rect.x + 15 && x < rect.x + rect.width - 14)
        ruled.append(
          svg(
            'text',
            { class: 'sky-axis', x, y: rect.y + rect.height + 13, 'text-anchor': 'middle' },
            raMark(ra, raStep),
          ),
        );
    }
  }
  for (
    let i = Math.ceil((proj.centreDec - decSpan / 2) / (decStep / 4));
    i <= (proj.centreDec + decSpan / 2) / (decStep / 4);
    i++
  ) {
    const dec = (i * decStep) / 4;
    if (Math.abs(dec) > 90) continue;
    const y = ink(proj.project(proj.centreRA, dec).y);
    const major = i % 4 === 0;
    line(ruled, rect.x, y, rect.x - (major ? 4 : 2), y, {
      stroke: '#c9b790',
      'stroke-width': 0.65,
    });
    line(ruled, rect.x + rect.width, y, rect.x + rect.width + (major ? 4 : 2), y, {
      stroke: '#c9b790',
      'stroke-width': 0.65,
    });
    if (major) {
      line(grid, rect.x, y, rect.x + rect.width, y, {
        stroke: '#c5c4a4',
        'stroke-opacity': 0.28,
        'stroke-width': 0.65,
      });
      if (y > rect.y + 8 && y < rect.y + rect.height - 7)
        ruled.append(
          svg(
            'text',
            { class: 'sky-axis', x: rect.x - 6, y: y + 3, 'text-anchor': 'end' },
            (dec > 0 ? '+' : '') + dec + '°',
          ),
        );
    }
  }
  ruled.append(
    svg('text', { x: rect.x + 1, y: 16, class: 'sky-key' }, '← E'),
    svg(
      'text',
      { x: width / 2, y: 16, class: 'sky-key', 'text-anchor': 'middle' },
      'EQUATORIAL · J2000',
    ),
    svg(
      'text',
      { x: rect.x + rect.width - 1, y: 16, class: 'sky-key', 'text-anchor': 'end' },
      'N ↑',
    ),
  );
  const field = svg('g', { 'clip-path': 'url(#' + id + '-clip)' });
  root.append(field);
  return field;
}

export function plotStars(
  layer: SVGGElement,
  proj: Projection,
  stars: readonly Star[],
  lines: readonly (readonly [Star, Star])[],
) {
  const visible = stars
    .map((star) => ({ star, ...proj.project(star.ra, star.dec) }))
    .filter((p) => proj.contains(p));
  const constellation = svg('path', {
    fill: 'none',
    stroke: '#ccc397',
    'stroke-opacity': 0.41,
    'stroke-width': 0.75,
  });
  let d = '';
  for (const [a, b] of lines) {
    const pa = proj.project(a.ra, a.dec),
      pb = proj.project(b.ra, b.dec);
    if (
      Math.abs(pa.x - pb.x) > 180 * proj.pixelsPerRa ||
      Math.max(pa.x, pb.x) < proj.rect.x ||
      Math.min(pa.x, pb.x) > proj.rect.x + proj.rect.width
    )
      continue;
    d += pathD([pa, pb]);
  }
  constellation.setAttribute('d', d);
  layer.append(constellation);
  // Three combined paths keep even a crowded field inexpensive to print.
  const clusters = ['', '', ''];
  for (const p of visible) {
    const mag = p.star.mag;
    const r = ink(Math.max(0.38, Math.min(2.5, 2.3 - 0.33 * mag)));
    const x = ink(p.x),
      y = ink(p.y);
    const n = mag < 2.8 ? 2 : mag < 4.7 ? 1 : 0;
    clusters[n] += `M${ink(x - r)} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
    if (mag < 2) {
      const rays = r * 2.6;
      clusters[2] += `M${x} ${ink(y - rays)}l.6 ${ink(rays - 0.6)} ${ink(rays - 0.6)} .6 -${ink(rays - 0.6)} .6 -.6 ${ink(rays - 0.6)} -.6 -${ink(rays - 0.6)} -${ink(rays - 0.6)} -.6 ${ink(rays - 0.6)} -.6z`;
    }
  }
  clusters.forEach((d, i) =>
    layer.append(
      svg('path', { d, fill: ['#bfccd0', '#ddddc5', '#f5dc9b'][i], opacity: [0.72, 0.93, 1][i] }),
    ),
  );
  return visible.filter((p) => p.star.name).sort((a, b) => a.star.mag - b.star.mag);
}

export function markDates(field: SVGGElement, proj: Projection, trail: Trail, labels: Labels) {
  const narrow = proj.rect.width < 290;
  for (let i = 1; i < trail.samples.length - 1; i++) {
    const sample = trail.samples[i];
    const date = new Date(sample.time);
    if (date.getUTCDate() !== 1 && (trail.end - trail.start > 80 * DAY || date.getUTCDate() !== 15))
      continue;
    if (narrow && trail.end - trail.start > 100 * DAY && date.getUTCMonth() % 2 !== 0) continue;
    if (trail.stations.some((s) => Math.abs(s.time - sample.time) < 6 * DAY)) continue;
    const p = proj.project(sample.ra, sample.dec);
    field.append(
      svg('circle', {
        cx: ink(p.x),
        cy: ink(p.y),
        r: 1.9,
        fill: '#e5c282',
        stroke: '#203b47',
        'stroke-width': 0.7,
      }),
    );
    labels.print(field, p, shortDate.format(date), 'date', 2);
  }
}

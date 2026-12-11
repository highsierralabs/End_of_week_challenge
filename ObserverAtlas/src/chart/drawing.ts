import type { Astronomy, Star } from '../contracts.ts';
import { asterisms } from '../sky/asterisms.ts';
import { greatCircle, projectTrail } from './model.ts';
import type { Point, Projection, SkyPoint, Trail } from './model.ts';
import { Labels, ink, markDates, pathD, plotStars, printFrame, shortDate, svg } from './engrave.ts';

export type PlottedStar = Point & { star: Star };
export interface Drawing {
  trail: Trail;
  projection: Projection;
  points: (Point & { time: number })[];
  lengths: number[];
  names: PlottedStar[];
  past: SVGPathElement;
  cursor: SVGGElement;
  hover: SVGGElement;
  rule: SVGPathElement;
  reference: SVGGElement;
}

function markCurrent() {
  const marker = svg('g', { class: 'sky-target', 'pointer-events': 'none' });
  marker.append(
    svg('path', { d: 'M-10 0H-6M6 0H10M0 -10V-6M0 6V10', stroke: '#ffeac2', 'stroke-width': 1.1 }),
    svg('circle', { r: 5.1, fill: '#19334b', stroke: '#f0d297', 'stroke-width': 1 }),
    svg('circle', { r: 2.8, fill: '#fa9166', stroke: '#ffe4a5', 'stroke-width': 0.7 }),
  );
  return marker;
}
export function printEarth(root: SVGSVGElement, width: number, height: number) {
  const cx = width / 2,
    cy = height * 0.4;
  root.replaceChildren(svg('rect', { width, height, fill: '#17374b' }));
  root.append(
    svg('rect', {
      x: 5,
      y: 5,
      width: width - 10,
      height: height - 10,
      fill: 'none',
      stroke: '#b7a273',
      'stroke-width': 0.75,
    }),
  );
  const globe = svg('g', { transform: `translate(${cx} ${cy})`, stroke: '#dcc799', fill: 'none' });
  globe.append(
    svg('circle', { r: 24 }),
    svg('ellipse', { rx: 11, ry: 24 }),
    svg('ellipse', { rx: 24, ry: 7 }),
    svg('path', { d: 'M-32 0H32M0 -31V31', 'stroke-width': 0.7 }),
    svg('circle', { r: 30, 'stroke-dasharray': '1 5', 'stroke-width': 0.65 }),
  );
  root.append(
    globe,
    svg(
      'text',
      { x: cx, y: cy + 55, class: 'sky-earth-title', 'text-anchor': 'middle' },
      'Earth is the observing place.',
    ),
  );
}

export function printTrail(
  root: SVGSVGElement,
  id: string,
  width: number,
  height: number,
  trail: Trail,
  stars: Astronomy['stars'],
): Drawing {
  const projection = projectTrail(trail, {
    x: width < 250 ? 24 : 31,
    y: 22,
    width: width - (width < 250 ? 38 : 47),
    height: height - 45,
  });
  const field = printFrame(root, projection, id, width, height);
  const names = plotStars(field, projection, stars, asterisms);
  const points = trail.samples.map((p) => ({ ...projection.project(p.ra, p.dec), time: p.time }));
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(
      lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y),
    );
  const d = pathD(points);
  const path = svg('g', { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  const past = svg('path', { d, stroke: '#f2c37b', 'stroke-width': 1.65, pathLength: 1000 });
  path.append(
    svg('path', { d, stroke: '#112b3c', 'stroke-width': 3.5, opacity: 0.8 }),
    svg('path', { d, stroke: '#ead2a2', 'stroke-width': 1.5, 'stroke-dasharray': '1 3.8' }),
    past,
  );
  field.append(path);
  const labels = new Labels(projection.rect, points);
  for (const s of trail.stations) {
    if (s.time < trail.start || s.time > trail.end) continue;
    const p = projection.project(s.ra, s.dec);
    field.append(
      svg('path', {
        class: 'sky-turn',
        d: `M${ink(p.x)} ${ink(p.y - 3.7)}l3.7 3.7 -3.7 3.7 -3.7 -3.7z`,
        fill: '#1b3847',
        stroke: '#f3d9a2',
        'stroke-width': 1.15,
      }),
    );
    labels.print(field, p, shortDate.format(s.time), 'station');
  }
  const bright = names.filter((p) => p.star.mag < 2.6).slice(0, width < 310 ? 3 : 4);
  for (const p of bright) labels.print(field, p, p.star.name, 'star', 1);
  markDates(field, projection, trail, labels);
  const printedBright = new Set(bright.map((p) => p.star));
  for (const p of names
    .filter((p) => !printedBright.has(p.star))
    .slice(0, Math.max(2, Math.round(width / 72))))
    labels.print(field, p, p.star.name, 'star', 1);
  const hover = svg('g', { visibility: 'hidden', 'pointer-events': 'none' });
  hover.append(
    svg('circle', {
      r: 5.4,
      fill: 'none',
      stroke: '#fcf5dd',
      'stroke-width': 1,
      'stroke-dasharray': '2 2',
    }),
  );
  const cursor = markCurrent();
  const rule = svg('path', {
    class: 'sky-measure',
    fill: 'none',
    stroke: '#a9d4ca',
    'stroke-width': 1.15,
    'stroke-dasharray': '6 2 1 2',
    'pointer-events': 'none',
  });
  const reference = svg('g', {
    class: 'sky-reference',
    visibility: 'hidden',
    'pointer-events': 'none',
  });
  reference.append(
    svg('circle', { r: 6, fill: 'none', stroke: '#bee5d8', 'stroke-width': 1.2 }),
    svg('path', { d: 'M-9 -4v-5h5M9 4v5H4', fill: 'none', stroke: '#bee5d8', 'stroke-width': 0.8 }),
  );
  field.append(rule, reference, hover, cursor);
  return { trail, projection, points, lengths, names, past, cursor, hover, rule, reference };
}

export function moveSight(drawing: Drawing, time: number, where: SkyPoint, star?: Star) {
  const { trail, projection, lengths, past, cursor, rule, reference } = drawing;
  const p = projection.project(where.ra, where.dec);
  cursor.setAttribute('transform', `translate(${ink(p.x)} ${ink(p.y)})`);
  const t = Math.max(
    0,
    Math.min(
      lengths.length - 1,
      ((time - trail.start) / (trail.end - trail.start)) * (lengths.length - 1),
    ),
  );
  const i = Math.min(lengths.length - 2, Math.floor(t));
  const passed = lengths[i] + (lengths[i + 1] - lengths[i]) * (t - i);
  past.setAttribute('stroke-dasharray', ink((1000 * passed) / (lengths.at(-1) || 1)) + ' 1001');
  if (star) {
    const q = projection.project(star.ra, star.dec);
    reference.setAttribute('transform', `translate(${ink(q.x)} ${ink(q.y)})`);
    reference.setAttribute('visibility', 'visible');
    const points = greatCircle(where, star).map((s) => projection.project(s.ra, s.dec));
    // Avoid drawing a line across the join of the celestial chart.
    const d = points
      .map(
        (q, i) =>
          (i && Math.abs(q.x - points[i - 1].x) < 180 * projection.pixelsPerRa ? 'L' : 'M') +
          ink(q.x) +
          ' ' +
          ink(q.y),
      )
      .join(' ');
    rule.setAttribute('d', d);
  } else if (rule.hasAttribute('d')) {
    rule.removeAttribute('d');
    reference.setAttribute('visibility', 'hidden');
  }
}

export function closestStar(
  names: PlottedStar[],
  p: Point,
  within: number,
): PlottedStar | undefined {
  let distance = within,
    nearest: PlottedStar | undefined;
  for (const s of names) {
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d < distance) {
      nearest = s;
      distance = d;
    }
  }
  return nearest;
}

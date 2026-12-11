import type { Astronomy, Location } from '../contracts.ts';
import { discAt, orbitFrame, type Disc, type Encounter, type Mark } from './model.ts';

export type Field = 'sun' | 'wide';
export type Aspect = 'top' | 'edge';
const f = (n: number) => Number(n.toFixed(4));
const point = (x: number, y: number) => f(x) + ' ' + f(y);
const line = (
  x: number,
  y: number,
  xx: number,
  yy: number,
  stroke: string,
  width = 1,
  extras = '',
) =>
  `<path d="M${point(x, y)}L${point(xx, yy)}" fill="none" stroke="${stroke}" stroke-width="${width}" ${extras}/>`;
const circle = (x: number, y: number, r: number, attrs: string) =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" ${attrs}/>`;
function label(
  x: number,
  y: number,
  value: string,
  size = 13,
  anchor = 'middle',
  color = '#e8d5a8',
  italic = false,
) {
  return `<text x="${f(x)}" y="${f(y)}" text-anchor="${anchor}" font-family="Georgia,serif" font-size="${size}" ${italic ? 'font-style="italic"' : ''} fill="${color}">${value}</text>`;
}
export const chartCenter = { x: 215, y: 159 };
export function chartTransform(d: Disc, field: Field) {
  const scale = field === 'sun' ? 119 / d.sun : 120 / (8.6 * 3600);
  const toPaper = (east: number, north: number) =>
    [chartCenter.x - east * scale, chartCenter.y - north * scale] as const;
  return { scale, toPaper };
}
function metal(id: string) {
  return `<linearGradient id="${id}-metal" x2=".31" y2="1"><stop stop-color="#8d6a37"/><stop offset=".27" stop-color="#ead193"/><stop offset=".44" stop-color="#fbebbe"/><stop offset=".67" stop-color="#b89555"/><stop offset="1" stop-color="#90703b"/></linearGradient>`;
}
function sunSurface(id: string) {
  return `<radialGradient id="${id}-sun" cx=".47" cy=".43" r=".66"><stop stop-color="#ffe4a0"/><stop offset=".57" stop-color="#f7ce79"/><stop offset=".83" stop-color="#e5ad5c"/><stop offset="1" stop-color="#c58b48"/></radialGradient>
    <pattern id="${id}-etch" width="3.6" height="3.6" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><path d="M0 0v3.6" stroke="#9b6f31" stroke-width=".4" opacity=".34"/></pattern>`;
}
function screw(x: number, y: number, id: string, r = 3) {
  return (
    circle(x + 0.7, y + 1.1, r + 0.8, 'fill="#1f2924" opacity=".55"') +
    circle(x, y, r, `fill="url(#${id}-metal)" stroke="#876f43" stroke-width=".7"`) +
    line(x - r * 0.5, y + r * 0.22, x + r * 0.5, y - r * 0.22, '#755931', 0.8)
  );
}

export function skyPlate(
  e: Encounter,
  t: number,
  d: Disc,
  field: Field,
  marks: readonly Mark[],
  id: string,
  measure = false,
): string {
  const { scale, toPaper } = chartTransform(d, field),
    origin = chartCenter;
  const [px, py] = toPaper(d.east, d.north),
    sunRadius = scale * d.sun,
    planetRadius = scale * d.planet;
  const segments = e.rows.map((row, i) => ({
    p: toPaper(row[0], row[1]),
    t: e.first + i * e.interval,
  }));
  const past = [...segments.filter((v) => v.t < t).map((v) => v.p), [px, py]],
    future = [[px, py], ...segments.filter((v) => v.t > t).map((v) => v.p)];
  const path = (coordinates: readonly (readonly number[])[]) =>
    coordinates.map(([x, y], i) => (i ? 'L' : 'M') + point(x, y)).join('');
  const track = (
    coordinates: readonly (readonly number[])[],
    dash = '',
  ) => `<path d="${path(coordinates)}" stroke="#ffe8b6" fill="none" stroke-width="2" opacity=".72" stroke-dasharray="${dash}"/>
    <path d="${path(coordinates)}" stroke="#944f39" fill="none" stroke-width="1.1" stroke-dasharray="${dash}"/>`;
  const interior = px > 22 && px < 408 && py > 24 && py < 296;
  const reticle = Math.max(6, planetRadius + 3),
    tick = 3;
  const pointer = interior
    ? [
        line(px - reticle - tick, py, px - reticle, py, '#6d3c29', 1.4),
        line(px + reticle, py, px + reticle + tick, py, '#6d3c29', 1.4),
        line(px, py - reticle - tick, px, py - reticle, '#6d3c29', 1.4),
        line(px, py + reticle, px, py + reticle + tick, '#6d3c29', 1.4),
        circle(px, py, Math.max(0.2, planetRadius), 'fill="#192a2e"'),
      ].join('')
    : '';
  const interval = field === 'sun' ? 600 : 10800,
    bar = scale * interval;
  const grid = field === 'sun' ? 600 : 7200;
  const rules = [];
  for (let x = origin.x % (grid * scale); x < 430; x += grid * scale)
    rules.push(line(x, 12, x, 304, '#c7b689', 0.4, 'opacity=".35" stroke-dasharray="2 3"'));
  for (let y = origin.y % (grid * scale); y < 314; y += grid * scale)
    rules.push(line(9, y, 420, y, '#c7b689', 0.4, 'opacity=".35" stroke-dasharray="2 3"'));
  const hour = e.id === 'venus2025' ? 24 : 1,
    period = hour * 3600000,
    stamps = [];
  for (let at = Math.ceil(e.first / period) * period; at <= e.last; at += period) {
    const now = discAt(e, at),
      [x, y] = toPaper(now.east, now.north);
    if (x < 32 || x > 402 || y < 30 || y > 280) continue;
    stamps.push(circle(x, y, 1.6, 'fill="#e4d4a1" stroke="#694c37" stroke-width=".6"'));
  }
  const near = discAt(e, marks.find((m) => m.id === 'mid')!.time),
    [mx, my] = toPaper(near.east, near.north);
  const offscreen = !interior
    ? label(215, 295, `${e.planet} beyond this field · choose Wider sky`, 12)
    : '';
  const outer =
    field === 'sun'
      ? Array.from({ length: 36 }, (_, i) => {
          const a = (i * Math.PI) / 18,
            r = sunRadius + 2,
            c = Math.cos(a),
            s = Math.sin(a);
          return line(
            origin.x + r * c,
            origin.y + r * s,
            origin.x + (r + (i % 3 ? 2 : 4)) * c,
            origin.y + (r + (i % 3 ? 2 : 4)) * s,
            '#bda676',
            0.65,
            'opacity=".68"',
          );
        }).join('')
      : '';
  const bearing = measure
    ? line(origin.x, origin.y, px, py, '#f9e4b2', 2.4) +
      line(origin.x, origin.y, px, py, '#493b34', 1, 'stroke-dasharray="4 2"') +
      circle(origin.x, origin.y, 2.5, 'fill="#d4b479" stroke="#715434" stroke-width="1"')
    : '';
  const quarters =
    measure && field === 'sun'
      ? [
          [0, -1, 0],
          [-1, 0, 90],
          [0, 1, 180],
          [1, 0, 270],
        ]
          .map(([x, y, v]) =>
            label(origin.x + (sunRadius + 17) * x, origin.y + (sunRadius + 13) * y + 3, v + '°', 9),
          )
          .join('')
      : '';
  return `<svg class="tr-sky" viewBox="0 0 430 316" aria-label="${e.planet} projected against the Sun. Celestial north is up and east left." role="img">
    <defs>${metal(id)}${sunSurface(id)}
      <radialGradient id="${id}-ink" cx=".45" cy=".4" r=".85"><stop stop-color="#335361"/><stop offset="1" stop-color="#152e3d"/></radialGradient>
      <clipPath id="${id}-clip"><rect x="9" y="9" width="412" height="298" rx="2"/></clipPath>
    </defs><rect x=".5" y=".5" width="429" height="315" rx="2" fill="url(#${id}-metal)" stroke="#7b6240"/>
    <rect x="4" y="4" width="422" height="308" fill="#63583c"/><rect x="7" y="7" width="416" height="302" fill="url(#${id}-ink)" stroke="#d0b77e"/>
    <g clip-path="url(#${id}-clip)">${rules.join('')}
      ${circle(origin.x, origin.y, sunRadius, `fill="url(#${id}-sun)" stroke="#e4c589" stroke-width=".65"`)}
      ${circle(origin.x, origin.y, sunRadius, `fill="url(#${id}-etch)"`)}
      ${outer}${quarters}${bearing}${track(past)}${track(future, '3 3')}${stamps.join('')}
      ${field === 'wide' && mx >= 20 && mx <= 410 && my >= 12 && my <= 296 ? circle(mx, my, 7.5, 'fill="none" stroke="#d8bd85" stroke-width=".75" stroke-dasharray="1 2"') : ''}
      ${field === 'wide' && interior ? circle(px, py, 4.7, 'fill="none" stroke="#f6dfa5" stroke-width="1"') : ''}${pointer}
    </g>
    ${line(48, 47, 48, 27, '#dcc694', 1)}${line(48, 47, 28, 47, '#dcc694', 1)}
    ${label(48, 23, 'N', 11)}${label(23, 51, 'E', 11)}
    ${line(23, 282, 23 + bar, 282, '#e9d7ac', 1.2)}${line(23, 279, 23, 285, '#e9d7ac', 1)}${line(23 + bar, 279, 23 + bar, 285, '#e9d7ac', 1)}
    ${label(23, 298, field === 'sun' ? '10 arcmin' : '3 degrees', 10, 'start')}
    ${offscreen}${[
      [5, 5],
      [425, 5],
      [5, 311],
      [425, 311],
    ]
      .map(([x, y]) => screw(x, y, id, 2.5))
      .join('')}
  </svg>`;
}

/** A real crop in angular coordinates. The solar limb is the circle about the Sun's centre. */
export function limbGlass(d: Disc, id: string, nearMiss: boolean): string {
  const w = 180,
    h = 118,
    cx = 90,
    cy = 57;
  const field = nearMiss ? 200 : Math.max(52, d.planet * 6),
    scale = 140 / field;
  const sx = cx + d.east * scale,
    sy = cy + d.north * scale;
  const ruler = field > 140 ? 30 : 10,
    rulerWidth = ruler * scale;
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Magnified geometric silhouette of the planet, with a ${ruler} arcsecond rule">
    <defs>${sunSurface(id)}<clipPath id="${id}-clip"><rect x="2" y="2" width="176" height="114"/></clipPath></defs>
    <rect x=".5" y=".5" width="179" height="117" fill="#23404d" stroke="#a99160"/>
    <g clip-path="url(#${id}-clip)">
      ${circle(sx, sy, d.sun * scale, `fill="url(#${id}-sun)" stroke="#a47e42" stroke-width="1"`)}
      ${circle(sx, sy, d.sun * scale, `fill="url(#${id}-etch)"`)}
      ${circle(cx, cy, d.planet * scale, 'fill="#1a282b" stroke="#9c926f" stroke-width=".55"')}
    </g>
    <rect x="5" y="93" width="${rulerWidth + 31}" height="17" rx="2" fill="#243a40" opacity=".82"/>
    ${line(9, 103, 9 + rulerWidth, 103, '#f9e6b1', 1.1)}
    ${label(11 + rulerWidth, 107, ruler + '″', 11, 'start', '#fff0c7')}
  </svg>`;
}
export function sidePlate(
  astro: Astronomy,
  event: Encounter,
  t: number,
  aspect: Aspect,
  samples: Location[],
  id: string,
): string {
  const earth = astro.orbit('Earth', t),
    p = astro.orbit(event.planet, t);
  const project = (loc: Location) => {
    const [x, y, z] = orbitFrame(loc, earth.lon);
    return [154 + x * 96, aspect === 'top' ? 82 - y * 96 : 84 - z * 1152] as const;
  };
  const [ex, ey] = project(earth),
    [px, py] = project(p);
  const path = samples.map((loc, i) => (i ? 'L' : 'M') + point(...project(loc))).join('');
  const nodePins = [];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1],
      b = samples[i];
    if (Math.sign(a.lat) === Math.sign(b.lat)) continue;
    const f = a.lat / (a.lat - b.lat),
      ap = project(a),
      bp = project(b);
    const nx = ap[0] + (bp[0] - ap[0]) * f,
      ny = ap[1] + (bp[1] - ap[1]) * f;
    nodePins.push(circle(nx, ny, 3, 'fill="#c8a666" stroke="#76623e" stroke-width=".8"'));
  }
  return `<svg viewBox="0 0 318 163" role="img" aria-label="${event.planet} and Earth from ${aspect === 'top' ? 'above the ecliptic' : 'the edge of the ecliptic with height enlarged'}">
    <defs>${metal(id)}</defs>
    <rect x="2" y="2" width="314" height="159" fill="#f3e6c7" stroke="#a58d62" stroke-width=".65"/>
    ${aspect === 'top' ? circle(154, 82, 48, 'fill="none" stroke="#adb1a1" stroke-width=".7" stroke-dasharray="2 4"') : line(15, 84, 301, 84, '#8c9e94', 1.5)}
    ${line(ex, ey, 154, aspect === 'top' ? 82 : 84, '#8d7956', 0.75, 'stroke-dasharray="2 2"')}
    <path d="${path}" fill="none" stroke="#926347" stroke-width="1.3"/>${nodePins.join('')}
    ${line(ex, ey, px, py, '#a55a40', 1.25, 'stroke-dasharray="4 2"')}
    ${circle(154, aspect === 'top' ? 82 : 84, 7, 'fill="#d8af5f" stroke="#987540"')}
    ${circle(ex, ey, 5, 'fill="#638a89" stroke="#3e6066"')}${circle(px, py, 4.4, 'fill="#b87552" stroke="#86533c"')}
    ${label(152, aspect === 'top' ? 103 : 104, 'Sun', 11, 'middle', '#564a35', true)}
    ${label(ex + 6, ey + 17, 'Earth', 11, 'middle', '#385c60', true)}
    ${label(px, py - 8, event.planet, 11, 'middle', '#7d482e', true)}
    ${label(9, 151, aspect === 'top' ? 'Dashed circle · 0.5 au' : 'Height enlarged ×12', 11, 'start', '#706044')}
    ${label(309, 151, 'Symbols enlarged', 10, 'end', '#706044')}
  </svg>`;
}

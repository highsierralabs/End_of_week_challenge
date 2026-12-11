import { portrait } from '../contracts.ts';
import { angleFromFraction, shadowPath, specimens } from '../cabinet/geometry.ts';
import { formattedDate, readingText, type Exposure } from './model.ts';

const cx = 218,
  cy = 140;
const aperture = 98;
export const contactField = 80;
export function wireWidthAtPoint(x: number, field: number): number {
  return Math.max(0, Math.min(field, (Math.abs(x - cx) * field) / aperture));
}
export const angularPixels = (angle: number, field: number, diameter: number) =>
  (angle * diameter) / field;
const precise = (n: number) => Number(n.toFixed(3));
const circle = (x: number, y: number, r: number, style: string) =>
  `<circle cx="${precise(x)}" cy="${precise(y)}" r="${precise(r)}" ${style}/>`;
function segment(
  x: number,
  y: number,
  dx: number,
  dy: number,
  stroke: string,
  width = 1,
  extra = '',
) {
  return `<path d="M${precise(x)} ${precise(y)}l${precise(dx)} ${precise(dy)}" fill="none" stroke="${stroke}" stroke-width="${width}" ${extra}/>`;
}
function divisions(x: number, y: number, r: number, count: number): string {
  return Array.from({ length: count }, (_, i) => {
    const a = (2 * Math.PI * i) / count,
      inner = r - (i % 5 === 0 ? 4.4 : 1.9),
      c = Math.cos(a),
      s = Math.sin(a);
    return segment(
      x + inner * c,
      y + inner * s,
      (r - inner) * c,
      (r - inner) * s,
      '#665134',
      i % 5 === 0 ? 0.9 : 0.65,
    );
  }).join('');
}
function screw(x: number, y: number, p: string, r = 4) {
  return (
    circle(x + 0.6, y + 1, r + 0.35, 'fill="#463821" opacity=".45"') +
    circle(x, y, r, `fill="url(#${p}-gold)" stroke="#755b30" stroke-width=".65"`) +
    segment(x - r * 0.52, y + r * 0.25, r * 1.04, -r * 0.5, '#6b583b', 1)
  );
}

export function disc(
  ex: Exposure,
  x: number,
  y: number,
  r: number,
  id: string,
  source = portrait(ex.body),
): string {
  const color = specimens[ex.body],
    shade = shadowPath(angleFromFraction(ex.lit));
  const image =
    ex.body === 'Saturn'
      ? Array.from({ length: 19 }, (_, i) =>
          segment(
            -1.1,
            -0.85 + i * 0.1,
            2.2,
            -0.12,
            color.pencil,
            i % 4 === 0 ? 0.06 : 0.023,
            'opacity=".42"',
          ),
        ).join('')
      : `<image href="${source}" x="-1" y="-1" width="2" height="2" preserveAspectRatio="xMidYMid slice"/>`;
  return `<g transform="translate(${precise(x)} ${precise(y)}) scale(${precise(r)})">
  <defs><clipPath id="${id}"><circle r="1"/></clipPath></defs>
  <circle r="1" fill="${color.wash}"/><g clip-path="url(#${id})">${image}</g>
  <path d="${shade}" fill="#182e37"/><circle r="1" fill="none" stroke="#c6b486" stroke-width=".65" vector-effect="non-scaling-stroke"/></g>`;
}

export function instrument(ex: Exposure, field: number, opening: number, id: string): string {
  const r = angularPixels(ex.width, field, aperture * 2) / 2;
  const offset = angularPixels(opening, field, aperture * 2) / 2;
  const marks = divisions(cx, cy, 112, 120);
  const step = field === 80 ? 10 : field === 40 ? 5 : field === 20 ? 2 : 1;
  const ruler = Array.from({ length: Math.floor(field / (step / 5)) + 1 }, (_, i) => {
    const value = -field / 2 + i * (step / 5),
      x = cx + value * ((2 * aperture) / field);
    const major = i % 5 === 0;
    const n = Number(value.toFixed(2));
    return (
      segment(x, 264, 0, major ? 8 : 4, '#665234', major ? 1 : 0.62) +
      (major && i % 10 === 0
        ? `<text x="${x}" y="286" text-anchor="middle" font-family="Georgia,serif" font-size="11.5" fill="#59492e">${n === 0 ? '0' : n + '″'}</text>`
        : '')
    );
  }).join('');
  const wire = (x: number) =>
    segment(x, cy - aperture, 0, aperture * 2, '#af553d', 1.8) +
    segment(x + 0.6, cy - aperture, 0, aperture * 2, '#ffdf9a', 0.65);
  const knots = Array.from({ length: 15 }, (_, i) =>
    segment(390 + i * 1.6, 116, 0, 44, i % 2 === 0 ? '#78613a' : '#f0dda4', 0.9),
  ).join('');
  return `<svg viewBox="0 0 478 300" class="ey-optic" role="img" aria-label="${ex.body}, ${formattedDate(ex.time)}. Field width ${field} arcseconds. Measuring wires ${readingText(opening)} apart.">
    <defs>
      <linearGradient id="${id}-gold" x2=".28" y2="1"><stop stop-color="#816339"/><stop offset=".17" stop-color="#e6c88c"/><stop offset=".32" stop-color="#fbebbc"/><stop offset=".52" stop-color="#bc9959"/><stop offset=".78" stop-color="#e3c991"/><stop offset="1" stop-color="#886939"/></linearGradient>
      <radialGradient id="${id}-glass" cx=".44" cy=".4" r=".7"><stop stop-color="#284957"/><stop offset=".7" stop-color="#173543"/><stop offset="1" stop-color="#091e2c"/></radialGradient>
      <pattern id="${id}-knurl" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><path d="M0 0v3" stroke="#69502b" stroke-width=".6"/></pattern>
      <clipPath id="${id}-field"><circle cx="${cx}" cy="${cy}" r="${aperture}"/></clipPath>
    </defs>
    <g aria-hidden="true">
      <path d="M56 126h65v26H56z M312 128h78v22h-78z" fill="url(#${id}-gold)" stroke="#7b653d"/>
      <rect x="53" y="118" width="12" height="42" rx="3" fill="url(#${id}-gold)" stroke="#80673d"/>
      <rect x="57" y="120" width="4" height="38" fill="url(#${id}-knurl)"/>
      <rect x="339" y="119" width="21" height="40" rx="3" fill="url(#${id}-gold)" stroke="#80673d"/>
      <rect x="386" y="116" width="30" height="45" rx="5" fill="url(#${id}-gold)" stroke="#80673d"/>${knots}
      ${segment(387, 139 - 16 * Math.sin((opening * Math.PI) / 7), 27, 0, '#86633a', 1.2, 'opacity=".65"')}
      ${circle(cx + 1.5, cy + 3, 119, 'fill="#65543d" opacity=".32"')}
      ${circle(cx, cy, 119, `fill="url(#${id}-gold)" stroke="#786039" stroke-width="1.4"`)}
      ${circle(cx, cy, 115, 'fill="none" stroke="#715d3d" stroke-width=".6"')}${marks}
      ${circle(cx, cy, 105, 'fill="#403c2e" stroke="#655335" stroke-width=".7"')}
      ${circle(cx, cy, 101, 'fill="#a98d59" stroke="#e3c78f" stroke-width=".8"')}
      ${circle(cx, cy, aperture, `fill="url(#${id}-glass)" stroke="#162d35"`)}
      ${[-135, -45, 45, 135].map((a) => screw(cx + 110 * Math.cos((a * Math.PI) / 180), cy + 110 * Math.sin((a * Math.PI) / 180), id)).join('')}
      <g clip-path="url(#${id}-field)">
        ${segment(cx - aperture, cy, aperture * 2, 0, '#ccb783', 0.55, 'stroke-dasharray="3 4" opacity=".62"')}
        ${segment(cx, cy - aperture, 0, aperture * 2, '#ccb783', 0.55, 'stroke-dasharray="3 4" opacity=".4"')}
        ${disc(ex, cx, cy, r, id + '-disc')}
        ${wire(cx - offset)}${wire(cx + offset)}
      </g>
      <path d="M${cx - offset - 3} 259l3 5 3-5z M${cx + offset - 3} 259l3 5 3-5z" fill="#9a4a35"/>
      ${segment(cx - aperture, 264, 2 * aperture, 0, '#665234', 1)}${ruler}
    </g>
  </svg>`;
}

/** One field width for every dated contact, including exports and narrow layouts. */
export function contact(
  ex: Exposure,
  id: string,
  reading: number | null = null,
  source = portrait(ex.body),
): string {
  const size = 100,
    r = angularPixels(ex.width, contactField, size) / 2;
  const sep = reading === null ? 0 : angularPixels(reading, contactField, size) / 2;
  return `<svg viewBox="0 0 100 100" role="img" aria-label="${ex.body}, ${formattedDate(ex.time)}, ${readingText(ex.width)} in diameter">
    <rect width="100" height="100" rx="1" fill="#234451"/>
    <path d="M3 50h94M50 3v94" fill="none" stroke="#cebf99" stroke-width=".45" stroke-dasharray="1.5 4" opacity=".45"/>
    ${disc(ex, 50, 50, r, id, source)}
    ${reading === null ? '' : segment(50 - sep, 8, 0, 84, '#d4a477', 0.75) + segment(50 + sep, 8, 0, 84, '#d4a477', 0.75)}
    <path d="M5 91v4h12.5v-4" fill="none" stroke="#eddaac" stroke-width="1"/>
    <text x="20" y="96" fill="#eddaac" font-family="Georgia,serif" font-size="6.5">10″</text>
  </svg>`;
}

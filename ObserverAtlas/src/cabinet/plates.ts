import { portrait, type Planet } from '../contracts.ts';
import { fractionAt, latitudeAt, radians, ratioText, shadowPath, specimens } from './geometry.ts';

const width = 560;
const height = 288;
const fmt = (n: number) => n.toFixed(3);

function txt(x: number, y: number, value: string, kind = 'caption', align = 'middle'): string {
  return `<text x="${x}" y="${y}" class="ca-${kind}" text-anchor="${align}">${value}</text>`;
}
function circle(x: number, y: number, r: number, style: string): string {
  return `<circle cx="${x}" cy="${y}" r="${r}" ${style}/>`;
}
function line(x: number, y: number, xx: number, yy: number, stroke: string, attrs = ''): string {
  return `<line x1="${fmt(x)}" y1="${fmt(y)}" x2="${fmt(xx)}" y2="${fmt(yy)}" stroke="${stroke}" ${attrs}/>`;
}
function pin(x: number, y: number, prefix: string, r = 5): string {
  return (
    circle(x + 1, y + 2, r + 0.8, 'fill="#584a39" opacity=".26"') +
    circle(x, y, r, `fill="url(#${prefix}-brass)" stroke="#705830" stroke-width=".8"`) +
    line(x - r * 0.45, y + r * 0.24, x + r * 0.45, y - r * 0.24, '#705830', 'stroke-width=".85"')
  );
}
function definitions(prefix: string): string {
  return `<defs>
    <linearGradient id="${prefix}-brass" x2=".7" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#fff1af"/><stop offset=".32" stop-color="#d5b46e"/><stop offset=".58" stop-color="#f1d798"/><stop offset="1" stop-color="#97733c"/></linearGradient>
    <pattern id="${prefix}-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><line y2="4" stroke="#51452e" stroke-width=".65" opacity=".62"/></pattern>
    <pattern id="${prefix}-field" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><line y2="4" stroke="#e2c589" stroke-width=".55" opacity=".28"/></pattern>
    <radialGradient id="${prefix}-lens" cx=".38" cy=".32" r=".86"><stop stop-color="#355a68"/><stop offset=".7" stop-color="#203f50"/><stop offset="1" stop-color="#112f3a"/></radialGradient>
  </defs>`;
}

function field(content: string, prefix: string, label: string): string {
  const screw = [
    [11, 11],
    [width - 11, 11],
    [11, height - 11],
    [width - 11, height - 11],
  ]
    .map(([x, y]) => pin(x, y, prefix, 2.9))
    .join('');
  return `<svg class="ca-plate" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">
  ${definitions(prefix)}<rect x=".7" y=".7" width="558.6" height="286.6" rx="1" class="ca-mat"/>
  <path d="M20 6H540M20 282H540M6 20V268M554 20V268" fill="none" stroke="#9b875f" stroke-width=".65"/>
  ${screw}${content}</svg>`;
}

function graduatedArc(
  cx: number,
  cy: number,
  r: number,
  from: number,
  to: number,
  step: number,
  major: number,
): string {
  const parts = [];
  for (let a = from; a <= to; a += step) {
    const c = Math.cos(a * radians),
      s = Math.sin(a * radians);
    const inner = r - (a % major === 0 ? 7 : 3);
    parts.push(
      line(cx + inner * c, cy - inner * s, cx + r * c, cy - r * s, '#7b694b', 'stroke-width=".8"'),
    );
  }
  return parts.join('');
}

/** Rings belong outside Saturn's globe. The cabinet measures and shades a spherical disc. */
function globe(p: Planet, cx: number, cy: number, r: number, prefix: string): string {
  const { wash, pencil } = specimens[p];
  const unique = `${prefix}-${p}-${cx.toFixed(0)}-${r.toFixed(1)}`;
  const image =
    p === 'Saturn'
      ? Array.from({ length: 20 }, (_, i) =>
          line(
            -1.1,
            -0.9 + i * 0.095,
            1.1,
            -1 + i * 0.095,
            pencil,
            `opacity="${i % 3 === 0 ? 0.45 : 0.16}" stroke-width="${i % 3 === 0 ? 0.044 : 0.019}"`,
          ),
        ).join('')
      : `<image href="${portrait(p)}" x="-1" y="-1" width="2" height="2" preserveAspectRatio="xMidYMid slice"/>`;
  return `<g transform="translate(${fmt(cx)} ${fmt(cy)}) scale(${fmt(r)})">
    <defs><clipPath id="${unique}"><circle r="1"/></clipPath></defs>
    <circle r="1" fill="${wash}"/><g clip-path="url(#${unique})">${image}</g>
    <circle r="1" fill="none" stroke="${pencil}" stroke-width=".86" vector-effect="non-scaling-stroke"/></g>`;
}

export function phasePlate(p: Planet, angle: number, prefix: string): string {
  const origin = { x: 140, y: 183 },
    arm = 76;
  const c = Math.cos(angle * radians),
    s = Math.sin(angle * radians);
  const eye = { x: origin.x + arm * c, y: origin.y - arm * s };
  const sun = { x: 239, y: origin.y };
  const cx = 406,
    cy = 144,
    r = 71;
  const shadow = shadowPath(angle);
  const content = [
    txt(140, 37, 'Sun, planet & eye', 'subtitle'),
    `<path d="M57 183 A83 83 0 0 1 223 183" fill="none" stroke="#927d59" stroke-width=".9"/>`,
    graduatedArc(origin.x, origin.y, 83, 0, 180, 3, 15),
    line(45, origin.y, sun.x, origin.y, '#917343', 'stroke-dasharray="2 3"'),
    txt(65, 207, '180°', 'small'),
    txt(140, 85, '90°', 'small'),
    txt(219, 207, '0°', 'small'),
    `<path d="M140 183 L161 183 A21 21 0 0 0 ${fmt(origin.x + 21 * c)} ${fmt(origin.y - 21 * s)}Z" fill="#b66f53" fill-opacity=".34"/>`,
    line(origin.x, origin.y, eye.x, eye.y, '#775933', 'stroke-width="5" stroke-linecap="round"'),
    line(
      origin.x,
      origin.y - 0.7,
      eye.x,
      eye.y - 0.7,
      '#d8b66b',
      'stroke-width="2.8" stroke-linecap="round"',
    ),
    globe(p, origin.x, origin.y, 11, prefix),
    circle(sun.x, sun.y, 12, 'fill="#dab25b" stroke="#926b30"'),
    Array.from({ length: 15 }, (_, i) => {
      const a = (i * 2 * Math.PI) / 15;
      return line(
        sun.x + 14 * Math.cos(a),
        sun.y + 14 * Math.sin(a),
        sun.x + 18 * Math.cos(a),
        sun.y + 18 * Math.sin(a),
        '#a68043',
      );
    }).join(''),
    `<g transform="translate(${fmt(eye.x)} ${fmt(eye.y)})"><path d="M-12 0Q0 -12 12 0Q0 12 -12 0Z" fill="#f6ecd1" stroke="#403f36" stroke-width="1.3"/><circle r="3.6" fill="#36576a"/><circle cx="-1" cy="-1" r=".9" fill="#f9e8c2"/></g>`,
    txt(origin.x, 224, p, 'caption'),
    txt(sun.x, 224, 'Sun', 'caption'),
    txt(140, 259, 'Turn the observer’s arm', 'italic'),
    line(273, 29, 273, 259, '#a6926d', 'stroke-width=".7"'),
    circle(cx + 1, cy + 3, 100, 'fill="#5f4c32" opacity=".18"'),
    circle(cx, cy, 100, `fill="url(#${prefix}-brass)" stroke="#6c5738"`),
    circle(cx, cy, 94, `fill="url(#${prefix}-lens)" stroke="#4b432f"`),
    circle(cx, cy, 89, `fill="none" stroke="#bead83" stroke-width=".7" stroke-dasharray="1 4"`),
    [0, 90, 180, 270]
      .map((a) =>
        pin(cx + 97 * Math.cos(a * radians), cy + 97 * Math.sin(a * radians), prefix, 2.3),
      )
      .join(''),
    globe(p, cx, cy, r, prefix),
    `<path d="${shadow}" transform="translate(${cx} ${cy}) scale(${r})" fill="#172d37" fill-opacity=".96"/>`,
    `<clipPath id="${prefix}-shade"><path d="${shadow}" transform="translate(${cx} ${cy}) scale(${r})"/></clipPath>
     <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${prefix}-field)" clip-path="url(#${prefix}-shade)"/>`,
    txt(cx, 265, 'The illuminated disc', 'italic'),
  ].join('');
  return field(
    content,
    prefix,
    `${p} with ${Math.round(fractionAt(angle) * 100)} percent of its disc illuminated. The arm places the observer ${angle.toFixed(1)} degrees from the Sun as seen from the planet.`,
  );
}

export const orbitCenter = { x: 280, y: 145 };
const orbitRadius = 183;
const elevation = 17 * radians;
export function orbitDrawingRadius(inclination: number): number {
  return Math.min(orbitRadius, 91 / Math.sin(elevation + inclination * radians));
}
export function orbitPoint(
  argument: number,
  inclination: number,
  radius = orbitDrawingRadius(inclination),
): [number, number] {
  const u = argument * radians,
    i = inclination * radians;
  return [
    orbitCenter.x + radius * Math.cos(u),
    orbitCenter.y - radius * Math.sin(u) * Math.sin(elevation + i),
  ];
}

function halfOrbit(start: number, tilt: number, radius: number, direction = 1): string {
  return Array.from({ length: 91 }, (_, i) => {
    const [x, y] = orbitPoint(start + i * 2 * direction, tilt, radius);
    return `${i === 0 ? 'M' : 'L'} ${fmt(x)} ${fmt(y)}`;
  }).join(' ');
}

export function inclinationPlate(
  p: Planet,
  argument: number,
  exaggerated: boolean,
  prefix: string,
): string {
  const { tilt } = specimens[p],
    display = tilt * (exaggerated ? 5 : 1),
    earth = p === 'Earth';
  const radius = orbitDrawingRadius(display);
  const [x, y] = orbitPoint(argument, display, radius),
    [px, py] = orbitPoint(argument, 0, radius),
    [ascX, ascY] = orbitPoint(0, 0, radius),
    [descX, descY] = orbitPoint(180, 0, radius);
  const upper = halfOrbit(0, display, radius),
    lower = halfOrbit(180, display, radius);
  const topPlane = halfOrbit(0, 0, radius),
    bottomPlane = halfOrbit(180, 0, radius);
  const { x: cx, y: cy } = orbitCenter;
  const extreme =
    tilt === 0
      ? 'Earth’s reference plane'
      : `Inclination ${tilt.toFixed(2)}°  ·  ${exaggerated ? 'tilt enlarged ×5' : 'true tilt'}`;
  const control = `
    ${txt(cx, 32, extreme, 'subtitle')}
    <path d="${topPlane} ${bottomPlane.replace(/^M/, 'L')} Z" fill="#b7c4b8" fill-opacity=".45" stroke="#62796f" stroke-width="1"/>
    ${[-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75]
      .map((t) => {
        const dx = radius * t,
          dy = radius * Math.sqrt(1 - t * t) * Math.sin(elevation);
        return line(cx + dx, cy - dy, cx + dx, cy + dy, '#839287', 'stroke-width=".55"');
      })
      .join('')}
    ${[-0.66, -0.33, 0.33, 0.66]
      .map((t) => {
        const dy = radius * Math.sin(elevation) * t,
          dx = radius * Math.sqrt(1 - t * t);
        return line(cx - dx, cy - dy, cx + dx, cy - dy, '#839287', 'stroke-width=".55"');
      })
      .join('')}
    ${earth ? '' : `<path d="${upper} ${halfOrbit(180, 0, radius, -1).replace(/^M/, 'L')} Z" fill="#b9734b" opacity=".12"/>`}
    <path d="${upper}" fill="none" stroke="${earth ? '#416d72' : '#985132'}" stroke-width="3.3"/>
    <path d="${lower}" fill="none" stroke="${earth ? '#416d72' : '#35596d'}" stroke-width="2.8" stroke-dasharray="${earth ? 'none' : '6 3'}"/>
    ${line(descX - 25, cy, ascX + 25, cy, '#7a694f', 'stroke-dasharray="4 3"')}
    ${pin(cx, cy, prefix, 8)}${earth ? '' : pin(ascX, ascY, prefix) + pin(descX, descY, prefix)}
    ${earth ? '' : line(descX, cy + 8, descX - 24, cy + 31, '#8d7758') + line(ascX, cy + 8, ascX + 24, cy + 31, '#8d7758')}
    ${earth ? '' : txt(descX - 24, cy + 47, 'Descending', 'caption') + txt(ascX + 24, cy + 47, 'Ascending', 'caption')}
    ${line(x, y, px, py, '#232f35', 'stroke-width="1.5" stroke-dasharray="2 2"')}
    ${circle(px, py, 2.8, 'fill="#ded2ac" stroke="#756348"')}
    ${globe(p, x, y, 11, prefix)}
    ${txt(cx, 265, earth ? 'The ecliptic defines the zero of inclination.' : 'The two brass pins mark the line of nodes.', 'italic')}`;
  return field(
    control,
    prefix,
    `${p} at latitude ${latitudeAt(argument, tilt).toFixed(2)} degrees on the paper orbit. ${earth ? 'Earth lies in the reference plane.' : 'The ascending node is on the right.'}`,
  );
}

function caliper(x: number, y: number, r: number, label: string): string {
  const a = x - r,
    b = x + r;
  return (
    line(a, y, b, y, '#766746') +
    line(a, y - 4, a, y + 4, '#766746') +
    line(b, y - 4, b, y + 4, '#766746') +
    txt(x, y + 20, label, 'small')
  );
}

export function scalePlate(p: Planet, reference: Planet, nested: boolean, prefix: string): string {
  const biggest = Math.max(specimens[p].radius, specimens[reference].radius);
  const radius = (planet: Planet) => (specimens[planet].radius / biggest) * 82;
  const pr = radius(p),
    rr = radius(reference);
  const [small, large] = pr <= rr ? [p, reference] : [reference, p];
  const r = radius(small),
    R = radius(large),
    across = R / r;
  const cx = 280,
    cy = 137;
  let diagram;
  if (nested) {
    const start = cx - R;
    diagram =
      globe(large, cx, cy, R, prefix) +
      line(start - 19, cy, cx + R + 19, cy, '#f8edcc', 'stroke-width="1"') +
      Array.from({ length: Math.floor(across + 1e-9) }, (_, i) =>
        circle(
          start + r + i * 2 * r,
          cy,
          r,
          'fill="#eee3c6" fill-opacity=".66" stroke="#57472d" stroke-width=".85"',
        ),
      ).join('') +
      globe(small, start + r, cy, r, prefix + '-small') +
      caliper(cx, 239, R, `${ratioText(across)} × the diameter of ${small}`);
  } else {
    diagram =
      globe(p, 152, cy, pr, prefix) +
      globe(reference, 408, cy, rr, prefix) +
      caliper(
        152,
        239,
        pr,
        `${p} · ${Math.round(specimens[p].radius * 2).toLocaleString('en-US')} km`,
      ) +
      caliper(
        408,
        239,
        rr,
        `${reference} · ${Math.round(specimens[reference].radius * 2).toLocaleString('en-US')} km`,
      ) +
      line(280, 52, 280, 221, '#aa9875', 'stroke-width=".65" stroke-dasharray="2 4"');
  }
  return field(
    txt(
      cx,
      33,
      nested ? 'One diameter as a measuring rod' : 'Two discs at a common scale',
      'subtitle',
    ) + diagram,
    prefix,
    `${large} measures ${ratioText(across)} times the diameter of ${small}. The two discs use the same linear scale.`,
  );
}

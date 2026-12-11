import type { Astronomy, AtlasState, Planet } from '../contracts.ts';
import { PLANETS, DAY, MIN_TIME, MAX_TIME } from '../contracts.ts';
import { asterisms } from '../sky/asterisms.ts';
import {
  sampleTrail,
  projectTrail,
  chartWindow,
  type Trail,
  type Projection,
} from '../chart/model.ts';
import { escapeXML as e, lineWrap } from './record.ts';
export type Inks = 'colour' | 'umber';
export type PrintFiles = Record<string, string>;
export interface PrintChoice {
  note: string;
  inks: Inks;
  name: string;
}
export const WIDTH = 1470,
  HEIGHT = 1015;
const fonts = {
  display: 'Fell,Georgia,serif',
  regular: 'Garamond,Georgia,serif',
  caps: 'Cinzel,Georgia,serif',
};
const mon = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const short = (n: number, d = 2) => n.toFixed(d);
const date = (t: number) => {
  const d = new Date(t);
  return d.getUTCDate() + ' ' + mon[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
};
function txt(
  x: number,
  y: number,
  text: string,
  size: number,
  kind: keyof typeof fonts = 'regular',
  extra = '',
) {
  return `<text x="${x}" y="${y}" font-family="${fonts[kind]}" font-size="${size}" ${extra}>${e(text)}</text>`;
}
const centre = 'text-anchor="middle"',
  italic = 'font-style="italic"';
function path(d: string, attrs: string) {
  return `<path d="${d}" ${attrs}/>`;
}
function img(files: PrintFiles, key: string, x: number, y: number, w: number, h = w) {
  return files[key]
    ? `<image x="${x}" y="${y}" width="${w}" height="${h}" href="${files[key]}" preserveAspectRatio="xMidYMid meet"/>`
    : '';
}
function pt(cx: number, cy: number, r: number, angle: number) {
  let a = (angle * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) };
}
function line(x1: number, y1: number, x2: number, y2: number, ink: string, weight = 1) {
  return `<path d="M${short(x1)} ${short(y1)}L${short(x2)} ${short(y2)}" stroke="${ink}" stroke-width="${weight}" fill="none"/>`;
}
function disk(cx: number, cy: number, r: number, fill: string, stroke = 'none', w = 1) {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`;
}
const upper = (s: string) => s.toUpperCase();
function printOrrery(s: Readonly<AtlasState>, a: Astronomy, files: PrintFiles) {
  const cx = 397,
    cy = 519,
    rad = 282,
    ps = s.view === 'inner' ? PLANETS.slice(0, 4) : PLANETS;
  let out =
    txt(cx, 193, 'I.  THE SYSTEM OF THE SUN', 16, 'caps', centre + ' letter-spacing="2.5"') +
    txt(cx, 223, 'The planetary instrument', 29, 'display', centre);
  out +=
    img(files, 'zephyr', 52, 244, 109) +
    img(files, 'pegasus', 628, 244, 107) +
    img(files, 'telescope', 50, 714, 119) +
    img(files, 'armillary', 622, 713, 119);
  out +=
    disk(cx, cy, rad + 2, '#b39762', '#645132', 1.1) +
    disk(cx, cy, rad - 1, '#244354', '#d7c38f', 1) +
    disk(cx, cy, rad - 21, '#e6d7b3', '#c4ab74', 1) +
    disk(cx, cy, rad - 29, 'url(#paper)', 'none');
  for (let d = 0; d < 360; d++) {
    const p = pt(cx, cy, rad - 22, d),
      q = pt(cx, cy, rad - (d % 10 === 0 ? 30 : d % 5 === 0 ? 27 : 24.7), d);
    out += line(p.x, p.y, q.x, q.y, '#635840', 0.7);
  }
  [
    'ARIES',
    'TAURUS',
    'GEMINI',
    'CANCER',
    'LEO',
    'VIRGO',
    'LIBRA',
    'SCORPIO',
    'SAGITTARIUS',
    'CAPRICORN',
    'AQUARIUS',
    'PISCES',
  ].forEach((v, i) => {
    const angle = i * 30 + 15,
      p = pt(cx, cy, rad - 10.5, angle);
    out += txt(
      p.x,
      p.y + 3,
      v,
      9,
      'caps',
      `${centre} letter-spacing="1.8" fill="#f5dfac" transform="rotate(${90 - angle} ${p.x} ${p.y})"`,
    );
    const q = pt(cx, cy, rad - 20, i * 30),
      r = pt(cx, cy, rad - 1, i * 30);
    out += line(q.x, q.y, r.x, r.y, '#bba36a', 0.7);
  });
  for (let i = 0; i < 24; i++) {
    const p = pt(cx, cy, rad - 32, 15 * i);
    out += path(
      `M${cx} ${cy}L${short(p.x)} ${short(p.y)}`,
      'stroke="#b4a480" stroke-width=".65" stroke-dasharray="2 4"',
    );
  }
  const rs = ps.map((_, i) => 51 + i * (187 / (ps.length - 1)));
  for (const r of rs)
    out += disk(cx, cy, r, 'none', '#8f7b55', 1.15) + disk(cx, cy, r + 2, 'none', '#cdbb91', 0.8);
  ps.forEach((p, i) => {
    const planet = a.orbit(p, s.time),
      q = pt(cx, cy, rs[i], planet.lon);
    out += line(cx, cy, q.x, q.y, '#a58b5c', 2.8) + line(cx, cy - 1, q.x, q.y - 1, '#f5e4af', 0.9);
  });
  const occupied: { x: number; y: number; w: number; h: number }[] = ps.map((p, i) => ({
    ...pt(cx, cy, rs[i], a.orbit(p, s.time).lon),
    w: 31,
    h: 31,
  }));
  occupied.push({ x: cx, y: cy, w: 60, h: 60 });
  ps.forEach((p, i) => {
    const q = pt(cx, cy, rs[i], a.orbit(p, s.time).lon),
      w = [17, 22, 25, 22, 32, 42, 26, 25][i];
    if (p === s.planet) out += disk(q.x, q.y, w / 2 + 4, 'none', '#93482c', 1.4);
    out += img(files, p.toLowerCase(), q.x - w / 2, q.y - w / 2, w);
    const tw = p.length * 7;
    let loc = q,
      best = -1e9;
    for (let k = 0; k < 16; k++) {
      let an = (k * Math.PI) / 4 + 0.24 * (k > 7 ? 1 : 0),
        x = q.x + Math.cos(an) * (tw / 2 + w / 2 + 4 + (k > 7 ? 10 : 0)),
        y = q.y + Math.sin(an) * (8 + w / 2 + 4 + (k > 7 ? 10 : 0)),
        margin = Math.min(
          ...occupied.map((b) =>
            Math.max(Math.abs(x - b.x) - (tw + b.w) / 2, Math.abs(y - b.y) - (14 + b.h) / 2),
          ),
          rad - 32 - Math.hypot(x - cx, y - cy) - tw / 2,
        ),
        score = Math.min(3, margin) - k * 0.04;
      if (score > best) {
        loc = { x, y };
        best = score;
      }
    }
    occupied.push({ ...loc, w: tw, h: 14 });
    out += txt(
      loc.x,
      loc.y + 4,
      p,
      15,
      'regular',
      centre +
        ' ' +
        italic +
        ' fill="#493924" stroke="#efe2c3" stroke-width="3" paint-order="stroke"',
    );
  });
  out += img(files, 'sun', cx - 32, cy - 32, 64);
  return (
    out +
    txt(
      cx,
      838,
      s.view === 'inner' ? 'The four inner orbits.' : 'The eight planetary orbits.',
      18,
      'regular',
      centre + ' ' + italic,
    ) +
    txt(
      cx,
      864,
      'LONGITUDES J2000   ·   RADIAL SPACING COMPRESSED',
      10,
      'caps',
      centre + ' letter-spacing="1.4"',
    )
  );
}
function skyField(a: Astronomy, s: Readonly<AtlasState>) {
  const p = s.planet;
  if (p === 'Earth')
    return (
      txt(1080, 487, 'Earth is the place of observation.', 28, 'display', centre) +
      txt(
        1080,
        520,
        'A geocentric track requires another world.',
        20,
        'regular',
        centre + ' ' + italic,
      )
    );
  const sight = (t: number) => a.sight(p, t)!,
    { start, end } = chartWindow(p, s.time);
  const trail = sampleTrail(sight, start, end),
    rect = { x: 837, y: 363, width: 504, height: 197 },
    proj = projectTrail(trail, rect);
  let out =
    '<defs><clipPath id="sky-crop"><rect x="837" y="363" width="504" height="197"/></clipPath></defs><rect x="800" y="322" width="576" height="286" fill="#1d3c4d" stroke="#7c653f" stroke-width="2"/><rect x="806" y="328" width="564" height="274" fill="none" stroke="#cdb47a" stroke-width=".8"/>';
  out +=
    txt(832, 348, '← EAST', 10, 'caps', 'fill="#ebd9ae" letter-spacing="1.5"') +
    txt(
      1086,
      348,
      'EQUATORIAL • J2000',
      12,
      'caps',
      centre + ' fill="#ebd9ae" letter-spacing="2"',
    ) +
    txt(1346, 348, 'NORTH ↑', 10, 'caps', 'text-anchor="end" fill="#ebd9ae"');
  out += '<g clip-path="url(#sky-crop)">';
  const dx = rect.width / proj.pixelsPerRa,
    dy = rect.height / proj.pixelsPerDec;
  const step = (n: number) => [0.5, 1, 2, 5, 10, 15, 30, 45, 60, 90].find((v) => v >= n) ?? 90;
  for (
    let d = Math.floor((proj.centreRA - dx / 2) / step(dx / 5)) * step(dx / 5);
    d < proj.centreRA + dx / 2;
    d += step(dx / 5)
  ) {
    const x = proj.project(d, proj.centreDec).x;
    out += line(x, rect.y, x, rect.y + rect.height, '#718482', 0.55);
  }
  for (
    let d = Math.floor((proj.centreDec - dy / 2) / step(dy / 4)) * step(dy / 4);
    d < proj.centreDec + dy / 2;
    d += step(dy / 4)
  ) {
    const y = proj.project(proj.centreRA, d).y;
    out += line(rect.x, y, rect.x + rect.width, y, '#718482', 0.55);
  }
  for (const [u, v] of asterisms) {
    const l = proj.project(u.ra, u.dec),
      r = proj.project(v.ra, v.dec);
    if (Math.abs(l.x - r.x) < proj.pixelsPerRa * 180)
      out += line(l.x, l.y, r.x, r.y, '#8c957d', 0.75);
  }
  const candidates = a.stars
    .map((st) => ({ s: st, p: proj.project(st.ra, st.dec) }))
    .filter((v) => proj.contains(v.p));
  for (const { s, p } of candidates) {
    const r = Math.max(0.5, 2.6 - s.mag * 0.34);
    out += disk(+short(p.x), +short(p.y), +short(r), s.mag < 2.8 ? '#f5dc9b' : '#d5d8c7');
  }
  const trace = (samples: Trail['samples'], pr: Projection) =>
    samples
      .map((v, i) => {
        const q = pr.project(v.ra, v.dec);
        return (i ? 'L' : 'M') + short(q.x) + ' ' + short(q.y);
      })
      .join(' ');
  const now = sight(s.time),
    present = { time: s.time, ...now };
  const before = trail.samples.filter((v) => v.time < s.time).concat(present);
  out +=
    path(
      trace(trail.samples, proj),
      'stroke="#efd99d" stroke-width="1.8" fill="none" stroke-dasharray="1 4" stroke-linecap="round"',
    ) + path(trace(before, proj), 'stroke="#f5ba68" stroke-width="2" fill="none"');
  const pos = proj.project(now.ra, now.dec);
  const used: { x: number; y: number; w: number }[] = [{ ...pos, w: 19 }];
  for (const st of trail.stations) {
    const q = proj.project(st.ra, st.dec);
    out += path(`M${q.x} ${q.y - 4}l4 4-4 4-4-4z`, 'fill="#1c3949" stroke="#ead59d"');
  }
  for (const it of candidates.filter((v) => v.s.name).sort((a, b) => a.s.mag - b.s.mag)) {
    if (used.length > 7) break;
    let x = it.p.x + 4,
      y = it.p.y - 6,
      w = it.s.name.length * 7;
    if (
      x < rect.x + 4 ||
      x + w > rect.x + rect.width ||
      y < rect.y + 15 ||
      used.some((v) => Math.abs(v.x - (x + w / 2)) < (v.w + w) / 2 && Math.abs(v.y - y) < 14)
    )
      continue;
    out += txt(
      x,
      y,
      it.s.name,
      14,
      'regular',
      italic + ' fill="#e5dcb9" stroke="#1d3c4d" stroke-width="2.5" paint-order="stroke"',
    );
    used.push({ x: x + w / 2, y, w });
  }
  out +=
    disk(pos.x, pos.y, 5, '#cc6b46', '#f5d49b', 1.5) +
    line(pos.x - 11, pos.y, pos.x - 7, pos.y, '#f6ddb1') +
    line(pos.x + 7, pos.y, pos.x + 11, pos.y, '#f6ddb1') +
    '</g>';
  return (
    out +
    txt(
      1086,
      587,
      date(start) + ' — ' + date(end),
      13,
      'caps',
      centre + ' fill="#e9dabe" letter-spacing="1.1"',
    )
  );
}
export function makePrint(s: Readonly<AtlasState>, a: Astronomy, f: PrintFiles, c: PrintChoice) {
  const p = s.planet,
    solar = a.orbit(p, s.time),
    sight = a.sight(p, s.time),
    iso = new Date(s.time).toISOString(),
    ut = iso.slice(11, 19) + ' UTC';
  let inner =
    '<rect width="1470" height="1015" fill="url(#paper)"/><rect x="20" y="20" width="1430" height="975" fill="none" stroke="#78613f" stroke-width="2"/><rect x="26" y="26" width="1418" height="963" fill="none" stroke="#ac955e"/>';
  inner +=
    txt(51, 59, 'THE CELESTIAL FOLIOS', 14, 'caps', 'letter-spacing="2.2"') +
    txt(
      1418,
      59,
      'VOLUME I   ·   A DATED IMPRESSION',
      14,
      'caps',
      'text-anchor="end" letter-spacing="1.8"',
    ) +
    txt(735, 105, 'The Observer’s Atlas', 54, 'display', centre) +
    txt(
      735,
      137,
      'A record of the planetary instrument and the sky from Earth',
      21,
      'regular',
      centre + ' ' + italic,
    ) +
    line(54, 157, 1417, 157, '#95825b', 1.3) +
    line(759, 180, 759, 881, '#b29c71', 1);
  inner +=
    printOrrery(s, a, f) +
    txt(1087, 193, 'II.  THE OBSERVER’S LEAF', 16, 'caps', centre + ' letter-spacing="2.5"') +
    img(f, p.toLowerCase(), 815, 214, 83) +
    txt(916, 254, p, 43, 'display', 'fill="#793c2a"') +
    txt(918, 282, date(s.time) + ' · ' + ut, 17, 'caps', 'letter-spacing=".8"') +
    skyField(a, s);
  let facts = [
    ['Heliocentric longitude', short(solar.lon) + '°'],
    ['Distance from the Sun', short(solar.radius, 3) + ' au'],
  ];
  if (sight) {
    facts.push(
      ['Right ascension', (sight.ra / 15).toFixed(3) + ' h'],
      ['Declination', short(sight.dec) + '°'],
      ['Distance from Earth', short(sight.distance, 3) + ' au'],
      [
        'Disc illuminated',
        sight.illuminated > 0.9995 && sight.illuminated < 1
          ? '>99.9%'
          : sight.illuminated < 0.0005 && sight.illuminated > 0
            ? '<0.1%'
            : short(100 * sight.illuminated, 1) + '%',
      ],
    );
  }
  facts.forEach(([k, v], i) => {
    let x = 813 + (i % 2) * 290,
      y = 644 + Math.floor(i / 2) * 36;
    inner +=
      txt(x, y, k, 16, 'regular', italic) +
      txt(x + 250, y, v, 18, 'regular', 'text-anchor="end"') +
      line(x, y + 5, x + 252, y + 5, '#c2b28e', 0.7);
  });
  inner += txt(813, 769, 'MARGINAL NOTE', 12, 'caps', 'letter-spacing="2"');
  const notes = lineWrap(
    c.note || 'Recorded with the moving figure and the observer’s leaf.',
    61,
    3,
  );
  notes.forEach((v, i) => {
    inner += txt(813, 800 + i * 24, v, 20, 'regular', italic);
  });
  if (c.name) inner += txt(1365, 876, '— ' + c.name, 17, 'regular', 'text-anchor="end" ' + italic);
  inner +=
    line(53, 896, 1417, 896, '#95825b', 1.2) +
    txt(
      735,
      927,
      'The solid track runs up to the recorded sight. The dotted line continues beyond it. Diamonds mark reversals of ecliptic longitude.',
      18,
      'regular',
      centre,
    ) +
    txt(
      735,
      958,
      'Astronomy Engine · HYG 4.1 / David Nash, adapted (CC BY-SA 4.0) · J2000 coordinates · Illustrative portraits and enlarged bodies',
      14,
      'regular',
      centre,
    );
  const metadata = e(
    JSON.stringify({
      edition: 'The Observer’s Atlas 1',
      utc: iso,
      world: p,
      orbits: s.view,
      note: c.note,
      observer: c.name,
      fontLicences: Object.fromEntries(Object.entries(f).filter(([k]) => k.startsWith('license-'))),
      starSource: 'https://github.com/astronexus/HYG-Database',
      starCredit: 'HYG 4.1 by David Nash, filtered catalogue, CC BY-SA 4.0',
      starLicense: 'https://creativecommons.org/licenses/by-sa/4.0/',
    }),
  );
  const font = (key: string, family: string, style = 'normal') =>
    f[key]
      ? `@font-face{font-family:${family};font-style:${style};src:url(${f[key]}) format('woff2')}`
      : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-labelledby="folio-title folio-desc"><title id="folio-title">${e(p + ' · ' + date(s.time) + ' · The Observer’s Atlas')}</title><desc id="folio-desc">A dated plate of the solar system with an Earth-centred star chart and the observer's note.</desc><metadata>${metadata}</metadata><defs><style>${font('font-display', 'Fell') + font('font-serif', 'Garamond') + font('font-italic', 'Garamond', 'italic') + font('font-caps', 'Cinzel')}</style><linearGradient id="paper" x2="1" y2=".7"><stop stop-color="#efe3c5"/><stop offset=".47" stop-color="#faf0d9"/><stop offset="1" stop-color="#e8d8b4"/></linearGradient><filter id="umber" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".278 .546 .106 0 .07 .242 .475 .092 0 .045 .196 .385 .075 0 .025 0 0 0 1 0"/></filter></defs><g fill="#342e24"${c.inks === 'umber' ? ' filter="url(#umber)"' : ''}>${inner}</g></svg>`;
}

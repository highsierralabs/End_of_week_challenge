import type { Astronomy, Planet, Sight, Star } from '../contracts.ts';
import { greatCircle } from '../chart/model.ts';
import { projection } from '../register-map/geometry.ts';
import type { Direction, XY } from '../register-map/geometry.ts';
import { nearestStar, read, utcLabel } from './model.ts';
import type { Entry, Pair } from './model.ts';

export const esc = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const rad = Math.PI / 180,
  n = (v: number) => Number(v.toFixed(2));
export const degree = (v: number) => v.toFixed(3) + '°';
export const signed = (v: number) =>
  Math.abs(v) < 0.0005 ? '0.000°' : (v < 0 ? '−' : '+') + degree(Math.abs(v));
export const rightAscension = (v: number) => (v / 15).toFixed(5) + ' h';
function midpoint(a: Direction, b: Direction): Direction {
  const v = (p: Direction) => [
    Math.cos(p.dec * rad) * Math.cos(p.ra * rad),
    Math.cos(p.dec * rad) * Math.sin(p.ra * rad),
    Math.sin(p.dec * rad),
  ];
  const u = v(a),
    w = v(b),
    [x, y, z] = u.map((t, i) => t + w[i]);
  if (Math.hypot(x, y, z) < 1e-8) return { ra: (a.ra + 90) % 360, dec: 0 };
  return { ra: (Math.atan2(y, x) / rad + 360) % 360, dec: Math.atan2(z, Math.hypot(x, y)) / rad };
}
export function skyPlate(
  astro: Astronomy,
  planet: Planet,
  early: Sight,
  late: Sight | null,
  star: Star | null,
) {
  const centre = late ? midpoint(early, late) : early,
    project = projection(centre).forward;
  const a = project(early)!,
    b = late ? project(late) : null,
    fixed = star ? project(star) : null;
  const points = [a, ...(b ? [b] : []), ...(fixed ? [fixed] : [])];
  const scale = Math.min(
    66 / (Math.max(0.055, ...points.map((q) => Math.abs(q.y))) * 1.13),
    188 / (Math.max(0.08, ...points.map((q) => Math.abs(q.x))) * 1.15),
  );
  const pos = (q: XY) => ({ x: 235 + q.x * scale, y: 86 + q.y * scale });
  const within = (q: XY) => q.x >= 7 && q.x <= 463 && q.y >= 7 && q.y <= 161;
  let dots = '';
  let count = 0;
  for (const st of astro.stars) {
    const q = project(st);
    if (!q) continue;
    const p = pos(q);
    if (!within(p)) continue;
    dots +=
      '<circle cx="' +
      n(p.x) +
      '" cy="' +
      n(p.y) +
      '" r="' +
      n(Math.max(0.65, 2.55 - 0.35 * st.mag)) +
      '" fill="#506572"/>';
    if (++count >= 300) break;
  }
  const path: string[] = [];
  if (late)
    for (const v of greatCircle(early, late)) {
      const q = project(v);
      if (q) {
        const p = pos(q);
        path.push((path.length ? 'L' : 'M') + n(p.x) + ' ' + n(p.y));
      }
    }
  function marker(q: XY, label: string, side: number, colour: string) {
    const p = pos(q);
    return (
      '<g stroke="' +
      colour +
      '" fill="none"><circle cx="' +
      n(p.x) +
      '" cy="' +
      n(p.y) +
      '" r="5.8"/><path d="M' +
      n(p.x - 9) +
      ' ' +
      n(p.y) +
      'h5m8 0h5M' +
      n(p.x) +
      ' ' +
      n(p.y - 9) +
      'v5m0 8v5"/></g>' +
      '<text x="' +
      n(p.x + side * 9) +
      '" y="' +
      n(p.y + (side < 0 ? -7 : 16)) +
      '" text-anchor="' +
      (side < 0 ? 'end' : 'start') +
      '" fill="' +
      colour +
      '" stroke="#f0e6cc" stroke-width="2.5" paint-order="stroke" font-size="16">' +
      label +
      '</text>'
    );
  }
  let anchor = '';
  if (fixed && star) {
    const p = pos(fixed),
      side = p.x > 325 ? -1 : 1;
    const baseline = p.y > 125 ? p.y - 9 : p.y + 15;
    anchor =
      '<path transform="translate(' +
      n(p.x) +
      ' ' +
      n(p.y) +
      ')" d="M0-5l1.5 3.5 3.8 1-3.8 1.2L0 5l-1.4-3.3L-5 0l3.6-1.5z" fill="#88632f" stroke="#705125"/>' +
      '<text x="' +
      n(p.x + side * 6) +
      '" y="' +
      n(baseline) +
      '" text-anchor="' +
      (side < 0 ? 'end' : 'start') +
      '" font-style="italic" font-size="15" fill="#66502e" stroke="#f0e6cc" stroke-width="2" paint-order="stroke">' +
      esc(star.name) +
      '</text>';
  }
  const step =
    [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60]
      .filter((v) => 4 * Math.tan((v * rad) / 4) * scale <= 65)
      .at(-1) ?? 0.1;
  const length = 4 * Math.tan((step * rad) / 4) * scale;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' +
    esc(planet) +
    ' against fixed catalogue stars, north up and east left, ' +
    step +
    ' degree angular ruler at centre" viewBox="0 0 470 196" style="width:100%;display:block;font-family:Georgia,serif">' +
    '<rect x="2" y="2" width="466" height="163" fill="#eee4cc" stroke="#9a8c71"/><rect x="5" y="5" width="460" height="157" fill="none" stroke="#c1b396"/>' +
    '<path d="M235 8v153M8 86h454" fill="none" stroke="#b5a78a" stroke-width=".6" stroke-dasharray="1.5 4"/>' +
    dots +
    '<path d="' +
    path.join('') +
    '" fill="none" stroke="#576b75" stroke-width="1.2" stroke-dasharray="4 3"/>' +
    anchor +
    marker(a, b ? 'A' : planet, -1, '#214b60') +
    (b ? marker(b, 'B', 1, '#943e2d') : '') +
    '<g fill="#443d30" font-size="13"><path d="M9 180h' +
    n(length) +
    'm0-4v8M9 176v8" fill="none" stroke="#655a45"/><text x="' +
    n(16 + length) +
    '" y="185">' +
    step +
    '° at centre</text><text x="460" y="185" text-anchor="end">N up · E left · J2000</text></g></svg>'
  );
}
export function values(astro: Astronomy, e: Entry) {
  const rec = read(astro, e),
    s = rec.sight;
  const list = (pairs: string[][]) =>
    '<dl class="nb-values">' +
    pairs.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') +
    '</dl>';
  if (!s)
    return (
      list([
        ['Solar longitude', degree(rec.orbit.lon)],
        ['Solar latitude', signed(rec.orbit.lat)],
        ['Solar distance', rec.orbit.radius.toFixed(5) + ' AU'],
      ]) +
      '<p class="nb-caption">Earth is the observing station. These coordinates are heliocentric on the J2000 ecliptic.</p>'
    );
  return list([
    ['Right ascension', rightAscension(s.ra)],
    ['Declination', signed(s.dec)],
    ['Earth distance', s.distance.toFixed(5) + ' AU'],
    ['Ecliptic longitude', degree(s.lon)],
    ['Illuminated disc', (100 * s.illuminated).toFixed(2) + '%'],
    ['IAU region', esc(rec.region!)],
  ]);
}
export function comparison(astro: Astronomy, p: Pair) {
  const sky = skyPlate(astro, p.a.world, p.early, p.late, p.star);
  return (
    '<div class="nb-pair-dates"><p><b>A · Earlier</b> ' +
    utcLabel(p.a.utc) +
    '</p><p><b>B · Later</b> ' +
    utcLabel(p.b.utc) +
    '</p></div>' +
    sky +
    '<dl class="nb-values nb-pair-values"><div><dt>Longitude B − A</dt><dd>' +
    signed(p.longitude) +
    '</dd></div><div><dt>Sky separation</dt><dd>' +
    degree(p.angle) +
    '</dd></div><div><dt>Elapsed time</dt><dd>' +
    Number(p.days.toFixed(5)) +
    ' d</dd></div></dl>' +
    (p.star
      ? '<p class="nb-caption">Fixed reference <b>' +
        esc(p.star.name) +
        '</b> · ' +
        degree(p.nearA!) +
        ' from A · ' +
        degree(p.nearB!) +
        ' from B.</p>'
      : '') +
    '<p class="nb-caption">The dashed arc joins the two sightings. Longitude change takes the shorter turn, east positive, from −180° inclusive to +180° exclusive. Sky separation is the unsigned great-circle angle.</p>'
  );
}
export function recordDocument(astro: Astronomy, e: Entry, pair: Pair | null) {
  const s = read(astro, e).sight,
    star = s ? nearestStar(astro.stars, s) : null;
  let additional = '';
  if (pair) {
    const companion = pair.a.id === e.id ? pair.b : pair.a;
    const endpoint = (code: string, v: Sight) =>
      '<tr><th scope="row">' +
      code +
      '</th><td>' +
      rightAscension(v.ra) +
      '</td><td>' +
      signed(v.dec) +
      '</td><td>' +
      degree(v.lon) +
      '</td></tr>';
    additional =
      '<section class="measurement"><h2>Two sightings of ' +
      esc(e.world) +
      '</h2>' +
      comparison(astro, pair) +
      '<table class="endpoints"><caption>Geocentric directions on J2000 axes</caption><thead><tr><th>Sighting</th><th>Right ascension</th><th>Declination</th><th>Ecliptic longitude</th></tr></thead><tbody>' +
      endpoint('A', pair.early) +
      endpoint('B', pair.late) +
      '</tbody></table></section>' +
      '<section><h2>Companion note</h2><p>' +
      utcLabel(companion.utc) +
      (companion.observer ? ' · ' + esc(companion.observer) : '') +
      '</p><p class="note">' +
      (esc(companion.note) || 'No note recorded.') +
      '</p></section>';
  }
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;"><title>' +
    esc(e.world + ' · ' + e.utc.slice(0, 10) + ' · Observer’s Notebook') +
    '</title><style>' +
    '@page{size:auto;margin:15mm}*{box-sizing:border-box}body{margin:20px auto;max-width:720px;background:#f5eedc;color:#302b23;font:16px/1.38 Georgia,serif}main{padding:24px;border:3px double #9d8558}header{border-bottom:3px double #a28b5f;padding-bottom:10px}h1,h2,p{margin:6px 0}h1{font-size:36px;font-weight:normal;line-height:1.1}h2{font-size:23px;font-weight:normal}.edition,dt{font-size:12px;letter-spacing:.035em;color:#604f36}.nb-values{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;border-block:1px solid #b39c77;padding:8px 0;margin:10px 0}dd{margin:2px 0;color:#273f4c}.note{white-space:pre-wrap;overflow-wrap:anywhere}.nb-caption,footer{font-size:13px}.measurement{break-inside:avoid}footer{border-top:1px solid #b39c77;margin-top:14px;padding-top:7px}svg{max-height:200px}.nb-pair-dates b{display:inline-block;min-width:85px}h2{break-after:avoid}p{orphans:3;widows:3}@media print{body{background:white;margin:0;max-width:none}main{border:0;padding:0}}@media(max-width:400px){main{padding:10px}.nb-values{grid-template-columns:1fr 1fr}}' +
    '.endpoints{border-collapse:collapse;width:100%;margin:8px 0;font-size:13px}.endpoints caption{text-align:left;font-style:italic}.endpoints td,.endpoints th{text-align:left;padding:3px 4px;border-bottom:1px solid #b39c77}@media print{body{font-size:10.5pt;line-height:1.3}h1{font-size:25pt}h2{font-size:16pt}svg{max-height:155px}.nb-values{margin:7px 0;padding:6px 0}footer{font-size:9pt;margin-top:10px}}</style></head><body><main><header><div class="edition">THE OBSERVER’S ATLAS · PRIVATE OBSERVING RECORD</div><h1>' +
    esc(e.world) +
    '</h1><p>' +
    utcLabel(e.utc) +
    '</p>' +
    (e.observer ? '<p>Observer · ' + esc(e.observer) + '</p>' : '') +
    '</header>' +
    '<section><h2>Filed reading</h2>' +
    values(astro, e) +
    (s && !pair ? skyPlate(astro, e.world, s, null, star) : '') +
    '</section>' +
    '<section><h2>Observer’s note</h2><p class="note">' +
    (esc(e.note) || 'No note recorded.') +
    '</p></section>' +
    additional +
    '<footer>Computed with Astronomy Engine 2.1.19. Sky directions are apparent from Earth’s centre, on fixed J2000 axes. Right ascension uses hours and other angles use degrees. Distances use astronomical units. Catalogue stars are fixed at J2000, from David Nash’s HYG 4.1 (CC BY-SA 4.0). The star plot is stereographic, with an angular scale calibrated at its centre.</footer></main></body></html>'
  );
}

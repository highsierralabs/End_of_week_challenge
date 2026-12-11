import { miniature } from '../edition/miniatures.ts';
import { RAD } from '../sightline/model.ts';
import { origin, compassRadius, pivot, ruleUnit, type Geometry, type Mark } from './model.ts';
const ink: Record<string, string> = {
  Sun: '#ad7a2f',
  Mercury: '#6c695b',
  Venus: '#a27a40',
  Earth: '#346978',
  Mars: '#a24b37',
  Jupiter: '#93613b',
  Saturn: '#927747',
  Uranus: '#527973',
  Neptune: '#466282',
};
const f = (n: number) => Number(n.toFixed(3));
type Box = { x: number; y: number; w: number; h: number };
const gap = (a: Box, b: Box) =>
  Math.max(Math.abs(a.x - b.x) - (a.w + b.w) / 2, Math.abs(a.y - b.y) - (a.h + b.h) / 2);
const xy = (r: number, d: number) => ({
  x: 320 + r * Math.cos(d * RAD),
  y: 320 - r * Math.sin(d * RAD),
});
const line = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  `M${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}`;

export function ground() {
  const compass = Array.from(
    { length: 72 },
    (_, i) =>
      `<path d="${line(xy(i % 3 === 0 ? 222 : 230, i * 5), xy(236, i * 5))}" stroke="#947e53" stroke-width="${i % 3 === 0 ? 0.9 : 0.5}"/>`,
  ).join('');
  return `<defs><radialGradient id="sr-vellum" cx=".38" cy=".32" r=".84"><stop stop-color="#fbf5df"/><stop offset=".73" stop-color="#f5ebcd"/><stop offset="1" stop-color="#dfd0ad"/></radialGradient><linearGradient id="sr-brass" x2="0" y2="1"><stop stop-color="#8b6d39"/><stop offset=".13" stop-color="#edcf8b"/><stop offset=".48" stop-color="#c7a66a"/><stop offset=".68" stop-color="#f1dcaa"/><stop offset="1" stop-color="#8c713f"/></linearGradient><pattern id="sr-weave" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4 4 0" stroke="#957e59" stroke-width=".38" opacity=".27"/></pattern><clipPath id="sr-fieldclip"><circle cx="320" cy="320" r="223"/></clipPath><path id="sr-title-arc" d="M137 199A220 220 0 0 1 503 199"/></defs>
  <circle cx="320" cy="320" r="244.4" fill="url(#sr-vellum)" fill-opacity=".95" stroke="#9e8d66" stroke-width="1"/><circle cx="320" cy="320" r="240" fill="url(#sr-weave)" stroke="#b1a17b" stroke-width=".8"/><circle cx="320" cy="320" r="236" fill="none" stroke="#9e8963" stroke-width=".6"/>${compass}
  <text class="sr-arc"><textPath href="#sr-title-arc" startOffset="50%" text-anchor="middle">EARTH SIGHT · ECLIPTIC J2000</textPath></text>
  <g class="sr-registration" aria-hidden="true">${[0, 90, 180, 270]
    .map((d) => {
      const p = xy(233, d);
      return `<circle cx="${p.x}" cy="${p.y}" r="3" fill="#cbad70" stroke="#816e4f" stroke-width=".7"/><path d="m${p.x - 1.4} ${p.y + 1.1} 2.8-2.2" stroke="#89724c" stroke-width=".7"/>`;
    })
    .join('')}</g>`;
}
function atlasInset(g: Geometry): { box: Box; content: string } | null {
  if (!g.inset) return null;
  const { a, b, factor } = g.inset;
  const pts = g.marks,
    dir = g.bearing === null ? { x: 1, y: 0 } : ruleUnit(g.bearing);
  const candidates = [145, 35, 215, 325, 95, 265].map((angle) => xy(158, angle));
  const score = (p: { x: number; y: number }) =>
    Math.min(
      ...pts.map((m) => Math.hypot(m.x - p.x, m.y - p.y) - 42),
      Math.abs((p.x - origin.x) * dir.y - (p.y - origin.y) * dir.x) + 10,
      Math.abs((p.x - g.earth.x) * dir.y - (p.y - g.earth.y) * dir.x) + 10,
    );
  const centre = candidates.reduce((a, b) => (score(a) > score(b) ? a : b));
  const box = { ...centre, w: 108, h: 72 },
    x = centre.x - 54,
    y = centre.y - 36;
  const dx = ((b.x - a.x) * factor) / 2,
    dy = ((b.y - a.y) * factor) / 2;
  const m = (n: Mark, sgn: number) =>
    `<circle cx="${f(centre.x + sgn * dx)}" cy="${f(centre.y + sgn * dy + 1)}" r="3" fill="${ink[n.name]}" stroke="#4c4636" stroke-width=".5"/>`;
  const tiny = Math.hypot(dx, dy) < 2.4;
  return {
    box,
    content: `<g class="sr-inset-panel"><rect data-rule-inset x="${f(x)}" y="${f(y)}" width="108" height="72" rx="3" fill="#f3e7c6" stroke="#96805b"/><rect x="${f(x + 3)}" y="${f(y + 3)}" width="102" height="66" rx="2" fill="none" stroke="#b8a67d" stroke-width=".65"/><text x="${f(centre.x)}" y="${f(y + 14)}" text-anchor="middle" class="sr-inset-head">DETAIL ×${f(factor).toFixed(1)}</text><path d="${line({ x: centre.x - dx, y: centre.y - dy + 1 }, { x: centre.x + dx, y: centre.y + dy + 1 })}" stroke="#8a7957" stroke-width=".7"/>${m(a, -1)}${m(b, 1)}<text text-anchor="middle" x="${f(centre.x)}" y="${f(y + 62)}" class="sr-inset-names">${tiny ? 'Coincident centres' : a.name + ' · ' + b.name}</text></g>`,
  };
}
function captions(g: Geometry, inset: Box | null): string {
  const busy: Box[] = g.marks.map((m) => ({ ...m, w: m.radius * 2 + 6, h: m.radius * 2 + 6 }));
  if (inset) busy.push(inset);
  let out = '';
  for (const m of [...g.marks].reverse()) {
    const width = m.name.length * 8 + 9;
    const positions = [-20, 20, -160, 160, 60, -60, 120, -120, 0, 180].flatMap((d) =>
      [1, 1.6, 2.3].map((k) => ({
        x: m.x + Math.cos(d * RAD) * (width / 2 + 13) * k,
        y: m.y + Math.sin(d * RAD) * 24 * k,
        w: width,
        h: 17,
      })),
    );
    const score = (b: Box) =>
      Math.min(...busy.map((a) => gap(a, b)), 221 - Math.hypot(b.x - 320, b.y - 320) - width / 2) -
      Math.hypot(b.x - m.x, b.y - m.y) * 0.11;
    const best = positions.reduce((a, b) => (score(a) > score(b) ? a : b));
    busy.push(best);
    const end = { x: best.x + (m.x < best.x ? -1 : 1) * (width / 2 - 3), y: best.y };
    out += `<path d="${line(m, end)}" fill="none" stroke="${ink[m.name]}" stroke-width=".85"/><text data-rule-caption="${m.name}" x="${f(best.x)}" y="${f(best.y + 5)}" text-anchor="middle" class="sr-name" fill="${ink[m.name]}">${m.name}</text>`;
  }
  return out;
}
function marker(m: Mark) {
  const r = m.radius;
  if (m.name === 'Sun')
    return `<g transform="translate(320 320)" class="sr-sun"><circle r="${f(r)}" fill="#d3ad5e" stroke="#816436" stroke-width=".7"/><circle r="${f(r * 0.43)}" fill="#fcdf9d"/></g>`;
  return `<g data-rule-world="${m.name}" data-radius="${m.radius}" transform="translate(${m.x} ${m.y})"><circle r="${f(r)}" fill="${ink[m.name]}" stroke="#4f4938" stroke-width=".6"/>${r > 3.6 ? `<image href="${miniature(m.name)}" x="${-r + 0.35}" y="${-r + 0.35}" width="${2 * r - 0.7}" height="${2 * r - 0.7}"/>` : ''}<circle r="${Math.min(r * 0.35, 1.2)}" fill="#fff4d5" stroke="#514c39" stroke-width=".4"/></g>`;
}
export interface Held {
  bearing: number;
  earth: { x: number; y: number };
  target: { x: number; y: number };
  scale: number;
}
export function inked(g: Geometry, fraction: number, pin: Held | null) {
  const out: string[] = [],
    inset = atlasInset(g);
  for (let i = 1; i * g.barAU * g.scale < 216; i++) {
    const r = i * g.barAU * g.scale;
    out.push(
      `<circle cx="320" cy="320" r="${f(r)}" fill="none" stroke="#aba188" stroke-width=".63" stroke-dasharray="2 4"/>`,
    );
  }
  for (let a = 0; a < 360; a += 30)
    out.push(
      `<path d="${line(origin, xy(218, a))}" stroke="#b4ac92" stroke-width=".6" stroke-dasharray="3 4"/>`,
    );
  if (g.bearing !== null && g.target && g.witness) {
    const bearing = g.bearing,
      rot = -bearing,
      p = pivot(g, fraction);
    if (pin) {
      const rescale = (q: { x: number; y: number }) => ({
        x: 320 + ((q.x - 320) * g.scale) / pin.scale,
        y: 320 + ((q.y - 320) * g.scale) / pin.scale,
      });
      const oldEarth = rescale(pin.earth),
        oldTarget = rescale(pin.target);
      out.push(
        `<g data-held-sight fill="none" stroke="#487478" stroke-width="1.25"><path d="${line(oldEarth, oldTarget)}" stroke-dasharray="4 3"/><circle cx="${f(oldEarth.x)}" cy="${f(oldEarth.y)}" r="4"/><circle cx="${f(oldTarget.x)}" cy="${f(oldTarget.y)}" r="4"/></g><g transform="translate(320 320) rotate(${-pin.bearing})"><path d="m240-5 10 5-10 5Z" fill="#f4e4b5" stroke="#4c7074" stroke-width="1.2"/></g>`,
      );
    }
    out.push(`<path data-witness-line d="${line(origin, g.witness)}" fill="none" stroke="#aa4d32" stroke-width="1.65" stroke-dasharray="4 3"/>
      <g clip-path="url(#sr-fieldclip)"><g data-rule-alidade transform="translate(${p.x} ${p.y}) rotate(${rot})"><path d="M-12-3.8Q-16 0-12 3.8L408 3.8l6-3.8-6-3.8Z" fill="url(#sr-brass)" stroke="#887049" stroke-width=".8"/><path d="M2-.3H410" stroke="#765934" stroke-width=".78"/><path d="M5-2.8H408" stroke="#fff1c7" stroke-width=".7"/>${Array.from({ length: 52 }, (_, i) => `<path d="M${i * 8} 3.7v-${i % 5 === 0 ? 3.4 : 1.5}" stroke="#857047" stroke-width=".55"/>`).join('')}
      <circle r="7.3" fill="url(#sr-brass)" stroke="#745d39"/><circle r="3.6" fill="#f5e9c9" stroke="#87764f" stroke-width=".7"/><path data-rule-grip d="M-9 0H410" fill="none" stroke="transparent" stroke-width="17" pointer-events="stroke"/></g></g>
      <path data-earth-thread d="${line(g.earth, g.target)}" stroke="#235962" stroke-width="1.25" fill="none" stroke-dasharray="2 2"/>
      <g transform="translate(320 320) rotate(${rot})"><path data-rule-witness d="M240-5.3 263 0 240 5.3 244 0Z" fill="#a44831" stroke="#7c3c2c" stroke-width=".75"/><path d="M245 0h12" stroke="#eac993" stroke-width="1"/></g>`);
    // Parallel lines share this arrowhead orientation even when they overlap at opposition.
    const q = {
      x: g.earth.x + (g.target.x - g.earth.x) * 0.7,
      y: g.earth.y + (g.target.y - g.earth.y) * 0.7,
    };
    out.push(
      `<path d="m-3-2.4 4 2.4-4 2.4" transform="translate(${q.x} ${q.y}) rotate(${rot})" stroke="#31565d" stroke-width="1.2" fill="none"/>`,
    );
  }
  out.push(captions(g, inset?.box ?? null), ...g.marks.map(marker));
  if (inset) out.push(inset.content);
  const bar = g.barAU * g.scale;
  out.push(
    `<g transform="translate(320 524)"><path d="M${-bar / 2} -4v8m0-4h${bar}m0-4v8" stroke="#5a5843" stroke-width="1.1" fill="none"/><text y="15" text-anchor="middle" class="sr-scale">${g.barAU} au</text></g>`,
  );
  return out.join('');
}

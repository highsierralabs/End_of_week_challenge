import { longitudeOffset, interpolate, type Point, type Passage, type Frame } from './model.ts';
import { nearestTime } from '../chart/model.ts';
const x0 = 35,
  y0 = 27;
export const fieldW = 378,
  fieldH = 146;
export function pickBead(passages: readonly Passage[], frame: Frame, x: number, y: number): number {
  const at = {
    x: frame.left + ((x - x0) / fieldW) * (frame.right - frame.left),
    y: frame.top - ((y - y0) / fieldH) * (frame.top - frame.bottom),
  };
  let best = Infinity,
    fraction = 0.5;
  for (const p of passages) {
    const near = nearestTime(
      p.west.map((point) => ({ x: -longitudeOffset(point, p), y: point.lat, time: point.time })),
      at,
    );
    if (near.distance < best) {
      best = near.distance;
      fraction = (near.time - p.first.time) / (p.last.time - p.first.time);
    }
  }
  return fraction;
}
const inks = ['#f4cf83', '#f2a790'];
export const days = (time: number) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(time);
export const year = (time: number) => new Date(time).getUTCFullYear();
export const num = (n: number, digits = 2) => n.toFixed(digits);
export function yearRange(p: Passage) {
  const a = year(p.first.time),
    b = year(p.last.time);
  return a === b ? String(a) : a + '–' + String(b).slice(-2);
}
function step(span: number, target: number) {
  const approx = span / target,
    base = 10 ** Math.floor(Math.log10(approx));
  return ([1, 2, 5, 10].find((q) => q * base >= approx) ?? 10) * base;
}
export function sheet(
  series: readonly { passage: Passage; side: number }[],
  frame: Frame,
  fraction: number,
  id: string,
): string {
  const sx = (v: number) => x0 + ((v - frame.left) / (frame.right - frame.left)) * fieldW,
    sy = (v: number) => y0 + ((frame.top - v) / (frame.top - frame.bottom)) * fieldH;
  const xy = (point: Point, pass: Passage) => [sx(-longitudeOffset(point, pass)), sy(point.lat)];
  const line = (points: Point[], pass: Passage) =>
    points
      .map(
        (p, i) =>
          (i ? 'L' : 'M') +
          xy(p, pass)
            .map((n) => n.toFixed(3))
            .join(' '),
      )
      .join('');
  const blocks = [
    `<svg class="rc-plot" viewBox="0 0 430 202" role="img" aria-label="${series.map((s) => s.passage.planet + ' ' + yearRange(s.passage)).join(' and ')} plotted on a common longitude and latitude grid. East left, north up." data-frame="${[frame.left, frame.right, frame.bottom, frame.top].join(',')}"><defs><pattern id="hatch-${id}" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4L4 0" stroke="#e1d4a9" stroke-width=".3" opacity=".15"/></pattern><clipPath id="clip-${id}"><rect x="${x0}" y="${y0}" width="${fieldW}" height="${fieldH}"/></clipPath></defs><rect x="2" y="2" width="426" height="198" rx="2" fill="#28464f" stroke="#a48c5e"/><rect x="6" y="6" width="418" height="190" fill="url(#hatch-${id})" stroke="#ac9771" stroke-width=".45"/><text x="14" y="19" class="rc-maphead">ECLIPTIC LATITUDE</text><text x="414" y="19" text-anchor="end" class="rc-maphead">← EAST　·　WEST →</text>`,
  ];
  const dx = step(frame.right - frame.left, 6),
    dy = step(frame.top - frame.bottom, 4);
  for (let i = Math.ceil(frame.left / dx); i <= Math.floor(frame.right / dx); i++) {
    const n = i * dx,
      x = sx(n);
    blocks.push(
      `<path d="M${x} ${y0}v${fieldH}" stroke="${i === 0 ? '#d6c08e' : '#9aab9f'}" stroke-width="${i === 0 ? 0.9 : 0.45}" opacity=".68"/><text x="${x}" y="188" text-anchor="middle" class="rc-tick">${Math.abs(n)}°${n > 0 ? 'W' : n < 0 ? 'E' : ''}</text>`,
    );
  }
  for (let i = Math.ceil(frame.bottom / dy); i <= Math.floor(frame.top / dy); i++) {
    const n = i * dy,
      y = sy(n);
    blocks.push(
      `<path d="M${x0} ${y}h${fieldW}" stroke="#b7baaa" stroke-width="${i === 0 ? 0.9 : 0.4}" stroke-dasharray="${i === 0 ? '3 2' : '2 3'}" opacity=".75"/><text x="31" y="${y + 3}" text-anchor="end" class="rc-tick">${n > 0 ? '+' : ''}${n}°</text>`,
    );
  }
  blocks.push(
    `<rect x="${x0}" y="${y0}" width="${fieldW}" height="${fieldH}" fill="none" stroke="#b6aa85" stroke-width=".5"/><g clip-path="url(#clip-${id})">`,
  );
  for (const { passage: p, side } of series) {
    const ink = inks[side],
      first = xy(p.first, p),
      last = xy(p.last, p),
      bead = xy(interpolate(p, fraction), p);
    blocks.push(
      `<path d="${line(p.before, p)} ${line(p.after, p)}" stroke="${ink}" stroke-width="1.4" stroke-dasharray="3 3" fill="none"/><path data-path="${side}" d="${line(p.west, p)}" stroke="${ink}" stroke-width="2.2" fill="none"/>`,
    );
    if (series.length > 1) {
      for (const i of [24, 72]) {
        const [cx, cy] = xy(p.west[i], p);
        blocks.push(
          side === 0
            ? `<circle cx="${cx}" cy="${cy}" r="2" fill="#28464f" stroke="${ink}" stroke-width="1.2"/>`
            : `<path d="M-2-2l4 4m-4 0 4-4" transform="translate(${cx} ${cy})" stroke="${ink}" stroke-width="1.3"/>`,
        );
      }
    }
    // The arrow follows the tangent in chronological order.
    const [ax, ay] = xy(p.west[60], p),
      [bx, by] = xy(p.west[62], p),
      angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    blocks.push(
      `<path d="M-4-3.5 3 0 -4 3.5" transform="translate(${bx} ${by}) rotate(${angle})" stroke="${ink}" stroke-width="1.6" fill="none"/><path d="m0-4.5 4.5 4.5-4.5 4.5-4.5-4.5Z" transform="translate(${first.join(' ')})" stroke="${ink}" fill="#28464f" stroke-width="1.6"/><circle cx="${last[0]}" cy="${last[1]}" r="3.7" stroke="${ink}" fill="#28464f" stroke-width="1.6"/><g class="rc-bead" data-bead="${side}" transform="translate(${bead.join(' ')})"><circle r="6.2" fill="#28464f" stroke="${ink}" stroke-width=".85"/><circle r="2.8" fill="${ink}"/></g>`,
    );
  }
  blocks.push('</g></svg>');
  return blocks.join('');
}

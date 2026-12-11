import { DAY } from '../contracts.ts';
const full = 2 * Math.PI;
const polar = (r: number, a: number) => [320 + r * Math.cos(a), 320 - r * Math.sin(a)];
export function calendarBand(year: number) {
  let markup =
    '<circle cx="320" cy="321.8" r="316" fill="#776242"/><circle cx="320" cy="320" r="316" fill="url(#oa-gilt)" stroke="#665741" stroke-width="1.5"/><circle cx="320" cy="320" r="312.6" fill="#ecdfb5" stroke="#89774f"/><circle cx="320" cy="320" r="300" fill="none" stroke="#ac955f"/>';
  const start = Date.UTC(year, 0, 1),
    end = Date.UTC(year + 1, 0, 1),
    len = (end - start) / DAY;
  for (let d = 0; d < len; d++) {
    const t = new Date(start + d * DAY),
      dd = t.getUTCDate(),
      a = Math.PI / 2 + (full * d) / len,
      s = polar(311.8, a),
      e = polar(dd === 1 ? 300.3 : dd % 5 === 0 ? 307.8 : 310, a);
    markup += `<path d="M${s.map((v) => v.toFixed(2)).join(' ')}L${e.map((v) => v.toFixed(2)).join(' ')}" stroke="#776445" stroke-width="${dd === 1 ? 0.85 : 0.48}"/>`;
    if (dd === 15) {
      const p = polar(305.4, a),
        name = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][
          t.getUTCMonth()
        ];
      markup += `<text x="${p[0]}" y="${p[1]}" transform="rotate(${90 - (a * 180) / Math.PI} ${p.join(' ')})" text-anchor="middle" dominant-baseline="central" font-family="Cinzel,Georgia,serif" fill="#604b31" letter-spacing="1.9" font-size="6.7">${name}</text>`;
    }
  }
  return markup;
}
export function calendarAngle(time: number) {
  const y = new Date(time).getUTCFullYear(),
    start = Date.UTC(y, 0),
    end = Date.UTC(y + 1, 0);
  return (360 * (time - start)) / (end - start);
}

import { specimens } from '../cabinet/geometry.ts';
import { length, numbers, tickInterval, type Lens, type Walk, type World } from './model.ts';

export function windlass(): string {
  const turns = Array.from(
    { length: 32 },
    (_, i) => `<path d="M72 14v${i % 4 === 0 ? 6 : 3}" transform="rotate(${i * 11.25} 72 72)"/>`,
  ).join('');
  const spokes = Array.from(
    { length: 6 },
    (_, i) =>
      `<g transform="rotate(${i * 60} 72 72)"><path d="M69 37Q62 45 67 56L71 63L74 63L78 55Q82 44 76 37Z" fill="url(#sw-brass)" stroke="#735425" stroke-width="1.3"/><path d="M72 39v16" stroke="#edcf90" stroke-width="1"/></g>`,
  ).join('');
  return `<svg viewBox="0 0 144 144" aria-hidden="true"><defs><linearGradient id="sw-brass" x2=".8" y2="1"><stop stop-color="#e2c992"/><stop offset=".4" stop-color="#bc9b59"/><stop offset=".65" stop-color="#e0c488"/><stop offset="1" stop-color="#8c6d37"/></linearGradient><radialGradient id="sw-wood"><stop stop-color="#7f5439"/><stop offset=".72" stop-color="#634530"/><stop offset="1" stop-color="#382e24"/></radialGradient></defs><circle cx="74" cy="77" r="64" fill="#392f23" opacity=".25"/><circle cx="72" cy="72" r="63" fill="url(#sw-brass)" stroke="#71562d" stroke-width="2"/><circle cx="72" cy="72" r="59" fill="#e8d5a1" stroke="#746447"/><g stroke="#73582c" stroke-width="1">${turns}</g><circle cx="72" cy="72" r="48" fill="url(#sw-wood)" stroke="#72603c" stroke-width="2"/><g fill="none" stroke="#b58c5e" opacity=".5"><circle cx="72" cy="72" r="42"/><circle cx="72" cy="72" r="39"/><circle cx="72" cy="72" r="36"/></g><g class="sw-spindle"><circle cx="72" cy="72" r="40" fill="none" stroke="#bd9c5c" stroke-width="6"/>${spokes}<circle cx="72" cy="72" r="13" fill="url(#sw-brass)" stroke="#624b2b"/><circle cx="72" cy="72" r="6" fill="#cbad72" stroke="#68532f"/><path d="m68 75 8-6" stroke="#645230" stroke-width="1.7"/><circle cx="72" cy="34" r="6.5" fill="#3d3025" stroke="#b39562" stroke-width="1.5"/><circle cx="70.5" cy="32" r="1.5" fill="#ae9170"/></g></svg>`;
}

export function tape(
  walk: Walk,
  width: number,
  centre: number,
  span: number,
  selected: World,
  lens: Lens,
): string {
  const height = 196,
    y = 110,
    x = (m: number) => ((m - centre) / span) * width + width / 2;
  const lo = centre - span / 2,
    hi = centre + span / 2,
    major = tickInterval(span, width);
  const origin = lens === 'disc' ? walk.stations.find((s) => s.world === selected)!.mark : 0;
  const tickStart = Math.ceil((lo - origin) / (major / 5));
  const blocks = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Linear field ruler centred at ${length(centre)}"><defs><pattern id="sw-shade" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 3 3 0" stroke="#6d6451" stroke-width=".35"/></pattern></defs>`,
    `<path d="M0 12H${width}M0 173H${width}" fill="none" stroke="#9c8056" stroke-width=".7"/><path d="M0 15H${width}M0 170H${width}" fill="none" stroke="#bca781" stroke-width=".5"/>`,
    `<path d="M0 ${y}H${width}" stroke="#af9d7d" stroke-width=".55" stroke-dasharray="3 3"/>`,
  ];
  for (let i = tickStart; i <= Math.floor((hi - origin) / (major / 5)); i++) {
    const v = (i * major) / 5,
      xx = x(origin + v),
      large = i % 5 === 0;
    blocks.push(
      `<path d="M${xx} 169v-${large ? 13 : 5}" stroke="#6d644c" stroke-width="${large ? 1 : 0.7}"/>`,
    );
    if (large && xx > 28 && xx < width - 28)
      blocks.push(
        `<text x="${xx}" y="192" text-anchor="middle" class="sw-numeric">${length(v, 6)}</text>`,
      );
  }
  const last = [-100, -100, -100];
  for (const [i, s] of walk.stations.entries()) {
    const xx = x(s.mark),
      r = ((s.diameter / span) * width) / 2,
      ink = s.world === 'Sun' ? '#9b692c' : specimens[s.world].pencil;
    if (xx + r < 0 || xx - r > width) continue;
    const fill = s.world === 'Sun' ? '#ddae53' : specimens[s.world].wash;
    blocks.push(
      `<circle data-disc="${s.world}" data-model-width="${s.diameter}" cx="${xx}" cy="${y}" r="${r}" fill="${fill}"/><circle cx="${xx}" cy="${y}" r="${r}" fill="url(#sw-shade)"/>`,
    );
    if (r > 4 && r < width * 4)
      blocks.push(
        `<circle cx="${xx}" cy="${y}" r="${r - 0.45}" fill="none" stroke="${ink}" stroke-width=".9"/>`,
      );
    if (xx < 0 || xx > width) continue;
    if (lens === 'disc' && s.world === selected) {
      blocks.push(
        `<path d="M${xx - r} ${y - 9}v31l4 4m-4-4H${xx + r}m0-31v31l-4 4" fill="none" stroke="#934d37" stroke-width="1.3"/><text x="${xx}" y="151" text-anchor="middle" class="sw-diameter">${length(s.diameter, 4)} across</text>`,
      );
    }
    const label = width > 475 && (i === 0 || i >= 5 || lens !== 'route') ? s.world : numbers[i];
    const labelW = Math.max(20, label.length * 7.1 + 10);
    const level = last.reduce((best, prior, j) => (prior < last[best] ? j : best), 0);
    const left = Math.min(width - labelW - 1, Math.max(1, xx - labelW / 2, last[level] + 4));
    const lx = left + labelW / 2,
      ly = 23 + level * 19;
    last[level] = left + labelW;
    blocks.push(
      `<g class="sw-pennant" data-station="${s.world}"><path d="M${xx} ${y - 3}V${ly + 17}L${lx} ${ly + 9}" fill="none" stroke="${ink}" stroke-width=".8"/><path d="M${left} ${ly - 5}h${labelW}v17h-${labelW}l2-8Z" fill="${s.world === selected ? '#334d54' : '#f3e9cf'}" stroke="#927d59" stroke-width=".75"/><text x="${lx}" y="${ly + 7}" text-anchor="middle" fill="${s.world === selected ? '#fff1d4' : ink}">${label}</text></g>`,
    );
  }
  blocks.push(`<path d="M${width / 2 - 4} 16h8l-4 6Z" fill="#944c35"/></svg>`);
  return blocks.join('');
}

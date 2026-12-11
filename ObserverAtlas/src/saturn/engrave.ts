import {
  EQUATOR,
  OUTER,
  POLAR,
  RAD,
  elevationPair,
  globeAxis,
  opening,
  zones,
  type Aspect,
} from './model.ts';
const ink = ['#a59d91', '#e0cfa2', '#625b53', '#c7bd9c'];
export const pixelsPerArcsec = 8.2;
const f = (n: number) => Number(n.toFixed(4));
export function history(start: number, end: number) {
  const count = Math.min(365, Math.ceil((end - start) / 86400000)),
    rows = Array.from({ length: count + 1 }, (_, i) =>
      elevationPair(start + ((end - start) * i) / count),
    );
  const values = rows.flatMap((row) => [row.earth, row.sun]),
    min = Math.floor(Math.min(0, ...values)) - 1,
    max = Math.ceil(Math.max(0, ...values)) + 1;
  const y = (angle: number) => 67 - ((angle - min) / (max - min)) * 61;
  const path = (key: 'earth' | 'sun') =>
    rows.map((v, i) => (i ? 'L' : 'M') + f((i / count) * 1000) + ' ' + f(y(v[key]))).join('');
  return `<span class="sa-history-key"><i></i> Earth elevation <i></i> Sun elevation</span><div class="sa-timeline"><div class="sa-ticks"><span>+${max}°</span><span>${min}°</span></div><svg viewBox="0 0 1000 73" preserveAspectRatio="none" role="img" aria-label="Earth and solar elevations over the selected date ruler. Select a date on the curves."><path d="M0 ${y(0)}H1000" stroke="#998660" vector-effect="non-scaling-stroke" stroke-width="1" stroke-dasharray="2 3"/><path data-line="sun" d="${path('sun')}" fill="none" stroke="#9b6b39" vector-effect="non-scaling-stroke" stroke-width="1.6" stroke-dasharray="5 2"/><path data-line="earth" d="${path('earth')}" fill="none" stroke="#386570" vector-effect="non-scaling-stroke" stroke-width="1.6"/><path data-cursor d="M0 1V72" stroke="#a45238" vector-effect="non-scaling-stroke" stroke-width="1.3"/></svg></div>`;
}
export function halfRing(inside: number, outside: number, k: number, side: 1 | -1): string {
  const sweep = side === 1 ? 0 : 1;
  return `M${f(-outside)} 0A${f(outside)} ${f(outside * k)} 0 0 ${sweep} ${f(outside)} 0L${f(inside)} 0A${f(inside)} ${f(inside * k)} 0 0 ${1 - sweep} ${f(-inside)} 0Z`;
}
function latitudeLine(theta: number, B: number, a: number): string {
  const t = theta * RAD,
    b = B * RAD,
    threshold = (-EQUATOR / POLAR) * Math.tan(t) * Math.tan(b);
  if (threshold >= 1) return '';
  const limit = Math.acos(Math.max(-1, threshold)),
    points = [];
  for (let i = 0; i <= 64; i++) {
    const lon = -limit + (2 * limit * i) / 64;
    points.push(
      (i ? 'L' : 'M') +
        f(a * Math.cos(t) * Math.sin(lon)) +
        ' ' +
        f(
          ((-a * POLAR) / EQUATOR) * Math.sin(t) * Math.cos(b) +
            a * Math.cos(t) * Math.cos(lon) * Math.sin(b),
        ),
    );
  }
  return points.join('');
}
export function projection(a: Aspect, lifted: boolean, selected: number): string {
  const outer = (a.ring * pixelsPerArcsec) / 2,
    scale = outer / OUTER,
    body = (a.disc * pixelsPerArcsec) / 2,
    yBody = body * globeAxis(a.earth),
    k = opening(a.earth),
    near = a.earth >= 0 ? 1 : -1;
  const svg = [
    `<svg class="sa-main" viewBox="0 0 540 282" role="img" aria-label="Saturn from Earth, north up and east left; rings open ${a.earth.toFixed(2)} degrees. ${lifted ? 'The paper globe is lifted.' : ''}" data-opening="${a.earth}" data-sky-scale="${pixelsPerArcsec}"><defs><pattern id="sa-sky" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5 5 0" stroke="#a9bcac" opacity=".13" stroke-width=".45"/></pattern><pattern id="sa-paper" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 3 3 0" stroke="#5c482f" opacity=".3" stroke-width=".5"/></pattern><radialGradient id="sa-ball" cx="40%" cy="34%" r="75%"><stop stop-color="#f6daa4"/><stop offset=".52" stop-color="#d7bd86"/><stop offset="1" stop-color="#6e634d"/></radialGradient><radialGradient id="sa-limb" cx="42%" cy="40%" r="62%"><stop offset=".63" stop-color="#483f32" stop-opacity="0"/><stop offset="1" stop-color="#493e33" stop-opacity=".45"/></radialGradient><clipPath id="sa-limb-cut"><ellipse rx="${body}" ry="${yBody}"/></clipPath></defs>
  <rect width="540" height="282" fill="#283f47"/><rect x="5" y="5" width="530" height="272" fill="url(#sa-sky)" stroke="#b3a27a" stroke-width=".8"/><rect x="9" y="9" width="522" height="264" fill="none" stroke="#aa9d7a" stroke-width=".4"/><text x="19" y="27" class="sa-caption">${lifted ? 'PAPER CUTAWAY' : 'EARTH VIEW'}</text><text x="521" y="27" class="sa-caption" text-anchor="end">NORTH UP · EAST LEFT</text>
  <g transform="translate(270 141) rotate(${-a.pole})">`,
  ];
  function rings(which: 'far' | 'near', side: 1 | -1) {
    svg.push(`<g data-layer="${which}" data-south="${side === 1}">`);
    const arc = (r: number, R: number, fill: string, opacity: number) =>
      `<path d="${halfRing(r * scale, R * scale, k, side)}" fill="${fill}" opacity="${opacity}"/>`;
    zones.forEach((z, i) => {
      const op = [0.54, 0.97, 0.2, 0.91][i];
      svg.push(
        `<g data-zone="${i}">`,
        i === 3
          ? arc(z.inner, 133423, ink[i], op) + arc(133745, z.outer, ink[i], op)
          : arc(z.inner, z.outer, ink[i], op),
      );
      const bands = i === 2 ? 3 : i === 0 ? 11 : i === 1 ? 27 : 15;
      for (let j = 1; j <= bands; j++) {
        const r = z.inner + ((z.outer - z.inner) * j) / (bands + 1),
          w = ((z.outer - z.inner) / (bands + 1)) * (0.18 + 0.16 * (1 + Math.sin(j * 13.1)));
        if (i === 3 && r > 133200 && r < 133900) continue;
        svg.push(arc(r, r + w, j % 3 === 0 ? '#fbebbf' : '#746b58', i === 2 ? 0.22 : 0.42));
      }
      if (i === selected) {
        svg.push(arc(z.inner, z.inner + (z.outer - z.inner) * 0.12, '#bd703f', 0.83));
      }
      svg.push('</g>');
    });
    svg.push('</g>');
  }
  rings('far', near === 1 ? -1 : 1);
  if (lifted)
    svg.push(
      `<ellipse rx="${body}" ry="${yBody}" fill="none" stroke="#e6d9b7" stroke-dasharray="3 3" stroke-width=".7"/><path d="M0 0 -158-63" stroke="#d6c8a7" stroke-width=".7" stroke-dasharray="2 4"/>`,
    );
  svg.push(
    `<g data-layer="globe" class="${lifted ? 'sa-raised' : ''}" transform="${lifted ? 'translate(-172 -66) scale(.48)' : ''}"><ellipse rx="${body}" ry="${yBody}" fill="url(#sa-ball)"/><g clip-path="url(#sa-limb-cut)">`,
  );
  for (const [angle, width, color, opacity] of [
    [-60, 0.11, '#766747', 0.64],
    [-45, 0.13, '#927e58', 0.6],
    [-33, 0.08, '#b8a071', 0.9],
    [-20, 0.12, '#a48b61', 0.72],
    [-8, 0.08, '#e2ba79', 0.86],
    [1, 0.1, '#e4c489', 0.9],
    [11, 0.11, '#edcf91', 0.87],
    [21, 0.13, '#aa9167', 0.74],
    [34, 0.08, '#a79576', 0.8],
    [45, 0.15, '#8d8269', 0.7],
    [60, 0.12, '#84775a', 0.75],
    [73, 0.12, '#7c806f', 0.74],
  ] as const) {
    svg.push(
      `<path d="${latitudeLine(angle, a.earth, body)}" fill="none" stroke="${color}" stroke-width="${body * width * 0.85}" opacity="${opacity * 0.72}"/>`,
    );
  }
  for (let n = -72; n < 79; n += 5)
    svg.push(
      `<path d="${latitudeLine(n, a.earth, body)}" fill="none" stroke="#695d4c" stroke-width=".45" opacity=".58"/>`,
    );
  svg.push(
    `<ellipse rx="${body}" ry="${yBody}" fill="url(#sa-paper)"/><ellipse rx="${body}" ry="${yBody}" fill="url(#sa-limb)"/></g><ellipse rx="${body}" ry="${yBody}" fill="none" stroke="#756950" stroke-width=".75"/></g>`,
  );
  rings('near', near as 1 | -1);
  const chosen = zones[selected],
    mark = ((chosen.inner + chosen.outer) * scale) / 2;
  if (a.minor < 0.1)
    svg.push(
      `<path data-plane-guide d="M${-outer} 0H${-body}M${body} 0H${outer}" fill="none" stroke="#e1d5ae" stroke-width=".7" stroke-dasharray="2 4"/>`,
    );
  svg.push(`<path d="M${f(mark)} -1l9 -32h25" fill="none" stroke="#e4bd7f" stroke-width=".8"/><text class="sa-point" x="${f(mark + 34)}" y="-36" text-anchor="end">${a.minor < 0.1 ? 'Plane guide' : selected === 2 ? 'Cassini' : chosen.name}</text></g>
  <path d="M20 247v7m0-3h82m0-4v7" fill="none" stroke="#e7d9b7" stroke-width="1.1"/><text x="61" y="268" text-anchor="middle" class="sa-small">10 arcseconds</text>
  <text x="520" y="264" text-anchor="end" class="sa-small">Outer A ring · ${a.ring.toFixed(2)}″</text></svg>`);
  return svg.join('');
}
export function edgeDiagram(a: Aspect): string {
  const cx = 26,
    cy = 79;
  const ray = (angle: number, length: number, color: string, name: string, shape: boolean) => {
    const x = cx + length * Math.cos(angle * RAD),
      y = cy - length * Math.sin(angle * RAD);
    return `<path d="M${cx} ${cy}L${x} ${y}" stroke="${color}" stroke-dasharray="${shape ? '4 2' : 'none'}" stroke-width="2"/>${shape ? `<rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" transform="rotate(45 ${x} ${y})" fill="${color}"/>` : `<circle cx="${x}" cy="${y}" r="4" fill="${color}"/>`}<text x="${x + (shape ? 8 : 0)}" y="${Math.max(12, Math.min(148, y + (shape ? 4 : 13)))}" text-anchor="${shape ? 'start' : 'middle'}" fill="${color}">${name}</text>`;
  };
  const ticks = [];
  for (let deg = -30; deg <= 30; deg += 5) {
    const c = Math.cos(deg * RAD),
      s = Math.sin(deg * RAD),
      r = 138,
      inner = deg % 15 === 0 ? 131 : 134;
    ticks.push(
      `<path d="M${cx + inner * c} ${cy - inner * s}L${cx + r * c} ${cy - r * s}" stroke="#99835d" stroke-width=".8"/>`,
    );
  }
  return `<svg class="sa-edge" viewBox="0 0 230 154" role="img" aria-label="Elevations from the same ring plane; Earth ${a.earth.toFixed(2)} degrees and Sun ${a.sun.toFixed(2)} degrees."><path d="M${cx + 138 * Math.cos(Math.PI / 6)} 10A138 138 0 0 1 ${cx + 138 * Math.cos(Math.PI / 6)} 148" fill="none" stroke="#ac9871"/>${ticks.join('')}<path d="M12 79H218" stroke="#6d6652" stroke-width="1.1"/><text x="217" y="74" text-anchor="end">0°</text><text x="18" y="15">North +</text><text x="18" y="145">South −</text>${ray(a.sun, 155, '#926137', 'Sun', true)}${ray(a.earth, 109, '#315e68', 'Earth', false)}<circle cx="${cx}" cy="${cy}" r="4.5" fill="#a88e60" stroke="#63553c"/></svg>`;
}

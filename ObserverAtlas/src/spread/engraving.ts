import { miniature } from '../edition/miniatures.ts';
import { PLANETS, type AtlasState, type Astronomy, type Planet } from '../contracts.ts';
import { calendarBand, calendarAngle } from '../tabletop/calendar.ts';
import { zodiac } from './zodiac.ts';
import { point, ringPath, minGap } from './geometry.ts';
const ns = 'http://www.w3.org/2000/svg';
const signs = [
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
];
const radii = [58, 82, 106, 131, 157, 180, 203, 225],
  inner = [79, 126, 172, 216];
const sizes = [16, 21, 23, 20, 31, 39, 23, 23];
const inks = [
  '#827568',
  '#b67b31',
  '#486a75',
  '#a8482b',
  '#9d6e47',
  '#9c8048',
  '#608e85',
  '#506e91',
];
function circ(r: number, fill: string, stroke = 'none', sw = 1) {
  return `<circle cx="320" cy="320" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
}
function radial(lon: number, r1: number, r2: number, attrs: string) {
  const p = point(r1, lon),
    q = point(r2, lon);
  return `<path d="M${p.join(' ')} L${q.join(' ')}" ${attrs}/>`;
}
function engravedRing() {
  let out =
    '<defs><radialGradient id="oa-face" cx=".37" cy=".28" r=".85"><stop stop-color="#fbf2d8"/><stop offset=".62" stop-color="#e8dab5"/><stop offset="1" stop-color="#cebb8e"/></radialGradient><linearGradient id="oa-gilt" x2=".7" y2="1"><stop stop-color="#735c36"/><stop offset=".12" stop-color="#eac980"/><stop offset=".35" stop-color="#ad8c4b"/><stop offset=".55" stop-color="#e8d3a0"/><stop offset=".75" stop-color="#98763c"/><stop offset="1" stop-color="#635232"/></linearGradient><pattern id="oa-hatch" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 3L3 0" stroke="#625239" stroke-width=".28" opacity=".55"/></pattern><pattern id="oa-lathe" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0L3 3" stroke="#f1deb1" stroke-width=".4" opacity=".5"/></pattern></defs>';
  out += '<g class="oa-calendar-band" pointer-events="none"></g>';
  out +=
    circ(299, 'url(#oa-gilt)', '#655537', 1.8) +
    circ(295.5, '#263f4b', '#ebcb84', 1.7) +
    circ(293, 'url(#oa-lathe)', '#9c8b66', 0.7) +
    circ(269, '#e6cf96', '#d6b87b', 1.7) +
    circ(267.3, 'url(#oa-face)', '#292c26', 1) +
    circ(250, '#e6d9b8', '#736344', 1) +
    circ(248, 'url(#oa-hatch)', '#b8a47b', 0.7) +
    circ(245, 'url(#oa-face)', '#71634b', 1.1);
  for (let i = 0; i < 360; i++) {
    out += radial(
      i,
      266.3,
      i % 10 === 0 ? 256 : i % 5 === 0 ? 260 : 263.3,
      `stroke="#4e4737" stroke-width="${i % 5 ? 0.55 : 1}"`,
    );
    if (i % 10 === 0) {
      let p = point(253, i);
      out += `<text x="${p[0]}" y="${p[1]}" fill="#453c2c" font-size="6" dominant-baseline="central" text-anchor="middle" transform="rotate(${90 - i} ${p.join(' ')})">${i}</text>`;
    }
  }
  for (let i = 0; i < 12; i++) {
    let lon = 30 * i;
    out += radial(lon, 270, 294, 'stroke="#d1b779" stroke-width=".7"');
    const a = point(281, lon + 3.7),
      z = point(290, lon + 15);
    out += `<circle cx="${z[0]}" cy="${z[1]}" r="1" fill="#dfc791"/><path d="${zodiac[i]}" transform="translate(${a.join(' ')}) rotate(${90 - lon - 4}) scale(.72) translate(-8 -8)" fill="none" stroke="#f1d697" stroke-width="1.3"/><defs><path id="oa-sign-${i}" d="${ringPath(279, lon + 29, lon + 6)}"/></defs><text fill="#ffedc0" font-family="Cinzel,Georgia,serif" font-size="8.6" letter-spacing="1.5"><textPath href="#oa-sign-${i}" startOffset="50%" text-anchor="middle">${signs[i]}</textPath></text>`;
  }
  for (let i = 0; i < 24; i++)
    out += radial(
      i * 15,
      27,
      243,
      `stroke="#938369" opacity="${i % 2 ? 0.28 : 0.48}" stroke-width=".7" stroke-dasharray="${i % 2 ? '1 4' : '3 4'}"`,
    );
  return out;
}
function orbitTracks(rs: number[]) {
  let out = '';
  rs.forEach((r, i) => {
    out +=
      circ(r + 2.7, 'none', inks[i], 0.6) +
      circ(r + 1, 'none', '#fff4d5', 1.3) +
      circ(r, 'none', '#776d56', 0.9) +
      circ(r - 2.5, 'none', inks[i], 0.4);
    for (let j = 0; j < 72; j++)
      if (j % 6) out += radial(j * 5, r - 1.5, r + 1.5, 'stroke="#8d8065" stroke-width=".48"');
  });
  return out;
}
export function mountWheel(svg: SVGSVGElement, astro: Astronomy, onPick: (p: Planet) => void) {
  svg.innerHTML =
    engravedRing() +
    `<g id="oa-tracks"></g><g id="oa-collars"></g><g id="oa-arms"></g><g id="oa-globes"></g><g id="oa-labels"></g><image href="${miniature('Sun')}" x="284" y="284" width="72" height="72" class="oa-sun" pointer-events="none"/><g class="dial-handle" aria-hidden="true" pointer-events="none"><path d="M315 1h10v9l-5 8-5-8z" fill="url(#oa-gilt)" stroke="#695337" stroke-width="1.1"/><circle cx="320" cy="6" r="2.1" fill="#e4c681" stroke="#725634"/><path d="m318.5 7 3-2" stroke="#695338" stroke-width=".85"/></g>`;
  const calendar = svg.querySelector('.oa-calendar-band')!,
    collars = svg.querySelector('#oa-collars')!;
  let calendarYear = NaN;
  const tracks = svg.querySelector('#oa-tracks')!,
    arms = svg.querySelector('#oa-arms')!,
    globes = svg.querySelector('#oa-globes')!,
    captions = svg.querySelector('#oa-labels')!;
  const objs = PLANETS.map((name, i) => {
    let collar = document.createElementNS(ns, 'g');
    collars.prepend(collar);
    let arm = document.createElementNS(ns, 'g');
    arm.innerHTML = `<path fill="${inks[i]}" fill-opacity=".66" stroke="${inks[i]}" stroke-width=".7"/><path fill="none" stroke="#fcf3d6" stroke-width=".9"/>`;
    arms.prepend(arm);
    let g = document.createElementNS(ns, 'g');
    g.classList.add('world');
    g.setAttribute('data-planet', name);
    g.setAttribute('role', 'button');
    g.setAttribute('tabindex', '0');
    g.setAttribute('aria-label', 'Select ' + name);
    let d = sizes[i];
    g.innerHTML = `<title>${name} — select world</title><ellipse cx="1.1" cy="2.2" rx="${d / 2 + 1.7}" ry="${d / 2 + 1.7}" fill="#4c3c2552"/><circle r="${d / 2 + 1.5}" fill="url(#oa-gilt)" stroke="#887448" stroke-width=".6"/><circle class="selection" r="${d / 2 + 5}"/><image href="${miniature(name)}" width="${d}" height="${d}" x="${-d / 2}" y="${-d / 2}" class="oa-globe"/><circle class="world-hit" r="${Math.max(17, d / 2 + 3)}" fill="transparent"/>`;
    globes.append(g);
    let label = document.createElementNS(ns, 'text');
    label.textContent = name;
    label.classList.add('world-label');
    captions.append(label);
    g.addEventListener('click', (e) => {
      e.stopPropagation();
      onPick(name);
    });
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onPick(name);
      }
    });
    return { g, label, arm, collar };
  });
  let oldView = '';
  return (s: Readonly<AtlasState>) => {
    const rs = s.view === 'inner' ? inner : radii;
    if (oldView !== s.view) {
      tracks.innerHTML = orbitTracks(rs);
      oldView = s.view;
      rs.forEach((r, i) => {
        let ink = '';
        for (let j = 0; j < 3; j++) {
          const a = 120 * j + 47;
          ink += `<path d="${ringPath(r, a - 7, a + 7)}" fill="none" stroke="${inks[i]}" stroke-width="2.4"/>`;
          const [x, y] = point(r, a);
          ink += `<circle cx="${x}" cy="${y + 0.75}" r="2.7" fill="#7c6a4299"/><circle cx="${x}" cy="${y}" r="2.25" fill="url(#oa-gilt)" stroke="#795e39" stroke-width=".6"/><path d="M${x - 1.1} ${y + 0.65}l2.2-1.3" stroke="#806941" stroke-width=".55"/>`;
        }
        objs[i].collar.innerHTML = ink;
      });
    }
    const y = new Date(s.time).getUTCFullYear();
    if (y !== calendarYear) {
      calendar.innerHTML = calendarBand(y);
      calendarYear = y;
    }
    calendar.setAttribute('transform', `rotate(${calendarAngle(s.time)} 320 320)`);
    const pts = PLANETS.slice(0, rs.length).map((p, i) => {
      let a = astro.orbit(p, s.time).lon;
      return { a, xy: point(rs[i], a) };
    });
    const taken = pts.map(({ xy }, i) => ({
      x: xy[0],
      y: xy[1],
      w: sizes[i] + 5,
      h: sizes[i] + 5,
    }));
    taken.push({ x: 320, y: 320, w: 67, h: 67 });
    for (let i = 0; i < 8; i++) {
      const { g, label, arm, collar } = objs[i],
        active = i < rs.length;
      for (let el of [g, label, arm, collar]) el.style.display = active ? '' : 'none';
      if (!active) continue;
      const {
          a,
          xy: [x, y],
        } = pts[i],
        name = PLANETS[i];
      collar.setAttribute('transform', `rotate(${-a} 320 320)`);
      g.setAttribute('transform', `translate(${x} ${y})`);
      g.classList.toggle('selected', name === s.planet);
      g.setAttribute('aria-pressed', String(name === s.planet));
      const w = rs[i];
      arm.setAttribute('transform', `translate(320 320) rotate(${-a})`);
      arm.children[0].setAttribute(
        'd',
        `M0 -3.8 Q${w * 0.55} -2 ${w} -1.7 L${w} 1.7 Q${w * 0.55} 2 0 3.8Z`,
      );
      arm.children[1].setAttribute('d', `M21 -1.6 L${w - 5} -1`);
      const tw = name.length * 6.5 + 5,
        th = 13,
        ext = sizes[i] / 2 + 4;
      let bx = 0,
        by = 0,
        bscore = -1e9;
      for (let j = 0; j < 16; j++) {
        const an = ((j % 8) * Math.PI) / 4 + (j >= 8 ? 0.22 : 0),
          xx = x + Math.cos(an) * (tw / 2 + ext + (j >= 8 ? 8 : 0)),
          yy = y + Math.sin(an) * (th / 2 + ext + (j >= 8 ? 8 : 0)),
          box = { x: xx, y: yy, w: tw, h: th };
        let gap = Math.min(...taken.map((b) => minGap(b, box))),
          edge = 240 - Math.hypot(xx - 320, yy - 320) - tw * 0.42,
          score = Math.min(4, gap, edge) - j * 0.13;
        if (score > bscore) {
          bscore = score;
          bx = xx;
          by = yy;
        }
      }
      taken.push({ x: bx, y: by, w: tw, h: th });
      label.setAttribute('x', String(bx));
      label.setAttribute('y', String(by + 4));
      label.classList.toggle('selected', name === s.planet);
    }
  };
}

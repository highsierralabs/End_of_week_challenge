import { DAY, MAX_TIME, MIN_TIME, portrait } from '../contracts.ts';
import type { Astronomy } from '../contracts.ts';
import {
  RAD,
  comparison,
  observations,
  projection,
  rectangular,
  scaleBar,
  scene,
} from './model.ts';
import type { DatedPair, Point, Scene, Sighting, Target } from './model.ts';

const fmt = (v: number) => Number(v.toFixed(2));
const at = (p: Point) => `${fmt(p.x)},${fmt(p.y)}`;
const brass = '#a58949',
  blue = '#335c73',
  red = '#994c37';
const MARGIN = { x: 14, y: 36 },
  WIDTH = 500,
  HEIGHT = 326;

function circle(p: Point, r: number, attrs: string) {
  return `<circle cx="${fmt(p.x)}" cy="${fmt(p.y)}" r="${fmt(r)}" ${attrs}/>`;
}
function path(points: Point[], attrs: string) {
  return `<path d="${points.map((p, i) => (i ? 'L' : 'M') + at(p)).join(' ')}" ${attrs}/>`;
}
function text(x: number, y: number, s: string, cls: string, anchor = 'middle') {
  return `<text x="${fmt(x)}" y="${fmt(y)}" class="${cls}" text-anchor="${anchor}">${s}</text>`;
}
function globe(body: Target | 'Earth' | 'Sun', p: Point, r: number) {
  return `<image href="${portrait(body)}" x="${fmt(p.x - r)}" y="${fmt(p.y - r)}" width="${2 * r}" height="${2 * r}"/>`;
}
function screw(p: Point, r: number, id: string) {
  return (
    circle({ x: p.x + 0.7, y: p.y + 1.1 }, r + 0.3, 'fill="#392c23" opacity=".36"') +
    circle(p, r, `fill="url(#${id}-metal)" stroke="#766039" stroke-width=".7"`) +
    path(
      [
        { x: p.x - r * 0.56, y: p.y + r * 0.31 },
        { x: p.x + r * 0.56, y: p.y - r * 0.31 },
      ],
      'fill="none" stroke="#594a32" stroke-width=".85"',
    )
  );
}
function defs(id: string) {
  return `<defs>
    <linearGradient id="${id}-metal" x1="0" y1="0" x2=".82" y2="1"><stop stop-color="#745e37"/><stop offset=".23" stop-color="#e1c88a"/><stop offset=".44" stop-color="#f4e1ad"/><stop offset=".67" stop-color="#b39a62"/><stop offset="1" stop-color="#7f633c"/></linearGradient>
    <pattern id="${id}-hatch" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 5L5 0" stroke="#786342" opacity=".14" stroke-width=".65"/></pattern>
    <radialGradient id="${id}-night" cx=".4" cy=".35" r=".75"><stop stop-color="#315563"/><stop offset=".78" stop-color="#1f404d"/><stop offset="1" stop-color="#17333e"/></radialGradient>
  </defs>`;
}

type Frame = ReturnType<typeof projection>;
export interface Drawing {
  render(current: Scene, pinned: boolean): void;
  transfer(): readonly TransferLine[];
  dispose(): void;
}
export interface TransferLine {
  start: [Point, Point];
  end: [Point, Point];
}
interface WorldMark {
  p: Point;
  label: string;
  color: string;
  faded?: boolean;
}

/** Keep the type inside the sheet and away from portraits and preceding labels. */
function legends(marks: WorldMark[], others: Point[]) {
  const boxes = others.map((p) => ({ x: p.x - 9, y: p.y - 9, w: 18, h: 18 }));
  let out = '';
  for (const { p, label, color, faded } of marks) {
    const w = label.length * 5.9 + 6,
      h = 14;
    let best: { x: number; y: number; score: number } | undefined;
    for (const [dx, dy] of [
      [12, -9],
      [-w - 12, -9],
      [12, 18],
      [-w - 12, 18],
      [-w / 2, -17],
      [-w / 2, 24],
      [14, 1],
      [-w - 14, 1],
    ]) {
      const x = Math.max(11, Math.min(WIDTH - w - 9, p.x + dx)),
        y = Math.max(46, Math.min(HEIGHT - 43, p.y + dy));
      const overlap = boxes.reduce(
        (sum, b) =>
          sum +
          Math.max(0, Math.min(x + w, b.x + b.w) - Math.max(x, b.x)) *
            Math.max(0, Math.min(y + 3, b.y + b.h) - Math.max(y - h, b.y)),
        0,
      );
      const score = overlap + Math.hypot(dx + w / 2, dy) * 0.011;
      if (!best || score < best.score) best = { x, y, score };
    }
    if (!best) continue;
    boxes.push({ x: best.x - 2, y: best.y - h, w: w + 4, h: h + 4 });
    out += `<text x="${fmt(best.x)}" y="${fmt(best.y)}" fill="${color}" opacity="${faded ? 0.77 : 1}" class="sl-annotation" text-anchor="start">${label}</text>`;
  }
  return out;
}

function sightRule(sight: Sighting, frame: Frame, id: string, earlier: boolean) {
  const o = toSheet(frame, sight.observer),
    t = toSheet(frame, sight.object);
  const d = Math.hypot(t.x - o.x, t.y - o.y);
  if (d < 1e-4) return '';
  const ux = (t.x - o.x) / d,
    uy = (t.y - o.y) / d;
  const p = (offset: number, n: number) => ({
    x: o.x + ux * offset - uy * n,
    y: o.y + uy * offset + ux * n,
  });
  if (earlier)
    return path(
      [o, p(d + 17, 0)],
      `fill="none" stroke="${blue}" stroke-width="1.9" stroke-dasharray="4.5 2.7"`,
    );
  const width = 2.7;
  let out = path(
    [p(0, -width), p(d + 6, -width), p(d + 17, 0), p(d + 6, width), p(0, width), p(0, -width)],
    `fill="url(#${id}-metal)" stroke="#84663c" stroke-width=".75"`,
  );
  out += path([p(1, 0), p(d + 13, 0)], `stroke="${red}" stroke-width="1.05"`);
  if (d > 38) {
    for (let i = 10; i < d - 5; i += 5)
      out += path(
        [p(i, 1.3), p(i, i % 10 === 0 ? -1.6 : -0.2)],
        'stroke="#776039" stroke-width=".65"',
      );
  }
  return out;
}

function toSheet(frame: Frame, p: Point): Point {
  const pos = frame.project(p);
  return { x: pos.x + MARGIN.x, y: pos.y + MARGIN.y };
}

function makeMap(
  svg: SVGSVGElement,
  id: string,
  astro: Astronomy,
  body: Target,
  pair: DatedPair,
  close: boolean,
) {
  const tracks = observations(astro, body, pair);
  const all = tracks.arcs.flat();
  let points: Point[] = all.flatMap((s) => [s.earth, s.target]);
  if (!tracks.continuous) {
    const extent = Math.max(...points.map((p) => Math.hypot(p.x, p.y))) * 1.55;
    points = [
      { x: -extent, y: -extent },
      { x: extent, y: extent },
    ];
  }
  const frame = projection(points, WIDTH - 2 * MARGIN.x, 246, 24, !close);
  const project = (p: Point) => toSheet(frame, p);
  const origin = project({ x: 0, y: 0 });
  const bar = scaleBar(frame.scale, 73);
  const foot = HEIGHT - 33;
  const allowed = { left: 8, top: 29, right: WIDTH - 8, bottom: foot - 9 };
  const strokes = [];
  for (
    let k = Math.floor((allowed.left - origin.x) / (bar * frame.scale));
    k <= Math.ceil((allowed.right - origin.x) / (bar * frame.scale));
    k++
  ) {
    const x = origin.x + k * bar * frame.scale;
    strokes.push(
      path(
        [
          { x, y: allowed.top },
          { x, y: allowed.bottom },
        ],
        `class="sl-gridline ${k === 0 ? 'sl-axis' : ''}"`,
      ),
    );
  }
  for (
    let k = Math.floor((allowed.top - origin.y) / (bar * frame.scale));
    k <= Math.ceil((allowed.bottom - origin.y) / (bar * frame.scale));
    k++
  ) {
    const y = origin.y + k * bar * frame.scale;
    strokes.push(
      path(
        [
          { x: allowed.left, y },
          { x: allowed.right, y },
        ],
        `class="sl-gridline ${k === 0 ? 'sl-axis' : ''}"`,
      ),
    );
  }
  let arcs = '';
  // Use successive real positions for the faint continuation of each orbit.
  // An approximate period chooses the duration to draw. It sets no position.
  const periodDays = {
    Mercury: 88,
    Venus: 225,
    Earth: 365,
    Mars: 687,
    Jupiter: 4333,
    Saturn: 10759,
    Uranus: 30687,
    Neptune: 60190,
  };
  const middle = (pair.start + pair.end) / 2;
  for (const world of ['Earth', body] as const) {
    const interval = periodDays[world] * DAY;
    const a = Math.max(MIN_TIME, Math.min(MAX_TIME - interval, middle - interval / 2));
    const curve = Array.from({ length: 193 }, (_, i) =>
      project(rectangular(astro.orbit(world, a + (interval * i) / 192))),
    );
    arcs += path(
      curve,
      `fill="none" stroke="${world === 'Earth' ? blue : red}" opacity=".48" stroke-width=".75" stroke-dasharray="2.4 2.4"`,
    );
  }
  for (const arc of tracks.arcs) {
    for (const key of ['earth', 'target'] as const) {
      const ps = arc.map((s) => project(s[key]));
      const colour = key === 'earth' ? blue : red;
      arcs += path(ps, `fill="none" stroke="${colour}" stroke-width="1.3" opacity=".83"`);
      if (tracks.continuous && ps.length >= 4) {
        for (const fraction of [0.36, 0.69]) {
          const i = Math.max(1, Math.floor((ps.length - 1) * fraction));
          const dx = ps[i].x - ps[i - 1].x,
            dy = ps[i].y - ps[i - 1].y,
            d = Math.hypot(dx, dy);
          if (d < 0.25) continue;
          const u = dx / d,
            v = dy / d;
          arcs += path(
            [
              { x: ps[i].x - 3.6 * u + 2 * v, y: ps[i].y - 3.6 * v - 2 * u },
              ps[i],
              { x: ps[i].x - 3.6 * u - 2 * v, y: ps[i].y - 3.6 * v + 2 * u },
            ],
            `fill="none" stroke="${colour}" stroke-width="1.3"`,
          );
        }
      }
    }
  }
  const fonts = 'sl-tiny';
  let barDraw = path(
    [
      { x: 17, y: foot + 7 },
      { x: 17 + bar * frame.scale, y: foot + 7 },
    ],
    'stroke="#574a36" stroke-width="1.6"',
  );
  for (const step of [0, 0.5, 1]) {
    const px = 17 + bar * frame.scale * step;
    barDraw += path(
      [
        { x: px, y: foot + 3 },
        { x: px, y: foot + 10 },
      ],
      'stroke="#574a36" stroke-width=".9"',
    );
  }
  const base =
    defs(id) +
    `<rect x="1" y="1" width="498" height="324" fill="none" stroke="#aa9470"/>
    <path d="M7 29h486M7 ${foot - 7}h486" fill="none" stroke="#9a8764" stroke-width=".7"/>
    <clipPath id="${id}-field"><rect x="8" y="30" width="484" height="${foot - 39}"/></clipPath>` +
    text(16, 20, 'PLAN OF THE ORBITS', 'sl-smallcap', 'start') +
    text(WIDTH - 17, 20, 'N. ecliptic pole view', 'sl-small', 'end') +
    `<g clip-path="url(#${id}-field)">${strokes.join('')}${arcs}</g>` +
    (origin.x > 18 && origin.x < WIDTH - 18 && origin.y > 44 && origin.y < foot - 20
      ? globe('Sun', origin, 11) + text(origin.x, origin.y + 21, 'Sun', 'sl-sun-label')
      : '') +
    barDraw +
    text(18 + bar * frame.scale, foot + 23, `${Number(bar.toPrecision(2))} au`, fonts, 'end') +
    text(WIDTH - 16, foot + 17, 'Equal scale on both axes', 'sl-small', 'end');
  svg.setAttribute('viewBox', `0 0 ${WIDTH} ${HEIGHT}`);
  svg.innerHTML = base + '<g class="sl-moving-map"></g>';
  const moving = svg.querySelector('.sl-moving-map')!;
  const first = scene(astro, body, pair.start);
  const render = (current: Scene, pinned: boolean) => {
    const obs = comparison(first, current, pinned);
    const e1 = project(first.earth),
      e2 = project(current.earth),
      t1 = project(first.target),
      t2 = project(current.target);
    const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 12;
    let marks = sightRule(obs.first, frame, id, true) + sightRule(obs.second, frame, id, false);
    for (const point of [e1, t1]) {
      marks += circle(point, 5.2, `fill="#e9e0c6" stroke="${blue}" stroke-width="1.4"`);
      marks += circle(point, 1.4, `fill="${blue}"`);
    }
    if (pinned && !near(e1, e2)) {
      marks += circle(
        e2,
        7,
        `fill="none" stroke="${blue}" stroke-width="1.1" stroke-dasharray="2 1.8"`,
      );
      marks += path(
        [
          { x: e2.x - 3, y: e2.y },
          { x: e2.x + 3, y: e2.y },
        ],
        `stroke="${blue}"`,
      );
    }
    const eye = pinned ? e1 : e2;
    marks += globe('Earth', eye, 7.7) + globe(body, t2, 8.1);
    marks += screw(eye, 2.1, id);
    const labels: WorldMark[] = [
      {
        p: eye,
        label: pinned ? 'Earth · pinned' : near(e1, e2) ? 'Earth I·II' : 'Earth II',
        color: blue,
      },
      { p: t2, label: near(t1, t2) ? body + ' I·II' : body + ' II', color: red },
    ];
    if (!near(t1, t2)) labels.push({ p: t1, label: body + ' I', color: blue, faded: true });
    if (!pinned && !near(e1, e2))
      labels.push({ p: e1, label: 'Earth I', color: blue, faded: true });
    if (pinned && !near(e1, e2))
      labels.push({ p: e2, label: 'Earth in orbit', color: blue, faded: true });
    moving.innerHTML = marks + legends(labels, [origin, e1, t1, e2, t2]);
    svg.setAttribute(
      'aria-label',
      `A common-scale view of the Sun, Earth and ${body}. Sight I starts at the first Earth position. Sight II starts at ${pinned ? 'the same fixed pin' : 'the Earth position at the second instant'}.`,
    );
  };
  return { render, project };
}

function onCircle(cx: number, cy: number, r: number, a: number) {
  return { x: cx + r * Math.cos(a * RAD), y: cy - r * Math.sin(a * RAD) };
}
function createCompass(svg: SVGSVGElement, id: string) {
  const centre = { x: 150, y: 125 },
    r = 102;
  const mark = (radius: number, a: number) => onCircle(centre.x, centre.y, radius, a);
  let face =
    defs(id) +
    circle(centre, r + 6, 'fill="#ac9466" stroke="#74613f" stroke-width="1.4"') +
    circle(centre, r + 4, `fill="url(#${id}-metal)" stroke="#f8e6bd" stroke-width=".6"`) +
    circle(centre, r, `fill="url(#${id}-night)" stroke="#685c40" stroke-width="1.6"`);
  for (const ring of [54, 64, 77, 95, 99]) {
    face += circle(
      centre,
      ring,
      `fill="none" stroke="${ring > 74 ? '#c8b781' : '#77908a'}" stroke-width=".65" opacity=".85"`,
    );
  }
  for (let deg = 0; deg < 360; deg += 2) {
    const major = deg % 30 === 0,
      mid = deg % 10 === 0;
    face += path(
      [mark(97, deg), mark(major ? 84 : mid ? 89 : 93, deg)],
      `stroke="${major ? '#f2d79c' : '#c4b894'}" stroke-width="${major ? 1.2 : 0.7}"`,
    );
    if (major) {
      const p = mark(80, deg);
      face += text(p.x, p.y + 2.4, String(deg) + '°', 'sl-degree');
      face += path(
        [mark(19, deg), mark(68, deg)],
        'stroke="#b8bea4" opacity=".36" stroke-width=".6" stroke-dasharray="1.3 3.5"',
      );
    }
  }
  // A small compass rose sits beneath the hinged brass arm.
  for (let deg = 0; deg < 360; deg += 45) {
    const p = mark(deg % 90 === 0 ? 31 : 22, deg),
      a = mark(7, deg - 45),
      b = mark(7, deg + 45);
    face += path(
      [a, p, centre, a],
      'fill="#c6bb88" opacity=".60" stroke="#ab9c73" stroke-width=".45"',
    );
    face += path([b, p, centre, b], 'fill="#56716e" stroke="#ab9c73" stroke-width=".45"');
  }
  svg.setAttribute('viewBox', '0 0 300 250');
  svg.innerHTML = face + '<g class="sl-needles"></g>';
  const dynamic = svg.querySelector('.sl-needles')!;
  return (result: ReturnType<typeof comparison>) => {
    const { first, second, change } = result;
    if (first.bearing === null || second.bearing === null || change === null) {
      dynamic.innerHTML = '';
      return;
    }
    const a = first.bearing,
      b = second.bearing;
    const arcR = 48,
      start = mark(arcR, a),
      end = mark(arcR, b);
    let out =
      Math.abs(change) < 0.05
        ? ''
        : `<path d="M${at(centre)}L${at(start)}A${arcR} ${arcR} 0 0 ${change > 0 ? 0 : 1} ${at(end)}Z" fill="#dc9963" fill-opacity=".19"/><path d="M${at(start)}A${arcR} ${arcR} 0 0 ${change > 0 ? 0 : 1} ${at(end)}" fill="none" stroke="#efc788" stroke-width="1.2"/>`;
    out += path(
      [mark(-12, a), mark(92, a)],
      'stroke="#cee3e7" stroke-width="2.2" stroke-dasharray="4 2.5"',
    );
    out += `<g transform="translate(${at(centre)}) rotate(${fmt(-b)})"><path d="M-16 -3.5Q-20 0 -16 3.5L56 2.4L94 0 56 -2.4Z" fill="url(#${id}-metal)" stroke="#57482e" stroke-width=".9"/><path d="M8 0H87" stroke="#953e30" stroke-width="1.6"/><circle cx="-12" r="1.7" fill="#655438"/></g>`;
    out += screw(centre, 5.1, id);
    dynamic.innerHTML = out;
    svg.setAttribute(
      'aria-label',
      `Transferred ecliptic bearings from a common pivot, first ${a.toFixed(2)} degrees, second ${b.toFixed(2)} degrees.`,
    );
  };
}

export function engrave(
  map: SVGSVGElement,
  compass: SVGSVGElement,
  id: string,
  astro: Astronomy,
  body: Target,
  pair: DatedPair,
  close = false,
): Drawing {
  const drawMap = makeMap(map, id + '-plot', astro, body, pair, close);
  const drawCompass = createCompass(compass, id + '-compass');
  const first = scene(astro, body, pair.start);
  let last = comparison(first, first, false);
  return {
    render(current, pinned) {
      last = comparison(first, current, pinned);
      drawMap.render(current, pinned);
      drawCompass(last);
    },
    transfer() {
      const mapMatrix = map.getScreenCTM(),
        compassMatrix = compass.getScreenCTM();
      if (!mapMatrix || !compassMatrix) return [];
      const project = (p: Point, matrix: DOMMatrix) =>
        new DOMPoint(p.x, p.y).matrixTransform(matrix);
      const rays: TransferLine[] = [];
      for (const ray of [last.first, last.second]) {
        if (ray.bearing === null) continue;
        rays.push({
          start: [
            project(drawMap.project(ray.observer), mapMatrix),
            project(drawMap.project(ray.object), mapMatrix),
          ],
          end: [
            project({ x: 150, y: 125 }, compassMatrix),
            project(onCircle(150, 125, 92, ray.bearing), compassMatrix),
          ],
        });
      }
      return rays;
    },
    dispose() {
      map.replaceChildren();
      compass.replaceChildren();
    },
  };
}

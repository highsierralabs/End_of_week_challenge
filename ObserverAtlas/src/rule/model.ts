import { type Astronomy, type AtlasState, type Planet } from '../contracts.ts';
import {
  rectangular,
  sighting,
  RAD,
  scaleBar,
  type PlanePosition,
  type Point,
} from '../sightline/model.ts';

export const origin = { x: 320, y: 320 },
  compassRadius = 258;
const fieldAU: Record<Planet, number> = {
  Mercury: 1.08,
  Venus: 1.08,
  Earth: 1.08,
  Mars: 1.75,
  Jupiter: 5.6,
  Saturn: 10.5,
  Uranus: 20.5,
  Neptune: 31.1,
};
export type MarkName = 'Sun' | Planet;
export interface Mark extends Point {
  name: MarkName;
  radius: number;
}
export interface Geometry {
  scale: number;
  earth: Mark;
  target: Mark | null;
  sun: Mark;
  marks: Mark[];
  bearing: number | null;
  witness: Point | null;
  range: number | null;
  barAU: number;
  inset: { a: Mark; b: Mark; factor: number } | null;
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function layout(astro: Astronomy, s: Pick<AtlasState, 'planet' | 'time'>): Geometry {
  const e = rectangular(astro.orbit('Earth', s.time)),
    t = s.planet === 'Earth' ? null : rectangular(astro.orbit(s.planet, s.time));
  // Keep a fixed scale for a given world, with a guard for any outlying epoch.
  const scale =
    184 / Math.max(fieldAU[s.planet], Math.hypot(e.x, e.y), t ? Math.hypot(t.x, t.y) : 0);
  const project = (p: PlanePosition, name: MarkName): Mark => ({
    name,
    x: origin.x + p.x * scale,
    y: origin.y - p.y * scale,
    radius: 5,
  });
  const earth = project(e, 'Earth'),
    target = t ? project(t, s.planet) : null,
    sun = { ...origin, name: 'Sun' as const, radius: 5 };
  const marks = target ? [sun, earth, target] : [sun, earth];
  let pair: [Mark, Mark] = [sun, earth],
    gap = distance(...pair);
  for (const [i, m] of marks.entries()) {
    const others = marks.filter((n) => n !== m),
      nearest = Math.min(...others.map((n) => distance(m, n)));
    m.radius = Math.max(0.65, Math.min(m.name === 'Sun' ? 5 : 6, nearest * 0.33));
    for (const n of marks.slice(i + 1)) {
      const d = distance(m, n);
      if (d < gap) {
        gap = d;
        pair = [m, n];
      }
    }
  }
  const sight = t ? sighting(e, t) : null,
    bearing = sight?.bearing ?? null;
  const witness =
    bearing === null
      ? null
      : {
          x: origin.x + compassRadius * Math.cos(bearing * RAD),
          y: origin.y - compassRadius * Math.sin(bearing * RAD),
        };
  const inset =
    gap < 25 ? { a: pair[0], b: pair[1], factor: Math.min(30, 34 / Math.max(0.00001, gap)) } : null;
  return {
    scale,
    earth,
    target,
    sun,
    marks,
    bearing,
    witness,
    range: sight?.range ?? null,
    barAU: scaleBar(scale, 62),
    inset,
  };
}
export function pivot(g: Geometry, transfer: number): Point {
  const f = Math.max(0, Math.min(1, transfer));
  return { x: g.earth.x + (origin.x - g.earth.x) * f, y: g.earth.y + (origin.y - g.earth.y) * f };
}
export function dragFraction(earth: Point, start: Point, end: Point, initial: number) {
  const dx = origin.x - earth.x,
    dy = origin.y - earth.y,
    mag = dx * dx + dy * dy;
  return Math.max(
    0,
    Math.min(
      1,
      initial + (mag === 0 ? 0 : ((end.x - start.x) * dx + (end.y - start.y) * dy) / mag),
    ),
  );
}
export function ruleUnit(bearing: number) {
  return { x: Math.cos(bearing * RAD), y: -Math.sin(bearing * RAD) };
}

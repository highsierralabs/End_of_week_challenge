import {
  AstroTime,
  Constellation,
  RotateVector,
  Rotation_EQD_EQJ,
  SphereFromVector,
  Spherical,
  VectorFromSphere,
} from 'astronomy-engine';
import records from './boundaries.json' with { type: 'json' };
import { DAY, MAX_TIME, MIN_TIME } from '../contracts.ts';
import type { Astronomy, Planet } from '../contracts.ts';

type RecordEntry = [string, number, number, number[][]];
const outlines = records as unknown as Record<string, RecordEntry>;
const deg = Math.PI / 180;
const at1875 = new AstroTime(-45655.74141261017);
const toJ2000 = Rotation_EQD_EQJ(at1875);
export type Direction = { ra: number; dec: number };
export type XY = { x: number; y: number };
export const symbols = Object.freeze(Object.keys(outlines));
export const regionName = (symbol: string): string =>
  Object.hasOwn(outlines, symbol) ? outlines[symbol][0] : symbol;

export function region(raDeg: number, decDeg: number): { symbol: string; name: string } {
  const symbol = Constellation(raDeg / 15, decDeg).symbol;
  return { symbol, name: outlines[symbol][0] };
}
function transform(ra: number, dec: number): Direction {
  const vec = VectorFromSphere(new Spherical(dec, ra, 1), at1875);
  const p = SphereFromVector(RotateVector(toJ2000, vec));
  return { ra: p.lon, dec: p.lat };
}

/** Dimensionless tangent-plane offsets. The centre has unit radial scale per radian. */
export function projection(centre: Direction) {
  const s = Math.sin(centre.dec * deg),
    c = Math.cos(centre.dec * deg);
  function forward(p: Direction): XY | null {
    const a = (p.ra - centre.ra) * deg,
      d = p.dec * deg,
      sd = Math.sin(d),
      cd = Math.cos(d);
    const k = 1 + s * sd + c * cd * Math.cos(a);
    if (k < 1e-8) return null;
    return { x: (-2 * cd * Math.sin(a)) / k, y: (-2 * (c * sd - s * cd * Math.cos(a))) / k };
  }
  function inverse({ x, y }: XY): Direction {
    const r = Math.hypot(x, y);
    if (!r) return { ...centre };
    const a = 2 * Math.atan(r / 2),
      ca = Math.cos(a),
      sa = Math.sin(a);
    return {
      ra: (centre.ra + Math.atan2(-x * sa, r * c * ca + y * s * sa) / deg + 360) % 360,
      dec: Math.asin(Math.max(-1, Math.min(1, ca * s - (y * sa * c) / r))) / deg,
    };
  }
  return { forward, inverse };
}
export interface Field {
  name: string;
  centre: Direction;
  loops: Direction[][];
  radius: number;
}
const fields = new Map<string, Field>();
export function field(symbol: string): Field | null {
  const record = Object.hasOwn(outlines, symbol) ? outlines[symbol] : undefined;
  if (!record) return null;
  const cached = fields.get(symbol);
  if (cached) return cached;
  const [name, ra, dec, rawLoops] = record,
    centre = transform(ra, dec);
  const project = projection(centre).forward;
  let radius = 0;
  const loops = rawLoops.map((raw) => {
    const points: Direction[] = [];
    for (let i = 2; i < raw.length; i += 2) {
      const x0 = raw[i - 2] / 24,
        y0 = raw[i - 1] / 24,
        dx = raw[i] / 24 - x0,
        dy = raw[i + 1] / 24 - y0;
      const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))); // no more than one degree per segment in B1875
      for (let n = 0; n < steps; n++) {
        const p = transform(x0 + (dx * n) / steps, y0 + (dy * n) / steps);
        points.push(p);
        const q = project(p);
        if (q) radius = Math.max(radius, Math.hypot(q.x, q.y));
      }
    }
    return points;
  });
  const result = {
    name,
    centre,
    loops,
    radius: Math.max(2 * Math.tan((6 * deg) / 2), radius * 1.15),
  };
  fields.set(symbol, result);
  return result;
}

export interface Crossing {
  time: number;
  from: string;
  to: string;
}
const cadence: Record<Planet, number> = {
  Mercury: 0.25,
  Venus: 0.25,
  Earth: 0,
  Mars: 0.5,
  Jupiter: 1,
  Saturn: 1,
  Uranus: 2,
  Neptune: 2,
};
/** Compare sampled memberships, then bisect the first changed bracket to <= one minute. */
export function findCrossing(
  astro: Astronomy,
  planet: Planet,
  time: number,
  direction: 1 | -1,
): Crossing | null {
  if (planet === 'Earth' || !Number.isFinite(time) || time < MIN_TIME || time > MAX_TIME)
    return null;
  function member(t: number) {
    const p = astro.sight(planet, t);
    return p ? region(p.ra, p.dec).symbol : null;
  }
  const initial = member(time);
  if (!initial) return null;
  const bound = direction === 1 ? MAX_TIME : MIN_TIME;
  const step = direction * cadence[planet] * DAY;
  let inside = time;
  // Covers 3.5 years for Mercury through 28 years for Neptune; the atlas date fence takes priority.
  for (let i = 0; i < 5120 && inside !== bound; i++) {
    let changed = Math.max(MIN_TIME, Math.min(MAX_TIME, inside + step));
    let other = member(changed);
    if (!other) return null;
    if (other !== initial) {
      while (Math.abs(changed - inside) > 60000) {
        const mid = Math.floor((changed + inside) / 2),
          m = member(mid);
        if (!m) return null;
        if (m === initial) inside = mid;
        else {
          changed = mid;
          other = m;
        }
      }
      return direction === 1
        ? { time: changed, from: initial, to: other }
        : { time: changed, from: other, to: initial };
    }
    inside = changed;
  }
  return null;
}

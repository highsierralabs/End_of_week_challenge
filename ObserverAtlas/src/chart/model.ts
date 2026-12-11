import { DAY, MAX_TIME, MIN_TIME } from '../contracts.ts';
import type { Planet, Sight } from '../contracts.ts';

export type SkyPoint = Pick<Sight, 'ra' | 'dec' | 'lon'>;
export type ReadSky = (time: number) => SkyPoint;
export type Sample = SkyPoint & { time: number };
export type Station = Sample & { after: 'direct' | 'retrograde' };
export interface Trail {
  samples: Sample[];
  stations: Station[];
  start: number;
  end: number;
}
export interface PlotRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Point {
  x: number;
  y: number;
}

const SPAN_DAYS: Record<Planet, number> = {
  Mercury: 64,
  Venus: 112,
  Earth: 112,
  Mars: 168,
  Jupiter: 224,
  Saturn: 224,
  Uranus: 224,
  Neptune: 224,
};

export const clampTime = (time: number) => Math.min(MAX_TIME, Math.max(MIN_TIME, time));
export function angleDifference(value: number, origin: number): number {
  return ((((value - origin + 180) % 360) + 360) % 360) - 180;
}
export const wrapAngle = (a: number) => ((a % 360) + 360) % 360;
export function chartWindow(planet: Planet, time: number) {
  const span = SPAN_DAYS[planet] * DAY;
  // A time block keeps the stars fixed while the reader advances the calendar.
  const block = 14 * DAY;
  const centre = Math.round(time / block) * block;
  const start = Math.max(MIN_TIME, Math.min(MAX_TIME - span, centre - span / 2));
  return { start, end: start + span };
}

export type FieldWindow = { planet: Planet; start: number; end: number };
export function fieldFor(planet: Planet, time: number, previous?: FieldWindow): FieldWindow {
  if (previous?.planet === planet && time >= previous.start && time <= previous.end)
    return previous;
  return { planet, ...chartWindow(planet, time) };
}

export type Motion = 'direct' | 'retrograde' | 'station';
export function motionReading(read: ReadSky, time: number, stations: readonly Station[]) {
  const rate = longitudeRate(read, time);
  // A finite date band lets a reader who steps by a whole day visit a turning point.
  const station = stations.find((station) => Math.abs(station.time - time) <= DAY / 2);
  const motion: Motion = station ? 'station' : rate >= 0 ? 'direct' : 'retrograde';
  return { motion, rate, station };
}

/** Great-circle distance from two J2000 sight directions, stable at either pole and at zero. */
export function separationDegrees(
  a: Pick<SkyPoint, 'ra' | 'dec'>,
  b: Pick<SkyPoint, 'ra' | 'dec'>,
): number {
  const rad = Math.PI / 180;
  const dRA = angleDifference(b.ra, a.ra) * rad,
    d1 = a.dec * rad,
    d2 = b.dec * rad;
  const x = Math.cos(d2) * Math.sin(dRA);
  const y = Math.cos(d1) * Math.sin(d2) - Math.sin(d1) * Math.cos(d2) * Math.cos(dRA);
  const dot = Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(dRA);
  return Math.atan2(Math.hypot(x, y), dot) / rad;
}

type Equatorial = Pick<SkyPoint, 'ra' | 'dec'>;
export function greatCircle(a: Equatorial, b: Equatorial): Equatorial[] {
  const radians = Math.PI / 180;
  const xyz = ({ ra, dec }: Equatorial) => [
    Math.cos(dec * radians) * Math.cos(ra * radians),
    Math.cos(dec * radians) * Math.sin(ra * radians),
    Math.sin(dec * radians),
  ];
  const from = xyz(a),
    to = xyz(b),
    angular = separationDegrees(a, b) * radians;
  const count = Math.ceil(angular / (4 * radians)),
    sine = Math.sin(angular);
  if (count <= 1 || sine < 1e-9) return [a, b];
  const points: Equatorial[] = [a];
  for (let i = 1; i < count; i++) {
    const t = i / count,
      c1 = Math.sin((1 - t) * angular) / sine,
      c2 = Math.sin(t * angular) / sine;
    const [x, y, z] = from.map((v, k) => v * c1 + to[k] * c2);
    points.push({
      ra: wrapAngle(Math.atan2(y, x) / radians),
      dec: Math.atan2(z, Math.hypot(x, y)) / radians,
    });
  }
  points.push(b);
  return points;
}

/** The sign of apparent geocentric longitude change defines direct and retrograde. */
export function longitudeRate(read: ReadSky, time: number): number {
  const a = Math.max(MIN_TIME, time - DAY / 8);
  const b = Math.min(MAX_TIME, time + DAY / 8);
  return angleDifference(read(b).lon, read(a).lon) / ((b - a) / DAY);
}

function refineStation(read: ReadSky, left: number, right: number): Station | null {
  let a = left,
    b = right;
  const rises = longitudeRate(read, a) >= 0;
  if (longitudeRate(read, b) >= 0 === rises) return null;
  while (b - a > 5 * 60000) {
    const mid = (a + b) / 2;
    if (longitudeRate(read, mid) >= 0 === rises) a = mid;
    else b = mid;
  }
  const time = (a + b) / 2;
  return { time, ...read(time), after: rises ? 'retrograde' : 'direct' };
}

export function sampleTrail(read: ReadSky, start: number, end: number): Trail {
  const samples: Sample[] = [];
  // Daily samples resolve the sharpest inner-planet curves at the printed scale.
  const count = Math.max(2, Math.ceil((end - start) / DAY));
  for (let i = 0; i <= count; i++) {
    const time = start + ((end - start) * i) / count;
    const value = read(time);
    const last = samples.at(-1);
    samples.push({
      ...value,
      ra: last ? last.ra + angleDifference(value.ra, last.ra) : value.ra,
      time,
    });
  }
  const stations: Station[] = [];
  for (let i = 1; i < samples.length - 1; i++) {
    const prev = samples[i - 1],
      here = samples[i],
      next = samples[i + 1];
    if (angleDifference(here.lon, prev.lon) >= 0 === angleDifference(next.lon, here.lon) >= 0)
      continue;
    const station = refineStation(read, prev.time, next.time);
    if (station && (!stations.length || station.time - stations.at(-1)!.time > DAY))
      stations.push(station);
  }
  // The first and last finite differences have no neighbour beyond the plate.
  // Extend just far enough to classify a sight within half a day of either edge.
  for (const [a, b] of [
    [clampTime(start - DAY / 2), Math.min(end, start + DAY)],
    [Math.max(start, end - DAY), clampTime(end + DAY / 2)],
  ]) {
    if (a >= b) continue;
    const s = refineStation(read, a, b);
    if (s && !stations.some((other) => Math.abs(other.time - s.time) < DAY)) stations.push(s);
  }
  stations.sort((a, b) => a.time - b.time);
  return { samples, stations, start, end };
}

/** Search local extrema chronologically, even when the requested direction is backwards. */
export function findStation(read: ReadSky, time: number, direction: 1 | -1): Station | null {
  const departure = clampTime(time + (direction * DAY) / 24);
  const limit = clampTime(departure + direction * 850 * DAY);
  const step = direction * 4 * DAY;
  let prev = departure,
    next = clampTime(departure + step);
  let previousSlope = longitudeRate(read, prev);
  while ((next - prev) * direction > 0) {
    const slope = longitudeRate(read, next);
    if (slope >= 0 !== previousSlope >= 0)
      return refineStation(read, Math.min(prev, next), Math.max(prev, next));
    if (next === limit) break;
    prev = next;
    previousSlope = slope;
    next = direction > 0 ? Math.min(limit, prev + step) : Math.max(limit, prev + step);
  }
  return null;
}

export interface Projection {
  centreRA: number;
  centreDec: number;
  pixelsPerRa: number;
  pixelsPerDec: number;
  rect: PlotRect;
  project(ra: number, dec: number): Point;
  contains(p: Point, margin?: number): boolean;
}
export function projectTrail(trail: Trail, rect: PlotRect): Projection {
  const ras = trail.samples.map((p) => p.ra),
    decs = trail.samples.map((p) => p.dec);
  const minRA = Math.min(...ras),
    maxRA = Math.max(...ras);
  const minDec = Math.min(...decs),
    maxDec = Math.max(...decs);
  const centreRA = (minRA + maxRA) / 2,
    centreDec = (minDec + maxDec) / 2;
  const aspect = Math.cos((centreDec * Math.PI) / 180);
  const scale = Math.min(
    rect.width / Math.max(5.2, (maxRA - minRA) * aspect * 1.26),
    rect.height / Math.max(3.5, (maxDec - minDec) * 1.5),
  );
  const pixelsPerRa = scale * aspect;
  return {
    centreRA,
    centreDec,
    pixelsPerRa,
    pixelsPerDec: scale,
    rect,
    project(ra: number, dec: number): Point {
      return {
        x: rect.x + rect.width / 2 - angleDifference(ra, centreRA) * pixelsPerRa,
        y: rect.y + rect.height / 2 - (dec - centreDec) * scale,
      };
    },
    contains(p: Point, margin = 0) {
      return (
        p.x >= rect.x + margin &&
        p.x <= rect.x + rect.width - margin &&
        p.y >= rect.y + margin &&
        p.y <= rect.y + rect.height - margin
      );
    },
  };
}

/** Distance to the nearest point on a dated segment, including its fractional time. */
export function nearestTime(points: readonly (Point & { time: number })[], point: Point) {
  let distance = Infinity,
    time = points[0]?.time ?? 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const fraction = Math.max(
      0,
      Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
    );
    const d = Math.hypot(point.x - a.x - fraction * dx, point.y - a.y - fraction * dy);
    if (d < distance) {
      distance = d;
      time = a.time + (b.time - a.time) * fraction;
    }
  }
  return { distance, time };
}

export function gridStep(span: number, target: number, steps: readonly number[]): number {
  return steps.find((step) => span / step <= target) ?? steps.at(-1)!;
}

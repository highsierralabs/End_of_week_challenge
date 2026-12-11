import { DAY, MIN_TIME, MAX_TIME, type Planet, type Sight } from '../contracts.ts';
import {
  angleDifference,
  clampTime,
  findStation,
  longitudeRate,
  type ReadSky,
  type Station,
} from '../chart/model.ts';
export type Target = Exclude<Planet, 'Earth'>;
export interface Point {
  time: number;
  lon: number;
  lat: number;
  range: number;
}
export interface Passage {
  planet: Target;
  first: Point;
  last: Point;
  mid: Point;
  days: number;
  sweep: number;
  before: Point[];
  west: Point[];
  after: Point[];
  earlier: boolean;
  later: boolean;
  midWestRate: number;
  midTransverse: number;
}
export type Operation = 'near' | 'earlier' | 'later';
export interface Request {
  id: number;
  side: 0 | 1;
  planet: Target;
  time: number;
  operation: Operation;
}
export interface Reply {
  id: number;
  side: 0 | 1;
  passage: Passage | null;
  error?: string;
}
type ReadSight = (planet: Target, time: number) => Sight | null;
const rad = Math.PI / 180,
  tilt = (23 + 26 / 60 + 21.448 / 3600) * rad;

export function latitude(s: Pick<Sight, 'ra' | 'dec'>): number {
  const ra = s.ra * rad,
    dec = s.dec * rad;
  return (
    Math.asin(
      Math.max(
        -1,
        Math.min(1, Math.cos(tilt) * Math.sin(dec) - Math.sin(tilt) * Math.cos(dec) * Math.sin(ra)),
      ),
    ) / rad
  );
}
type Pair = readonly [Station, Station];
function neighbour(read: ReadSky, time: number, dir: 1 | -1): Pair | null {
  const first = findStation(read, time, dir);
  if (!first) return null;
  const needed = dir > 0 ? 'retrograde' : 'direct';
  const inward = first.after === needed ? first : findStation(read, first.time, dir);
  if (!inward) return null;
  const outward = findStation(read, inward.time, dir);
  if (!outward || inward.after !== needed || outward.after === needed) return null;
  return dir > 0 ? [inward, outward] : [outward, inward];
}
function nearest(read: ReadSky, time: number): Pair | null {
  // Offset the two searches so an anchor exactly on a reversal includes the event.
  const prev = findStation(read, clampTime(time + DAY / 4), -1);
  if (prev?.after === 'retrograde') {
    const end = findStation(read, prev.time, 1);
    if (end && end.time >= time - DAY / 4) return [prev, end];
  }
  const left = neighbour(read, clampTime(time + DAY / 4), -1);
  const right = neighbour(read, clampTime(time - DAY / 4), 1);
  if (!left) return right;
  if (!right) return left;
  return time - left[1].time <= right[0].time - time ? left : right;
}
export function calculate(
  sight: ReadSight,
  planet: Target,
  time: number,
  operation: Operation,
): Passage | null {
  const cache = new Map<number, Sight>();
  const read = (time: number) => {
    const t = Math.round(time);
    let result = cache.get(t);
    if (!result) {
      const value = sight(planet, t);
      if (!value) throw Error('Earth supplies the observing point.');
      result = value;
      cache.set(t, value);
    }
    return result;
  };
  const anchor = clampTime(time);
  const pair =
    operation === 'near'
      ? nearest(read, anchor)
      : neighbour(read, anchor, operation === 'later' ? 1 : -1);
  if (!pair) return null;
  function point(t: number): Point {
    const time = Math.round(t),
      s = read(time);
    return { time, lon: s.lon, lat: latitude(s), range: s.distance };
  }
  const first = point(pair[0].time),
    last = point(pair[1].time),
    duration = last.time - first.time,
    mid = point((first.time + last.time) / 2);
  function samples(a: number, b: number, n: number) {
    return Array.from({ length: n + 1 }, (_, i) => point(a + ((b - a) * i) / n));
  }
  const pad = duration * 0.6,
    shoulderCount = Math.max(16, Math.ceil(pad / DAY));
  const midWestRate = -longitudeRate(read, mid.time);
  // Westward component in the tangent plane, using light-time corrected range.
  const midTransverse =
    (midWestRate * rad * Math.cos(mid.lat * rad) * mid.range * 149_597_870.7) / 86400;
  return {
    planet,
    first,
    last,
    mid,
    days: duration / DAY,
    sweep: angleDifference(first.lon, last.lon),
    midWestRate,
    midTransverse,
    before: samples(clampTime(first.time - pad), first.time, shoulderCount),
    west: samples(first.time, last.time, 96),
    after: samples(last.time, clampTime(last.time + pad), shoulderCount),
    earlier: first.time - MIN_TIME > 850 * DAY || !!neighbour(read, first.time, -1),
    later: MAX_TIME - last.time > 850 * DAY || !!neighbour(read, last.time, 1),
  };
}
export const longitudeOffset = (p: Point, pass: Passage) => angleDifference(p.lon, pass.first.lon);
export interface Frame {
  left: number;
  right: number;
  bottom: number;
  top: number;
}
export function commonFrame(passages: readonly Passage[], width: number, height: number): Frame {
  let left = 0,
    right = 0,
    bottom = Infinity,
    top = -Infinity;
  for (const pass of passages)
    for (const point of [...pass.before, ...pass.west, ...pass.after]) {
      const west = -longitudeOffset(point, pass);
      left = Math.min(left, west);
      right = Math.max(right, west);
      bottom = Math.min(bottom, point.lat);
      top = Math.max(top, point.lat);
    }
  if (!Number.isFinite(bottom)) {
    bottom = -1;
    top = 1;
  }
  const scale =
    Math.max((right - left + 1.0) / width, (top - bottom + 1.0) / height, 4 / width) * 1.12;
  const midX = (left + right) / 2,
    midY = (top + bottom) / 2;
  return {
    left: midX - (scale * width) / 2,
    right: midX + (scale * width) / 2,
    bottom: midY - (scale * height) / 2,
    top: midY + (scale * height) / 2,
  };
}
export function interpolate(pass: Passage, f: number): Point {
  const progress = Math.max(0, Math.min(1, f)) * (pass.west.length - 1),
    i = Math.floor(progress),
    a = pass.west[i],
    b = pass.west[Math.min(i + 1, pass.west.length - 1)];
  const u = progress - i;
  return {
    time: Math.round(a.time + (b.time - a.time) * u),
    lon: (360 + a.lon + angleDifference(b.lon, a.lon) * u) % 360,
    lat: a.lat + (b.lat - a.lat) * u,
    range: a.range + (b.range - a.range) * u,
  };
}

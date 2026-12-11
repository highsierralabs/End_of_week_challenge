import { DAY, MAX_TIME, MIN_TIME, OPENING_TIME } from '../contracts.ts';
import type { Astronomy, Location, Planet } from '../contracts.ts';

export const RAD = Math.PI / 180;
export const FIRST_MARS = Date.UTC(2022, 9, 30);
export const LAST_MARS = OPENING_TIME;
export type Target = Exclude<Planet, 'Earth'>;
export interface Point {
  x: number;
  y: number;
}
export interface PlanePosition extends Point {
  z: number;
}
export interface DatedPair {
  start: number;
  end: number;
}
export interface Scene {
  earth: PlanePosition;
  target: PlanePosition;
}
export interface Sighting {
  observer: PlanePosition;
  object: PlanePosition;
  bearing: number | null;
  range: number;
}

/** The two axes on the sheet are the x and y axes of the mean J2000 ecliptic. */
export function rectangular({ lon, lat, radius }: Location): PlanePosition {
  const length = radius * Math.cos(lat * RAD);
  return {
    x: length * Math.cos(lon * RAD),
    y: length * Math.sin(lon * RAD),
    z: radius * Math.sin(lat * RAD),
  };
}

export function scene(astro: Astronomy, target: Target, time: number): Scene {
  return {
    earth: rectangular(astro.orbit('Earth', time)),
    target: rectangular(astro.orbit(target, time)),
  };
}

export function sighting(observer: PlanePosition, object: PlanePosition): Sighting {
  const dx = object.x - observer.x,
    dy = object.y - observer.y;
  const bearing = Math.hypot(dx, dy) < 1e-12 ? null : (Math.atan2(dy, dx) / RAD + 360) % 360;
  return { observer, object, bearing, range: Math.hypot(dx, dy, object.z - observer.z) };
}

/** Signed smaller displacement. At the antipode either sense is equally short. */
export function bearingChange(from: number | null, to: number | null): number | null {
  return from === null || to === null ? null : ((to - from + 540) % 360) - 180;
}

export function comparison(first: Scene, second: Scene, pinned: boolean) {
  const a = sighting(first.earth, first.target);
  const b = sighting(pinned ? first.earth : second.earth, second.target);
  return { first: a, second: b, change: bearingChange(a.bearing, b.bearing) };
}

export function clampTime(v: number): number {
  return Math.min(MAX_TIME, Math.max(MIN_TIME, v));
}

/** Keep the current atlas instant as the final date if the lower bound allows a baseline. */
export function fromAtlas(date: number): DatedPair {
  const time = clampTime(date);
  return time === MIN_TIME
    ? { start: time, end: clampTime(time + 39 * DAY) }
    : { start: clampTime(time - 39 * DAY), end: time };
}

export function isoDay(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}
export function withCivilDay(time: number, iso: string): number | null {
  if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return null;
  const day = Date.parse(iso + 'T00:00:00Z');
  if (!Number.isFinite(day) || isoDay(day) !== iso) return null;
  return clampTime(day + (((time % DAY) + DAY) % DAY));
}

/** One isotropic orthographic projection for both worlds and both instants. */
export function projection(
  positions: readonly Point[],
  width: number,
  height: number,
  padding: number,
  includeSun = true,
) {
  const pins = includeSun ? [{ x: 0, y: 0 }, ...positions] : positions;
  const xs = pins.map((p) => p.x),
    ys = pins.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    bottom = Math.min(...ys),
    top = Math.max(...ys);
  const scale = Math.min(
    (width - 2 * padding) / Math.max(0.15, right - left),
    (height - 2 * padding) / Math.max(0.15, top - bottom),
  );
  const cx = width / 2 - ((left + right) * scale) / 2,
    cy = height / 2 + ((top + bottom) * scale) / 2;
  return {
    scale,
    project: (p: Point) => ({ x: cx + p.x * scale, y: cy - p.y * scale }),
    origin: { x: cx, y: cy },
  };
}

/** Select a 1, 2 or 5 unit scale bar that fits the available width. */
export function scaleBar(scale: number, allowed: number): number {
  const raw = allowed / scale;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [5, 2, 1].map((n) => n * power).find((n) => n <= raw) ?? power / 2;
}

/** Capture the geometry swept through a short experiment. In long intervals
 * only the horizons around the two endpoint dates are drawn; unsampled orbits
 * must never turn into invented straight chords across centuries. */
export function observations(astro: Astronomy, body: Target, pair: DatedPair) {
  const duration = pair.end - pair.start;
  const continuous = duration <= 180 * DAY;
  const stops = continuous
    ? [[pair.start, pair.end]]
    : [
        [pair.start, Math.min(pair.end, pair.start + 12 * DAY)],
        [Math.max(pair.start, pair.end - 12 * DAY), pair.end],
      ];
  const arcs = stops.map(([a, b]) => {
    const count = Math.max(1, Math.min(180, Math.ceil((b - a) / DAY)));
    return Array.from({ length: count + 1 }, (_, i) =>
      scene(astro, body, a + ((b - a) * i) / count),
    );
  });
  return { arcs, continuous };
}

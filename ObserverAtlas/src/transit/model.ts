import ephemerides from './horizons.json' with { type: 'json' };
import { DAY, type Astronomy, type Location } from '../contracts.ts';

export type EncounterId = keyof typeof ephemerides;
export interface Encounter {
  id: EncounterId;
  planet: 'Venus' | 'Mercury';
  label: string;
  heading: string;
  story: string;
  first: number;
  last: number;
  interval: number;
  rows: readonly (readonly number[])[];
}
export interface Disc {
  east: number;
  north: number;
  sun: number;
  planet: number;
  separation: number;
}
export interface Mark {
  id: 'I' | 'II' | 'mid' | 'III' | 'IV';
  title: string;
  time: number;
}
const descriptions = {
  venus2012: {
    planet: 'Venus',
    label: 'Venus · 2012',
    heading: 'The June passage',
    story:
      'Venus crosses the northern half of the solar disc. The two edges take several minutes to pass one another.',
  },
  mercury2019: {
    planet: 'Mercury',
    label: 'Mercury · 2019',
    heading: 'A fine black point',
    story:
      'Mercury crosses near the centre. Its silhouette is so small that the two ingress contacts fall less than two minutes apart.',
  },
  venus2025: {
    planet: 'Venus',
    label: 'Venus · 2025',
    heading: 'The passage that missed',
    story:
      'Venus slips north of the Sun. Though it lies between Earth and the Sun in longitude, its tilted orbit carries the planet clear of the solar disc.',
  },
} as const;
function makeEncounter(id: EncounterId): Encounter {
  const data = ephemerides[id],
    first = Date.parse(data.start),
    interval = data.stepMinutes * 60000;
  return {
    id,
    ...descriptions[id],
    first,
    last: first + interval * (data.rows.length - 1),
    interval,
    rows: data.rows,
  };
}
export const encounters = {
  venus2012: makeEncounter('venus2012'),
  mercury2019: makeEncounter('mercury2019'),
  venus2025: makeEncounter('venus2025'),
};

export function discAt(event: Encounter, time: number): Disc {
  const at = Math.max(0, Math.min(event.rows.length - 1, (time - event.first) / event.interval));
  const index = Math.min(Math.floor(at), event.rows.length - 2),
    fraction = at - index;
  const a = event.rows[index],
    b = event.rows[index + 1];
  const values = a.map((v, i) => v + (b[i] - v) * fraction);
  return {
    east: values[0],
    north: values[1],
    sun: values[2],
    planet: values[3],
    separation: Math.hypot(values[0], values[1]),
  };
}

/** The foot of the perpendicular to every sampled segment finds the closest point on the piecewise-linear path. */
export function closestTime(event: Encounter): number {
  let min = Infinity,
    time = event.first;
  for (let i = 0; i < event.rows.length - 1; i++) {
    const a = event.rows[i],
      b = event.rows[i + 1],
      x = b[0] - a[0],
      y = b[1] - a[1],
      length = x * x + y * y;
    const f = length ? Math.max(0, Math.min(1, -(a[0] * x + a[1] * y) / length)) : 0;
    const distance = Math.hypot(a[0] + x * f, a[1] + y * f);
    if (distance < min) {
      min = distance;
      time = event.first + (i + f) * event.interval;
    }
  }
  return Math.round(time);
}
function crossing(event: Encounter, begin: number, end: number, inner: boolean): number {
  function gap(t: number) {
    const d = discAt(event, t);
    return d.separation - (inner ? d.sun - d.planet : d.sun + d.planet);
  }
  let left = begin,
    right = end;
  const sign = gap(left) > 0;
  if (sign === gap(right) > 0)
    throw new Error('Contact interval does not bracket a limb crossing.');
  while (right - left > 1) {
    const middle = (left + right) / 2;
    if (gap(middle) > 0 === sign) left = middle;
    else right = middle;
  }
  return Math.round((left + right) / 2);
}
export function eventMarks(event: Encounter): Mark[] {
  const time = closestTime(event),
    mid: Mark = { id: 'mid', title: 'Closest approach', time };
  const d = discAt(event, time);
  if (d.separation > d.sun + d.planet) return [mid];
  const first: Mark = {
    id: 'I',
    title: 'First touch',
    time: crossing(event, event.first, time, false),
  };
  const last: Mark = {
    id: 'IV',
    title: 'Last touch',
    time: crossing(event, time, event.last, false),
  };
  if (d.separation >= d.sun - d.planet) return [first, mid, last];
  return [
    first,
    { id: 'II', title: 'Fully inside', time: crossing(event, event.first, time, true) },
    mid,
    { id: 'III', title: 'Leaving the limb', time: crossing(event, time, event.last, true) },
    last,
  ];
}
export function stateOfDisc(d: Disc): string {
  if (d.separation >= d.sun + d.planet) return 'Outside the Sun';
  if (d.separation >= d.sun - d.planet) return 'Crossing the limb';
  return 'Inside the solar disc';
}
export const separationText = (arcsec: number) =>
  arcsec > 3600
    ? (arcsec / 3600).toFixed(2) + '°'
    : arcsec > 60
      ? (arcsec / 60).toFixed(2) + '′'
      : arcsec.toFixed(1) + '″';
export const positionAngle = (d: Disc) =>
  ((Math.atan2(d.east, d.north) * 180) / Math.PI + 360) % 360;
export const timeLabel = (time: number, seconds = false) =>
  new Date(Math.round(time / (seconds ? 1000 : 60000)) * (seconds ? 1000 : 60000))
    .toISOString()
    .slice(11, seconds ? 19 : 16);
export const dayLabel = (time: number) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(time);

/** Rotate heliocentric ecliptic positions about the pole so the Sun–Earth baseline is horizontal. */
export function orbitFrame(location: Location, earthLongitude: number): [number, number, number] {
  const rad = Math.PI / 180,
    lat = location.lat * rad,
    az = (location.lon - earthLongitude) * rad,
    flat = location.radius * Math.cos(lat);
  return [flat * Math.cos(az), flat * Math.sin(az), location.radius * Math.sin(lat)];
}
export function orbitSamples(astro: Astronomy, e: Encounter): Location[] {
  const period = (e.planet === 'Venus' ? 224.701 : 87.969) * DAY;
  return Array.from({ length: 145 }, (_, i) => astro.orbit(e.planet, e.first + (period * i) / 144));
}

export function closestTrackTime(event: Encounter, east: number, north: number): number {
  let best = Infinity,
    when = event.first;
  for (let i = 0; i + 1 < event.rows.length; i++) {
    const a = event.rows[i],
      b = event.rows[i + 1],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      len = dx * dx + dy * dy;
    const f = len ? Math.max(0, Math.min(1, ((east - a[0]) * dx + (north - a[1]) * dy) / len)) : 0;
    const offset = Math.hypot(east - a[0] - f * dx, north - a[1] - f * dy);
    if (offset < best) {
      best = offset;
      when = event.first + event.interval * (i + f);
    }
  }
  return Math.round(when);
}

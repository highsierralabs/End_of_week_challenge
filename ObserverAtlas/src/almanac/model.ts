import { longitudeRate, separationDegrees, wrapAngle } from '../chart/model.ts';
import { DAY, MAX_TIME, MIN_TIME } from '../contracts.ts';
import type { Astronomy, Planet } from '../contracts.ts';
import archive from './horizons.json' with { type: 'json' };

export const AU_KM = 149597870.7;
const radians = Math.PI / 180;
export const dates = archive.dates;
export const times = dates.map((date) => Date.parse(date + 'T00:00:00Z'));
export const nearestSample = (time: number) =>
  times.reduce((best, t, i) => (Math.abs(t - time) < Math.abs(times[best] - time) ? i : best), 0);

export function dayAtClock(date: string, time: number): number | null {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return null;
  const midnight = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date)
    return null;
  return Math.max(MIN_TIME, Math.min(MAX_TIME, midnight + (((time % DAY) + DAY) % DAY)));
}
export function hours(ra: number, seconds = false) {
  const scale = seconds ? 3600 : 60,
    units = Math.round((wrapAngle(ra) * scale) / 15) % (24 * scale);
  const hour = Math.floor(units / scale),
    minute = Math.floor((units % scale) / (seconds ? 60 : 1));
  return (
    String(hour).padStart(2, '0') +
    'h ' +
    String(minute).padStart(2, '0') +
    'm' +
    (seconds ? ' ' + String(units % 60).padStart(2, '0') + 's' : '')
  );
}
export function signed(value: number, precision: number) {
  const s = Math.abs(value).toFixed(precision);
  return Number(s) === 0 ? s : (value < 0 ? '−' : '+') + s;
}
export function daily(astro: Astronomy, planet: Planet, time: number) {
  const orbit = astro.orbit(planet, time),
    sight = astro.sight(planet, time);
  const drift = sight ? longitudeRate((t) => astro.sight(planet, t)!, time) : null;
  return { planet, orbit, sight, drift };
}
export type Daily = ReturnType<typeof daily>;
export interface Position {
  lon: number;
  lat: number;
  range: number;
}
export function fromVector([x, y, z]: readonly number[]): Position {
  return {
    lon: wrapAngle(Math.atan2(y, x) / radians),
    lat: Math.atan2(z, Math.hypot(x, y)) / radians,
    range: Math.hypot(x, y, z),
  };
}
export function compareVector(model: Position, vector: readonly number[]) {
  const ref = fromVector(vector);
  const separation =
    separationDegrees({ ra: model.lon, dec: model.lat }, { ra: ref.lon, dec: ref.lat }) * 3600;
  const delta = model.range - ref.range;
  // Chord decomposition is stable even for nearly parallel, nearly coincident vectors.
  const transverse =
    2 * Math.sqrt(model.range * ref.range) * Math.sin((separation * radians) / 7200);
  return {
    model,
    ref,
    angle: separation,
    rangeKm: delta * AU_KM,
    offsetKm: Math.hypot(delta, transverse) * AU_KM,
  };
}
export function reckon(astro: Astronomy, planet: Planet, index: number) {
  const record = archive.bodies[planet],
    time = times[index];
  const solar = astro.orbit(planet, time);
  const orbit = compareVector(
    { lon: solar.lon, lat: solar.lat, range: solar.radius },
    record.orbit[index],
  );
  const apparent = astro.sight(planet, time);
  if (!apparent || !('sight' in record)) return { orbit, sight: null, light: null };
  const sight = compareVector(
    { lon: apparent.ra, lat: apparent.dec, range: apparent.distance },
    record.sight[index],
  );
  const reference = record.illuminated[index] * 100,
    model = apparent.illuminated * 100;
  return { orbit, sight, light: { model, ref: reference, points: model - reference } };
}
export type Reckoning = ReturnType<typeof reckon>;

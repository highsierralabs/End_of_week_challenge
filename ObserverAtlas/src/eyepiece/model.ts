import { DAY, MAX_TIME, MIN_TIME, PLANETS, type Astronomy, type Planet } from '../contracts.ts';
import { specimens } from '../cabinet/geometry.ts';

export const AU_KM = 149597870.7;
export const ARCSEC_PER_RADIAN = (180 / Math.PI) * 3600;
export const FIRST_VENUS = Date.UTC(2024, 9, 1);
export const LAST_VENUS = Date.UTC(2025, 4, 1);
export const OPEN_VENUS = Date.UTC(2025, 1, 1);
export const MAX_PINS = 5;
export const SUBJECTS = PLANETS.filter((p): p is Exclude<Planet, 'Earth'> => p !== 'Earth');
export type Subject = (typeof SUBJECTS)[number];

export interface Exposure {
  body: Subject;
  time: number;
  width: number;
  lit: number;
  distance: number;
}
export interface Pin {
  body: Subject;
  time: number;
  reading: number | null;
  reference: boolean;
}
export interface Season {
  start: number;
  end: number;
}

export const publishedPair = (): Pin[] => [
  { body: 'Venus', time: FIRST_VENUS, reading: null, reference: true },
  { body: 'Venus', time: Date.UTC(2025, 2, 17), reading: null, reference: true },
];

export function utcDay(t: number): number {
  return Math.max(MIN_TIME, Math.min(MAX_TIME, Math.floor(t / DAY) * DAY));
}
export function measuringSpan(radiusKm: number, distanceAu: number): number {
  return 2 * Math.asin(radiusKm / (distanceAu * AU_KM)) * ARCSEC_PER_RADIAN;
}
export function exposure(astro: Astronomy, body: Subject, time: number): Exposure {
  const day = utcDay(time);
  const sight = astro.sight(body, day);
  if (!sight) throw new Error('A sight from Earth requires another planet.');
  return {
    body,
    time: day,
    width: measuringSpan(specimens[body].radius, sight.distance),
    lit: sight.illuminated,
    distance: sight.distance,
  };
}
export function windowFor(t: number): Season {
  const date = utcDay(t);
  if (date >= FIRST_VENUS && date <= LAST_VENUS) return { start: FIRST_VENUS, end: LAST_VENUS };
  const start = Math.min(Math.max(MIN_TIME, date - 110 * DAY), MAX_TIME - 220 * DAY);
  return { start, end: start + 220 * DAY };
}
export const sameObservation = (a: Pick<Pin, 'body' | 'time'>, b: Pick<Pin, 'body' | 'time'>) =>
  a.body === b.body && a.time === b.time;

/** Preserve planet groups in the order they were collected, with dates increasing in each group. */
export function sequencePins(pins: Pin[]): Pin[] {
  const order = new Map(Array.from(new Set(pins.map((p) => p.body)), (body, i) => [body, i]));
  return pins.sort((a, b) => order.get(a.body)! - order.get(b.body)! || a.time - b.time);
}

export function parsePins(raw: string | null): Pin[] {
  if (raw === null) return publishedPair();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return publishedPair();
    const pins: Pin[] = [];
    for (const item of parsed) {
      if (
        !item ||
        !SUBJECTS.includes(item.body) ||
        !Number.isFinite(item.time) ||
        item.time !== utcDay(item.time)
      )
        continue;
      if (pins.length >= MAX_PINS || pins.some((p) => sameObservation(p, item))) continue;
      const reading =
        Number.isFinite(item.reading) && item.reading >= 0 && item.reading <= 80
          ? Math.round(item.reading * 10) / 10
          : null;
      pins.push({ body: item.body, time: item.time, reading, reference: item.reference === true });
    }
    return sequencePins(pins);
  } catch {
    return publishedPair();
  }
}
export const formattedDate = (t: number) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(t);
export const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);
export const readingText = (n: number) => n.toFixed(1) + '″';
export function matchText(reading: number, width: number): string {
  const difference = reading - width;
  const magnitude = Math.abs(difference);
  if (magnitude < 0.15) return 'Matched within 0.2″';
  return `${readingText(magnitude)} ${difference > 0 ? 'wider' : 'narrower'} than the disc`;
}

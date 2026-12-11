import { MAX_TIME, MIN_TIME, PLANETS } from '../contracts.ts';
import type { Astronomy, Planet } from '../contracts.ts';

export const BOARD = { x: 95, y: 119, r: 88 };
export const PAGE = { width: 190, height: 254 };
export const FORMATS = {
  A4: { width: 210, height: 297, name: 'A4' },
  Letter: { width: 215.9, height: 279.4, name: 'US Letter' },
} as const;
export type Format = keyof typeof FORMATS;
export const SHEETS = ['Base', 'Hands', 'Settings'] as const;
export type Sheet = (typeof SHEETS)[number];

export const HUB_RADIUS = 5.8;
export const PUNCH_RADIUS = 1;
export const TIP_RADIUS = 3.7;
export const RULE_LENGTH = 79;
export const RAD = Math.PI / 180;
export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'] as const;
export const HAND_INK = [
  '#635b50',
  '#aa7838',
  '#365c75',
  '#9b513d',
  '#916b45',
  '#a18044',
  '#437c78',
  '#405b8b',
];
export const HAND_WASH = [
  '#e8e3d8',
  '#f0d49e',
  '#cedde0',
  '#edc8b6',
  '#e7d3b1',
  '#eee1b9',
  '#d6e7dc',
  '#d8dcee',
];
export const NAME_SHORT = [
  'Me',
  'Venus',
  'Earth',
  'Mars',
  'Jupiter',
  'Saturn',
  'Uranus',
  'Neptune',
];
export const TRACKS = PLANETS.map((_, i) => 16 + i * 8);
export interface VPoint {
  x: number;
  y: number;
}
export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Piece {
  planet: Planet;
  idx: number;
  roman: string;
  radius: number;
  ink: string;
  wash: string;
  label: string;
}
export const pieces: readonly Piece[] = PLANETS.map((planet, idx) => ({
  planet,
  idx,
  roman: ROMAN[idx],
  radius: TRACKS[idx],
  ink: HAND_INK[idx],
  wash: HAND_WASH[idx],
  label: NAME_SHORT[idx],
}));
export const builtOrder = [...pieces].reverse();
export const fmt = (x: number) => Number(x.toFixed(4));
export const wrap = (a: number) => ((a % 360) + 360) % 360;
export const shortError = (a: number, b: number) => wrap(a - b + 180) - 180;
export const longitudeText = (a: number) => wrap(Math.round(a * 10) / 10).toFixed(1) + '°';
export const wholeMark = (a: number) => Math.round(wrap(a)) % 360;
export function radial(centre: VPoint, r: number, longitude: number): VPoint {
  const a = longitude * RAD;
  return { x: centre.x + r * Math.cos(a), y: centre.y - r * Math.sin(a) };
}
export function longitudeOf(centre: VPoint, p: VPoint): number {
  return wrap(Math.atan2(centre.y - p.y, p.x - centre.x) / RAD);
}
export function ringLabelAngle(a: number): number {
  const raw = 90 - wrap(a);
  return raw < -90 ? raw + 180 : raw;
}
export function setting(astro: Astronomy, time: number): number[] {
  return PLANETS.map((planet) => wrap(astro.orbit(planet, time).lon));
}
export function formatInstant(t: number): string {
  const date = new Date(t);
  const datePart = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
  const iso = date.toISOString();
  return datePart + ' · ' + iso.slice(11, t % 1000 === 0 ? 19 : 23) + ' UTC';
}
export function atMidnight(iso: string): number | null {
  if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return null;
  const t = Date.parse(iso + 'T00:00:00Z');
  if (
    !Number.isFinite(t) ||
    t < MIN_TIME ||
    t > MAX_TIME ||
    new Date(t).toISOString().slice(0, 10) !== iso
  )
    return null;
  return t;
}
/** Each pointer outline is the union of a circular pierced hub, a taper and a
 * planet disc. Its orbit centre lies exactly radius mm along the setting line. */
export function handPath(r: number): string {
  const neck = 2.2,
    tipNeck = 1.8;
  const hubJoin = fmt(Math.sqrt(HUB_RADIUS ** 2 - neck ** 2));
  const planetJoin = fmt(r - Math.sqrt(TIP_RADIUS ** 2 - tipNeck ** 2));
  return `M${hubJoin},${-neck}L${planetJoin},${-tipNeck}A${TIP_RADIUS},${TIP_RADIUS} 0 1 1 ${planetJoin},${tipNeck}L${hubJoin},${neck}A${HUB_RADIUS},${HUB_RADIUS} 0 1 1 ${hubJoin},${-neck}Z`;
}
/** The straight lower edge of the setting rule passes through its actual hole. */
export function rulePath(): string {
  const thickness = 3.8;
  const join = fmt(Math.sqrt(HUB_RADIUS ** 2 - thickness ** 2));
  return `M${HUB_RADIUS},0H${RULE_LENGTH}L${RULE_LENGTH - 5},${-thickness}H${join}A${HUB_RADIUS},${HUB_RADIUS} 0 1 0 ${HUB_RADIUS},0Z`;
}
export function partLocation(layer: number): VPoint {
  return { x: 24, y: 44 + layer * 18 };
}
export function partBounds(part: Piece): Bounds {
  const p = partLocation(7 - part.idx);
  return {
    left: p.x - HUB_RADIUS,
    top: p.y - HUB_RADIUS,
    right: p.x + part.radius + TIP_RADIUS,
    bottom: p.y + HUB_RADIUS,
  };
}
export const RULE_HUB = { x: 24, y: 196 };
export const SUN_CAP = { x: 133, y: 195 };
export const WASHERS = [
  { x: 152, y: 195 },
  { x: 168, y: 195 },
];

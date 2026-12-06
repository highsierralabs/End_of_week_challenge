// Numbers and directions in plain words. Pure.
import type { Vec3 } from '../contracts';

const MINUS = '−';

// One formatter, made when the page loads: `toLocaleString('en-US')` builds a new one on every call,
// and the first of them costs about 16 ms (the ICU data), which landed in the first level's first frame.
const WHOLE = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export const int = (n: number): string => WHOLE.format(Math.round(n));

/** Muon counts run into the millions: say them the way a person would. */
export function count(n: number): string {
  if (n < 1e6) return int(n);
  const millions = n / 1e6;
  return `${millions < 99.95 ? millions.toFixed(1) : int(millions)} million`;
}

export function meters(m: number): string {
  const size = Math.abs(m);
  const text = size < 9.95 ? size.toFixed(1).replace(/\.0$/, '') : int(size);
  return `${m < 0 && text !== '0' ? MINUS : ''}${text} m`;
}

/** Meters to a tenth, for a marker the visitor is placing by hand (18.0 m, not 18 m). */
export const metersFine = (m: number): string => `${Math.abs(m) < 99.95 ? m.toFixed(1).replace('-', '−') : int(m)} m`;

export function signed(n: number, digits = 1): string {
  // past a hundred, the decimals are noise
  const text = Math.abs(n).toFixed(Math.abs(n) >= 100 ? 0 : digits);
  if (Number(text) === 0) return text;
  return `${n > 0 ? '+' : MINUS}${text}`;
}

/** The size of chance, in percent, next to a total: never rounded away to zero. */
export function chancePercent(uncertainty: number): { text: string; digits: number } {
  if (uncertainty < 0.005) return { text: '< 0.01', digits: 2 };
  const digits = uncertainty < 0.095 ? 2 : 1;
  return { text: uncertainty.toFixed(digits), digits };
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${int(n)} ${n === 1 ? one : many}`;

const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'] as const;
const LETTERS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

/** Index of the compass point of a horizontal vector (x east, z south). */
function compassIndex(x: number, z: number): number {
  const heading = (Math.atan2(x, -z) * 180) / Math.PI;
  return ((Math.round(heading / 45) % 8) + 8) % 8;
}

export const compassWord = (x: number, z: number): string => POINTS[compassIndex(x, z)]!;

/** A short label for one edge of a picture, from the direction that edge looks toward. */
export function edgeLabel(v: Vec3): string {
  if (v[1] > 0.75) return 'up';
  if (v[1] < -0.75) return 'down';
  return LETTERS[compassIndex(v[0], v[2])]!;
}

/** Where an edge of a picture looks, for a sentence: "toward south", "toward the sky overhead". */
export function edgeWords(v: Vec3): string {
  if (v[1] > 0.75) return 'toward the sky overhead';
  if (v[1] < -0.75) return 'toward the ground';
  return `toward ${compassWord(v[0], v[2])}`;
}

/** "toward northeast, 41 degrees above the horizon" for a unit direction. */
export function directionWords(d: Vec3): string {
  const elevation = (Math.asin(Math.max(-1, Math.min(1, d[1]))) * 180) / Math.PI;
  if (elevation > 86) return 'straight up';
  const toward = `toward ${compassWord(d[0], d[2])}`;
  if (elevation < -0.5) return `${toward}, below the horizon`;
  return `${toward}, ${Math.round(elevation)}° above the horizon`;
}

/** How a compass azimuth from +x toward +z reads: 90 is south. */
export function azimuthWords(azimuthDeg: number): string {
  const a = (azimuthDeg * Math.PI) / 180;
  return compassWord(Math.cos(a), Math.sin(a));
}

// Positions are read the way the field book writes them: meters east and north of the middle of
// the site, and height above ground. (East is +x, north is -z.)
export const eastOf = (x: number): string => (Math.abs(x) < 0.05 ? '0 m (middle)' : `${metersFine(Math.abs(x))} ${x > 0 ? 'east' : 'west'}`);
/** `north` is meters north of the middle, that is, -z. */
export const northOf = (north: number): string =>
  (Math.abs(north) < 0.05 ? '0 m (middle)' : `${metersFine(Math.abs(north))} ${north > 0 ? 'north' : 'south'}`);
export const height = (y: number): string => (y < -0.05 ? `${metersFine(-y)} below ground` : `${metersFine(Math.max(0, y))} above ground`);

export interface Confidence { word: string; strength: 'none' | 'weak' | 'hint' | 'strong' }

/** What a "sigma" is worth, in words. */
export function confidence(sigma: number): Confidence {
  if (sigma < 0) return { word: 'counts say no', strength: 'none' };
  if (sigma < 2) return { word: 'could easily be chance', strength: 'weak' };
  if (sigma < 4) return { word: 'a hint, not proof', strength: 'hint' };
  if (sigma < 7) return { word: 'strong evidence', strength: 'strong' };
  return { word: 'very strong evidence', strength: 'strong' };
}

export function dayCount(days: number): string {
  return plural(days, 'day');
}

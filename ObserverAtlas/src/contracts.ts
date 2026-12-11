export const PLANETS = [
  'Mercury',
  'Venus',
  'Earth',
  'Mars',
  'Jupiter',
  'Saturn',
  'Uranus',
  'Neptune',
] as const;
export type Planet = (typeof PLANETS)[number];
export const DAY = 86400000;
export const MIN_TIME = Date.UTC(1800, 0, 1),
  MAX_TIME = Date.UTC(2050, 11, 31);
export const OPENING_TIME = Date.UTC(2022, 11, 8);
export type View = 'all' | 'inner';
export interface AtlasState {
  time: number;
  planet: Planet;
  view: View;
  playing: boolean;
  rate: number;
}
export interface Location {
  body: Planet;
  lon: number;
  lat: number;
  radius: number;
} // geometric heliocentric ecliptic J2000 degrees, AU
export interface Sight {
  ra: number;
  dec: number;
  lon: number;
  lat: number;
  distance: number;
  illuminated: number;
} // geocentric apparent direction, EQJ/J2000 ecliptic in degrees; AU; fraction.
export interface Star {
  name: string;
  ra: number;
  dec: number;
  mag: number;
  group?: string;
} // J2000 degrees
export interface Astronomy {
  orbit(body: Planet, time: number): Location;
  sight(body: Planet, time: number): Sight | null;
  stars: readonly Star[];
}
export interface AtlasActions {
  setTime(time: number): void;
  setPlanet(planet: Planet): void;
  pause(): void;
}
export interface Leaf {
  update(state: Readonly<AtlasState>): void;
  destroy(): void;
}
export type MountLeaf = (host: HTMLElement, astro: Astronomy, actions: AtlasActions) => Leaf;
export const portrait = (p: Planet | 'Sun') => `./art/${p.toLowerCase()}.webp`;

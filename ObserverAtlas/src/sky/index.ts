import {
  Body,
  EquatorFromVector,
  GeoVector,
  HelioVector,
  Illumination,
  RotateVector,
  Rotation_EQJ_ECL,
  SphereFromVector,
} from 'astronomy-engine';
import type { Astronomy, Location, Planet, Sight } from '../contracts.ts';
import { stars } from './stars.ts';

const toEclipticJ2000 = Rotation_EQJ_ECL();

/** Direction and distance at the supplied instant, before the dial compresses radii. */
export function orbit(body: Planet, time: number): Location {
  const vector = HelioVector(Body[body], new Date(time));
  const position = SphereFromVector(RotateVector(toEclipticJ2000, vector));
  return { body, lon: position.lon, lat: position.lat, radius: position.dist };
}

/** The apparent direction seen from Earth's centre, expressed on fixed J2000 axes. */
export function sight(body: Planet, time: number): Sight | null {
  if (body === 'Earth') return null;
  const instant = new Date(time);
  const target = Body[body];
  const vector = GeoVector(target, instant, true);
  const equatorial = EquatorFromVector(vector);
  const ecliptic = SphereFromVector(RotateVector(toEclipticJ2000, vector));
  return {
    ra: equatorial.ra * 15,
    dec: equatorial.dec,
    lon: ecliptic.lon,
    lat: ecliptic.lat,
    distance: ecliptic.dist,
    illuminated: Illumination(target, instant).phase_fraction,
  };
}

export const astro: Astronomy = { orbit, sight, stars };

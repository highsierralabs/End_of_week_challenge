// Where on the sky a scene's camera looks (plan T10, QA rev 2026-12-05): rich star fields to aim
// at, so that a black hole with no disk is seen against many stars and its lensing of them shows,
// and the direction of Sagittarius A* as we see it.
//
// The one thing to know before changing anything: the scene's axes are tied to the sky. The star
// map is turned into the scene by plan T05's `SKY_TO_SIM` (the J2000 ecliptic, obliquity 84,381.406
// arcseconds), so a direction here is a place on the real sky. The vectors below were worked out
// once from right ascension and declination with that rotation and are written as numbers because
// this pure layer may not import the renderer; tests/scenarios/sky.test.ts works each one out again
// with T05's own functions and fails if they disagree.
import { normalize, type Vec3 } from '../contracts/math';

export interface SkyField {
  readonly name: string;
  /** Right ascension and declination, J2000, degrees: the middle of the field. */
  readonly ra: number;
  readonly dec: number;
  /** The unit vector of that direction in the scene's axes (`SKY_TO_SIM` applied), from five-digit components made unit again. */
  readonly sim: Vec3;
}

/**
 * Fields of many bright stars, richest first: the bright clouds of the Milky Way and the
 * constellations along it. Middles chosen by eye from a star chart, to a degree or two; any place
 * within ten degrees serves as well.
 */
export const SKY_FIELDS: readonly SkyField[] = [
  { name: 'Sagittarius, towards the centre of the galaxy', ra: 266.4168, dec: -29.0078, sim: normalize([-0.05466, -0.99371, -0.09772]) },
  { name: 'Carina', ra: 161.3, dec: -59.7, sim: normalize([-0.47789, -0.19503, -0.85649]) },
  { name: 'Cygnus', ra: 307.5, dec: 40.0, sim: normalize([0.46634, -0.30191, 0.83149]) },
  { name: 'Scutum', ra: 280.0, dec: -7.0, sim: normalize([0.17235, -0.94529, 0.277]) },
  { name: 'Centaurus and the Southern Cross', ra: 203.0, dec: -61.0, sim: normalize([-0.44627, -0.5217, -0.7271]) },
  { name: 'Perseus and Cassiopeia', ra: 35.0, dec: 57.0, sim: normalize([0.44614, 0.62022, 0.6452]) },
  { name: 'Orion', ra: 83.82, dec: -5.39, sim: normalize([0.10718, 0.87075, -0.4799]) },
  { name: 'Auriga, away from the centre of the galaxy', ra: 86.4, dec: 28.9, sim: normalize([0.05497, 0.99388, 0.09585]) },
];

/**
 * Sagittarius A* on the sky: right ascension 17h 45m 40.0409s, declination -29 deg 00' 28.118"
 * (J2000; Reid and Brunthaler 2004, ApJ 616, 872, section 3; quoted from memory and not re-read
 * for this build: a degree off would not change the picture).
 */
export const SGR_A_SKY: SkyField = { name: 'Sagittarius A*', ra: 266.41683708, dec: -29.0078106, sim: normalize([-0.05466, -0.99371, -0.09772]) };

/** A field counts as in reach of a view when the line of sight can come this close to it, radians: about 15 degrees. */
export const FIELD_REACH = 0.26;

/**
 * The camera direction that looks through a star field while keeping a given polar angle (the
 * angle from the scene's +z, which the known-hole scenes take from a published inclination). With
 * the polar angle fixed only the azimuth is free, so the line of sight can reach any direction
 * whose own polar angle is `pi - polar`; the richest field within `FIELD_REACH` of that circle is
 * chosen, else the nearest. Returns the azimuth for `viewFrom` and the field looked at.
 */
export function aimThroughField(polar: number): { readonly azimuth: number; readonly field: SkyField } {
  const sight = Math.PI - polar;
  const miss = (f: SkyField): number => Math.abs(Math.acos(Math.max(-1, Math.min(1, f.sim[2]))) - sight);
  const field = SKY_FIELDS.find((f) => miss(f) <= FIELD_REACH) ?? SKY_FIELDS.reduce((best, f) => (miss(f) < miss(best) ? f : best));
  // The camera stands on the far side of the target from the field: its direction from the
  // target, projected on the x-y plane, points away from the field's.
  return { azimuth: Math.atan2(-field.sim[1], -field.sim[0]), field };
}

/** The polar angle and azimuth (as `viewFrom` takes them) of a camera that looks along `dir` at its target. */
export function lookingAlong(dir: Vec3): { readonly polar: number; readonly azimuth: number } {
  return { polar: Math.acos(Math.max(-1, Math.min(1, -dir[2]))), azimuth: Math.atan2(-dir[1], -dir[0]) };
}

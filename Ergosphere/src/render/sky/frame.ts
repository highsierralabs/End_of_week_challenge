// The fixed rotation from the sky's frame to the simulation's (plan T05, architecture.md
// section 5.2).
//
// The one thing to know before changing anything: the star cube is drawn in the equatorial frame
// the catalogue uses (ICRS, which agrees with the J2000 equator and equinox to a few hundredths
// of an arcsecond), and the first version takes the simulation's axes to be the J2000 ecliptic,
// so that the solar system's plane is the xy-plane. The two differ by one rotation about the
// shared x axis (the direction of the March equinox) through the obliquity. A scenario that
// wants another orientation composes its own rotation with this one; it does not edit it.
import { type Mat3 } from '../../contracts/math';

/**
 * Obliquity of the ecliptic at J2000.0 in arcseconds: 84381.406, the value of the IAU 2006
 * precession (Capitaine, Wallace and Chapront 2003, A&A 412, 567; adopted through Hilton et al.
 * 2006, Celest. Mech. Dyn. Astron. 94, 351). Read on 2026-12-04 from the IAU Division A
 * "Numerical Standards for Fundamental Astronomy" list of current best estimates.
 */
export const OBLIQUITY_J2000_ARCSEC = 84381.406;
/** The same in radians: about 23.44 degrees. */
export const OBLIQUITY_J2000 = (OBLIQUITY_J2000_ARCSEC / 3600) * (Math.PI / 180);

const C = Math.cos(OBLIQUITY_J2000);
const S = Math.sin(OBLIQUITY_J2000);

/**
 * Equatorial J2000 components to ecliptic J2000 components, row-major: `mat3MulVec` of this and
 * an equatorial direction gives the ecliptic one. The north celestial pole lands 23.44 degrees
 * from the simulation's z axis, tilted towards +y.
 */
export const EQUATORIAL_TO_ECLIPTIC: Mat3 = [1, 0, 0, 0, C, S, 0, -S, C];

/**
 * Rotation from the sky cube's frame to the simulation's: what `SkyResource.toSim` holds. The
 * lens pass has a ray's direction in the simulation's frame and needs it in the cube's, which is
 * the transpose of this.
 */
export const SKY_TO_SIM: Mat3 = EQUATORIAL_TO_ECLIPTIC;

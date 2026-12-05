// The Roche limit of a planet or moon (plan T21 Rev 3, backlog B11): how close a planet may come
// to a hole, a star or a bigger planet before the tide tears it apart, for a solid body and for a
// fluid one, and which of the two a planet of a given mass and radius is taken to be.
//
// The one thing to know before changing anything: every limit here is written in terms of the
// small body's own radius and the mass ratio, d = k R_m (M / m)^(1/3), which is the same number
// as the textbook form k R_M (rho_M / rho_m)^(1/3) (put rho = 3 mass / 4 pi radius^3 into it),
// but needs no radius or density for the heavy body: a black hole has neither. With k = 1 it is
// T21's `tidalRadius`, which this file reuses. Sim units throughout (G = c = 1, solar masses).
import { GM_EARTH_M3_S2, GM_SUN_M3_S2, SIM_LENGTH_M, SIM_MASS_KG } from '../../contracts/units';
import { tidalRadius } from './tidal';

/**
 * Coefficient of the fluid Roche limit: a homogeneous, incompressible fluid body turning with
 * its orbit cannot keep an equilibrium shape inside 2.455 R_m (M / m)^(1/3). Chandrasekhar
 * (1963, Astrophysical Journal 138, 1182, "The equilibrium and the stability of the Roche
 * ellipsoids"; also his 1969 book "Ellipsoidal figures of equilibrium", chapter 8). Neither was
 * opened for this build: the value is as restated by Sumida, Ishizawa, Hosono and Sasaki (2020,
 * ApJ, arXiv:2005.06744, section 3.1, eq. 10), who cite Chandrasekhar (1963) for it. Roche's own
 * approximation (1849) was 2.44.
 */
export const ROCHE_FLUID = 2.455;

/**
 * Coefficient of the rigid Roche limit: a rigid sphere held together only by its own gravity
 * loses loose material from the point facing the heavy body where the tide there, 2 M R_m / d^3,
 * equals the sphere's surface gravity, m / R_m^2. Solved for d: R_m (2 M / m)^(1/3), so the
 * coefficient is 2^(1/3) = 1.2599 (this build's algebra; the textbook rigid form
 * d = R_M (2 rho_M / rho_m)^(1/3), as in Shu 1982, "The physical universe", p. 431, not opened).
 * It leaves out the body's spin: with a spin locked to its orbit the centrifugal term raises it.
 */
export const ROCHE_RIGID = Math.cbrt(2);

/** How a planet is torn: 'fluid' for a gas giant, 'rigid' for a rocky or icy body. */
export type Rigidity = 'fluid' | 'rigid';

/** The Roche limit of a body of `mass` and `radius` near a body of `primaryMass`, sim units. Zero when any input is not positive. */
export function rocheLimit(primaryMass: number, mass: number, radius: number, rigidity: Rigidity): number {
  return (rigidity === 'fluid' ? ROCHE_FLUID : ROCHE_RIGID) * tidalRadius(primaryMass, mass, radius);
}

/** One Earth mass in sim units (solar masses): the ratio of the two GM values of the unit table. */
const EARTH_MASS_SIM = GM_EARTH_M3_S2 / GM_SUN_M3_S2;

/**
 * A planet is taken to be a gas or ice giant, and torn as a fluid, when it is at least this many
 * Earth masses... A classification choice, not a physical threshold: the lightest giant of the
 * solar system, Uranus, has 14.5 Earth masses, the heaviest rocky one, the Earth, 1.
 */
export const GIANT_MIN_EARTH_MASSES = 10;
/**
 * ...and its mean density is at most this, g/cm^3. Also a choice: Neptune, the densest giant, has
 * 1.64, the Earth 5.51 and Mars 3.93 (NASA planetary fact sheets). Ganymede and Callisto, about 1.9,
 * are icy moons far below the mass cut, and are torn as solids.
 */
export const GIANT_MAX_DENSITY = 2.5;

/** Mean density of a body of `mass` and `radius` (sim units), in g/cm^3. Zero for a body without size. */
export function meanDensityGcm3(mass: number, radius: number): number {
  if (!(mass > 0) || !(radius > 0)) return 0;
  const kg = mass * SIM_MASS_KG;
  const m = radius * SIM_LENGTH_M;
  // kg/m^3 to g/cm^3 is a factor of a thousand.
  return kg / ((4 / 3) * Math.PI * m * m * m) / 1000;
}

/** 'fluid' for a gas or ice giant (heavy and light for its size), else 'rigid'. Sim units. */
export function planetRigidity(mass: number, radius: number): Rigidity {
  const density = meanDensityGcm3(mass, radius);
  return mass >= GIANT_MIN_EARTH_MASSES * EARTH_MASS_SIM && density > 0 && density <= GIANT_MAX_DENSITY ? 'fluid' : 'rigid';
}

/** The Roche limit of a planet near `primaryMass`, with the rigidity its mass and radius give. */
export function planetRocheLimit(primaryMass: number, mass: number, radius: number): number {
  return rocheLimit(primaryMass, mass, radius, planetRigidity(mass, radius));
}

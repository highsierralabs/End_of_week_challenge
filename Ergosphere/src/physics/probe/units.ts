// The ship's read-outs in the units a person feels: accelerations in g, tides as the pull
// between the two ends of a body of a given length, and the two marks the display draws on its
// tide gauge (plan T19).
//
// The one thing to know before changing anything: the two marks are not measurements of where
// people or ships fail. The steel mark is elementary mechanics from two handbook numbers; the
// person mark is a round figure. Both say so in the notes, and a mark that pretended to more
// would be a defect. Functions that take or return SI say so in their names.
import { C_M_S, SIM_LENGTH_M, SIM_TIME_S } from '../../contracts/units';

/** Standard gravity in m/s^2: exact by definition (3rd General Conference on Weights and Measures, 1901). */
export const G0_M_S2 = 9.80665;

/** The length of the body the tide gauge speaks of, metres: a person, and the bar of steel beside them. */
export const BODY_LENGTH_M = 2;

/** A proper acceleration in sim units (1 / length, with c = 1) in units of standard gravity. */
export function accelInG(accelSim: number): number {
  return (accelSim * C_M_S * C_M_S) / SIM_LENGTH_M / G0_M_S2;
}

/** A number of g as a proper acceleration in sim units. */
export function accelFromG(g: number): number {
  return (g * G0_M_S2 * SIM_LENGTH_M) / (C_M_S * C_M_S);
}

/**
 * The difference in acceleration, in g, between the two ends of a body `lengthMetres` long lying
 * along the tide, for a tidal stretch in sim units (1 / time^2): stretch times length.
 */
export function tideInG(stretchSim: number, lengthMetres: number): number {
  return ((stretchSim / (SIM_TIME_S * SIM_TIME_S)) * lengthMetres) / G0_M_S2;
}

/**
 * The person mark: 10 g between head and feet. An assumed round figure, of the order of the
 * accelerations a trained person withstands for seconds in a centrifuge; nobody has measured
 * what a steady stretch does, and no source is claimed for it.
 */
export const PERSON_LIMIT_G = 10;

/** Structural steel: least tensile strength of ASTM A36 plate, pascals, and the density of carbon steel, kg/m^3 (handbook values; not re-checked against the standard). */
export const STEEL_TENSILE_PA = 4.0e8;
export const STEEL_DENSITY_KG_M3 = 7850;

/**
 * The steel mark, in g between the two ends of a bar `lengthMetres` long: where the tension at
 * the middle of a uniform free bar lying along the tide reaches the steel's strength. With the
 * tide k (1/s^2) each element at distance x from the middle is pulled outwards with k x per
 * unit mass, so the stress at the middle is the integral of rho k x from 0 to L/2, rho k L^2 / 8;
 * it reaches sigma at k = 8 sigma / (rho L^2), and the end-to-end difference is k L. About
 * 20,800 g for 2 metres.
 */
export function steelLimitG(lengthMetres: number): number {
  return (8 * STEEL_TENSILE_PA) / (STEEL_DENSITY_KG_M3 * lengthMetres) / G0_M_S2;
}

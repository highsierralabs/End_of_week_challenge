// The units of the whole build (architecture.md section 6). FROZEN: a change here is a contract
// change request recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: every number the simulation stores is in
// "sim units", where G = c = 1 and the unit of mass is the Sun's. So a mass in sim units is also
// that body's gravitational radius G M / c^2 in sim lengths, and its light-crossing time in sim
// times. SI appears only where a person reads or types a value, through the tables below.

/** Speed of light in m/s (exact, SI definition). */
export const C_M_S = 299_792_458;

/**
 * The Sun's mass parameter G M in m^3/s^2: the IAU 2015 Resolution B3 nominal value. It is known
 * to ten digits; G and the Sun's mass in kilograms separately are known to five. That is why the
 * mass unit is the Sun and not the kilogram.
 */
export const GM_SUN_M3_S2 = 1.327_124_4e20;

/** Newton's constant in m^3 kg^-1 s^-2 (CODATA 2018). Used only to show masses in kilograms. */
export const G_SI = 6.674_30e-11;

/** One sim length in metres: G M_sun / c^2, about 1476.6 m. */
export const SIM_LENGTH_M = GM_SUN_M3_S2 / (C_M_S * C_M_S);
/** One sim time in seconds: G M_sun / c^3, about 4.925 microseconds. */
export const SIM_TIME_S = GM_SUN_M3_S2 / (C_M_S * C_M_S * C_M_S);
/** One sim mass in kilograms: the Sun, about 1.988e30 kg. */
export const SIM_MASS_KG = GM_SUN_M3_S2 / G_SI;

/** Astronomical unit in metres (exact, IAU 2012 Resolution B2). */
export const AU_M = 149_597_870_700;
/** Julian year in seconds (exact by definition). */
export const YEAR_S = 31_557_600;
/** Day in seconds. */
export const DAY_S = 86_400;
/** Parsec in metres: 648000 / pi astronomical units (IAU 2015 Resolution B2). */
export const PARSEC_M = (AU_M * 648_000) / Math.PI;
/** Light year in metres: c times one Julian year. */
export const LIGHT_YEAR_M = C_M_S * YEAR_S;

/** IAU 2015 Resolution B3 nominal values. */
export const R_SUN_M = 6.957e8;
export const L_SUN_W = 3.828e26;
export const T_EFF_SUN_K = 5772;
export const GM_EARTH_M3_S2 = 3.986_004e14;
export const GM_JUPITER_M3_S2 = 1.266_865_3e17;
export const R_EARTH_M = 6.3781e6;
export const R_JUPITER_M = 7.1492e7;

/** CODATA 2018. The Boltzmann and Planck constants are exact by the 2019 SI. */
export const K_BOLTZMANN_J_K = 1.380_649e-23;
export const H_PLANCK_J_S = 6.626_070_15e-34;
export const SIGMA_SB_W_M2_K4 = 5.670_374_419e-8;
export const M_PROTON_KG = 1.672_621_923_69e-27;
export const SIGMA_THOMSON_M2 = 6.652_458_732_1e-29;

export type Dimension = 'length' | 'time' | 'mass' | 'speed';

export interface UnitDef {
  /** Stable id, stored in settings and share links. */
  readonly id: string;
  /** What a visitor reads after the number. */
  readonly label: string;
  readonly dimension: Dimension;
  /** How many sim units make one of this unit. */
  readonly sim: number;
}

const length = (id: string, label: string, metres: number): UnitDef => ({ id, label, dimension: 'length', sim: metres / SIM_LENGTH_M });
const time = (id: string, label: string, seconds: number): UnitDef => ({ id, label, dimension: 'time', sim: seconds / SIM_TIME_S });
const mass = (id: string, label: string, solar: number): UnitDef => ({ id, label, dimension: 'mass', sim: solar });
const speed = (id: string, label: string, metresPerSecond: number): UnitDef => ({ id, label, dimension: 'speed', sim: metresPerSecond / C_M_S });

/**
 * Every unit a visitor may choose. A length may also be shown in gravitational radii of a chosen
 * black hole; that is not in this table because it depends on the hole: divide the sim length by
 * the hole's sim mass.
 */
export const UNITS: readonly UnitDef[] = [
  length('m', 'm', 1),
  length('km', 'km', 1e3),
  length('rsun', 'solar radii', R_SUN_M),
  length('au', 'au', AU_M),
  length('ly', 'light years', LIGHT_YEAR_M),
  length('pc', 'pc', PARSEC_M),
  time('ms', 'ms', 1e-3),
  time('s', 's', 1),
  time('min', 'min', 60),
  time('h', 'h', 3600),
  time('d', 'days', DAY_S),
  time('yr', 'years', YEAR_S),
  mass('msun', 'solar masses', 1),
  mass('mjup', 'Jupiter masses', GM_JUPITER_M3_S2 / GM_SUN_M3_S2),
  mass('mearth', 'Earth masses', GM_EARTH_M3_S2 / GM_SUN_M3_S2),
  mass('kg', 'kg', 1 / SIM_MASS_KG),
  speed('c', 'c', C_M_S),
  speed('km/s', 'km/s', 1e3),
  speed('m/s', 'm/s', 1),
];

const BY_ID = new Map(UNITS.map((u) => [u.id, u]));

/** The unit with this id. Throws on an unknown id: a unit id is never free text. */
export function unit(id: string): UnitDef {
  const u = BY_ID.get(id);
  if (!u) throw new Error(`unknown unit "${id}"`);
  return u;
}

/** A value a person typed, in the unit they chose, as sim units. */
export function toSim(value: number, unitId: string): number {
  return value * unit(unitId).sim;
}

/** A sim-unit value in the unit a person chose. */
export function fromSim(value: number, unitId: string): number {
  return value / unit(unitId).sim;
}

// The solar system: Keplerian elements and rates for the eight planets and Pluto from JPL's
// "Approximate Positions of the Planets" (Standish and Williams), table 1, with mass
// parameters and mean radii, and `planetState`, which turns the elements into a position and a
// velocity at a date.
//
// The one thing to know before changing anything: these are JPL's low-accuracy formulae, good
// to arcminutes between 1800 and 2050 (their table of errors: 15 arcseconds for Mercury, 600
// for Saturn). The element numbers below must stay digit for digit those of
// data-src/solarsystem/, which a test compares; the row called Earth is really the centre of
// mass of the Earth and the Moon. `planetState` uses a local Kepler solver until plan T07's
// element conversion exists; then it should call that one and this copy should go.

import { AU_M, C_M_S, DAY_S, GM_EARTH_M3_S2, GM_JUPITER_M3_S2, SIM_LENGTH_M } from '../contracts/units';
import { type ElementWithRate, type Measured, type Planet, type PlanetElements, type PlanetId, type PlanetType, type StateVector } from './types';

/** Julian date of the epoch J2000.0 (2000 January 1, 12:00 TT). */
export const J2000_JD = 2451545.0;
/** Days in a Julian century, the time unit of the element rates. */
export const DAYS_PER_CENTURY = 36525;

const el = (at: number, perCentury: number): ElementWithRate => ({ at, perCentury });

/** One row of the table: a, e, I, L, longitude of perihelion, longitude of the node; then their rates. */
function row(v: readonly [number, number, number, number, number, number], r: readonly [number, number, number, number, number, number]): PlanetElements {
  return { a: el(v[0], r[0]), e: el(v[1], r[1]), inclination: el(v[2], r[2]), meanLongitude: el(v[3], r[3]), longPeri: el(v[4], r[4]), longNode: el(v[5], r[5]) };
}

/** G M in km^3/s^2 from the planetary ephemeris DE440, as listed on JPL's astrodynamic parameters page. */
const gmDe440 = (value: number, note?: string): Measured => ({ value, unit: 'km3/s2', source: 'jpl-astro-par', status: 'measured', ...(note ? { note } : {}) });
/** A nominal G M of IAU 2015 Resolution B3: exact by definition, taken from the units contract. */
const gmNominal = (metres3PerSecond2: number, note: string): Measured => ({ value: metres3PerSecond2 / 1e9, unit: 'km3/s2', source: 'iau2015-b3', status: 'measured', note });
/** Mean radius in km (the radius of a sphere of the same volume), as listed on JPL's physical parameters page from Archinal et al. 2018. */
const radius = (value: number, plusMinus: number): Measured => ({ value, plus: plusMinus, minus: plusMinus, unit: 'km', source: 'jpl-phys-par', status: 'measured' });
/** Sidereal orbital period in Julian years, as listed on JPL's physical parameters page. */
const period = (value: number): Measured => ({ value, unit: 'yr', source: 'jpl-phys-par', status: 'measured' });

const WITH_MOONS = 'The whole system, moons included.';

// Elements: JPL, "Approximate Positions of the Planets", table 1 (valid 1800 AD to 2050 AD),
// read 2026-12-04; Pluto from the 2018 file of the same table, kept by the Internet Archive.
// Units: au and au per century, degrees and degrees per century. Colours: chosen by hand.
export const PLANETS: readonly Planet[] = [
  {
    id: 'mercury',
    name: 'Mercury',
    elements: row([0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593], [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]),
    elementsSource: 'jpl-approx-pos',
    gm: gmDe440(22031.868551),
    meanRadius: radius(2439.4, 0.1),
    siderealPeriod: period(0.2408467),
    color: '#9c9388',
  },
  {
    id: 'venus',
    name: 'Venus',
    elements: row([0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255], [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418]),
    elementsSource: 'jpl-approx-pos',
    gm: gmDe440(324858.592),
    meanRadius: radius(6051.8, 1.0),
    siderealPeriod: period(0.61519726),
    color: '#e3c58f',
  },
  {
    id: 'earth',
    name: 'Earth',
    elements: row([1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0], [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0]),
    elementsSource: 'jpl-approx-pos',
    elementsNote: 'The table\'s row is the centre of mass of the Earth and the Moon, not the Earth\'s own centre.',
    gm: gmNominal(GM_EARTH_M3_S2, 'Nominal terrestrial mass parameter, exact by definition; without the Moon. DE440 gives 398600.435507.'),
    meanRadius: radius(6371.0084, 0.0001),
    siderealPeriod: period(1.0000174),
    color: '#4f7fc4',
  },
  {
    id: 'mars',
    name: 'Mars',
    elements: row([1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]),
    elementsSource: 'jpl-approx-pos',
    gm: gmDe440(42828.375816, WITH_MOONS),
    meanRadius: radius(3389.50, 0.2),
    siderealPeriod: period(1.8808476),
    color: '#c1603c',
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    elements: row([5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]),
    elementsSource: 'jpl-approx-pos',
    gm: gmNominal(GM_JUPITER_M3_S2, 'Nominal jovian mass parameter, exact by definition; the planet alone. DE440 gives 126712764.1 for the system with its moons.'),
    meanRadius: radius(69911, 6),
    siderealPeriod: period(11.862615),
    color: '#d6b48a',
  },
  {
    id: 'saturn',
    name: 'Saturn',
    elements: row([9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]),
    elementsSource: 'jpl-approx-pos',
    gm: gmDe440(37940584.8418, WITH_MOONS),
    meanRadius: radius(58232, 6),
    siderealPeriod: period(29.447498),
    color: '#e0cf9c',
  },
  {
    id: 'uranus',
    name: 'Uranus',
    elements: row([19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503], [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]),
    elementsSource: 'jpl-approx-pos',
    gm: gmDe440(5794556.4, WITH_MOONS),
    meanRadius: radius(25362, 7),
    siderealPeriod: period(84.016846),
    color: '#9fd8dc',
  },
  {
    id: 'neptune',
    name: 'Neptune',
    elements: row([30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]),
    elementsSource: 'jpl-approx-pos',
    gm: gmDe440(6836527.10058, WITH_MOONS),
    meanRadius: radius(24622, 19),
    siderealPeriod: period(164.79132),
    color: '#4a6fd8',
  },
  {
    id: 'pluto',
    name: 'Pluto',
    elements: row([39.48211675, 0.24882730, 17.14001206, 238.92903833, 224.06891629, 110.30393684], [-0.00031596, 0.00005170, 0.00004818, 145.20780515, -0.04062942, -0.01183482]),
    elementsSource: 'jpl-approx-pos-2018',
    elementsNote: 'JPL has removed Pluto from the page; this row is from the 2018 file of the same table, read from the Internet Archive.',
    gm: gmDe440(975.5, WITH_MOONS),
    meanRadius: radius(1188.3, 1.6),
    siderealPeriod: period(247.92065),
    color: '#c9b29b',
  },
];

const BY_ID = new Map<PlanetId, Planet>(PLANETS.map((p) => [p.id, p]));

/** The planet with this id. */
export function planet(id: PlanetId): Planet {
  const p = BY_ID.get(id);
  if (!p) throw new Error(`unknown planet "${id}"`);
  return p;
}

const kind = (id: string, name: string, modelledOn: PlanetId): PlanetType => {
  const p = planet(modelledOn);
  return { id, name, modelledOn, gm: p.gm, meanRadius: p.meanRadius, color: p.color };
};

/** The kinds of planet a visitor can throw: copies of three rows of the table above. */
export const PLANET_TYPES: readonly PlanetType[] = [
  kind('earth-like', 'Earth-like planet', 'earth'),
  kind('neptune-like', 'Neptune-like planet', 'neptune'),
  kind('jupiter-like', 'Jupiter-like planet', 'jupiter'),
];

const DEG = Math.PI / 180;

/**
 * Solves Kepler's equation M = E - e sin E for the eccentric anomaly E (radians) by Newton's
 * method from the starting guess E = M + e sin M that JPL's page recommends. For e < 1 the
 * derivative 1 - e cos E is at least 1 - e, so the division is safe.
 */
export function solveKepler(meanAnomaly: number, e: number): number {
  const ecc = Math.min(Math.max(e, 0), 0.999999);
  let E = meanAnomaly + ecc * Math.sin(meanAnomaly);
  for (let i = 0; i < 60; i++) {
    const dE = (meanAnomaly - (E - ecc * Math.sin(E))) / (1 - ecc * Math.cos(E));
    E += dE;
    if (Math.abs(dE) < 1e-14) break;
  }
  return E;
}

/**
 * Position of a planet relative to the Sun in au, in the mean ecliptic and equinox of J2000,
 * `T` Julian centuries after J2000: the steps of JPL's "Approximate Positions of the Planets".
 */
function positionAu(elements: PlanetElements, T: number): [number, number, number] {
  const at = (x: ElementWithRate): number => x.at + x.perCentury * T;
  const a = at(elements.a);
  const e = at(elements.e);
  const inc = at(elements.inclination) * DEG;
  const node = at(elements.longNode) * DEG;
  const peri = at(elements.longPeri) * DEG;
  const argPeri = peri - node;
  // Mean anomaly, wrapped to (-pi, pi] as the page asks, so the solver starts near the answer.
  let M = (at(elements.meanLongitude) * DEG - peri) % (2 * Math.PI);
  if (M > Math.PI) M -= 2 * Math.PI;
  if (M <= -Math.PI) M += 2 * Math.PI;
  const E = solveKepler(M, e);

  // In the orbit's plane, x toward perihelion.
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(Math.max(1 - e * e, 0)) * Math.sin(E);

  // The page's rotation R_z(-node) R_x(-I) R_z(-argPeri), written out.
  const cw = Math.cos(argPeri), sw = Math.sin(argPeri);
  const cO = Math.cos(node), sO = Math.sin(node);
  const cI = Math.cos(inc), sI = Math.sin(inc);
  return [
    (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
    (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
    sw * sI * xp + cw * sI * yp,
  ];
}

/** Half-width in days of the difference that gives the velocity: small against any orbit, large against rounding. */
const VELOCITY_STEP_DAYS = 0.01;

/**
 * Position and velocity of a planet relative to the Sun at a Julian date (TDB), in the mean
 * ecliptic and equinox of J2000, in sim units.
 *
 * The position follows JPL's "Approximate Positions of the Planets": elements advanced
 * linearly from J2000, Kepler's equation, then the rotation by the argument of perihelion, the
 * inclination and the node. The velocity is the rate of change of that same position, by a
 * central difference over a hundredth of a day either side, so the two always belong
 * together. (The velocity of a fixed Kepler ellipse would differ: the table's perihelia drift,
 * by up to 0.15 percent of the orbital rate for Neptune.) Outside 1800 to 2050 the formulae
 * extrapolate and get worse.
 *
 * Measured against the ephemeris DE441 on 2026-12-04 (tests/data/solarsystem.test.ts): Mercury
 * to Mars within 15 arcseconds and 10,000 km, Jupiter and Saturn within 520 arcseconds and 1.8
 * million km. For Uranus, Neptune and Pluto the result is within 15 arcseconds of the position
 * about the solar system's barycentre, and up to 71 arcseconds from the position about the
 * Sun: fitted over centuries, the elements average out the Sun's own motion.
 */
export function planetState(id: PlanetId, julianDate: number): StateVector {
  const { elements } = planet(id);
  const T = (julianDate - J2000_JD) / DAYS_PER_CENTURY;
  const dT = VELOCITY_STEP_DAYS / DAYS_PER_CENTURY;
  const p = positionAu(elements, T);
  const before = positionAu(elements, T - dT);
  const after = positionAu(elements, T + dT);

  const L = AU_M / SIM_LENGTH_M; // au to sim lengths
  const V = AU_M / (2 * VELOCITY_STEP_DAYS * DAY_S * C_M_S); // au per two steps to fractions of c
  return {
    pos: [p[0] * L, p[1] * L, p[2] * L],
    vel: [(after[0] - before[0]) * V, (after[1] - before[1]) * V, (after[2] - before[2]) * V],
  };
}

// The shapes of the real-object data (architecture.md section 5.9, plan T09): a measured value
// with its uncertainty and source, a known black hole, a star on an orbit around Sagittarius A*,
// a planet of the solar system, and the kinds of star and planet a visitor can throw.
//
// The one thing to know before changing anything: values here are in the units their papers
// print (solar masses, parsecs, degrees, days), not in sim units, because the point of this
// folder is that a reader can hold a number against its source. `inSimUnits` converts at the
// moment a scene is built. A value never stands without a `source` key that exists in
// data-src/SOURCES.md, and a quantity nobody has measured is `null` with a note, never a guess.

import { AU_M, DAY_S, GM_SUN_M3_S2, PARSEC_M, R_SUN_M, SIM_LENGTH_M, SIM_TIME_S, YEAR_S } from '../contracts/units';

/**
 * The closed list of units a `Measured` may carry. '1' is a pure number (a spin, an
 * eccentricity, a ratio). 'epoch-yr' is a date as a decimal year, not a duration. An energy is
 * given as the mass it equals, in 'msun'.
 */
export const DATA_UNITS = ['1', 'msun', 'rsun', 'K', 'pc', 'kpc', 'Mpc', 'Gpc', 'au', 'km', 'arcsec', 'deg', 'd', 'yr', 'epoch-yr', 'km3/s2', 'erg/s'] as const;
export type DataUnit = (typeof DATA_UNITS)[number];

/**
 * How far to trust a value.
 * - measured: read off the sky with a stated uncertainty.
 * - model-dependent: follows from a measurement only through a model the source names
 *   (a disk model, a waveform family, a cosmology); the note says which.
 * - lower-limit: the true value is at least this.
 * - assumed: chosen by the source or by this build, not measured; the note says by whom.
 * - unverified: could not be checked against its source when it was entered. Shown to the
 *   visitor as such; none may remain at release.
 */
export const MEASURED_STATUSES = ['measured', 'model-dependent', 'lower-limit', 'assumed', 'unverified'] as const;
export type MeasuredStatus = (typeof MEASURED_STATUSES)[number];

export interface Measured {
  readonly value: number;
  /** Upper uncertainty, as a positive number in the same unit. Absent when the source gives none. */
  readonly plus?: number;
  /** Lower uncertainty, as a positive number in the same unit. */
  readonly minus?: number;
  readonly unit: DataUnit;
  /** Key of an entry in `SOURCES` (data-src/SOURCES.md). */
  readonly source: string;
  /** What a careful reader must know: the credible level, the model, what was assumed. */
  readonly note?: string;
  readonly status: MeasuredStatus;
}

/** A star, or another body, bound to a black hole. */
export interface Companion {
  readonly name: string;
  /** What it is: a star (the default when absent) or a second black hole, as for OJ 287. */
  readonly kind?: 'star' | 'blackhole';
  /** The kind of star in a few words, as the source describes it. */
  readonly description: string;
  /** Absent when the source read for this build gives none. */
  readonly mass?: Measured;
  readonly radius?: Measured;
  readonly teff?: Measured;
  /** Semi-major axis of the relative orbit. */
  readonly semiMajorAxis?: Measured;
  readonly period?: Measured;
  /**
   * True when `period` is the period as seen from the Earth, stretched by the expansion of the
   * universe; the period at the source is `period / (1 + redshift)` with the hole's redshift.
   */
  readonly periodIsObserved?: boolean;
  readonly eccentricity?: Measured;
}

/**
 * A star seen torn apart by the hole: what a fit to the event's light curve gives for the star
 * and its orbit. The fit's own mass-radius relation is not printed in the papers read, so the
 * radius and temperature are a main-sequence star's of about that mass, marked as assumed.
 */
export interface DisruptionRecord {
  /** Mass of the star that was disrupted. */
  readonly starMass: Measured;
  /** Penetration factor: the tidal radius over the closest approach. Above about 1 the star comes apart completely. */
  readonly beta: Measured;
  /** The fit's scaled impact parameter b, where the source prints it (0 no or least disruption, 1 full). */
  readonly impactParameter?: Measured;
  readonly starRadius: Measured;
  readonly starTeff: Measured;
  /** Polytropic index of the star's gas in the fit or, where the fit names none, this build's rule (1.5 for a fully convective star). */
  readonly polytrope: 1.5 | 3;
  /** The star in a few words. */
  readonly description: string;
}

/** One of the two holes that merged. */
export interface MergerComponent {
  readonly mass: Measured;
  /** Magnitude of the dimensionless spin, or null with `spinNote` when it was not measured. */
  readonly spin: Measured | null;
  readonly spinNote?: string;
}

/** What a gravitational-wave event tells about a merger. T24's remnant fits are compared with `remnant`. */
export interface MergerRecord {
  readonly primary: MergerComponent;
  readonly secondary: MergerComponent;
  /** The mass-weighted spin along the orbit's axis: the spin quantity a waveform measures best. */
  readonly effectiveSpin: Measured;
  readonly remnant: { readonly mass: Measured; readonly spin: Measured };
  /** Energy carried off by the waves, as a mass. */
  readonly radiatedEnergy?: Measured;
  readonly peakLuminosity?: Measured;
  /** Largest strain at the detectors. */
  readonly peakStrain?: Measured;
  readonly redshift: Measured;
}

export const HOLE_KINDS = ['stellar', 'intermediate', 'supermassive', 'merger'] as const;

/** The ways a mass in the catalogue was found; each has a note `data-<method>` in src/data/notes.ts. */
export const HOLE_METHODS = ['stellar-orbits', 'shadow', 'companion', 'waveform', 'line-width', 'star-motions', 'maser', 'flare-timing', 'light-curve'] as const;
export type HoleKind = (typeof HOLE_KINDS)[number];

export interface KnownHole {
  readonly id: string;
  readonly name: string;
  /** Other names it goes by. */
  readonly aka: readonly string[];
  readonly kind: HoleKind;
  /** For a merger, the mass of the hole that was left. */
  readonly mass: Measured;
  /** Dimensionless spin, 0 to 1, or null when it is not measured. `spinNote` says why. */
  readonly spin: Measured | null;
  readonly spinNote: string;
  readonly distance: Measured;
  readonly redshift?: Measured;
  /** Angle between the line of sight and the orbit's or the jet's axis; the note says which. */
  readonly inclination?: Measured;
  readonly companion?: Companion;
  /** Luminosity over the Eddington luminosity. */
  readonly accretion?: Measured;
  readonly merger?: MergerRecord;
  /** For a tidal disruption event: the star that was torn apart and its orbit. */
  readonly disruption?: DisruptionRecord;
  /**
   * How the mass was found, as a key of the notes in src/data/notes.ts (note id `data-<method>`).
   * 'star-motions' is the motions of many stars modelled together (a galaxy's nucleus, a
   * cluster); 'stellar-orbits' is single stars followed round their orbits.
   */
  readonly method: (typeof HOLE_METHODS)[number];
  /** Two or three plain sentences for the catalogue. */
  readonly blurb: string;
}

/** A star on a measured orbit around Sagittarius A*. Angles follow the source's convention for orbits on the sky. */
export interface SStar {
  readonly id: string;
  readonly name: string;
  /** Semi-major axis as an angle on the sky. */
  readonly semiMajorAxis: Measured;
  readonly eccentricity: Measured;
  readonly inclination: Measured;
  /** Position angle of the ascending node. */
  readonly node: Measured;
  /** Argument of the closest point. */
  readonly argPeri: Measured;
  /** Date of a closest approach, as a decimal year. */
  readonly tPeri: Measured;
  /** Present when the source tabulates it. */
  readonly period?: Measured;
}

/** A Keplerian element at J2000 and its change per Julian century. */
export interface ElementWithRate {
  readonly at: number;
  readonly perCentury: number;
}

/** The six elements of JPL's approximate-positions table, in its units: au and degrees. */
export interface PlanetElements {
  readonly a: ElementWithRate;
  readonly e: ElementWithRate;
  /** Inclination to the ecliptic of J2000. */
  readonly inclination: ElementWithRate;
  /** Mean longitude. */
  readonly meanLongitude: ElementWithRate;
  readonly longPeri: ElementWithRate;
  readonly longNode: ElementWithRate;
}

export const PLANET_IDS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'] as const;
export type PlanetId = (typeof PLANET_IDS)[number];

export interface Planet {
  readonly id: PlanetId;
  readonly name: string;
  readonly elements: PlanetElements;
  /** Key in `SOURCES` of the table the elements are from. */
  readonly elementsSource: string;
  /** Anything about the row a user of it must know. */
  readonly elementsNote?: string;
  /**
   * The mass parameter G M of what the element row places: the planet with its moons, since
   * the rows follow the centre of mass of each planet's system. Known far better than the mass
   * in kilograms.
   */
  readonly gm: Measured;
  /** G M of the planet alone, where the source read gives one that differs from `gm`. */
  readonly gmBody?: Measured;
  readonly meanRadius: Measured;
  /** Time for one orbit against the stars, as tabulated, for checking the elements. */
  readonly siderealPeriod: Measured;
  /** Display colour as #rrggbb. Chosen by hand for this build: it has no source. */
  readonly color: string;
}

/** A kind of star a visitor can throw at a hole. */
export interface StarType {
  readonly id: string;
  readonly name: string;
  /** Spectral class, or the named star the numbers describe. */
  readonly example: string;
  readonly mass: Measured;
  readonly radius: Measured;
  readonly teff: Measured;
  /**
   * Polytropic index of the gas model used when the star is torn apart: 1.5 for stars that
   * convect all the way through and for degenerate stars, 3 for the others. A modelling choice
   * of this build, not a measurement.
   */
  readonly polytrope: 1.5 | 3;
  readonly blurb: string;
}

/** A kind of planet a visitor can throw, taken from the solar system table. */
export interface PlanetType {
  readonly id: string;
  readonly name: string;
  /** The planet of `PLANETS` it copies. */
  readonly modelledOn: PlanetId;
  /** G M of the planet alone where the table has it (`gmBody`), else of its system. */
  readonly gm: Measured;
  readonly meanRadius: Measured;
  readonly color: string;
}

/** Position and velocity in sim units (lengths of G M_sun / c^2, speeds as fractions of c). */
export interface StateVector {
  readonly pos: readonly [number, number, number];
  readonly vel: readonly [number, number, number];
}

/** The Sun's nominal G M in km^3/s^2: one sim mass. */
const KM3_S2_PER_SIM_MASS = GM_SUN_M3_S2 / 1e9;

/**
 * A measured mass, length or time in sim units. Throws for a unit that has no sim equivalent
 * (an angle, a temperature, a pure number), because silently returning the raw value would put
 * a number in the wrong unit into a scene.
 */
export function inSimUnits(m: Measured): number {
  switch (m.unit) {
    case 'msun': return m.value;
    // G M in km^3/s^2 over the Sun's nominal G M (IAU 2015 Resolution B3) is the mass in suns.
    case 'km3/s2': return m.value / KM3_S2_PER_SIM_MASS;
    case 'rsun': return (m.value * R_SUN_M) / SIM_LENGTH_M;
    case 'km': return (m.value * 1e3) / SIM_LENGTH_M;
    case 'au': return (m.value * AU_M) / SIM_LENGTH_M;
    case 'pc': return (m.value * PARSEC_M) / SIM_LENGTH_M;
    case 'kpc': return (m.value * 1e3 * PARSEC_M) / SIM_LENGTH_M;
    case 'Mpc': return (m.value * 1e6 * PARSEC_M) / SIM_LENGTH_M;
    case 'Gpc': return (m.value * 1e9 * PARSEC_M) / SIM_LENGTH_M;
    case 'd': return (m.value * DAY_S) / SIM_TIME_S;
    case 'yr': return (m.value * YEAR_S) / SIM_TIME_S;
    default: throw new Error(`a value in "${m.unit}" has no sim unit`);
  }
}

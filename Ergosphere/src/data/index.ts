// The real objects of architecture.md section 5.9 in one place: known black holes, the stars
// around Sagittarius A*, the solar system, the kinds of star and planet to throw, and the
// bibliography every value points into.
//
// The one thing to know before changing anything: this file only re-exports. A value belongs in
// the table file for its kind, beside its source key, and its paper belongs in
// data-src/SOURCES.md.

export { KNOWN_HOLES } from './blackholes';
export { PLANETARY_SYSTEMS, planetarySystem } from './exoplanets';
export { MOONS, MOON_EPOCH_JD, PLANETS_WITH_MOONS, moon, moonState, moonsOf, planetAloneGm, splitSystem, type SplitBody } from './moons';
export { S_STARS, sStarOrbit } from './sstars';
export { DAYS_PER_CENTURY, J2000_JD, PLANETS, PLANET_TYPES, planet, planetState } from './solarsystem';
export { STAR_TYPES } from './stars';
export { SOURCES, SOURCE_KINDS, asNoteSource, parseBibliography, source, type DataSource, type SourceKind } from './sources';
export { DATA_TABLES, everyMeasured, unverifiedValues, type MeasuredAt } from './audit';
export {
  ALL_DATA_UNITS,
  DATA_UNITS,
  HOLE_KINDS,
  MEASURED_STATUSES,
  PLANET_IDS,
  PLANET_UNITS,
  inSimUnits,
  type Companion,
  type DataUnit,
  type ElementWithRate,
  type HoleKind,
  type KnownHole,
  type Measured,
  type MeasuredStatus,
  type MergerComponent,
  type MergerRecord,
  type Moon,
  type Planet,
  type PlanetElements,
  type PlanetId,
  type PlanetType,
  type PlanetMeasured,
  type PlanetUnit,
  type PlanetarySystem,
  type SStar,
  type StarType,
  type StarPairOrbit,
  type StateVector,
  type SystemPlanet,
  type SystemStar,
} from './types';

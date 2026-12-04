// The real objects of architecture.md section 5.9 in one place: known black holes, the stars
// around Sagittarius A*, the solar system, the kinds of star and planet to throw, and the
// bibliography every value points into.
//
// The one thing to know before changing anything: this file only re-exports. A value belongs in
// the table file for its kind, beside its source key, and its paper belongs in
// data-src/SOURCES.md.

export { KNOWN_HOLES } from './blackholes';
export { S_STARS, sStarOrbit } from './sstars';
export { DAYS_PER_CENTURY, J2000_JD, PLANETS, PLANET_TYPES, planet, planetState, solveKepler } from './solarsystem';
export { STAR_TYPES } from './stars';
export { SOURCES, SOURCE_KINDS, asNoteSource, parseBibliography, source, type DataSource, type SourceKind } from './sources';
export { DATA_TABLES, everyMeasured, unverifiedValues, type MeasuredAt } from './audit';
export {
  DATA_UNITS,
  HOLE_KINDS,
  MEASURED_STATUSES,
  PLANET_IDS,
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
  type Planet,
  type PlanetElements,
  type PlanetId,
  type PlanetType,
  type SStar,
  type StarType,
  type StateVector,
} from './types';

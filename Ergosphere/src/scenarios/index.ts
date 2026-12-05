// The door of src/scenarios (plan T10): the builders of the ready-made scenes and the tools
// they are made with, for the tour, the missions and other plans' scenarios.
//
// The one thing to know before changing anything: this file only re-exports, and it must not be
// what the catalog reads. The catalog gets its list from the registry, which finds
// scenarios.ts by its name; a scenario added here and not there would never be shown.
export {
  AU,
  DAY,
  DEG,
  KM_PER_S,
  START_DATE_TEXT,
  START_JD,
  YEAR,
  atDate,
  atRest,
  centreOfMass,
  decimalYear,
  defaultView,
  flyby,
  inHoleCoordinates,
  orbiting,
  planetBody,
  sceneOf,
  sunBody,
  viewFrom,
  warpFor,
  type Centre,
  type FlybySpec,
  type OrbitSpec,
  type ViewFrom,
} from './helpers';
export {
  DEFAULT_VIEW_DEG,
  DISK_OUTER_M,
  COMPANION_GAP_DEG,
  COMPANION_MIN_DEG,
  LIGHT_KELVIN,
  LIGHT_SHARE,
  displayKelvinFor,
  ILLUSTRATIVE_MDOT,
  ILLUSTRATIVE_SPIN,
  buildKnownHole,
  knownHoleScenarios,
  stagingOf,
  type DiskChoice,
  type SpinChoice,
  type Staging,
} from './known';
export { CLOSE_ORBIT, S_STAR_STAND_IN, buildCloseOrbit, buildSStars, periapsisSpeed, sStarBody } from './orbits';
export { INTRUDER, JUPITER_HOLE, KUIPER_HOLE, OUTER_PLANETS, buildIntruder, buildJupiterAsHole, buildKuiperHole, buildSolarSystem, buildSunAsHole } from './solar';
export { GALILEAN, JUPITER_MOON_HOLE, buildJupiterMoonsHole, buildSolarSystemMoons, solarSystemWithMoons } from './moons';
export { KEPLER16_HOLE, TRAPPIST_HOLE, buildKepler16, buildKepler16Hole, buildTrappist, buildTrappistHole, buildWasp12, kepler16Bodies, trappistBodies, wasp12Bodies } from './planetary';
export { OWN_HOLE_MASS, buildYourOwn, scenarios } from './scenarios';

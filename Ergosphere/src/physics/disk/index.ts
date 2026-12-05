// The public face of the disk and blackbody-colour module (plan T03): what a thin accretion
// disk emits at each radius, how its light is shifted, and what colour a hot surface is.
//
// The one thing to know before changing anything: other plans import from this file, so a name
// that leaves it is a promise. The GLSL chunks are in disk.glsl.ts and the physics notes in
// notes.ts (found by the registry, not re-exported here).
export {
  DISPLAY_REFERENCE_MDOT,
  FLUX_SPIN_LIMIT,
  displayBrightness,
  displayPeakKelvin,
  SIM_POWER_W,
  diskAccretionRate,
  diskLuminosity,
  diskSpin,
  diskTemperature,
  displayTemperature,
  eddingtonAccretionRate,
  eddingtonLuminosity,
  eddingtonLuminosityWatts,
  efficiency,
  fluxPeak,
  pageThorneFlux,
  pageThorneRoots,
  pageThorneShape,
  peakTemperature,
  radiatedOutside,
  type FluxPeak,
  type PageThorneRoots,
} from './flux';
export { DISK_REDSHIFT_MAX, diskFourVelocity, diskOmega, diskRedshift, diskUt } from './redshift';
export {
  DISK_PARAM_FLOATS,
  diskModulationAmount,
  diskParamsInto,
  diskShaderParams,
  diskTemperatureShown,
  pageThorneFluxNorm,
  type DiskShaderParams,
} from './params';
export {
  DISK_FILAMENT_MODES,
  DISK_FILAMENT_TABLE,
  DISK_MODULATION_AMOUNT,
  DISK_PATTERN_LEVELS,
  DISK_PATTERN_PHASE_FLOATS,
  diskFilamentLayer,
  diskHash,
  diskHash01,
  diskModulation,
  diskModulationPhase,
  type FilamentMode,
} from './modulation';
export {
  BLACKBODY_MAX_KELVIN,
  BLACKBODY_MIN_KELVIN,
  BLACKBODY_TABLE,
  BLACKBODY_TABLE_SIZE,
  PLANCK_C1L,
  PLANCK_C2,
  XYZ_TO_SRGB,
  blackbodyChromaticity,
  blackbodyEntry,
  blackbodyLookup,
  blackbodyRadiance,
  blackbodyTableKelvin,
  blackbodyXYZ,
  desaturateIntoGamut,
  planckRadiance,
  xyzToLinearSrgb,
  type BlackbodyTable,
} from './blackbody';
export { cieXBar, cieYBar, cieZBar } from './cmf';
export { DISK_SELF_TEST_OUTPUTS, DISK_SELF_TEST_TEXELS_IN, diskSelfTest, type DiskSelfTest, type SelfTestVerdict } from './selftest';
export { BLACKBODY_CHUNK, DISK_CHUNK, DISK_SELF_TEST } from './disk.glsl';

// The stellar and tidal physics module's public face (plan T21): what a star is made of
// (polytropes), a star or a cloud as particles, when a star is disrupted and what becomes of
// it, what the debris should do, and the fluid's equations as a Float64 reference. The GLSL
// port of the kernel is in sph.glsl.ts and its GPU self-test in selftest.ts.
//
// The one thing to know before changing anything: two unit systems meet here. The tidal and
// fallback functions (tidal.ts, fallback.ts) take and return sim units, G = c = 1 and solar
// masses, like the rest of the build. The polytrope, the particle sets and the fluid reference
// (laneemden.ts, sample.ts, sph.ts) are in fluid units, G = 1 with the body's mass and radius
// both 1; `fluidUnits(mass, radius)` gives the factors between the two.
export {
  GAMMA,
  POLYTROPE_INDEX_MAX,
  POLYTROPE_INDEX_MIN,
  dynamicalTime,
  laneEmdenAt,
  polytrope,
  polytropeDensity,
  polytropeEnclosedMass,
  polytropeInternalEnergy,
  polytropePressure,
  polytropeRadiusOfMass,
  solveLaneEmden,
  type LaneEmdenSolution,
  type Polytrope,
} from './laneemden';
export { fluidUnits, internalEnergyFromKelvin, sampleCloud, sampleStar, type CloudOptions, type FluidUnits, type ParticleSet } from './sample';
export {
  BETA_THRESHOLDS,
  FATES,
  TIDAL_MASS_RATIO_MIN,
  betaThresholds,
  fate,
  hillsMass,
  hillsMassRelativistic,
  massLossFraction,
  penetrationFactor,
  tidalApplies,
  tidalRadius,
  type Fate,
  type TidalStar,
} from './tidal';
export {
  energySpread,
  fallbackFromParticles,
  fallbackRate,
  fallbackSlope,
  mostBoundReturnTime,
  peakFallbackEddington,
  peakFallbackRate,
  returnTime,
  type FallbackCurve,
  type FallbackOptions,
} from './fallback';
export {
  GIANT_MAX_DENSITY,
  GIANT_MIN_EARTH_MASSES,
  ROCHE_FLUID,
  ROCHE_RIGID,
  meanDensityGcm3,
  planetRigidity,
  planetRocheLimit,
  rocheLimit,
  type Rigidity,
} from './roche';
export {
  SPH_ALPHA,
  SPH_BETA,
  SPH_C_COURANT,
  SPH_C_FORCE,
  SPH_ETA,
  SPH_VISCOSITY_EPSILON,
  createSphState,
  referenceStep,
  smoothingLengthStep,
  sphAccelerations,
  sphDensity,
  sphEnergy,
  sphEquationOfState,
  sphGravDh,
  sphGravForce,
  sphGravPotential,
  sphGravity,
  sphKernel,
  sphKernelDeriv,
  sphKernelDh,
  sphMassRadius,
  sphMoments,
  sphPressureForce,
  sphTimeStep,
  sphVelocityGradients,
  sphViscosity,
  type SphOptions,
  type SphState,
} from './sph';

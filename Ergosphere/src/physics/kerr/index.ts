// The Kerr spacetime module's public face (plan T02): the Float64 reference of everything the
// renderer, the dynamics, the fluid, the ship and the overlays need from the metric. The GLSL
// port is in kerr.glsl.ts, the packing of its uniforms in uniforms.ts and its GPU self-test
// table in selftest.ts.
//
// The one thing to know before changing anything: this is the only implementation of these
// formulas in the build. Other plans import from here; they do not copy. Functions that take a
// `KerrHole` work in that hole's own frame (hole at the origin, spin along +z): rotate in and
// out with `holeFrame`, which uses the build's one basis rule.
export { KERR_R_FLOOR, createKerrField, holeFrame, kerrField, kerrHole, ksRadius, type HoleFrame, type KerrField, type KerrHole } from './field';
export {
  carterConstant,
  constantsOfMotion,
  geodesicAccel,
  geodesicAccelInto,
  geodesicRhs,
  geodesicRhsHoles,
  geodesicRhsInto,
  hamiltonian,
  hamiltonianFrames,
  hamiltonianHoles,
  holeFrames,
  isTimelikeVelocity,
  momentumFromVelocity,
  ownFrame,
  properTimeRate,
  radialPotential,
  velocityFromMomentum,
  type ConstantsOfMotion,
  type GeodesicRhs,
} from './geodesic';
export {
  captureImpactParameter,
  circularOmega,
  circularOrbit,
  circularOrbitState,
  ergosphereRadius,
  horizonRadius,
  iscoRadius,
  marginallyBoundRadius,
  photonOrbitImpact,
  photonOrbitRadius,
  photonShell,
  shadowCurve,
  weakDeflection,
  type CircularOrbit,
  type Sense,
} from './radii';
export {
  inverseMetricAt,
  inverseMetricFrames,
  lowerIndex,
  lowerTetrad,
  metricAt,
  metricDot,
  metricFrames,
  metricIsLorentzian,
  metricIsLorentzianFrames,
  photonMomentum,
  sliceObserver,
  tetradFor,
  type CameraAxes,
  type Matrix4,
  type ObserverFrame,
} from './observers';
export { DORMAND_PRINCE, createStepper, type OdeOptions, type OdeRhs, type OdeStepper } from './integrate';
export { createGeodesicStepper, traceRay, type DiskCrossing, type GeodesicStepper, type RayCamera, type RayResult, type TraceOptions } from './trace';
export {
  LENSMAP_MIN_RADIUS_M,
  LENSMAP_SIGMA_MAX,
  lensmapApparent,
  lensmapApparentInto,
  lensmapEmissionAngle,
  lensmapImpact,
  lensmapImpactHalf,
  lensmapSolveSweep,
  lensmapSweep,
  lensmapSweepImpact,
  lensmapValid,
} from './lensmap';
export { SWEEP_CRITICAL_B, SWEEP_PHOTON_U, carlsonRF, escapeSweep, exactDeflection, sweepCarlson, sweepQuadrature, sweepRoots, sweepTurningPoint } from './sweep';

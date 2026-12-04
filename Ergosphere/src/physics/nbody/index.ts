// The door of src/physics/nbody: the integrator, the three laws of motion, the event detectors
// and the diagnostics (plan T07, architecture.md section 5.5).
//
// The one thing to know before changing anything: the three forces are meant to be used
// together, `[newton(), kerrGeodesic(), pnPairs()]` (`standardForces`), because they share one
// unit of gravity per pair between them by the contract's `lawWeights`. Leaving one out does not
// turn a law off cleanly: a light body near a hole would simply lose part of its gravity.
import { type Force } from './ias15';
import { kerrGeodesic } from './kerr';
import { newton } from './newton';
import { pnPairs } from './pn';

export { createIntegrator, type Force, type Integrator, type IntegratorOptions, type RateSet } from './ias15';
export { newton, inverseCube, pairPotential, softeningRadii, type NewtonOptions } from './newton';
export { kerrGeodesic, createSpinFrames, holeRadius, type KerrForceOptions, type SpinFrames } from './kerr';
export { pnPairs, pairEnergy1pn, type PnOptions } from './pn';
export { geodesicShare, pnShare, type ShareRule } from './weights';
export { createDetectors, type Detectors, type PairMeasure } from './events';
export { diagnostics, diagnosticsInto, DIAG_ANG_MOM, DIAG_ENERGY, DIAG_MOMENTUM, DIAG_SIZE, type Diagnostics } from './diagnostics';

/** The three laws of architecture.md section 5.5, in the order they are added up. */
export function standardForces(): Force[] {
  return [newton(), kerrGeodesic(), pnPairs()];
}

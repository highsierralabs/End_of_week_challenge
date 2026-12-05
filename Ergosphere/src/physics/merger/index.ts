// The door of src/physics/merger: what two black holes become, how the new hole rings, the wave
// of the merger joined to the simulated inspiral, and the quadrupole formula for any source
// (plan T24, architecture.md section 5.6). Pure functions of their arguments in sim units
// (G = c = 1, solar masses); nothing here moves a body or touches the wave history. That is the
// merger system of the worker.
//
// The one thing to know before changing anything: every coefficient in this folder was copied
// from the paper named beside it and is guarded by a test against a value that paper or a
// catalogue publishes. The parts that are this build's own choices, not published physics, say
// "our choice" in the code and are listed in notes.ts.
export { angularMomentumFlux, contract6, pointMassJerkInto, quadrupole, quadrupole2Into, quadrupole3Into, quadrupoleInto, radiatedPower, traceFree6, type Sym6 } from './quadrupole';
export { hasQnm, qnm, ringdownFrequencyHertz, QNM_SPIN_MAX, type Qnm } from './qnm';
export { KICK_FIT, recoil, type Recoil } from './recoil';
export { CALIBRATED_MASS_RATIO_MIN, CALIBRATED_SPIN_MAX, EQUAL_MASS_FINAL_SPIN, finalSpin, iscoAngularMomentum, iscoEnergy, radiatedFraction, remnant, type PairOrbit, type Remnant } from './remnant';
export { CONTACT_RADII, HANDOVER_RADII, HANDOVER_SPEED, handOverReason, orbitalFrequency, remnantIscoFrequency, shouldHandOver, type HandOverReason, type PairState } from './handover';
export { mergerWaveform, plungeTime, type HandOver, type HigherSample, type MergerEnergy, type MergerMode, type MergerSample, type MergerWaveform, type ModeNow } from './waveform';
export { HIGHER_MODES, inspiralModeRatios, MODE_STRAIN, RINGDOWN_RATIO_DELAY, RINGDOWN_RATIO_Q_MAX, ringdownModeRatios, type ModeRatios } from './modes';
export { currentQuadrupole2Into, higherStrain, octupole3Into, spinWeightedHarmonic, sym3Index, SYM3_STRIDE, SYM3_TRIPLES } from './multipoles';
export { SKIP_ORBITS_MAX, skipTo, type SkipBinary, type SkipState } from './skip';

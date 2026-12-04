// The DSP core's public surface: every instrument and effect imports from here, not from the
// individual files.
// Before changing anything here, know that removing or renaming an export breaks T02 to T05, which
// build only on this list (plans/T01-dsp-core.md, Interfaces).

export { Rng, hash32, hashUnit } from './rng';
export {
  TAU,
  clamp,
  lerp,
  dbToGain,
  gainToDb,
  softClip,
  fastTanh,
  semitonesToRatio,
  centsToRatio,
  equalPowerPan,
  panLeft,
  panRight,
  flush,
} from './math';
export { Smoother } from './smooth';
export { PolyBlepOsc, SineOsc, Noise, OSC_LATENCY, type OscShape } from './osc';
export { OnePole, Svf, Ladder, Biquad, DcBlock, type SvfMode, type LadderTap } from './filter';
export { Adsr, DecayEnv } from './env';
export { Lfo, type LfoShape } from './lfo';
export { DelayLine, Allpass, Comb } from './delay';
export { fft, magnitudes, peakHz, bandLevelDb, rms, peak, type WindowKind } from './fft';

// The kick: a sine whose pitch falls fast from a click frequency to its body frequency, as the
// bridged-T and swept-oscillator kicks of the 1980s machines did, plus a short band-passed noise
// tick and an optional soft saturation of the body.
// Before changing anything here, know that KICK_GAIN is set so one full-velocity kick at the
// defaults peaks near -4 dBFS (tests/dsp/drums assert the -14..-2 dBFS window), and that the
// sweep starts at phase 0 so the hit begins on a zero crossing: the click layer, not a step in the
// sine, makes the front of the sound.

import { Noise, type Rng, Svf, TAU, fastTanh } from '../core';
import { type DrumVoice, SILENT, decayCoef } from './voice';

/** Output scale for unity level (measured: peak near -4 dBFS at the defaults). */
const KICK_GAIN = 0.52;
/** Punch 1 starts the sweep this many octaves above the tune. */
const PUNCH_OCTAVES = 4.5;

export class Kick implements DrumVoice {
  private readonly sr: number;
  private readonly invSr: number;
  private readonly noise: Noise;
  private readonly clickBp: Svf;

  private tune = 50;
  private punch = 0.55;
  private sweepS = 0.04;
  private decayS = 0.6;
  private click = 0.4;
  private drive = 0.15;

  private sweepCoef = 0;
  private ampCoef = 0;
  private readonly clickCoef: number;
  private driveG = 1;
  private driveNorm = 1;

  private phase = 0;
  private sweepEnv = 0;
  private sweepDepth = 0;
  private env = 0;
  private clickEnv = 0;
  private clickAmt = 0;
  private gain = 0;
  private on = false;

  constructor(sampleRate: number, rng: Rng) {
    this.sr = sampleRate;
    this.invSr = 1 / sampleRate;
    this.noise = new Noise(rng);
    this.clickBp = new Svf(sampleRate);
    this.clickBp.set(3200, 0.9);
    this.clickCoef = decayCoef(0.008, sampleRate);
    this.update();
  }

  /** Sounding, judged on the state now (not at the last block end), so it is block-size independent. */
  get active(): boolean {
    return this.on && !(this.env < SILENT && this.clickEnv < SILENT);
  }

  private update(): void {
    // The sweep param is the time for the pitch to fall nearly all the way (three time constants).
    this.sweepCoef = Math.exp(-3 / (this.sweepS * this.sr));
    this.ampCoef = decayCoef(this.decayS, this.sr);
    this.driveG = 1 + 5 * this.drive;
    this.driveNorm = 1 / fastTanh(this.driveG);
  }

  set(name: string, value: number): void {
    switch (name) {
      case 'tune':
        this.tune = value;
        break;
      case 'punch':
        this.punch = value;
        break;
      case 'sweep':
        this.sweepS = value / 1000;
        break;
      case 'decay':
        this.decayS = value;
        break;
      case 'click':
        this.click = value;
        break;
      case 'drive':
        this.drive = value;
        break;
      default:
        return;
    }
    this.update();
  }

  arm(): void {}

  start(gain: number, velocity: number, accent: boolean): void {
    this.phase = 0;
    this.sweepEnv = 1;
    // An accent hits a little harder: a deeper sweep and more click.
    this.sweepDepth = Math.pow(2, this.punch * PUNCH_OCTAVES * (accent ? 1.08 : 1)) - 1;
    this.env = 1;
    this.clickEnv = 1;
    this.clickAmt = 2 * this.click * (0.5 + 0.5 * velocity) * (accent ? 1.3 : 1);
    this.gain = gain * KICK_GAIN;
    this.clickBp.reset();
    this.on = true;
  }

  stop(): void {
    this.on = false;
    this.env = 0;
    this.clickEnv = 0;
  }

  render(out: Float64Array, start: number, end: number): void {
    const tune = this.tune;
    const depth = this.sweepDepth;
    const sweepCoef = this.sweepCoef;
    const ampCoef = this.ampCoef;
    const clickCoef = this.clickCoef;
    const invSr = this.invSr;
    const drive = this.drive;
    const g = this.driveG;
    const norm = this.driveNorm;
    const gain = this.gain;
    const clickAmt = this.clickAmt;
    const bp = this.clickBp;
    let phase = this.phase;
    let se = this.sweepEnv;
    let env = this.env;
    let ce = this.clickEnv;
    for (let i = start; i < end; i++) {
      // Checked per sample, not per block, so the output does not depend on the block size.
      if (env < SILENT && ce < SILENT) {
        for (let j = i; j < end; j++) out[j] = 0;
        this.on = false;
        break;
      }
      const f = tune * (1 + depth * se);
      se *= sweepCoef;
      phase += f * invSr;
      if (phase >= 1) phase -= 1;
      let x = Math.sin(TAU * phase) * env;
      env *= ampCoef;
      if (ce > SILENT) {
        bp.process(this.noise.white());
        x += bp.bpNorm * ce * clickAmt;
        ce *= clickCoef;
      }
      if (drive > 0) x += drive * (fastTanh(g * x) * norm - x);
      out[i] = x * gain;
    }
    this.phase = phase;
    this.sweepEnv = se;
    this.env = env;
    this.clickEnv = ce;
  }
}

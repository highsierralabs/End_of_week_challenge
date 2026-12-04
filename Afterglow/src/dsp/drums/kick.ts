// The kick: a sine whose pitch falls fast from a click frequency to its body frequency, as the
// bridged-T and swept-oscillator kicks of the 1980s machines did, plus a short band-passed noise
// tick and an optional soft saturation of the body.
// Before changing anything here, know that KICK_GAIN is set so one full-velocity kick at the
// defaults peaks near -4 dBFS (tests/dsp/drums assert the -14..-2 dBFS window), and that the
// sweep starts at phase 0 so the hit begins on a zero crossing: the click layer, not a step in the
// sine, makes the front of the sound.
// It renders a block at a time (plan T04, Revision 2): one local loop for the swept sine and the
// envelopes, which also finds the sample where the voice falls silent, then the click's noise and
// band-pass through the core's block methods over exactly the samples where the click sounds, so
// the noise draws the same values whatever the block size. The sweep keeps its own phase
// accumulator rather than PolyBlepOsc.renderMod: that oscillator is 32 samples late and its sine
// is not this one, and SineOsc has no per-sample frequency input.

import { Noise, type Rng, Svf, TAU, fastTanh } from '../core';
import { type DrumVoice, type Scratch, SILENT, decayCoef } from './voice';

/** Output scale for unity level (measured: peak near -4 dBFS at the defaults). */
const KICK_GAIN = 0.52;
/** Punch 1 starts the sweep this many octaves above the tune. */
const PUNCH_OCTAVES = 4.5;

export class Kick implements DrumVoice {
  private readonly sr: number;
  private readonly invSr: number;
  private readonly noise: Noise;
  private readonly clickBp: Svf;
  private readonly scratch: Scratch;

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

  constructor(sampleRate: number, rng: Rng, scratch: Scratch) {
    this.sr = sampleRate;
    this.invSr = 1 / sampleRate;
    this.scratch = scratch;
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
    const ceBuf = this.scratch.a;
    const nz = this.scratch.b;
    let phase = this.phase;
    let se = this.sweepEnv;
    let env = this.env;
    let ce = this.clickEnv;
    // The body, and where the voice stops and the click ends. The click envelope only falls, so
    // the samples where it sounds are a run from `start` to `clickEnd`.
    let stop = end;
    let clickEnd = start;
    for (let i = start; i < end; i++) {
      // Checked per sample, not per block, so the output does not depend on the block size.
      if (env < SILENT && ce < SILENT) {
        stop = i;
        break;
      }
      const f = tune * (1 + depth * se);
      se *= sweepCoef;
      phase += f * invSr;
      if (phase >= 1) phase -= 1;
      out[i] = Math.sin(TAU * phase) * env;
      env *= ampCoef;
      if (ce > SILENT) {
        ceBuf[i] = ce;
        ce *= clickCoef;
        clickEnd = i + 1;
      }
    }
    this.phase = phase;
    this.sweepEnv = se;
    this.env = env;
    this.clickEnv = ce;

    if (clickEnd > start) {
      this.noise.fill(nz, start, clickEnd);
      this.clickBp.processBlock(nz, start, clickEnd, 'bpNorm');
      for (let i = start; i < clickEnd; i++) out[i] = out[i]! + nz[i]! * ceBuf[i]! * clickAmt;
    }
    if (drive > 0) {
      // fastTanh written out: a call per sample would box its argument and result.
      for (let i = start; i < stop; i++) {
        const x = out[i]!;
        const y = g * x;
        const y2 = y * y;
        const t = y >= 3 ? 1 : y <= -3 ? -1 : (y * (27 + y2)) / (27 + 9 * y2);
        out[i] = (x + drive * (t * norm - x)) * gain;
      }
    } else {
      for (let i = start; i < stop; i++) out[i] = out[i]! * gain;
    }
    if (stop < end) {
      out.fill(0, stop, end);
      this.on = false;
    }
  }
}

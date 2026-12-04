// The toms: a sine whose pitch drops a little after the strike, with a touch of band-passed stick
// noise at the front. The three tom lanes are three instances with different defaults.
// Before changing anything here, know that TOM_GAIN sets the level at the defaults (the tests
// hold every lane between -14 and -2 dBFS), and that the drop is a fraction of the tune, so the
// three toms stay in the order of their tunings throughout the hit.
// It renders a block at a time (plan T04, Revision 2), as the kick does: one local loop for the
// bending sine (its own phase accumulator, for the reasons in kick.ts) and the envelopes, then the
// stick noise through the core's block methods over exactly the samples where it sounds.

import { Noise, type Rng, Svf, TAU } from '../core';
import { type DrumVoice, type Scratch, SILENT, decayCoef } from './voice';

const TOM_GAIN = 0.62;

export class Tom implements DrumVoice {
  private readonly sr: number;
  private readonly invSr: number;
  private readonly noise: Noise;
  private readonly bp: Svf;
  private readonly scratch: Scratch;

  private tune = 0;
  private decayS = 0;
  private tone = 0.3;

  private ampCoef = 0;
  private readonly dropCoef: number;
  private readonly noiseCoef: number;

  private phase = 0;
  private drop = 0;
  private dropDepth = 0;
  private env = 0;
  private ne = 0;
  private noiseAmt = 0;
  private gain = 0;
  private on = false;

  constructor(sampleRate: number, rng: Rng, scratch: Scratch, tune: number, decay: number) {
    this.sr = sampleRate;
    this.invSr = 1 / sampleRate;
    this.scratch = scratch;
    this.noise = new Noise(rng);
    this.bp = new Svf(sampleRate);
    this.tune = tune;
    this.decayS = decay;
    // The pitch settles with a time constant of 35 ms; the stick noise lasts about 60 ms.
    this.dropCoef = Math.exp(-1 / (0.035 * sampleRate));
    this.noiseCoef = decayCoef(0.06, sampleRate);
    this.update();
  }

  /** Sounding, judged on the state now (not at the last block end), so it is block-size independent. */
  get active(): boolean {
    return this.on && !(this.env < SILENT && this.ne < SILENT);
  }

  private update(): void {
    this.ampCoef = decayCoef(this.decayS, this.sr);
  }

  set(name: string, value: number): void {
    switch (name) {
      case 'tune':
        this.tune = value;
        break;
      case 'decay':
        this.decayS = value;
        break;
      case 'tone':
        this.tone = value;
        break;
      default:
        return;
    }
    this.update();
  }

  arm(): void {}

  start(gain: number, velocity: number, accent: boolean): void {
    this.phase = 0;
    this.drop = 1;
    // A harder hit bends the head further: the pitch starts higher.
    this.dropDepth = 0.15 + 0.1 * velocity + (accent ? 0.04 : 0);
    this.env = 1;
    this.ne = 1;
    this.noiseAmt = this.tone * (0.6 + 0.4 * velocity);
    const stickHz = this.tune * 14;
    this.bp.set(stickHz < 6000 ? stickHz : 6000, 0.9);
    this.bp.reset();
    this.gain = gain * TOM_GAIN;
    this.on = true;
  }

  stop(): void {
    this.on = false;
    this.env = 0;
    this.ne = 0;
  }

  render(out: Float64Array, start: number, end: number): void {
    const step = this.tune * this.invSr;
    const depth = this.dropDepth;
    const dropCoef = this.dropCoef;
    const ampCoef = this.ampCoef;
    const noiseCoef = this.noiseCoef;
    const noiseAmt = this.noiseAmt;
    const gain = this.gain;
    const neBuf = this.scratch.a;
    const nz = this.scratch.b;
    let phase = this.phase;
    let drop = this.drop;
    let env = this.env;
    let ne = this.ne;
    // The noise envelope only falls, so the samples with stick noise run from `start` to `noiseEnd`.
    let stop = end;
    let noiseEnd = start;
    for (let i = start; i < end; i++) {
      if (env < SILENT && ne < SILENT) {
        stop = i;
        break;
      }
      phase += step * (1 + depth * drop);
      if (phase >= 1) phase -= 1;
      drop *= dropCoef;
      out[i] = Math.sin(TAU * phase) * env;
      env *= ampCoef;
      if (ne > SILENT) {
        neBuf[i] = ne;
        ne *= noiseCoef;
        noiseEnd = i + 1;
      }
    }
    this.phase = phase;
    this.drop = drop;
    this.env = env;
    this.ne = ne;

    if (noiseEnd > start) {
      this.noise.fill(nz, start, noiseEnd);
      this.bp.processBlock(nz, start, noiseEnd, 'bpNorm');
      for (let i = start; i < noiseEnd; i++) out[i] = out[i]! + nz[i]! * neBuf[i]! * noiseAmt * 0.6;
    }
    for (let i = start; i < stop; i++) out[i] = out[i]! * gain;
    if (stop < end) {
      out.fill(0, stop, end);
      this.on = false;
    }
  }
}

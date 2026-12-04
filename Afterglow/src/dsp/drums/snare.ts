// The snare, the clap and the rim: the voices made of a struck body and noise.
// Snare: two detuned sines with a short pitch drop for the shell, high-passed and band-passed
// noise for the wires. Clap: band-passed noise opened by three quick bursts and then a tail,
// the multi-burst envelope of the analog machines. Rim: two short sines and a click, pushed
// into a soft clip for bite.
// Before changing anything here, know that the *_GAIN constants set each voice's level at the
// defaults (the tests hold every lane between -14 and -2 dBFS), and that every envelope ends
// with a per-sample silence check so the output does not depend on the block size.
// Each voice renders a block at a time (plan T04, Revision 2): one local loop computes the sines
// and envelopes and finds the sample where the voice falls silent; the noise and its filters then
// run through the core's block methods over exactly the samples that sound, so they advance by
// the same count whatever the block size. Every expression keeps the order of operations of the
// per-sample form, so the samples are the same as before.

import { Noise, type Rng, Svf, TAU } from '../core';
import { type DrumVoice, type Scratch, SILENT, decayCoef } from './voice';

const SNARE_GAIN = 0.28;
/** Ratio of the upper body tone to the lower, as in the two-oscillator snare circuits. */
const SNARE_UPPER = 1.78;

export class Snare implements DrumVoice {
  private readonly sr: number;
  private readonly invSr: number;
  private readonly noise: Noise;
  private readonly hp: Svf;
  private readonly bp: Svf;
  private readonly scratch: Scratch;

  private tune = 185;
  private tone = 0.5;
  private snap = 0.55;
  private decayS = 0.3;

  private bodyCoef = 0;
  private upperCoef = 0;
  private noiseCoef = 0;
  private readonly snapCoef: number;
  private readonly dropCoef: number;
  private bodyGain = 1;
  private noiseGain = 1;

  private p1 = 0;
  private p2 = 0;
  private drop = 0;
  private e1 = 0;
  private e2 = 0;
  private ne = 0;
  private se = 0;
  private snapAmt = 0;
  private gain = 0;
  private on = false;

  constructor(sampleRate: number, rng: Rng, scratch: Scratch) {
    this.sr = sampleRate;
    this.invSr = 1 / sampleRate;
    this.scratch = scratch;
    this.noise = new Noise(rng);
    this.hp = new Svf(sampleRate);
    this.bp = new Svf(sampleRate);
    this.snapCoef = decayCoef(0.03, sampleRate);
    // The body's pitch drop: a time constant of 7 ms.
    this.dropCoef = Math.exp(-1 / (0.007 * sampleRate));
    this.update();
  }

  /** Sounding, judged on the state now (not at the last block end), so it is block-size independent. */
  get active(): boolean {
    return this.on && !(this.e1 < SILENT && this.ne < SILENT);
  }

  private update(): void {
    // The shell rings for a fraction of the wires' time; longer wires, a longer shell.
    const body = 0.07 + 0.35 * this.decayS;
    this.bodyCoef = decayCoef(body, this.sr);
    this.upperCoef = decayCoef(body * 0.7, this.sr);
    this.noiseCoef = decayCoef(this.decayS, this.sr);
    this.bodyGain = Math.min(1, 2 * (1 - this.tone));
    this.noiseGain = Math.min(1, 2 * this.tone);
  }

  set(name: string, value: number): void {
    switch (name) {
      case 'tune':
        this.tune = value;
        break;
      case 'tone':
        this.tone = value;
        break;
      case 'snap':
        this.snap = value;
        break;
      case 'decay':
        this.decayS = value;
        break;
      default:
        return;
    }
    this.update();
  }

  arm(): void {}

  start(gain: number, velocity: number, accent: boolean): void {
    // Harder hits are brighter: the wires' filters open with velocity and snap.
    const bright = 0.75 + 0.35 * velocity + (accent ? 0.1 : 0);
    this.hp.set((900 + 2600 * this.snap) * bright, 0.7);
    this.bp.set(4600 * bright, 0.8);
    this.hp.reset();
    this.bp.reset();
    this.p1 = 0;
    this.p2 = 0;
    this.drop = 1;
    this.e1 = 1;
    this.e2 = 1;
    this.ne = 1;
    this.se = 1;
    this.snapAmt = this.snap * (0.6 + 0.4 * velocity) * (accent ? 1.25 : 1);
    this.gain = gain * SNARE_GAIN;
    this.on = true;
  }

  stop(): void {
    this.on = false;
    this.e1 = this.e2 = this.ne = this.se = 0;
  }

  render(out: Float64Array, start: number, end: number): void {
    const f1 = this.tune * this.invSr;
    const bodyCoef = this.bodyCoef;
    const upperCoef = this.upperCoef;
    const noiseCoef = this.noiseCoef;
    const snapCoef = this.snapCoef;
    const dropCoef = this.dropCoef;
    const bodyGain = this.bodyGain;
    const noiseGain = this.noiseGain;
    const snapAmt = this.snapAmt;
    const gain = this.gain;
    const neBuf = this.scratch.a;
    const seBuf = this.scratch.b;
    const hpBuf = this.scratch.c;
    const bpBuf = this.scratch.d;
    let p1 = this.p1;
    let p2 = this.p2;
    let drop = this.drop;
    let e1 = this.e1;
    let e2 = this.e2;
    let ne = this.ne;
    let se = this.se;
    let stop = end;
    for (let i = start; i < end; i++) {
      if (e1 < SILENT && ne < SILENT) {
        stop = i;
        break;
      }
      const bend = 1 + 0.5 * drop;
      drop *= dropCoef;
      p1 += f1 * bend;
      if (p1 >= 1) p1 -= 1;
      p2 += f1 * SNARE_UPPER * bend;
      if (p2 >= 1) p2 -= 1;
      out[i] = 0.62 * Math.sin(TAU * p1) * e1 + 0.38 * Math.sin(TAU * p2) * e2;
      e1 *= bodyCoef;
      e2 *= upperCoef;
      neBuf[i] = ne;
      seBuf[i] = se;
      ne *= noiseCoef;
      se *= snapCoef;
    }
    this.p1 = p1;
    this.p2 = p2;
    this.drop = drop;
    this.e1 = e1;
    this.e2 = e2;
    this.ne = ne;
    this.se = se;

    if (stop > start) {
      // One noise draw per sample feeds both filters.
      this.noise.fill(hpBuf, start, stop);
      for (let i = start; i < stop; i++) bpBuf[i] = hpBuf[i]!;
      this.hp.processBlock(hpBuf, start, stop, 'hp');
      this.bp.processBlock(bpBuf, start, stop, 'bpNorm');
      for (let i = start; i < stop; i++) {
        const h = hpBuf[i]!;
        const wires = (0.5 * h + 0.85 * bpBuf[i]!) * neBuf[i]! + snapAmt * h * seBuf[i]!;
        out[i] = (bodyGain * out[i]! + noiseGain * wires) * gain;
      }
    }
    if (stop < end) {
      out.fill(0, stop, end);
      this.on = false;
    }
  }
}

const CLAP_GAIN = 1.35;
/** Burst levels: the hands do not all land equally hard. */
const BURST_1 = 1;
const BURST_2 = 0.8;
const BURST_3 = 0.9;
const BURSTS = 3;

export class Clap implements DrumVoice {
  private readonly sr: number;
  private readonly noise: Noise;
  private readonly bp: Svf;
  private readonly hp: Svf;
  private readonly scratch: Scratch;

  private toneHz = 1100;
  private spreadS = 0.01;
  private decayS = 0.35;

  private spacing = 480;
  private burstCoef = 0;
  private tailCoef = 0;

  private t = 0;
  private nextBurst = 0;
  private burst = 0;
  private burstIndex = 0;
  private tail = 0;
  private tailStarted = false;
  private gain = 0;
  private on = false;

  constructor(sampleRate: number, rng: Rng, scratch: Scratch) {
    this.sr = sampleRate;
    this.scratch = scratch;
    this.noise = new Noise(rng);
    this.bp = new Svf(sampleRate);
    this.hp = new Svf(sampleRate);
    this.update();
  }

  /** Sounding, judged on the state now (not at the last block end), so it is block-size independent. */
  get active(): boolean {
    return this.on && !(this.tailStarted && this.tail < SILENT && this.burst < SILENT);
  }

  private update(): void {
    this.spacing = Math.max(1, Math.round(this.spreadS * this.sr));
    // Each burst falls 40 dB before the next one lands: the saw-tooth envelope of the circuit.
    this.burstCoef = Math.exp(-Math.log(100) / (this.spacing * 0.9));
    this.tailCoef = decayCoef(this.decayS, this.sr);
  }

  set(name: string, value: number): void {
    switch (name) {
      case 'tone':
        this.toneHz = value;
        break;
      case 'spread':
        this.spreadS = value / 1000;
        break;
      case 'decay':
        this.decayS = value;
        break;
      default:
        return;
    }
    this.update();
  }

  arm(): void {}

  start(gain: number, velocity: number, accent: boolean): void {
    const bright = 0.85 + 0.25 * velocity + (accent ? 0.08 : 0);
    this.bp.set(this.toneHz * bright, 1.4);
    this.hp.set(this.toneHz * 2.2 * bright, 0.7);
    this.bp.reset();
    this.hp.reset();
    this.t = 0;
    this.nextBurst = 0;
    this.burst = 0;
    this.burstIndex = 0;
    this.tail = 0;
    this.tailStarted = false;
    this.gain = gain * CLAP_GAIN;
    this.on = true;
  }

  stop(): void {
    this.on = false;
    this.burst = 0;
    this.tail = 0;
    this.tailStarted = true;
  }

  render(out: Float64Array, start: number, end: number): void {
    const burstCoef = this.burstCoef;
    const tailCoef = this.tailCoef;
    const spacing = this.spacing;
    const gain = this.gain;
    const envBuf = this.scratch.a;
    const hpBuf = this.scratch.b;
    let t = this.t;
    let nextBurst = this.nextBurst;
    let burst = this.burst;
    let burstIndex = this.burstIndex;
    let tail = this.tail;
    let tailStarted = this.tailStarted;
    let stop = end;
    for (let i = start; i < end; i++) {
      // >= rather than ===: a spread change in the middle of a hit must not skip the tail.
      if (t >= nextBurst && !tailStarted) {
        if (burstIndex < BURSTS) {
          burst = burstIndex === 0 ? BURST_1 : burstIndex === 1 ? BURST_2 : BURST_3;
          burstIndex++;
          nextBurst += spacing;
        } else {
          tail = 0.85;
          tailStarted = true;
        }
      }
      if (tailStarted && tail < SILENT && burst < SILENT) {
        stop = i;
        break;
      }
      t++;
      envBuf[i] = burst + tail;
      burst *= burstCoef;
      tail *= tailCoef;
    }
    this.t = t;
    this.nextBurst = nextBurst;
    this.burst = burst;
    this.burstIndex = burstIndex;
    this.tail = tail;
    this.tailStarted = tailStarted;

    if (stop > start) {
      // One noise draw per sample feeds both filters.
      this.noise.fill(out, start, stop);
      for (let i = start; i < stop; i++) hpBuf[i] = out[i]!;
      this.bp.processBlock(out, start, stop, 'bpNorm');
      this.hp.processBlock(hpBuf, start, stop, 'hp');
      for (let i = start; i < stop; i++) out[i] = (out[i]! + 0.2 * hpBuf[i]!) * envBuf[i]! * gain;
    }
    if (stop < end) {
      out.fill(0, stop, end);
      this.on = false;
    }
  }
}

const RIM_GAIN = 0.62;
/** The lower ring of the rim, relative to the upper, as in the two-resonator rim circuits. */
const RIM_LOWER = 0.268;

export class Rim implements DrumVoice {
  private readonly sr: number;
  private readonly invSr: number;
  private readonly noise: Noise;
  private readonly hp: Svf;
  private readonly scratch: Scratch;

  private tune = 1700;
  private decayS = 0.05;
  private tone = 0.5;

  private c1 = 0;
  private c2 = 0;
  private readonly clickCoef: number;

  private p1 = 0;
  private p2 = 0;
  private e1 = 0;
  private e2 = 0;
  private ce = 0;
  private gain = 0;
  private clickAmt = 0;
  private on = false;

  constructor(sampleRate: number, rng: Rng, scratch: Scratch) {
    this.sr = sampleRate;
    this.invSr = 1 / sampleRate;
    this.scratch = scratch;
    this.noise = new Noise(rng);
    this.hp = new Svf(sampleRate);
    this.hp.set(2500, 0.7);
    this.clickCoef = decayCoef(0.004, sampleRate);
    this.update();
  }

  /** Sounding, judged on the state now (not at the last block end), so it is block-size independent. */
  get active(): boolean {
    return this.on && !(this.e1 < SILENT && this.ce < SILENT);
  }

  private update(): void {
    this.c1 = decayCoef(this.decayS, this.sr);
    this.c2 = decayCoef(this.decayS * 0.8, this.sr);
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
    this.p1 = 0;
    this.p2 = 0;
    this.e1 = 1;
    this.e2 = 1;
    this.ce = 1;
    this.hp.reset();
    this.clickAmt = this.tone * (0.6 + 0.4 * velocity) * (accent ? 1.2 : 1);
    this.gain = gain * RIM_GAIN;
    this.on = true;
  }

  stop(): void {
    this.on = false;
    this.e1 = this.e2 = this.ce = 0;
  }

  render(out: Float64Array, start: number, end: number): void {
    const d1 = this.tune * this.invSr;
    const d2 = d1 * RIM_LOWER;
    const c1 = this.c1;
    const c2 = this.c2;
    const cc = this.clickCoef;
    const gain = this.gain;
    const clickAmt = this.clickAmt;
    const ceBuf = this.scratch.a;
    const nz = this.scratch.b;
    let p1 = this.p1;
    let p2 = this.p2;
    let e1 = this.e1;
    let e2 = this.e2;
    let ce = this.ce;
    // The click envelope only falls, so the samples with a click run from `start` to `clickEnd`.
    let stop = end;
    let clickEnd = start;
    for (let i = start; i < end; i++) {
      if (e1 < SILENT && ce < SILENT) {
        stop = i;
        break;
      }
      p1 += d1;
      if (p1 >= 1) p1 -= 1;
      p2 += d2;
      if (p2 >= 1) p2 -= 1;
      out[i] = 0.65 * Math.sin(TAU * p1) * e1 + 0.5 * Math.sin(TAU * p2) * e2;
      e1 *= c1;
      e2 *= c2;
      if (ce > SILENT) {
        ceBuf[i] = ce;
        ce *= cc;
        clickEnd = i + 1;
      }
    }
    this.p1 = p1;
    this.p2 = p2;
    this.e1 = e1;
    this.e2 = e2;
    this.ce = ce;

    if (clickEnd > start) {
      this.noise.fill(nz, start, clickEnd);
      this.hp.processBlock(nz, start, clickEnd, 'hp');
      for (let i = start; i < clickEnd; i++) out[i] = out[i]! + nz[i]! * ceBuf[i]! * clickAmt;
    }
    // softClip(1.4 x) written out: a call per sample would box its argument and result.
    for (let i = start; i < stop; i++) {
      const x = 1.4 * out[i]!;
      out[i] = (x >= 1.5 ? 1 : x <= -1.5 ? -1 : x - (4 / 27) * x * x * x) * gain;
    }
    if (stop < end) {
      out.fill(0, stop, end);
      this.on = false;
    }
  }
}

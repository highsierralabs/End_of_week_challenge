// The snare, the clap and the rim: the voices made of a struck body and noise.
// Snare: two detuned sines with a short pitch drop for the shell, high-passed and band-passed
// noise for the wires. Clap: band-passed noise opened by three quick bursts and then a tail,
// the multi-burst envelope of the analog machines. Rim: two short sines and a click, pushed
// into a soft clip for bite.
// Before changing anything here, know that the *_GAIN constants set each voice's level at the
// defaults (the tests hold every lane between -14 and -2 dBFS), and that every envelope ends
// with a per-sample silence check so the output does not depend on the block size.

import { Noise, type Rng, Svf, TAU, softClip } from '../core';
import { type DrumVoice, SILENT, decayCoef } from './voice';

const SNARE_GAIN = 0.28;
/** Ratio of the upper body tone to the lower, as in the two-oscillator snare circuits. */
const SNARE_UPPER = 1.78;

export class Snare implements DrumVoice {
  private readonly sr: number;
  private readonly invSr: number;
  private readonly noise: Noise;
  private readonly hp: Svf;
  private readonly bp: Svf;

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

  constructor(sampleRate: number, rng: Rng) {
    this.sr = sampleRate;
    this.invSr = 1 / sampleRate;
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
    const hp = this.hp;
    const bp = this.bp;
    let p1 = this.p1;
    let p2 = this.p2;
    let drop = this.drop;
    let e1 = this.e1;
    let e2 = this.e2;
    let ne = this.ne;
    let se = this.se;
    for (let i = start; i < end; i++) {
      if (e1 < SILENT && ne < SILENT) {
        for (let j = i; j < end; j++) out[j] = 0;
        this.on = false;
        break;
      }
      const bend = 1 + 0.5 * drop;
      drop *= dropCoef;
      p1 += f1 * bend;
      if (p1 >= 1) p1 -= 1;
      p2 += f1 * SNARE_UPPER * bend;
      if (p2 >= 1) p2 -= 1;
      const body = 0.62 * Math.sin(TAU * p1) * e1 + 0.38 * Math.sin(TAU * p2) * e2;
      e1 *= bodyCoef;
      e2 *= upperCoef;
      const n = this.noise.white();
      hp.process(n);
      bp.process(n);
      const wires = (0.5 * hp.hp + 0.85 * bp.bpNorm) * ne + snapAmt * hp.hp * se;
      ne *= noiseCoef;
      se *= snapCoef;
      out[i] = (bodyGain * body + noiseGain * wires) * gain;
    }
    this.p1 = p1;
    this.p2 = p2;
    this.drop = drop;
    this.e1 = e1;
    this.e2 = e2;
    this.ne = ne;
    this.se = se;
  }
}

const CLAP_GAIN = 1.35;
/** Burst levels: the hands do not all land equally hard. */
const BURSTS = [1, 0.8, 0.9] as const;

export class Clap implements DrumVoice {
  private readonly sr: number;
  private readonly noise: Noise;
  private readonly bp: Svf;
  private readonly hp: Svf;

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

  constructor(sampleRate: number, rng: Rng) {
    this.sr = sampleRate;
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
    const gain = this.gain;
    const bp = this.bp;
    const hp = this.hp;
    for (let i = start; i < end; i++) {
      // >= rather than ===: a spread change in the middle of a hit must not skip the tail.
      if (this.t >= this.nextBurst && !this.tailStarted) {
        if (this.burstIndex < BURSTS.length) {
          this.burst = BURSTS[this.burstIndex]!;
          this.burstIndex++;
          this.nextBurst += this.spacing;
        } else if (!this.tailStarted) {
          this.tail = 0.85;
          this.tailStarted = true;
        }
      }
      if (this.tailStarted && this.tail < SILENT && this.burst < SILENT) {
        for (let j = i; j < end; j++) out[j] = 0;
        this.on = false;
        break;
      }
      this.t++;
      const n = this.noise.white();
      bp.process(n);
      hp.process(n);
      const env = this.burst + this.tail;
      this.burst *= burstCoef;
      this.tail *= tailCoef;
      out[i] = (bp.bpNorm + 0.2 * hp.hp) * env * gain;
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

  constructor(sampleRate: number, rng: Rng) {
    this.sr = sampleRate;
    this.invSr = 1 / sampleRate;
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
    const hp = this.hp;
    let p1 = this.p1;
    let p2 = this.p2;
    let e1 = this.e1;
    let e2 = this.e2;
    let ce = this.ce;
    for (let i = start; i < end; i++) {
      if (e1 < SILENT && ce < SILENT) {
        for (let j = i; j < end; j++) out[j] = 0;
        this.on = false;
        break;
      }
      p1 += d1;
      if (p1 >= 1) p1 -= 1;
      p2 += d2;
      if (p2 >= 1) p2 -= 1;
      let x = 0.65 * Math.sin(TAU * p1) * e1 + 0.5 * Math.sin(TAU * p2) * e2;
      e1 *= c1;
      e2 *= c2;
      if (ce > SILENT) {
        hp.process(this.noise.white());
        x += hp.hp * ce * clickAmt;
        ce *= cc;
      }
      out[i] = softClip(1.4 * x) * gain;
    }
    this.p1 = p1;
    this.p2 = p2;
    this.e1 = e1;
    this.e2 = e2;
    this.ce = ce;
  }
}

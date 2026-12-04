// The metallic voices: hats, crash, ride and cowbell. Hats and cymbals use the classic analog
// source, six square oscillators at inharmonic ratios summed and filtered high, with a little
// noise; the ride adds a pair of sines for its ping; the cowbell is two squares through a
// band-pass with a two-stage decay.
// Before changing anything here, know that the squares are band-limited oscillators whose output
// is OSC_LATENCY samples late. The oscillators run freely and are restarted only when a voice
// starts from silence, in `arm`, which the machine calls at least OSC_LATENCY samples before
// `start`. So the squares are already sounding when the envelope opens, and a retrigger of a
// ringing voice never resets them (a reset would cut the old tail to zero mid-fade, a click).
// Each voice renders a block at a time (plan T04, Revision 2): one local loop for the envelopes
// (and the ride's ping) finds the sample where the voice falls silent; the squares, noise and
// filters then run through the core's block methods over exactly the samples that sound, so they
// advance by the same count whatever the block size, and in the same order of operations as the
// per-sample form, so the samples are the same as before.

import { Noise, OnePole, PolyBlepOsc, type Rng, Svf, TAU } from '../core';
import { type DrumVoice, type Scratch, SILENT, decayCoef } from './voice';

/** The six square frequencies of the metal source, in Hz, from the analog hat and cymbal circuit. */
const METAL_HZ = [205.3, 304.4, 369.6, 522.7, 540, 800] as const;

function square(sampleRate: number): PolyBlepOsc {
  const o = new PolyBlepOsc(sampleRate);
  o.setShape('pulse');
  o.setPulseWidth(0.5);
  return o;
}

/** Six free-running band-limited squares; `render` writes their sum (within about -6..6). */
export class MetalBank {
  private readonly rng: Rng;
  private readonly scale: number;
  private readonly tmp: Float64Array;
  private readonly o0: PolyBlepOsc;
  private readonly o1: PolyBlepOsc;
  private readonly o2: PolyBlepOsc;
  private readonly o3: PolyBlepOsc;
  private readonly o4: PolyBlepOsc;
  private readonly o5: PolyBlepOsc;

  constructor(sampleRate: number, rng: Rng, scale: number, scratch: Scratch) {
    this.rng = rng;
    this.scale = scale;
    this.tmp = scratch.bank;
    this.o0 = square(sampleRate);
    this.o1 = square(sampleRate);
    this.o2 = square(sampleRate);
    this.o3 = square(sampleRate);
    this.o4 = square(sampleRate);
    this.o5 = square(sampleRate);
    this.setRatio(1);
  }

  setRatio(r: number): void {
    const s = this.scale * r;
    this.o0.setFreq(METAL_HZ[0] * s);
    this.o1.setFreq(METAL_HZ[1] * s);
    this.o2.setFreq(METAL_HZ[2] * s);
    this.o3.setFreq(METAL_HZ[3] * s);
    this.o4.setFreq(METAL_HZ[4] * s);
    this.o5.setFreq(METAL_HZ[5] * s);
  }

  /** Restart every square at a seeded random phase, as free-running analog oscillators would be found. */
  restart(): void {
    this.o0.reset(this.rng.next());
    this.o1.reset(this.rng.next());
    this.o2.reset(this.rng.next());
    this.o3.reset(this.rng.next());
    this.o4.reset(this.rng.next());
    this.o5.reset(this.rng.next());
  }

  /**
   * The sum of the six squares into out[from, to), added in the order o0 + o1 + ... + o5 so it
   * rounds exactly as the per-sample sum did.
   */
  render(out: Float64Array, from: number, to: number): void {
    const t = this.tmp;
    this.o0.render(out, from, to);
    this.o1.render(t, from, to);
    for (let i = from; i < to; i++) out[i] = out[i]! + t[i]!;
    this.o2.render(t, from, to);
    for (let i = from; i < to; i++) out[i] = out[i]! + t[i]!;
    this.o3.render(t, from, to);
    for (let i = from; i < to; i++) out[i] = out[i]! + t[i]!;
    this.o4.render(t, from, to);
    for (let i = from; i < to; i++) out[i] = out[i]! + t[i]!;
    this.o5.render(t, from, to);
    for (let i = from; i < to; i++) out[i] = out[i]! + t[i]!;
  }
}

function semitones(st: number): number {
  return Math.pow(2, st / 12);
}

/** Filter shift of the tone control: 0..1 moves the filters over about 1.3 octaves. */
function toneShift(tone: number): number {
  return Math.pow(2, (tone - 0.5) * 1.3);
}

const HAT_GAIN_CLOSED = 2.2;
const HAT_GAIN_OPEN = 1.8;

/** A hat: the metal bank and a little noise through a band-pass and two high-passes. */
export class Hat implements DrumVoice {
  private readonly sr: number;
  private readonly isOpen: boolean;
  private readonly bank: MetalBank;
  private readonly noise: Noise;
  private readonly bp: Svf;
  private readonly hp1: Svf;
  private readonly hp2: Svf;
  private readonly scratch: Scratch;

  private tuneSt = 0;
  private tone = 0.5;
  private decayS = 0;
  private coef = 0;

  private env = 0;
  private ringing = false;
  private gain = 0;
  private on = false;

  constructor(sampleRate: number, rng: Rng, scratch: Scratch, open: boolean) {
    this.sr = sampleRate;
    this.isOpen = open;
    this.scratch = scratch;
    this.bank = new MetalBank(sampleRate, rng.fork(1), 1, scratch);
    this.noise = new Noise(rng.fork(2));
    this.bp = new Svf(sampleRate);
    this.hp1 = new Svf(sampleRate);
    this.hp2 = new Svf(sampleRate);
    this.decayS = open ? 0.45 : 0.07;
    this.update();
    this.setFilters(1);
  }

  /** Sounding, judged on the state now (not at the last block end), so it is block-size independent. */
  get active(): boolean {
    return this.on && !(this.ringing && this.env < SILENT);
  }

  private update(): void {
    this.coef = decayCoef(this.decayS, this.sr);
    this.bank.setRatio(semitones(this.tuneSt));
  }

  private setFilters(bright: number): void {
    const r = semitones(this.tuneSt);
    const h = (this.isOpen ? 6200 : 7200) * toneShift(this.tone) * Math.sqrt(r) * bright;
    this.bp.set(h * 1.4, 0.8);
    this.hp1.set(h, 0.7);
    this.hp2.set(h, 0.7);
  }

  set(name: string, value: number): void {
    switch (name) {
      case 'tune':
        this.tuneSt = value;
        break;
      case 'tone':
        this.tone = value;
        break;
      case 'decay':
        this.decayS = value;
        break;
      default:
        return;
    }
    this.update();
    this.setFilters(1);
  }

  arm(): void {
    if (!this.active) {
      this.bank.restart();
      this.bp.reset();
      this.hp1.reset();
      this.hp2.reset();
      this.on = true;
      this.ringing = false;
      this.env = 0;
    }
  }

  start(gain: number, velocity: number, accent: boolean): void {
    this.setFilters(0.9 + 0.15 * velocity + (accent ? 0.05 : 0));
    this.env = 1;
    this.ringing = true;
    this.gain = gain * (this.isOpen ? HAT_GAIN_OPEN : HAT_GAIN_CLOSED);
    this.on = true;
  }

  stop(): void {
    this.on = false;
    this.ringing = false;
    this.env = 0;
  }

  render(out: Float64Array, start: number, end: number): void {
    const coef = this.coef;
    const gain = this.gain;
    const ringing = this.ringing;
    const envBuf = this.scratch.a;
    const nz = this.scratch.b;
    let env = this.env;
    let stop = end;
    for (let i = start; i < end; i++) {
      if (ringing && env < SILENT) {
        stop = i;
        break;
      }
      envBuf[i] = env;
      env *= coef;
    }
    this.env = env;

    if (stop > start) {
      this.bank.render(out, start, stop);
      this.noise.fill(nz, start, stop);
      for (let i = start; i < stop; i++) out[i] = out[i]! * (1 / 6) + nz[i]! * 0.3;
      this.bp.processBlock(out, start, stop, 'bpNorm');
      this.hp1.processBlock(out, start, stop, 'hp');
      this.hp2.processBlock(out, start, stop, 'hp');
      for (let i = start; i < stop; i++) out[i] = out[i]! * envBuf[i]! * gain;
    }
    if (stop < end) {
      out.fill(0, stop, end);
      this.on = false;
      this.ringing = false;
    }
  }
}

const CRASH_GAIN = 1.5;

/** The crash: metal and noise, a bright long wash over a faster-dying lower band. */
export class Crash implements DrumVoice {
  private readonly sr: number;
  private readonly bank: MetalBank;
  private readonly noise: Noise;
  private readonly low: Svf;
  private readonly hp1: Svf;
  private readonly hp2: Svf;
  private readonly top: OnePole;
  private readonly scratch: Scratch;

  private tuneSt = 0;
  private tone = 0.5;
  private decayS = 2;
  private coef = 0;
  private lowCoef = 0;
  private readonly hitCoef: number;

  private env = 0;
  private lowEnv = 0;
  private hit = 0;
  private ringing = false;
  private gain = 0;
  private on = false;

  constructor(sampleRate: number, rng: Rng, scratch: Scratch) {
    this.sr = sampleRate;
    this.scratch = scratch;
    // A different scale from the hats, so the cymbal does not share their exact metal.
    this.bank = new MetalBank(sampleRate, rng.fork(1), 1.17, scratch);
    this.noise = new Noise(rng.fork(2));
    this.low = new Svf(sampleRate);
    this.hp1 = new Svf(sampleRate);
    this.hp2 = new Svf(sampleRate);
    this.top = new OnePole(sampleRate);
    this.hitCoef = decayCoef(0.15, sampleRate);
    this.update();
    this.setFilters(1);
  }

  /** Sounding, judged on the state now (not at the last block end), so it is block-size independent. */
  get active(): boolean {
    return this.on && !(this.ringing && this.env < SILENT);
  }

  private update(): void {
    this.coef = decayCoef(this.decayS, this.sr);
    this.lowCoef = decayCoef(this.decayS * 0.4, this.sr);
    this.bank.setRatio(semitones(this.tuneSt));
  }

  private setFilters(bright: number): void {
    const r = Math.sqrt(semitones(this.tuneSt)) * toneShift(this.tone) * bright;
    this.low.set(3600 * r, 0.7);
    this.hp1.set(5200 * r, 0.7);
    this.hp2.set(5200 * r, 0.7);
    // A gentle top roll-off: noise alone up to Nyquist sounds like hiss, not a cymbal.
    this.top.setCutoff(9000 * r);
  }

  set(name: string, value: number): void {
    switch (name) {
      case 'tune':
        this.tuneSt = value;
        break;
      case 'tone':
        this.tone = value;
        break;
      case 'decay':
        this.decayS = value;
        break;
      default:
        return;
    }
    this.update();
    this.setFilters(1);
  }

  arm(): void {
    if (!this.active) {
      this.bank.restart();
      this.low.reset();
      this.hp1.reset();
      this.hp2.reset();
      this.top.reset();
      this.on = true;
      this.ringing = false;
      this.env = this.lowEnv = this.hit = 0;
    }
  }

  start(gain: number, velocity: number, accent: boolean): void {
    this.setFilters(0.9 + 0.15 * velocity + (accent ? 0.05 : 0));
    this.env = 1;
    this.lowEnv = 1;
    this.hit = 1;
    this.ringing = true;
    this.gain = gain * CRASH_GAIN;
    this.on = true;
  }

  stop(): void {
    this.on = false;
    this.ringing = false;
    this.env = this.lowEnv = this.hit = 0;
  }

  render(out: Float64Array, start: number, end: number): void {
    const coef = this.coef;
    const lowCoef = this.lowCoef;
    const hitCoef = this.hitCoef;
    const gain = this.gain;
    const ringing = this.ringing;
    const envBuf = this.scratch.a;
    const lowBuf = this.scratch.b;
    const hitBuf = this.scratch.c;
    const lowSig = this.scratch.d;
    let env = this.env;
    let lowEnv = this.lowEnv;
    let hit = this.hit;
    let stop = end;
    for (let i = start; i < end; i++) {
      if (ringing && env < SILENT) {
        stop = i;
        break;
      }
      envBuf[i] = env;
      lowBuf[i] = lowEnv;
      hitBuf[i] = hit;
      env *= coef;
      lowEnv *= lowCoef;
      hit *= hitCoef;
    }
    this.env = env;
    this.lowEnv = lowEnv;
    this.hit = hit;

    if (stop > start) {
      this.bank.render(out, start, stop);
      this.noise.fill(lowSig, start, stop);
      for (let i = start; i < stop; i++) {
        const x = out[i]! * (1 / 6) + lowSig[i]! * 0.35;
        out[i] = x;
        lowSig[i] = x;
      }
      this.low.processBlock(lowSig, start, stop, 'bpNorm');
      this.hp1.processBlock(out, start, stop, 'hp');
      this.hp2.processBlock(out, start, stop, 'hp');
      for (let i = start; i < stop; i++) out[i] = 0.5 * lowSig[i]! * lowBuf[i]! + out[i]! * (envBuf[i]! + 0.8 * hitBuf[i]!);
      this.top.lpBlock(out, start, stop);
      for (let i = start; i < stop; i++) out[i] = out[i]! * gain;
    }
    if (stop < end) {
      out.fill(0, stop, end);
      this.on = false;
      this.ringing = false;
    }
  }
}

const RIDE_GAIN = 1.5;
/** The ride's ping: two sines at an inharmonic ratio, like the bell of a ride. */
const PING_HZ = 2950;
const PING_RATIO = 1.502;

/** The ride: a darker, steadier metal wash than the crash, and a defined ping. */
export class Ride implements DrumVoice {
  private readonly sr: number;
  private readonly invSr: number;
  private readonly bank: MetalBank;
  private readonly hp1: Svf;
  private readonly hp2: Svf;
  private readonly scratch: Scratch;

  private tuneSt = 0;
  private tone = 0.5;
  private decayS = 2.4;
  private coef = 0;
  private pingCoef = 0;
  private readonly stickCoef: number;
  private washAmt = 0;
  private pingAmt = 0;
  private pingInc1 = 0;
  private pingInc2 = 0;

  private p1 = 0;
  private p2 = 0;
  private env = 0;
  private pingEnv = 0;
  private stick = 0;
  private ringing = false;
  private gain = 0;
  private on = false;

  constructor(sampleRate: number, rng: Rng, scratch: Scratch) {
    this.sr = sampleRate;
    this.invSr = 1 / sampleRate;
    this.scratch = scratch;
    this.bank = new MetalBank(sampleRate, rng.fork(1), 0.92, scratch);
    this.hp1 = new Svf(sampleRate);
    this.hp2 = new Svf(sampleRate);
    this.stickCoef = decayCoef(0.04, sampleRate);
    this.update();
    this.setFilters(1);
  }

  /** Sounding, judged on the state now (not at the last block end), so it is block-size independent. */
  get active(): boolean {
    return this.on && !(this.ringing && this.env < SILENT);
  }

  private update(): void {
    this.coef = decayCoef(this.decayS, this.sr);
    this.pingCoef = decayCoef(this.decayS * 0.55, this.sr);
    this.bank.setRatio(semitones(this.tuneSt));
    this.washAmt = 1 - 0.6 * this.tone;
    this.pingAmt = 0.03 + 0.14 * this.tone;
    // The ping's phase increments, computed here rather than in render, where the call to
    // semitones would box its result once per block.
    this.pingInc1 = PING_HZ * semitones(this.tuneSt) * this.invSr;
    this.pingInc2 = this.pingInc1 * PING_RATIO;
  }

  private setFilters(bright: number): void {
    const h = 6500 * Math.sqrt(semitones(this.tuneSt)) * bright;
    this.hp1.set(h, 0.7);
    this.hp2.set(h, 0.7);
  }

  set(name: string, value: number): void {
    switch (name) {
      case 'tune':
        this.tuneSt = value;
        break;
      case 'tone':
        this.tone = value;
        break;
      case 'decay':
        this.decayS = value;
        break;
      default:
        return;
    }
    this.update();
    this.setFilters(1);
  }

  arm(): void {
    if (!this.active) {
      this.bank.restart();
      this.hp1.reset();
      this.hp2.reset();
      this.on = true;
      this.ringing = false;
      this.env = this.pingEnv = this.stick = 0;
    }
  }

  start(gain: number, velocity: number, accent: boolean): void {
    this.setFilters(0.9 + 0.15 * velocity + (accent ? 0.05 : 0));
    this.p1 = 0;
    this.p2 = 0;
    this.env = 1;
    this.pingEnv = 1;
    this.stick = 1;
    this.ringing = true;
    this.gain = gain * RIDE_GAIN;
    this.on = true;
  }

  stop(): void {
    this.on = false;
    this.ringing = false;
    this.env = this.pingEnv = this.stick = 0;
  }

  render(out: Float64Array, start: number, end: number): void {
    const d1 = this.pingInc1;
    const d2 = this.pingInc2;
    const coef = this.coef;
    const pingCoef = this.pingCoef;
    const stickCoef = this.stickCoef;
    const washAmt = this.washAmt;
    const pingAmt = this.pingAmt;
    const gain = this.gain;
    const ringing = this.ringing;
    const washBuf = this.scratch.a;
    const pingBuf = this.scratch.b;
    let p1 = this.p1;
    let p2 = this.p2;
    let env = this.env;
    let pingEnv = this.pingEnv;
    let stick = this.stick;
    let stop = end;
    for (let i = start; i < end; i++) {
      if (ringing && env < SILENT) {
        stop = i;
        break;
      }
      p1 += d1;
      if (p1 >= 1) p1 -= 1;
      p2 += d2;
      if (p2 >= 1) p2 -= 1;
      pingBuf[i] = (Math.sin(TAU * p1) + 0.6 * Math.sin(TAU * p2)) * pingEnv * pingAmt;
      washBuf[i] = washAmt * env + 1.2 * stick;
      env *= coef;
      pingEnv *= pingCoef;
      stick *= stickCoef;
    }
    this.p1 = p1;
    this.p2 = p2;
    this.env = env;
    this.pingEnv = pingEnv;
    this.stick = stick;

    if (stop > start) {
      this.bank.render(out, start, stop);
      for (let i = start; i < stop; i++) out[i] = out[i]! * (1 / 6);
      this.hp1.processBlock(out, start, stop, 'hp');
      this.hp2.processBlock(out, start, stop, 'hp');
      for (let i = start; i < stop; i++) out[i] = (out[i]! * washBuf[i]! + pingBuf[i]!) * gain;
    }
    if (stop < end) {
      out.fill(0, stop, end);
      this.on = false;
      this.ringing = false;
    }
  }
}

const COWBELL_GAIN = 0.8;
/** The upper square of the cowbell, relative to the lower (800 / 540 in the analog circuit). */
const COWBELL_UPPER = 1.4815;

/** The cowbell: two squares through a band-pass, a sharp clang and then a tail. */
export class Cowbell implements DrumVoice {
  private readonly sr: number;
  private readonly o1: PolyBlepOsc;
  private readonly o2: PolyBlepOsc;
  private readonly rng: Rng;
  private readonly bp: Svf;
  private readonly hp: Svf;
  private readonly scratch: Scratch;

  private tune = 545;
  private decayS = 0.4;
  private tone = 0.4;
  private slowCoef = 0;
  private readonly fastCoef: number;

  private fast = 0;
  private slow = 0;
  private ringing = false;
  private gain = 0;
  private on = false;

  constructor(sampleRate: number, rng: Rng, scratch: Scratch) {
    this.sr = sampleRate;
    this.rng = rng;
    this.scratch = scratch;
    this.o1 = square(sampleRate);
    this.o2 = square(sampleRate);
    this.bp = new Svf(sampleRate);
    this.hp = new Svf(sampleRate);
    this.fastCoef = decayCoef(0.05, sampleRate);
    this.update();
  }

  /** Sounding, judged on the state now (not at the last block end), so it is block-size independent. */
  get active(): boolean {
    return this.on && !(this.ringing && this.slow < SILENT && this.fast < SILENT);
  }

  private update(): void {
    this.slowCoef = decayCoef(this.decayS, this.sr);
    this.o1.setFreq(this.tune);
    this.o2.setFreq(this.tune * COWBELL_UPPER);
    this.bp.set(this.tune * 1.25, 1.3);
    this.hp.set(this.tune * 4, 0.7);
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

  arm(): void {
    if (!this.active) {
      this.o1.reset(this.rng.next());
      this.o2.reset(this.rng.next());
      this.bp.reset();
      this.hp.reset();
      this.on = true;
      this.ringing = false;
      this.fast = this.slow = 0;
    }
  }

  start(gain: number, velocity: number, accent: boolean): void {
    this.fast = 0.6 * (0.8 + 0.2 * velocity) * (accent ? 1.1 : 1);
    this.slow = 0.4;
    this.ringing = true;
    this.gain = gain * COWBELL_GAIN;
    this.on = true;
  }

  stop(): void {
    this.on = false;
    this.ringing = false;
    this.fast = this.slow = 0;
  }

  render(out: Float64Array, start: number, end: number): void {
    const fastCoef = this.fastCoef;
    const slowCoef = this.slowCoef;
    const toneAmt = this.tone * 0.5;
    const gain = this.gain;
    const ringing = this.ringing;
    const envBuf = this.scratch.a;
    const hpBuf = this.scratch.b;
    let fast = this.fast;
    let slow = this.slow;
    let stop = end;
    for (let i = start; i < end; i++) {
      if (ringing && slow < SILENT && fast < SILENT) {
        stop = i;
        break;
      }
      envBuf[i] = fast + slow;
      fast *= fastCoef;
      slow *= slowCoef;
    }
    this.fast = fast;
    this.slow = slow;

    if (stop > start) {
      this.o1.render(out, start, stop);
      this.o2.render(hpBuf, start, stop);
      for (let i = start; i < stop; i++) {
        const x = 0.5 * (out[i]! + hpBuf[i]!);
        out[i] = x;
        hpBuf[i] = x;
      }
      this.bp.processBlock(out, start, stop, 'bpNorm');
      this.hp.processBlock(hpBuf, start, stop, 'hp');
      for (let i = start; i < stop; i++) out[i] = (out[i]! + toneAmt * hpBuf[i]!) * envBuf[i]! * gain;
    }
    if (stop < end) {
      out.fill(0, stop, end);
      this.on = false;
      this.ringing = false;
    }
  }
}

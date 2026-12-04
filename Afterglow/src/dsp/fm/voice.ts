// One voice renders four sine operators in descending order, then mixes the audible carriers.
// Phase offsets into SineOsc are in cycles. Level one on a modulation edge means four radians.

import { midiToHz } from '../../contracts/music';
import { Adsr, centsToRatio, clamp, flush, panLeft, panRight, SineOsc, Smoother, TAU } from '../core';
import { FIXED_RATIO, type OperatorPatch } from './params';

const INDEX = 4 / TAU;

class Operator {
  private readonly osc: SineOsc;
  private readonly env: Adsr;
  private readonly hz: Smoother;
  private readonly gain: Smoother;
  private readonly bandwidth: Smoother;
  private passedAttack = false;
  private percussive = false;
  modulation = 0;
  finished = true;
  muted = false;

  constructor(private readonly rate: number) {
    this.osc = new SineOsc(rate);
    this.env = new Adsr(rate);
    this.hz = new Smoother(rate, 5);
    this.gain = new Smoother(rate, 5);
    this.bandwidth = new Smoother(rate, 5);
  }

  configure(p: OperatorPatch, pitch: number, velocity: number, start: boolean): void {
    const ratio = p.ratio === 0 ? 0.5 : p.ratio;
    const hz = (ratio === FIXED_RATIO ? p.hz : midiToHz(pitch) * ratio) * centsToRatio(p.fine);
    const octaves = Math.max(0, (pitch - 60) / 12);
    const keyGain = 2 ** (-0.5 * p.key * octaves);
    const keyTime = 2 ** (-p.key * octaves);
    // Inaudibly high ratios fade out before Nyquist. Leave room for a full semitone of vibrato.
    const audible = clamp((0.46 - hz / this.rate) / 0.08, 0, 1);
    const gain = p.level * (1 - p.vel * (1 - velocity)) * keyGain * audible;
    // Reduce the index on both ends of an edge as the operators run out of sideband bandwidth.
    const bandwidth = Math.min(1, (0.065 * this.rate) / hz);
    this.env.set(p.a, p.d * keyTime, p.s, p.r * keyTime);
    this.percussive = p.s === 0;
    if (start) {
      this.hz.snap(hz);
      this.gain.snap(gain);
      this.bandwidth.snap(bandwidth * bandwidth);
      this.osc.reset();
      this.env.reset();
      this.env.gate(true);
      this.passedAttack = false;
      this.finished = false;
    } else {
      this.hz.set(hz);
      this.gain.set(gain);
      this.bandwidth.set(bandwidth * bandwidth);
    }
  }

  release(): void {
    this.env.gate(false);
  }

  next(phase: number, pitchRatio: number): number {
    let amplitude = this.env.next();
    if (amplitude === 1) this.passedAttack = true;
    // A held zero-sustain ADSR approaches zero asymptotically. Retire that operator at -100 dB.
    if (this.percussive && this.passedAttack && amplitude > 0 && amplitude < 1e-5) {
      this.env.reset();
      amplitude = 0;
    }
    const bandwidth = this.bandwidth.next();
    const gain = this.gain.next();
    this.finished = this.env.idle;
    this.muted = gain === 0;
    this.osc.setFreq(this.hz.next() * pitchRatio);
    const sample = this.osc.nextPm(phase * bandwidth) * amplitude * gain;
    this.modulation = sample * bandwidth * INDEX;
    return sample;
  }
}

export interface Modulation {
  wave: number;
  vibrato: number;
  tremolo: number;
  fadeSamples: number;
  feedback: number;
}

export class Voice {
  private readonly ops: Operator[];
  private readonly panL: Smoother;
  private readonly panR: Smoother;
  private previous = 0;
  private older = 0;
  private age = 0;
  private velocity = 0;
  pitch = -1;
  released = false;
  order = 0;
  left = 0;
  right = 0;

  constructor(rate: number) {
    this.ops = Array.from({ length: 4 }, () => new Operator(rate));
    this.panL = new Smoother(rate, 5);
    this.panR = new Smoother(rate, 5);
  }

  start(pitch: number, velocity: number, order: number, patches: OperatorPatch[], width: number): void {
    this.pitch = pitch;
    this.velocity = velocity;
    this.order = order;
    this.released = false;
    this.previous = this.older = this.age = 0;
    this.setWidth(width, true);
    for (let i = 0; i < 4; i++) this.ops[i]!.configure(patches[i]!, pitch, velocity, true);
  }

  setWidth(width: number, start = false): void {
    const pan = clamp((this.pitch - 60) / 36, -1, 1) * width * 0.75;
    if (start) {
      this.panL.snap(panLeft(pan));
      this.panR.snap(panRight(pan));
    } else {
      this.panL.set(panLeft(pan));
      this.panR.set(panRight(pan));
    }
  }

  configure(i: number, patch: OperatorPatch): void {
    this.ops[i]!.configure(patch, this.pitch, this.velocity, false);
  }

  release(order: number): void {
    this.released = true;
    this.order = order;
    for (const op of this.ops) op.release();
  }

  next(w: Float64Array, m: Modulation): void {
    const fade = m.fadeSamples <= 0 ? 1 : Math.min(1, this.age / m.fadeSamples);
    const ratio = m.vibrato === 0 ? 1 : centsToRatio(m.wave * m.vibrato * fade);
    this.age++;
    const one = this.ops[0]!, two = this.ops[1]!, three = this.ops[2]!, four = this.ops[3]!;
    // Averaging the last two samples damps the shortest feedback period. Peak feedback is 1.6 radians.
    const d = four.next((this.previous + this.older) * m.feedback * (0.8 / TAU), ratio);
    this.older = this.previous;
    this.previous = flush(d);
    const c = three.next(four.modulation * w[5]!, ratio);
    const b = two.next(four.modulation * w[4]! + three.modulation * w[2]!, ratio);
    const a = one.next(four.modulation * w[3]! + three.modulation * w[1]! + two.modulation * w[0]!, ratio);
    const sample = (a * w[6]! + b * w[7]! + c * w[8]! + d * w[9]!) * (1 - 0.5 * (1 - m.wave) * m.tremolo * fade);
    this.left = sample * this.panL.next();
    this.right = sample * this.panR.next();
    this.retireIfSilent(w);
  }

  private retireIfSilent(weights: Float64Array): void {
    let enabledCarrier = false;
    let runningEnvelope = false;
    for (let i = 0; i < 4; i++) {
      if (weights[6 + i] === 0) continue;
      const op = this.ops[i]!;
      if (!op.muted && !op.finished) return;
      enabledCarrier ||= !op.muted;
      runningEnvelope ||= !op.finished;
    }
    // Retire a finished percussion hit even if unused operators sustain. Keep a wholly muted
    // held patch responsive if the player turns a carrier back up.
    if (this.released || enabledCarrier || !runningEnvelope) this.pitch = -1;
  }
}

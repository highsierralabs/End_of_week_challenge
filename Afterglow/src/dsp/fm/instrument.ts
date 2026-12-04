// The instrument owns eight voice slots, the common LFO, the routing ramps and stereo output.
// Each stolen voice leaves two milliseconds of its actual continuation in its slot's scratch buffers.

import { type Instrument } from '../../contracts/dsp';
import { clampParam } from '../../contracts/params';
import { clamp, dbToGain, OnePole, SineOsc, Smoother } from '../core';
import { ROUTES } from './algorithms';
import { FM_PARAMS, operatorDefaults, type OperatorPatch } from './params';
import { type Modulation, Voice } from './voice';

const specs = new Map(FM_PARAMS.map(p => [p.id, p]));
const defaults = (id: string) => specs.get(id)!.def;

class Slot {
  readonly voice: Voice;
  private readonly tailL: Float64Array;
  private readonly tailR: Float64Array;
  private cursor: number;
  left = 0;
  right = 0;

  constructor(rate: number) {
    this.voice = new Voice(rate);
    this.tailL = new Float64Array(Math.max(1, Math.round(rate * 0.002)));
    this.tailR = new Float64Array(this.tailL.length);
    this.cursor = this.tailL.length;
  }

  get active(): boolean {
    return this.voice.pitch >= 0 || this.cursor < this.tailL.length;
  }

  retainTail(weights: Float64Array, mod: Modulation): void {
    // Read the still-playing tail before overwriting each cell, including on a second rapid steal.
    const length = this.tailL.length;
    for (let i = 0; i < length; i++) {
      this.next(weights, mod);
      const fade = 1 - i / length;
      this.tailL[i] = this.left * fade;
      this.tailR[i] = this.right * fade;
    }
    this.cursor = 0;
  }

  next(weights: Float64Array, mod: Modulation): void {
    const v = this.voice;
    this.left = this.right = 0;
    if (v.pitch >= 0) {
      v.next(weights, mod);
      this.left = v.left;
      this.right = v.right;
    }
    if (this.cursor < this.tailL.length) {
      const fadeIn = this.cursor / this.tailL.length;
      this.left = this.left * fadeIn + this.tailL[this.cursor]!;
      this.right = this.right * fadeIn + this.tailR[this.cursor]!;
      this.cursor++;
    }
  }

  reset(): void {
    this.voice.pitch = -1;
    this.cursor = this.tailL.length;
  }
}

// Keep a single carrier exactly linear. The chord knee has unity slope at entry and tends to 1.5.
function limit(x: number): number {
  const excess = Math.abs(x) - 0.85;
  return excess <= 0 ? x : Math.sign(x) * (0.85 + (0.65 * excess) / (0.65 + excess));
}

export class FmInstrument implements Instrument {
  private readonly patches = [0, 1, 2, 3].map(operatorDefaults);
  private readonly slots: Slot[];
  private readonly lfo: SineOsc;
  private readonly filterL: OnePole;
  private readonly filterR: OnePole;
  private readonly controls: Record<string, Smoother>;
  private readonly feedback: Smoother;
  private readonly vibrato: Smoother;
  private readonly tremolo: Smoother;
  private readonly delay: Smoother;
  private readonly gain: Smoother;
  private readonly tone: Smoother;
  private cutoff = 0;
  private width = defaults('out.width');
  private readonly mod: Modulation = { wave: 0, vibrato: 0, tremolo: 0, fadeSamples: 0, feedback: 0 };
  private order = 0;
  private route = ROUTES[defaults('algo')]!;
  private readonly weights = this.route.slice();
  private ramp = 0;
  private readonly rampLength: number;
  private readonly values = new Map(FM_PARAMS.map(p => [p.id, p.def]));

  constructor(private readonly rate: number) {
    this.slots = Array.from({ length: 8 }, () => new Slot(rate));
    this.rampLength = Math.max(1, Math.round(0.005 * rate));
    this.lfo = new SineOsc(rate);
    this.lfo.setFreq(defaults('lfo.rate'));
    this.filterL = new OnePole(rate);
    this.filterR = new OnePole(rate);
    this.controls = {
      feedback: this.feedback = new Smoother(rate),
      'lfo.pitch': this.vibrato = new Smoother(rate),
      'lfo.amp': this.tremolo = new Smoother(rate),
      'lfo.delay': this.delay = new Smoother(rate),
      'out.gain': this.gain = new Smoother(rate),
      'out.tone': this.tone = new Smoother(rate),
    };
    this.reset();
  }

  private updateControl(id: string, value: number, snap: boolean): void {
    const smooth = this.controls[id]!;
    const target = id === 'out.gain' ? dbToGain(value) : id === 'lfo.delay' ? value * this.rate : value;
    if (snap) smooth.snap(target);
    else smooth.set(target);
  }

  setParam(id: string, value: number): void {
    const spec = specs.get(id);
    if (!spec) return;
    const v = clampParam(spec, value);
    if (this.values.get(id) === v) return;
    this.values.set(id, v);
    if (id.startsWith('op')) {
      const i = Number(id[2]) - 1;
      const patch = this.patches[i]!;
      patch[id.slice(4) as keyof OperatorPatch] = v;
      for (const slot of this.slots) if (slot.voice.pitch >= 0) slot.voice.configure(i, patch);
    } else if (id === 'out.width') {
      this.width = v;
      for (const slot of this.slots) if (slot.voice.pitch >= 0) slot.voice.setWidth(v);
    } else if (id === 'lfo.rate') {
      this.lfo.setFreq(v);
    } else {
      const active = this.slots.some(slot => slot.active);
      if (id === 'algo') {
        this.route = ROUTES[v]!;
        this.ramp = active ? this.rampLength : 0;
        if (!active) this.weights.set(this.route);
      } else this.updateControl(id, v, !active);
    }
  }

  setTempo(_bpm: number): void {
    // The LFO runs in Hz.
  }

  noteOn(pitch: number, velocity: number): void {
    if (!Number.isFinite(pitch) || !Number.isFinite(velocity)) return;
    const key = clamp(Math.round(pitch), 0, 127);
    if (velocity <= 0) {
      this.noteOff(key);
      return;
    }
    let free: Slot | undefined;
    let released: Slot | undefined;
    let oldest = this.slots[0]!;
    let same: Slot | undefined;
    for (const slot of this.slots) {
      const voice = slot.voice;
      if (voice.pitch === key) same = slot;
      if (voice.pitch < 0) free ??= slot;
      else if (voice.released && (!released || voice.order < released.voice.order)) released = slot;
      if (voice.order < oldest.voice.order) oldest = slot;
    }
    const slot = same ?? free ?? released ?? oldest;
    if (slot.active) slot.retainTail(this.weights, this.mod);
    slot.voice.start(key, Math.min(1, velocity), ++this.order, this.patches, this.width);
  }

  noteOff(pitch: number): void {
    if (!Number.isFinite(pitch)) return;
    const key = clamp(Math.round(pitch), 0, 127);
    for (const slot of this.slots) {
      if (slot.voice.pitch === key && !slot.voice.released) slot.voice.release(++this.order);
    }
  }

  allNotesOff(): void {
    for (const slot of this.slots) {
      if (slot.voice.pitch >= 0 && !slot.voice.released) slot.voice.release(++this.order);
    }
  }

  reset(): void {
    for (const slot of this.slots) slot.reset();
    this.order = this.ramp = 0;
    this.weights.set(this.route);
    this.lfo.reset();
    this.filterL.reset();
    this.filterR.reset();
    for (const id of Object.keys(this.controls)) this.updateControl(id, this.values.get(id)!, true);
    this.mod.wave = 0;
    this.mod.feedback = this.feedback.value;
    this.mod.vibrato = this.vibrato.value;
    this.mod.tremolo = this.tremolo.value;
    this.mod.fadeSamples = this.delay.value;
  }

  process(outL: Float32Array, outR: Float32Array, from: number, to: number): void {
    const mod = this.mod;
    for (let i = from; i < to; i++) {
      if (this.ramp > 0) {
        for (let j = 0; j < this.weights.length; j++) {
          this.weights[j] = this.weights[j]! + (this.route[j]! - this.weights[j]!) / this.ramp;
        }
        this.ramp--;
      }
      mod.wave = this.lfo.next();
      mod.feedback = this.feedback.next();
      mod.vibrato = this.vibrato.next();
      mod.tremolo = this.tremolo.next();
      mod.fadeSamples = this.delay.next();
      let left = 0, right = 0;
      for (let j = 0; j < this.slots.length; j++) {
        const slot = this.slots[j]!;
        if (slot.active) {
          slot.next(this.weights, mod);
          left += slot.left;
          right += slot.right;
        }
      }
      const fc = this.tone.next();
      if (fc !== this.cutoff) {
        this.filterL.setCutoff(fc);
        this.filterR.setCutoff(fc);
        this.cutoff = fc;
      }
      const gain = this.gain.next();
      outL[i] = limit(this.filterL.lp(left) * gain);
      outR[i] = limit(this.filterR.lp(right) * gain);
    }
  }
}

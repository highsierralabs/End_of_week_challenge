// The instrument owns eight voice slots, the common LFO, the routing ramps and stereo output.
// Each stolen voice leaves two milliseconds of its actual continuation in its slot's scratch buffers.

import { type Instrument, MAX_BLOCK } from '../../contracts/dsp';
import { clampParam } from '../../contracts/params';
import { clamp, dbToGain, OnePole, SineOsc, Smoother } from '../core';
import { ROUTES } from './algorithms';
import { FM_PARAMS, operatorDefaults, type OperatorPatch } from './params';
import { TunedPatch } from './tuning';
import { ModulationBlock, Voice } from './voice';

const specs = new Map(FM_PARAMS.map(p => [p.id, p]));
const defaults = (id: string) => specs.get(id)!.def;

class Slot {
  readonly voice: Voice;
  private readonly tailL: Float64Array;
  private readonly tailR: Float64Array;
  private cursor: number;

  constructor(rate: number) {
    this.voice = new Voice(rate);
    this.tailL = new Float64Array(Math.max(1, Math.round(rate * 0.002)));
    this.tailR = new Float64Array(this.tailL.length);
    this.cursor = this.tailL.length;
  }

  get active(): boolean {
    return this.voice.pitch >= 0 || this.cursor < this.tailL.length;
  }

  retainTail(weights: Float64Array, mod: ModulationBlock, sumL: Float64Array, sumR: Float64Array): void {
    // Read the still-playing tail before overwriting each cell, including on a second rapid steal.
    const length = this.tailL.length;
    for (let from = 0; from < length; from += MAX_BLOCK) {
      const count = Math.min(MAX_BLOCK, length - from);
      sumL.fill(0, 0, count);
      sumR.fill(0, 0, count);
      this.mix(weights, mod, count, sumL, sumR);
      for (let i = 0; i < count; i++) {
        const fade = 1 - (from + i) / length;
        this.tailL[from + i] = sumL[i]! * fade;
        this.tailR[from + i] = sumR[i]! * fade;
      }
    }
    this.cursor = 0;
  }

  reset(): void {
    this.voice.pitch = -1;
    this.cursor = this.tailL.length;
  }

  mix(weights: Float64Array, mod: ModulationBlock, count: number, sumL: Float64Array, sumR: Float64Array,
    ramp?: readonly Float64Array[]): void {
    const voice = this.voice;
    const sounding = voice.pitch >= 0;
    if (sounding) voice.render(weights, mod, count, ramp);
    const overlap = Math.min(count, this.tailL.length - this.cursor);
    for (let i = 0; i < overlap; i++) {
      const fade = this.cursor / this.tailL.length;
      sumL[i] = sumL[i]! + (this.tailL[this.cursor]! + (sounding ? voice.bufferL[i]! * fade : 0));
      sumR[i] = sumR[i]! + (this.tailR[this.cursor]! + (sounding ? voice.bufferR[i]! * fade : 0));
      this.cursor++;
    }
    if (sounding) for (let i = overlap; i < count; i++) {
      sumL[i] = sumL[i]! + voice.bufferL[i]!;
      sumR[i] = sumR[i]! + voice.bufferR[i]!;
    }
  }
}

// Keep a single carrier exactly linear. The chord knee has unity slope at entry and tends to 1.5.
function limit(x: number): number {
  const excess = Math.abs(x) - 0.85;
  return excess <= 0 ? x : Math.sign(x) * (0.85 + (0.65 * excess) / (0.65 + excess));
}

export class FmInstrument implements Instrument {
  private readonly patches: TunedPatch[];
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
  private readonly block = new ModulationBlock();
  private lastFrame = 0;
  private readonly sumL = new Float64Array(MAX_BLOCK);
  private readonly sumR = new Float64Array(MAX_BLOCK);
  private order = 0;
  private route = ROUTES[defaults('algo')]!;
  private readonly weights = this.route.slice();
  private readonly rampWeights = Array.from(this.weights, () => new Float64Array(MAX_BLOCK));
  private ramp = 0;
  private readonly rampLength: number;
  private readonly values = new Map(FM_PARAMS.map(p => [p.id, p.def]));

  constructor(private readonly rate: number) {
    this.patches = [0, 1, 2, 3].map(i => new TunedPatch(rate, operatorDefaults(i)));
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
      patch.set(id.slice(4) as keyof OperatorPatch, v);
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
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]!;
      const voice = slot.voice;
      if (voice.pitch === key) same = slot;
      if (voice.pitch < 0) free ??= slot;
      else if (voice.released && (!released || voice.order < released.voice.order)) released = slot;
      if (voice.order < oldest.voice.order) oldest = slot;
    }
    const slot = same ?? free ?? released ?? oldest;
    if (slot.active) {
      // Hold the current global controls while rendering the outgoing note's continuation.
      const b = this.block, i = this.lastFrame;
      b.wave.fill(b.wave[i]!);
      b.feedback.fill(b.feedback[i]!);
      b.vibrato.fill(b.vibrato[i]!);
      b.tremolo.fill(b.tremolo[i]!);
      b.fadeSamples.fill(b.fadeSamples[i]!);
      b.prepare(MAX_BLOCK);
      slot.retainTail(this.weights, b, this.sumL, this.sumR);
    }
    slot.voice.start(key, Math.min(1, velocity), ++this.order, this.patches, this.width);
  }

  noteOff(pitch: number): void {
    if (!Number.isFinite(pitch)) return;
    const key = clamp(Math.round(pitch), 0, 127);
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]!;
      if (slot.voice.pitch === key && !slot.voice.released) slot.voice.release(++this.order);
    }
  }

  allNotesOff(): void {
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i]!;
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
    this.lastFrame = 0;
    this.block.wave[0] = 0;
    this.block.feedback[0] = this.feedback.value;
    this.block.vibrato[0] = this.vibrato.value;
    this.block.tremolo[0] = this.tremolo.value;
    this.block.fadeSamples[0] = this.delay.value;
  }

  process(outL: Float32Array, outR: Float32Array, from: number, to: number): void {
    const block = this.block;
    while (from < to) {
      // A live routing change has different weights at each frame of the crossfade.
      const ramp = this.ramp > 0 ? this.rampWeights : undefined;
      const count = Math.min(MAX_BLOCK, to - from, ramp ? this.ramp : MAX_BLOCK);
      if (ramp) {
        for (let j = 0; j < this.weights.length; j++) {
          let weight = this.weights[j]!;
          const target = this.route[j]!;
          for (let i = 0; i < count; i++) {
            weight += (target - weight) / (this.ramp - i);
            ramp[j]![i] = weight;
          }
          this.weights[j] = weight;
        }
        this.ramp -= count;
      }
      for (let i = 0; i < count; i++) {
        block.wave[i] = this.lfo.next();
        block.feedback[i] = this.feedback.next();
        block.vibrato[i] = this.vibrato.next();
        block.tremolo[i] = this.tremolo.next();
        block.fadeSamples[i] = this.delay.next();
      }
      this.lastFrame = count - 1;
      block.prepare(count);
      this.sumL.fill(0, 0, count);
      this.sumR.fill(0, 0, count);
      for (let j = 0; j < this.slots.length; j++) {
        const slot = this.slots[j]!;
        if (slot.active) slot.mix(this.weights, block, count, this.sumL, this.sumR, ramp);
      }
      for (let i = 0; i < count; i++) {
        const fc = this.tone.next();
        if (fc !== this.cutoff) {
          this.filterL.setCutoff(fc);
          this.filterR.setCutoff(fc);
          this.cutoff = fc;
        }
        const gain = this.gain.next();
        outL[from + i] = limit(this.filterL.lp(this.sumL[i]!) * gain);
        outR[from + i] = limit(this.filterR.lp(this.sumR[i]!) * gain);
      }
      from += count;
    }
  }
}

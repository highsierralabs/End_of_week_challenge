// One voice renders a block per operator, from operator four down to one, so each modulator's
// output is ready before its carriers run. Offsets are in cycles and a full edge adds four radians.

import { midiToHz } from '../../contracts/music';
import { MAX_BLOCK } from '../../contracts/dsp';
import { Adsr, centsToRatio, clamp, flush, panLeft, panRight, Smoother, TAU } from '../core';
import { FIXED_RATIO, type OperatorPatch } from './params';

const INDEX = 4 / TAU;
const FEEDBACK_INDEX = 0.8 / TAU;
const TABLE_SIZE = 2048;
const sine = new Float64Array(TABLE_SIZE + 1);
for (let i = 0; i < TABLE_SIZE; i++) sine[i] = Math.sin(i * TAU / TABLE_SIZE);

// Masking wraps negative phase modulation too. The duplicate zero at the end closes the last interval.
function sineAt(cycles: number): number {
  const position = cycles * TABLE_SIZE;
  const whole = Math.floor(position);
  const i = whole & (TABLE_SIZE - 1);
  const a = sine[i]!;
  return a + (position - whole) * (sine[i + 1]! - a);
}

class Operator {
  private phase = 0;
  private previous = 0;
  private older = 0;
  private step = 0;
  private level = 0;
  private band = 0;
  private smoothing = false;
  private readonly env: Adsr;
  private readonly hz: Smoother;
  private readonly gain: Smoother;
  private readonly bandwidth: Smoother;
  private passedAttack = false;
  private percussive = false;
  readonly samples = new Float64Array(MAX_BLOCK);
  readonly modulation = new Float64Array(MAX_BLOCK);
  finished = true;
  muted = false;

  constructor(private readonly rate: number) {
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
      this.phase = this.previous = this.older = 0;
      this.step = hz / this.rate;
      this.level = gain;
      this.muted = gain === 0;
      this.band = bandwidth * bandwidth;
      this.smoothing = false;
      this.env.reset();
      this.env.gate(true);
      this.passedAttack = false;
      this.finished = false;
    } else {
      this.hz.set(hz);
      this.gain.set(gain);
      this.bandwidth.set(bandwidth * bandwidth);
      this.smoothing = true;
    }
  }

  release(): void {
    this.env.gate(false);
  }

  render(offsets: Float64Array, pitch: Float64Array, feedback: Float64Array | undefined, count: number): void {
    let phase = this.phase, previous = this.previous, older = this.older;
    let i = 0;
    for (; i < count; i++) {
      if (this.smoothing) {
        this.level = this.gain.next();
        this.muted = this.level === 0;
        this.step = this.hz.next() / this.rate;
        this.band = this.bandwidth.next();
        this.smoothing = !(this.gain.isSettled() && this.hz.isSettled() && this.bandwidth.isSettled());
      }
      let amplitude = this.env.next();
      if (amplitude === 1) this.passedAttack = true;
      // A held zero-sustain ADSR approaches zero asymptotically. Retire it at -100 dB.
      if (this.percussive && this.passedAttack && amplitude > 0 && amplitude < 1e-5) {
        this.env.reset();
        amplitude = 0;
      }
      if (this.env.idle) {
        this.finished = true;
        break;
      }
      const pm = feedback ? (previous + older) * feedback[i]! * FEEDBACK_INDEX : offsets[i]!;
      const sample = this.muted ? 0 : sineAt(phase + pm * this.band) * amplitude * this.level;
      if (feedback) {
        older = previous;
        previous = flush(sample);
      }
      this.samples[i] = sample;
      this.modulation[i] = sample * this.band * INDEX;
      const next = phase + this.step * pitch[i]!;
      phase = next - Math.floor(next);
    }
    this.phase = phase;
    this.previous = previous;
    this.older = older;
    if (i < count) {
      this.samples.fill(0, i, count);
      this.modulation.fill(0, i, count);
    }
  }
}

// All voices share the same modulation timeline, including when an event splits a block.
export class ModulationBlock {
  readonly wave = new Float64Array(MAX_BLOCK);
  readonly vibrato = new Float64Array(MAX_BLOCK);
  readonly tremolo = new Float64Array(MAX_BLOCK);
  readonly fadeSamples = new Float64Array(MAX_BLOCK);
  readonly feedback = new Float64Array(MAX_BLOCK);
  readonly pitchRatio = new Float64Array(MAX_BLOCK);
  readonly amplitude = new Float64Array(MAX_BLOCK);
  longestFade = 0;

  // Once a voice's fade-in has elapsed it can use the same pitch and amplitude as every held note.
  prepare(count: number): void {
    let longest = 0;
    for (let i = 0; i < count; i++) {
      this.pitchRatio[i] = vibratoRatio(this.wave[i]! * this.vibrato[i]!);
      this.amplitude[i] = 1 - 0.5 * (1 - this.wave[i]!) * this.tremolo[i]!;
      longest = Math.max(longest, this.fadeSamples[i]!);
    }
    this.longestFade = longest;
  }
}

// Within the one-semitone vibrato range the fourth-order exponential stays within 6e-9 of the ratio.
function vibratoRatio(cents: number): number {
  const x = cents * (Math.LN2 / 1200);
  return 1 + x * (1 + x * (0.5 + x * (1 / 6 + x / 24)));
}

export class Voice {
  private readonly ops: Operator[];
  private readonly panL: Smoother;
  private readonly panR: Smoother;
  private readonly offsets = new Float64Array(MAX_BLOCK);
  private readonly pitchRatios = new Float64Array(MAX_BLOCK);
  private readonly tremolo = new Float64Array(MAX_BLOCK);
  readonly bufferL = new Float64Array(MAX_BLOCK);
  readonly bufferR = new Float64Array(MAX_BLOCK);
  private age = 0;
  private velocity = 0;
  pitch = -1;
  released = false;
  order = 0;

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
    this.age = 0;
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

  render(w: Float64Array, m: ModulationBlock, count: number, ramp?: readonly Float64Array[]): void {
    let pitch = m.pitchRatio, amplitude = m.amplitude;
    if (this.age < m.longestFade) {
      pitch = this.pitchRatios;
      amplitude = this.tremolo;
      for (let i = 0; i < count; i++) {
        const delay = m.fadeSamples[i]!;
        const fade = delay <= 0 ? 1 : Math.min(1, (this.age + i) / delay);
        pitch[i] = vibratoRatio(m.wave[i]! * m.vibrato[i]! * fade);
        amplitude[i] = 1 - 0.5 * (1 - m.wave[i]!) * m.tremolo[i]! * fade;
      }
    }
    this.age += count;
    this.bufferL.fill(0, 0, count);
    // A finished source keeps its old buffer. Only read sources rendered during this span.
    let rendered = 0;
    for (let n = 3; n >= 0; n--) {
      const op = this.ops[n]!;
      if (op.finished) continue;
      this.offsets.fill(0, 0, count);
      for (let source = 3; source > n; source--) {
        const edge = source * (source - 1) / 2 + n;
        const weight = w[edge]!;
        if ((!ramp && weight === 0) || !(rendered & (1 << source))) continue;
        const signal = this.ops[source]!.modulation;
        const changing = ramp?.[edge];
        for (let i = 0; i < count; i++) {
          this.offsets[i] = this.offsets[i]! + signal[i]! * (changing ? changing[i]! : weight);
        }
      }
      op.render(this.offsets, pitch, n === 3 ? m.feedback : undefined, count);
      rendered |= 1 << n;
      const weight = w[6 + n]!;
      const changing = ramp?.[6 + n];
      if (weight !== 0 || changing) {
        for (let i = 0; i < count; i++) {
          this.bufferL[i] = this.bufferL[i]! + op.samples[i]! * (changing ? changing[i]! : weight);
        }
      }
    }
    const moving = !this.panL.isSettled() || !this.panR.isSettled();
    const left = this.panL.value, right = this.panR.value;
    for (let i = 0; i < count; i++) {
      const mono = this.bufferL[i]! * amplitude[i]!;
      this.bufferL[i] = mono * (moving ? this.panL.next() : left);
      this.bufferR[i] = mono * (moving ? this.panR.next() : right);
    }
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

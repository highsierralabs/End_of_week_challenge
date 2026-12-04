// Eight unequal feedback paths form the plate. The normalized Hadamard transform preserves
// energy, so each path's traversal time sets its loss for the requested decay.
import { MAX_BLOCK } from '../../contracts/dsp';
import { Allpass, DelayLine } from '../core';
import { hashUnit } from '../core/rng';
import * as math from '../core/math';
import { Sweep } from './modulation';
import { controls as p } from './params';
import { pole, Send } from './unit';

const { flush, lerp } = math;

const SECONDS = [0.02419, 0.02843, 0.03271, 0.03781, 0.04153, 0.04697, 0.05279, 0.05939];
const NORMALIZE = 1 / Math.sqrt(8);

class Diffuser {
  readonly output = new Float64Array(MAX_BLOCK);
  private bass = 0;
  private readonly pre: DelayLine;
  private readonly short: Allpass;
  private readonly long: Allpass;

  constructor(sr: number, left: boolean) {
    this.pre = new DelayLine(sr * 0.15);
    this.short = new Allpass(Math.round(sr * (left ? 0.00373 : 0.00431)));
    this.long = new Allpass(Math.round(sr * (left ? 0.00979 : 0.01123)));
  }

  process(input: Float64Array, cut: Float64Array, pre: Float64Array, count: number): void {
    for (let i = 0; i < count; i++) {
      const x = input[i]!;
      this.bass = flush(lerp(this.bass, x, cut[i]!));
      this.pre.write(x - this.bass);
      this.output[i] = this.long.process(this.short.process(this.pre.read(pre[i]!), 0.67), -0.61) * NORMALIZE;
    }
  }

  reset(): void {
    this.bass = 0;
    this.pre.clear();
    this.short.clear();
    this.long.clear();
  }
}

export class PlateReverb extends Send {
  private readonly size = this.control(p.size, v => 0.56 + 0.81 * v, 220);
  private readonly decay = this.control(p.decay);
  private readonly damp = this.control(p.damp);
  private readonly predelay = this.control(p.predelay, v => v * this.sr / 1000, 100);
  private readonly lowCut = this.control(p.lowCut, hz => pole(hz, this.sr));
  private readonly level = this.control(p.reverbLevel);
  private readonly left = new Diffuser(this.sr, true);
  private readonly right = new Diffuser(this.sr, false);
  private readonly lines = SECONDS.map(s => new DelayLine(this.sr * s * 1.4 + 16));
  private readonly lows = new Float64Array(8);
  private readonly lowGain = new Float64Array(8);
  private readonly highGain = new Float64Array(8);
  private readonly times = Float64Array.from(SECONDS, s => s * this.sr);
  private readonly taps = new Float64Array(8);
  private readonly crossover = pole(4200, this.sr);
  private readonly modA = new Sweep(this.sr, 0.57);
  private readonly modB = new Sweep(this.sr, 0.81);
  private lastSize = -1;
  private lastDecay = -1;
  private lastDamp = -1;
  private count = 0;

  constructor(sr: number, private readonly seed = 0) {
    super(sr, Math.ceil(sr * 0.21));
    this.reset();
  }

  private updateLoss(i: number): void {
    const size = this.size.samples[i]!;
    const decay = this.decay.samples[i]!;
    const damp = this.damp.samples[i]!;
    // Faster treble loss shortens the broadband energy slope. Compensate at the bass end
    // so the decay knob follows the measured full-band tail across damping settings.
    const bassDecay = decay * (1 + 0.20 * Math.sqrt(damp));
    for (let j = 0; j < 8; j++) {
      const loss = -3 * SECONDS[j]! * size / bassDecay;
      this.lowGain[j] = 10 ** loss;
      this.highGain[j] = 10 ** (loss * (1 + 3.5 * damp));
    }
    this.lastSize = size;
    this.lastDecay = decay;
    this.lastDamp = damp;
  }

  protected render(count: number): void {
    this.left.process(this.inputL, this.lowCut.samples, this.predelay.samples, count);
    this.right.process(this.inputR, this.lowCut.samples, this.predelay.samples, count);
    this.modA.fill(count);
    this.modB.fill(count);
    for (let i = 0; i < count; i++) {
      const a = this.left.output[i]!;
      const b = this.right.output[i]!;
      const size = this.size.samples[i]!;
      const decay = this.decay.samples[i]!;
      const damp = this.damp.samples[i]!;
      if (this.count === 0 && (size !== this.lastSize || decay !== this.lastDecay || damp !== this.lastDamp)) {
        this.updateLoss(i);
      }
      this.count = (this.count + 1) & 31;

      const motionA = this.modA.samples[i]! * this.sr * 0.00037;
      const motionB = this.modB.samples[i]! * this.sr * 0.00029;
      let outL = 0;
      let outR = 0;
      let activity = Math.max(Math.abs(a), Math.abs(b));
      const taps = this.taps;
      for (let j = 0; j < 8; j++) {
        const motion = j === 0 ? motionA : j === 5 ? motionB : 0;
        const x = this.lines[j]!.readCubic(this.times[j]! * size + motion - 1);
        outL += (j & 2) ? -x : x;
        outR += (j & 4) ? -x : x;
        const low = flush(lerp(this.lows[j]!, x, this.crossover));
        this.lows[j] = low;
        taps[j] = low * this.lowGain[j]! + (x - low) * this.highGain[j]!;
        activity = Math.max(activity, Math.abs(x));
      }
      // Each butterfly stage doubles the number of paths mixed into each line.
      for (let span = 1; span < 8; span *= 2) {
        for (let base = 0; base < 8; base += 2 * span) {
          for (let j = base; j < base + span; j++) {
            const x = taps[j]!;
            const y = taps[j + span]!;
            taps[j] = x + y;
            taps[j + span] = x - y;
          }
        }
      }
      for (let j = 0; j < 8; j++) {
        const input = ((j & 1) ? -a : a) + ((j === 1 || j === 2 || j === 4 || j === 7) ? -b : b);
        this.lines[j]!.write(flush(input + taps[j]! * NORMALIZE));
      }
      const gain = this.level.samples[i]! * NORMALIZE;
      this.wetL[i] = outL * gain;
      this.wetR[i] = outR * gain;
      this.activity[i] = activity;
    }
  }

  override reset(): void {
    super.reset();
    this.left.reset();
    this.right.reset();
    for (const line of this.lines) line.clear();
    this.taps.fill(0);
    this.lows.fill(0);
    this.modA.reset(hashUnit(this.seed, 4));
    this.modB.reset(hashUnit(this.seed, 5));
    this.lastSize = -1;
    this.count = 0;
  }
}

// The ensemble reads two moving taps from each input. Opposite excursions keep a mono send wide,
// and both taps meet at the same fixed delay when depth reaches zero.
import { DelayLine } from '../core';
import { hashUnit } from '../core/rng';
import * as math from '../core/math';
import { Sweep } from './modulation';
import { controls as p } from './params';
import { pole, Send } from './unit';

const { flush, lerp } = math;

export class Chorus extends Send {
  private readonly rate = this.control(p.rate);
  private readonly depth = this.control(p.depth, v => v * this.sr * 0.0038);
  private readonly voiceBlend = this.control(p.chorusMode, mode => mode === 2 ? 0.5 : mode);
  private readonly tone = this.control(p.chorusTone, v => pole(1800 + 11000 * v, this.sr));
  private readonly level = this.control(p.chorusLevel);
  private readonly l = new DelayLine(this.sr * 0.018);
  private readonly r = new DelayLine(this.sr * 0.018);
  private readonly centre = Math.round(this.sr * 0.0105);
  private readonly slow = new Sweep(this.sr, this.rate.samples);
  private readonly fast = new Sweep(this.sr, this.rate.samples, 1.43);
  private readonly low = new Float64Array(2);

  constructor(sr: number, private readonly seed = 0) {
    super(sr, Math.ceil(sr * 0.022));
    this.reset();
  }

  protected render(count: number): void {
    this.slow.fill(count);
    this.fast.fill(count);
    this.channel(0, this.l, this.inputL, this.wetL, count);
    this.channel(1, this.r, this.inputR, this.wetR, count);
  }

  private channel(side: number, line: DelayLine, input: Float64Array, wet: Float64Array, count: number): void {
    let low = this.low[side]!;
    const sign = side === 0 ? 1 : -1;
    for (let i = 0; i < count; i++) {
      const depth = sign * this.depth.samples[i]!;
      const a = depth * this.slow.samples[i]!;
      const b = depth * (0.25 + 0.73 * this.fast.samples[i]!);
      line.write(input[i]!);
      const x = lerp(line.readCubic(this.centre + a), line.readCubic(this.centre + b), this.voiceBlend.samples[i]!);
      low = flush(lerp(low, x, this.tone.samples[i]!));
      wet[i] = low * this.level.samples[i]!;
      this.activity[i] = side === 0 ? Math.abs(low) : Math.max(this.activity[i]!, Math.abs(low));
    }
    this.low[side] = low;
  }

  override reset(): void {
    super.reset();
    this.l.clear();
    this.r.clear();
    this.slow.reset(hashUnit(this.seed, 0));
    this.fast.reset(hashUnit(this.seed, 1));
    this.low.fill(0);
  }
}

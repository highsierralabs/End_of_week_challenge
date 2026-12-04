// The ensemble reads two moving taps from each input. Opposite excursions keep a mono send wide,
// and both taps meet at the same fixed delay when depth reaches zero.
import { DelayLine, flush, hashUnit, lerp, SineOsc } from '../core';
import { controls as p } from './params';
import { pole, Send } from './unit';

export class Chorus extends Send {
  private readonly rate = this.control(p.rate);
  private readonly depth = this.control(p.depth, v => v * this.sr * 0.0038);
  private readonly voiceBlend = this.control(p.chorusMode, mode => mode === 2 ? 0.5 : mode);
  private readonly tone = this.control(p.chorusTone, v => pole(1800 + 11000 * v, this.sr));
  private readonly level = this.control(p.chorusLevel);
  private readonly l = new DelayLine(this.sr * 0.018);
  private readonly r = new DelayLine(this.sr * 0.018);
  private readonly centre = Math.round(this.sr * 0.0105);
  private readonly slow = new SineOsc(this.sr);
  private readonly fast = new SineOsc(this.sr);
  private lpL = 0;
  private lpR = 0;

  constructor(sr: number, private readonly seed = 0) {
    super(sr, Math.ceil(sr * 0.022));
    this.reset();
  }

  protected tick(l: number, r: number): number {
    const rate = this.rate.next();
    this.slow.setFreq(rate);
    this.fast.setFreq(rate * 1.43);
    const base = this.centre;
    const depth = this.depth.next();
    const a = depth * this.slow.next();
    const b = depth * (0.25 + 0.73 * this.fast.next());
    this.l.write(l);
    this.r.write(r);
    const blend = this.voiceBlend.next();
    const x = lerp(this.l.readCubic(base + a), this.l.readCubic(base + b), blend);
    const y = lerp(this.r.readCubic(base - a), this.r.readCubic(base - b), blend);
    const tone = this.tone.next();
    this.lpL = flush(lerp(this.lpL, x, tone));
    this.lpR = flush(lerp(this.lpR, y, tone));
    const level = this.level.next();
    this.wetL = this.lpL * level;
    this.wetR = this.lpR * level;
    return Math.max(Math.abs(this.lpL), Math.abs(this.lpR));
  }

  override reset(): void {
    super.reset();
    this.l.clear();
    this.r.clear();
    this.slow.reset(hashUnit(this.seed, 0));
    this.fast.reset(hashUnit(this.seed, 1));
    this.lpL = this.lpR = 0;
  }
}

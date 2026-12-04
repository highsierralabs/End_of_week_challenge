// The tape echo uses two read heads during a time change. A new request waits for the current
// crossfade to finish so rapid tempo changes never disconnect a head while it is audible.
import { BPM_MAX, BPM_MIN } from '../../contracts/music';
import { clampParam } from '../../contracts/params';
import { DelayLine } from '../core';
import { hashUnit } from '../core/rng';
import * as math from '../core/math';
import { Sweep } from './modulation';
import { controls as p } from './params';
import { pole, Send } from './unit';

const { clamp, fastTanh, flush, lerp } = math;

const BEATS = [0.25, 1 / 3, 0.5, 0.75, 1, 1.5, 2] as const;

class RepeatFilter {
  private low = 0;
  private bass = 0;

  process(x: number, lp: number, hp: number): number {
    this.low = flush(lerp(this.low, x, lp));
    this.bass = flush(lerp(this.bass, this.low, hp));
    return 2 * fastTanh(0.5 * (this.low - this.bass));
  }

  reset(): void { this.low = this.bass = 0; }
}

export class TapeDelay extends Send {
  private readonly feedback = this.control(p.feedback);
  private readonly tone = this.control(p.delayTone);
  private readonly wobble = this.control(p.wobble);
  private readonly ping = this.control(p.delayMode);
  private readonly level = this.control(p.delayLevel);
  private readonly l = new DelayLine(this.sr * 2.01);
  private readonly r = new DelayLine(this.sr * 2.01);
  private readonly filterL = new RepeatFilter();
  private readonly filterR = new RepeatFilter();
  private readonly wow = new Sweep(this.sr, 0.49);
  private readonly flutter = new Sweep(this.sr, 6.17);
  private bpm = 120;
  private division = p.time.def;
  private requested = this.sr * 0.25;
  private current = this.requested;
  private incoming = this.requested;
  private fade = 0;
  private readonly fadeFrames = Math.max(1, Math.round(this.sr * 0.025));
  private lastTone = -1;
  private lp = 0;
  private hp = 0;

  constructor(sr: number, private readonly seed = 0) {
    super(sr, Math.ceil(sr * 2.02));
    this.reset();
  }

  setTempo(bpm: number): void {
    this.bpm = Number.isFinite(bpm) ? clamp(bpm, BPM_MIN, BPM_MAX) : 120;
    this.updateTime();
  }

  override setParam(id: string, value: number): void {
    if (id === p.time.id) {
      this.division = clampParam(p.time, value);
      this.updateTime();
    } else super.setParam(id, value);
  }

  private updateTime(): void {
    this.requested = this.sr * 60 / this.bpm * BEATS[this.division]!;
    if (!this.running) {
      this.current = this.incoming = this.requested;
      this.fade = 0;
    }
  }

  protected render(count: number): void {
    // Shape the injected signal separately from the recirculating signal.
    for (let i = 0; i < count; i++) {
      const l = this.inputL[i]!;
      const r = this.inputR[i]!;
      const ping = this.ping.samples[i]!;
      this.wetL[i] = 2 * fastTanh(0.5 * lerp(l, (l + r) * 0.5, ping));
      this.wetR[i] = 2 * fastTanh(0.5 * r * (1 - ping));
    }
    this.wow.fill(count);
    this.flutter.fill(count);
    this.echo(count);
  }

  private echo(count: number): void {
    for (let i = 0; i < count; i++) {
      const motion = this.wobble.samples[i]! * this.sr * (0.0015 * this.wow.samples[i]! + 0.00015 * this.flutter.samples[i]!);
      if (this.fade === 0 && this.current !== this.requested) {
        this.incoming = this.requested;
        this.fade = this.fadeFrames;
      }
      // Reading before writing makes the newest sample one frame old.
      let x = this.l.read(this.current + motion - 1);
      let y = this.r.read(this.current - motion - 1);
      if (this.fade > 0) {
        const blend = 1 - this.fade / this.fadeFrames;
        x = lerp(x, this.l.read(this.incoming + motion - 1), blend);
        y = lerp(y, this.r.read(this.incoming - motion - 1), blend);
        if (--this.fade === 0) this.current = this.incoming;
      }
      const tone = this.tone.samples[i]!;
      if (tone !== this.lastTone) {
        this.lastTone = tone;
        this.lp = pole(1000 + 13000 * tone * tone, this.sr);
        this.hp = pole(24 + 140 * (1 - tone), this.sr);
      }
      const a = this.filterL.process(x, this.lp, this.hp);
      const b = this.filterR.process(y, this.lp, this.hp);
      const ping = this.ping.samples[i]!;
      const feedback = this.feedback.samples[i]!;
      this.l.write(flush(this.wetL[i]! + feedback * lerp(a, b, ping)));
      this.r.write(flush(this.wetR[i]! + feedback * lerp(b, a, ping)));
      const level = this.level.samples[i]!;
      this.wetL[i] = x * level;
      this.wetR[i] = y * level;
      this.activity[i] = Math.max(Math.abs(x), Math.abs(y), Math.abs(a), Math.abs(b));
    }
  }

  override reset(): void {
    super.reset();
    this.l.clear();
    this.r.clear();
    this.filterL.reset();
    this.filterR.reset();
    this.wow.reset(hashUnit(this.seed, 2));
    this.flutter.reset(hashUnit(this.seed, 3));
    this.fade = 0;
    this.current = this.incoming = this.requested;
    this.lastTone = -1;
  }
}

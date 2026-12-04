// The master processors share a stereo detector where gain must track between channels. Their
// process methods run in place, so the limiter's look-ahead is the only dry-path latency.
import { MAX_BLOCK } from '../../contracts/dsp';
import * as math from '../core/math';
import { controls as p } from './params';
import * as unit from './unit';

const { finite, pole, sample, Unit } = unit;
const { clamp, dbToGain, flush, gainToDb, lerp, softClip } = math;

// Round downward to a representable bus sample so even the Float32 store respects -0.3 dBFS.
const CEILING = Math.fround(dbToGain(-0.3) - 0.00000003);

abstract class Master extends Unit {
  protected rested = true;

  protected abstract render(l: Float32Array, r: Float32Array, from: number, to: number): void;

  process(l: Float32Array, r: Float32Array, from: number, to: number): void {
    while (from < to) {
      const end = Math.min(to, from + MAX_BLOCK);
      this.running = true;
      this.prepare(end - from);
      if (this.rested) {
        let first = from;
        while (first < end && l[first] === 0 && r[first] === 0) first++;
        if (first === end) {
          from = end;
          continue;
        }
      }
      this.render(l, r, from, end);
      from = end;
    }
  }

  override reset(): void {
    super.reset();
    this.rested = true;
  }
}

export class GlueCompressor extends Master {
  private readonly amount = this.control(p.amount);
  private readonly attack = this.control(p.attack, ms => -Math.expm1(-1000 / (ms * this.sr)));
  private readonly release = this.control(p.release, ms => -Math.expm1(-1000 / (ms * this.sr)));
  private readonly detectorFall = Math.exp(-1 / (this.sr * 0.012));
  private envelope = 0;
  private reduction = 0;

  gainReduction(): number { return this.reduction * this.amount.value; }

  protected render(l: Float32Array, r: Float32Array, from: number, to: number): void {
    for (let i = from; i < to; i++) {
      const x = finite(l[i]!);
      const y = finite(r[i]!);
      const amount = this.amount.samples[i - from]!;
      const attack = this.attack.samples[i - from]!;
      const release = this.release.samples[i - from]!;
      this.envelope = flush(Math.max(Math.abs(x), Math.abs(y), this.envelope * this.detectorFall));
      if (amount === 0) {
        this.reduction = 0;
        l[i] = x;
        r[i] = y;
        continue;
      }
      const over = gainToDb(this.envelope) + 5 + 19 * amount;
      // The quadratic joins unity slope to the compressed slope across a 6 dB knee.
      const knee = over <= -3 ? 0 : over >= 3 ? over : (over + 3) ** 2 / 12;
      const target = -knee * (1 - 1 / (1 + 3 * amount));
      // Passing a merged attack/release coefficient boxed one number per sample in the heap probe.
      if (target < this.reduction) this.reduction = lerp(this.reduction, target, attack);
      else this.reduction = lerp(this.reduction, target, release / (1 - 0.08 * this.reduction));
      if (this.reduction > -1e-8) this.reduction = 0;
      // Scaling the wet gain by amount also brings the release history smoothly to bypass.
      const gain = dbToGain(amount * (this.reduction + 3));
      l[i] = sample(x * gain);
      r[i] = sample(y * gain);
    }
    this.rested = this.envelope === 0 && this.reduction === 0;
  }

  override reset(): void {
    super.reset();
    this.envelope = this.reduction = 0;
  }
}

// Removing the output at the bias point keeps silence at zero.
const BIAS_OUTPUT = softClip(0.03);
const TAPE_SCALE = CEILING / (1 + BIAS_OUTPUT);

class TapeChannel {
  private bass = 0;
  private trebleFilter = 0;
  private envelope = 0;
  private readonly bassPole: number;
  private readonly levelPole: number;

  constructor(sr: number) {
    this.bassPole = pole(90, sr);
    this.levelPole = pole(12, sr);
  }

  process(bus: Float32Array, drives: Float64Array, tones: Float64Array, from: number, to: number): void {
    for (let i = from; i < to; i++) {
      const x = finite(bus[i]!);
      const drive = drives[i - from]!;
      this.bass = flush(lerp(this.bass, x, this.bassPole));
      this.envelope = flush(lerp(this.envelope, Math.min(1, Math.abs(x)), this.levelPole));
      const input = (x + 0.09 * this.bass) * (1 + 0.31 * drive);
      const coloured = (softClip(input + 0.03) - BIAS_OUTPUT) * TAPE_SCALE;
      this.trebleFilter = flush(lerp(this.trebleFilter, coloured, tones[i - from]!));
      const wet = lerp(coloured, this.trebleFilter, 0.15 + 0.65 * this.envelope);
      bus[i] = sample(drive === 0 ? x : (1 - drive) * x + drive * wet);
    }
  }

  get rested(): boolean { return this.bass === 0 && this.trebleFilter === 0 && this.envelope === 0; }

  reset(): void { this.bass = this.trebleFilter = this.envelope = 0; }
}

export class TapeSaturator extends Master {
  private readonly drive = this.control(p.drive);
  private readonly tone = this.control(p.tapeTone, v => pole(2400 + 14500 * v, this.sr));
  private readonly left = new TapeChannel(this.sr);
  private readonly right = new TapeChannel(this.sr);

  protected render(l: Float32Array, r: Float32Array, from: number, to: number): void {
    this.left.process(l, this.drive.samples, this.tone.samples, from, to);
    this.right.process(r, this.drive.samples, this.tone.samples, from, to);
    this.rested = this.left.rested && this.right.rested;
  }

  override reset(): void {
    super.reset();
    this.left.reset();
    this.right.reset();
  }
}

export class Limiter extends Master {
  readonly latency = Math.max(1, Math.round(0.0015 * this.sr));
  private readonly gain = this.control(p.gain, dbToGain);
  private readonly release = -Math.expm1(-1 / (0.1 * this.sr));
  private readonly l = new Float64Array(this.latency);
  private readonly r = new Float64Array(this.latency);
  // A decreasing deque retains the stereo maximum over the inclusive look-ahead window.
  private readonly capacity = this.latency + 2;
  private readonly peaks = new Float64Array(this.capacity);
  private readonly times = new Float64Array(this.capacity);
  private head = 0;
  private tail = 0;
  private frame = 0;
  private pos = 0;
  private held = 1;
  private readonly gains = new Float64Array(this.latency + 1);
  private gainPos = 0;
  private prefix = 0;
  private applied = 1;
  private pending = 0;

  constructor(sr: number) {
    super(sr);
    this.reset();
  }

  private windowPeak(value: number): number {
    const cap = this.capacity;
    if (this.head !== this.tail && this.times[this.head]! < this.frame - this.latency) {
      this.head = (this.head + 1) % cap;
    }
    while (this.head !== this.tail) {
      const last = (this.tail + cap - 1) % cap;
      if (this.peaks[last]! > value) break;
      this.tail = last;
    }
    this.peaks[this.tail] = value;
    this.times[this.tail] = this.frame++;
    this.tail = (this.tail + 1) % cap;
    return this.peaks[this.head]!;
  }

  protected render(l: Float32Array, r: Float32Array, from: number, to: number): void {
    for (let i = from; i < to; i++) {
      const gain = this.gain.samples[i - from]!;
      const x = gain * finite(l[i]!);
      const y = gain * finite(r[i]!);
      if (x !== 0 || y !== 0) this.pending = this.latency;
      else if (this.pending > 0) this.pending--;
      const max = this.windowPeak(Math.max(Math.abs(x), Math.abs(y)));
      const safe = max > CEILING ? CEILING / max : 1;
      this.held = safe <= this.held ? safe : lerp(this.held, safe, this.release);
      if (safe === 1 && this.held > 1 - 1e-10) this.held = 1;
      // Every gain in this moving average covers the sample leaving the delay. Its mean
      // therefore stays safe and spreads a sudden attack over the entire look-ahead.
      // Summing two positive partial windows avoids losing a tiny gain after a huge impulse.
      // The unconsumed part of the previous window is stored as suffix sums.
      this.prefix += this.held;
      const remaining = this.gainPos + 1 < this.gains.length ? this.gains[this.gainPos + 1]! : 0;
      const average = (this.prefix + remaining) / this.gains.length;
      this.gains[this.gainPos] = this.held;
      if (++this.gainPos === this.gains.length) {
        for (let j = this.gains.length - 2; j >= 0; j--) this.gains[j] = this.gains[j]! + this.gains[j + 1]!;
        this.gainPos = 0;
        this.prefix = 0;
      }
      this.applied = average > 1 - 1e-12 ? 1 : Math.max(0, average);
      l[i] = clamp(this.l[this.pos]! * this.applied, -CEILING, CEILING);
      r[i] = clamp(this.r[this.pos]! * this.applied, -CEILING, CEILING);
      this.l[this.pos] = x;
      this.r[this.pos] = y;
      this.pos = (this.pos + 1) % this.latency;
    }
    this.rested = this.pending === 0 && this.applied === 1 && this.held === 1;
  }

  gainReduction(): number { return gainToDb(this.applied); }

  override reset(): void {
    super.reset();
    this.l.fill(0);
    this.r.fill(0);
    this.peaks.fill(0);
    this.times.fill(0);
    for (let j = 0; j < this.gains.length; j++) this.gains[j] = this.gains.length - j;
    this.prefix = 0;
    this.head = this.tail = this.pos = this.gainPos = this.frame = 0;
    this.held = this.applied = 1;
    this.pending = 0;
  }
}

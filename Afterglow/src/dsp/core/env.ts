// Envelopes: an ADSR for synth voices and a one-shot attack-decay envelope for drums.
// Before changing anything here, know that every stage continues from the current level (no
// resets to zero), which is what makes retriggers click-free, and that times are defined as:
// attack = time to reach 1 from 0, decay and release = time for the remaining distance to fall by
// 60 dB. Presets are voiced against those definitions. Each `render` is the block form of `next`
// and must give the same numbers (tests/dsp/core/block.test.ts).

const LN_1000 = Math.log(1000);
/** A decay this close to the sustain level has arrived (-400 dB); see Adsr.next. */
const SNAP = 1e-20;
/** Below this an envelope counts as silent and goes idle (-80 dB). */
const IDLE_LEVEL = 1e-4;
/** The attack aims past 1 so its curve is near-linear but still rounded, as analog attacks are. */
const ATTACK_TARGET = 1.3;
const ATTACK_LN = Math.log(ATTACK_TARGET / (ATTACK_TARGET - 1));

const IDLE = 0;
const ATTACK = 1;
const DECAY = 2;
const RELEASE = 3;

/**
 * ADSR with an exponential decay and release and a near-linear attack. Minimum times are 0.5 ms
 * for the attack and 1 ms for decay and release, so no stage can click on its own.
 */
export class Adsr {
  private readonly sampleRate: number;
  private stage = IDLE;
  private level = 0;
  private attackCoef = 0;
  private decayCoef = 0;
  private releaseCoef = 0;
  private sustain = 1;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    this.set(0.005, 0.2, 0.7, 0.3);
  }

  /** Times in seconds; sustain 0..1. Safe to call while sounding. */
  set(attackS: number, decayS: number, sustain: number, releaseS: number): void {
    const sr = this.sampleRate;
    const a = Math.max(0.0005, attackS || 0) * sr;
    const d = Math.max(0.001, decayS || 0) * sr;
    const r = Math.max(0.001, releaseS || 0) * sr;
    this.attackCoef = Math.exp(-ATTACK_LN / a);
    this.decayCoef = Math.exp(-LN_1000 / d);
    this.releaseCoef = Math.exp(-LN_1000 / r);
    this.sustain = sustain > 0 ? (sustain < 1 ? sustain : 1) : 0;
  }

  /** Gate on starts the attack from the current level; gate off starts the release. */
  gate(on: boolean): void {
    if (on) this.stage = ATTACK;
    else if (this.stage !== IDLE) this.stage = RELEASE;
  }

  next(): number {
    switch (this.stage) {
      case ATTACK: {
        const l = ATTACK_TARGET + (this.level - ATTACK_TARGET) * this.attackCoef;
        if (l >= 1) {
          this.level = 1;
          this.stage = DECAY;
        } else this.level = l;
        break;
      }
      case DECAY: {
        // Snap once the remaining distance is negligible: with sustain 0 the plain recursion
        // would settle on a subnormal number, and everything multiplied by it would run slowly.
        const dl = this.level - this.sustain;
        this.level = dl > SNAP || dl < -SNAP ? this.sustain + dl * this.decayCoef : this.sustain;
        break;
      }
      case RELEASE:
        this.level *= this.releaseCoef;
        if (this.level < IDLE_LEVEL) {
          this.level = 0;
          this.stage = IDLE;
        }
        break;
      default:
        break;
    }
    return this.level;
  }

  /**
   * Write the next to - from levels into out[from, to): the same numbers as that many calls to
   * next(). The stage machine is written out here so nothing is boxed per sample.
   */
  render(out: Float32Array | Float64Array, from: number, to: number): void {
    let stage = this.stage;
    let level = this.level;
    if (stage === IDLE) {
      for (let i = from; i < to; i++) out[i] = level;
      return;
    }
    const sustain = this.sustain;
    const attackCoef = this.attackCoef;
    const decayCoef = this.decayCoef;
    const releaseCoef = this.releaseCoef;
    for (let i = from; i < to; i++) {
      if (stage === DECAY) {
        const dl = level - sustain;
        level = dl > SNAP || dl < -SNAP ? sustain + dl * decayCoef : sustain;
      } else if (stage === ATTACK) {
        const l = ATTACK_TARGET + (level - ATTACK_TARGET) * attackCoef;
        if (l >= 1) {
          level = 1;
          stage = DECAY;
        } else level = l;
      } else if (stage === RELEASE) {
        level *= releaseCoef;
        if (level < IDLE_LEVEL) {
          level = 0;
          stage = IDLE;
        }
      }
      out[i] = level;
    }
    this.stage = stage;
    this.level = level;
  }

  /** The level last returned by next(). */
  get value(): number {
    return this.level;
  }

  /** True when released (or never gated) and silent. */
  get idle(): boolean {
    return this.stage === IDLE;
  }

  reset(): void {
    this.stage = IDLE;
    this.level = 0;
  }
}

/**
 * One-shot envelope for drums: a linear attack (default 0, an instant jump) to the trigger
 * level, then an exponential decay that is 60 dB down after the decay time.
 */
export class DecayEnv {
  private readonly sampleRate: number;
  private stage = IDLE;
  private level = 0;
  private peak = 0;
  private attackSamples = 0;
  private attackStep = 0;
  private decayCoef = 0;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    this.setDecay(0.3);
  }

  /** Start from the current level (so a fast retrigger does not click unless attack is 0). */
  trigger(level = 1): void {
    this.peak = level > 0 ? level : 0;
    if (this.attackSamples >= 1) {
      this.attackStep = (this.peak - this.level) / this.attackSamples;
      this.stage = ATTACK;
    } else {
      this.level = this.peak;
      this.stage = DECAY;
    }
  }

  /** Time in seconds to fall 60 dB from the peak (minimum 1 ms). */
  setDecay(seconds: number): void {
    this.decayCoef = Math.exp(-LN_1000 / (Math.max(0.001, seconds || 0) * this.sampleRate));
  }

  /** Linear attack time in seconds; 0 jumps straight to the peak. */
  setAttack(seconds: number): void {
    this.attackSamples = Math.max(0, seconds || 0) * this.sampleRate;
  }

  next(): number {
    if (this.stage === ATTACK) {
      const l = this.level + this.attackStep;
      if ((this.attackStep >= 0 && l >= this.peak) || (this.attackStep < 0 && l <= this.peak)) {
        this.level = this.peak;
        this.stage = DECAY;
      } else this.level = l;
    } else if (this.stage === DECAY) {
      this.level *= this.decayCoef;
      if (this.level < IDLE_LEVEL) {
        this.level = 0;
        this.stage = IDLE;
      }
    }
    return this.level;
  }

  /** Write the next to - from levels into out[from, to): the same numbers as next() would return. */
  render(out: Float32Array | Float64Array, from: number, to: number): void {
    let stage = this.stage;
    let level = this.level;
    const peak = this.peak;
    const attackStep = this.attackStep;
    const decayCoef = this.decayCoef;
    for (let i = from; i < to; i++) {
      if (stage === ATTACK) {
        const l = level + attackStep;
        if ((attackStep >= 0 && l >= peak) || (attackStep < 0 && l <= peak)) {
          level = peak;
          stage = DECAY;
        } else level = l;
      } else if (stage === DECAY) {
        level *= decayCoef;
        if (level < IDLE_LEVEL) {
          level = 0;
          stage = IDLE;
        }
      }
      out[i] = level;
    }
    this.stage = stage;
    this.level = level;
  }

  get value(): number {
    return this.level;
  }

  get idle(): boolean {
    return this.stage === IDLE;
  }

  reset(): void {
    this.stage = IDLE;
    this.level = 0;
  }
}

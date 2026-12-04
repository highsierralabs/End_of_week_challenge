// One mixer strip: the instrument of one track, its render buffers, the notes the sequencer holds
// on it, and the path from instrument to master: low cut -> level and pan -> pump -> master sum and
// the three post-fader sends. The engine owns the strips; a strip owns no timing.
//
// Before changing: every gain here moves through a per-sample one-pole smoother (about 10 ms to
// settle), mute and solo included, so nothing a visitor does on the mixer can click. A new strip
// starts with its smoothers already at their targets (see `settle`), so the first note of a song
// is not faded in. A pitch on the instrument can be held by the sequencer and by a key played by
// hand at once (`held` and `live`); the instrument hears its noteOff only when the last of the
// two lets go (review finding 9).

import { type Instrument, type InstrumentDef, MAX_BLOCK, type ParamSpec, type TrackMix } from '../../contracts';

/** Seconds of the one-pole time constant used by every strip smoother: about 98% settled in 10 ms. */
export const SMOOTH_SECONDS = 0.0025;
/** The low cut is bypassed at or below this frequency (the bottom of the mix.lowCut range is 20 Hz). */
const LOW_CUT_BYPASS = 20.5;

/**
 * What every strip mixes into, and the per-block numbers they share. It is an object rather than
 * arguments on purpose: V8 boxes a floating-point argument passed to a call it does not inline,
 * which would allocate once per strip per block; a number stored in a field is updated in place.
 */
export class MixBus {
  n = MAX_BLOCK;
  /** duck.depth for this block. */
  depth = 0.8;
  readonly coef: number;
  readonly sampleRate: number;
  readonly pump = new Float32Array(MAX_BLOCK);
  readonly masterL = new Float32Array(MAX_BLOCK);
  readonly masterR = new Float32Array(MAX_BLOCK);
  readonly chL = new Float32Array(MAX_BLOCK);
  readonly chR = new Float32Array(MAX_BLOCK);
  readonly dlL = new Float32Array(MAX_BLOCK);
  readonly dlR = new Float32Array(MAX_BLOCK);
  readonly rvL = new Float32Array(MAX_BLOCK);
  readonly rvR = new Float32Array(MAX_BLOCK);

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    this.coef = 1 - Math.exp(-1 / (SMOOTH_SECONDS * sampleRate));
  }

  /** Zero the master and the sends for a new block. */
  clear(): void {
    this.masterL.fill(0);
    this.masterR.fill(0);
    this.chL.fill(0);
    this.chR.fill(0);
    this.dlL.fill(0);
    this.dlR.fill(0);
    this.rvL.fill(0);
    this.rvR.fill(0);
  }
}

export class Strip {
  readonly id: string;
  readonly def: InstrumentDef;
  readonly inst: Instrument;
  /** The seed the instrument was created with; a different one means a new instrument. */
  readonly seed: number;
  /** Spec index by parameter id, and the value last set on the instrument (NaN = never). */
  readonly paramIndex: ReadonlyMap<string, number>;
  readonly applied: Float64Array;
  readonly bufL = new Float32Array(MAX_BLOCK);
  readonly bufR = new Float32Array(MAX_BLOCK);
  /** 1 for each pitch the sequencer started and has not yet released. */
  readonly held = new Uint8Array(128);
  /** 1 for each pitch a key played by hand holds (live noteOn without its noteOff yet). */
  readonly live = new Uint8Array(128);
  /** Next event in the current section's compiled list. */
  cursor = 0;
  /** How far into the current block the instrument has rendered. */
  rendered = 0;
  /** Removed from the song: ramping to silence, then dropped. */
  fading = false;
  dead = false;
  /** Peak of the post-fader output since the last frame. */
  peak = 0;

  // Mix targets, already clamped.
  gainDb = -6;
  pan = 0;
  mute = false;
  solo = false;
  lowCut = 20;
  chorus = 0;
  delay = 0;
  reverb = 0;
  duck = 0;

  // Smoothed values.
  private gL = 0;
  private gR = 0;
  private sCh = 0;
  private sDl = 0;
  private sRv = 0;
  private sDuck = 0;
  private cutNow = 20;
  private ic1L = 0;
  private ic2L = 0;
  private ic1R = 0;
  private ic2R = 0;

  constructor(id: string, def: InstrumentDef, inst: Instrument, seed: number) {
    this.id = id;
    this.def = def;
    this.inst = inst;
    this.seed = seed;
    const index = new Map<string, number>();
    def.params.forEach((spec: ParamSpec, i) => index.set(spec.id, i));
    this.paramIndex = index;
    this.applied = new Float64Array(def.params.length).fill(Number.NaN);
  }

  /** Set one mix field from its clamped value. */
  setMix(field: keyof TrackMix, value: number): void {
    switch (field) {
      case 'gain': this.gainDb = value; break;
      case 'pan': this.pan = value; break;
      case 'mute': this.mute = value >= 0.5; break;
      case 'solo': this.solo = value >= 0.5; break;
      case 'lowCut': this.lowCut = value; break;
      case 'chorus': this.chorus = value; break;
      case 'delay': this.delay = value; break;
      case 'reverb': this.reverb = value; break;
      case 'duck': this.duck = value; break;
    }
  }

  /** Render the instrument up to `frame` of the current block. */
  renderTo(frame: number): void {
    if (frame > this.rendered) {
      this.inst.process(this.bufL, this.bufR, this.rendered, frame);
      this.rendered = frame;
    }
  }

  /** Release one pitch the sequencer holds; the instrument hears it unless a key still holds it. */
  releaseSeq(p: number): void {
    this.held[p] = 0;
    if (!this.live[p]) this.inst.noteOff(p);
  }

  /** Release every note the sequencer holds on this strip, one noteOff each. */
  releaseHeld(): void {
    const held = this.held;
    for (let p = 0; p < 128; p++) if (held[p]) this.releaseSeq(p);
  }

  /** Forget every hold (the instrument has been told allNotesOff or reset). */
  forgetHolds(): void {
    this.held.fill(0);
    this.live.fill(0);
  }

  /** Jump every smoother to its target: for a strip that has just been created. */
  settle(audible: boolean, depth: number): void {
    this.gL = this.targetL(audible);
    this.gR = this.targetR(audible);
    this.sCh = this.chorus;
    this.sDl = this.delay;
    this.sRv = this.reverb;
    this.sDuck = this.duck * depth;
    this.cutNow = this.lowCut;
  }

  /** Clear filter state (panic). */
  clearState(): void {
    this.ic1L = this.ic2L = this.ic1R = this.ic2R = 0;
  }

  /** True when a fading strip has reached silence. */
  silent(): boolean {
    return this.gL < 1e-6 && this.gR < 1e-6;
  }

  private linear(audible: boolean): number {
    if (!audible || this.gainDb <= -60) return 0;
    return Math.pow(10, this.gainDb / 20);
  }

  private targetL(audible: boolean): number {
    return this.linear(audible) * Math.cos(((this.pan + 1) * Math.PI) / 4);
  }

  private targetR(audible: boolean): number {
    return this.linear(audible) * Math.sin(((this.pan + 1) * Math.PI) / 4);
  }

  /**
   * Run frames [0, bus.n) of the rendered buffers through the strip and add the result to the
   * master and the send buffers of the bus.
   */
  mix(bus: MixBus, audible: boolean): void {
    const { n, depth, pump, coef, sampleRate, masterL, masterR, chL, chR, dlL, dlR, rvL, rvR } = bus;
    const bufL = this.bufL;
    const bufR = this.bufR;

    // Low cut: a 12 dB/oct Butterworth high-pass (state-variable form, stable under modulation),
    // its frequency eased toward the target once per block.
    let cut = this.cutNow + (this.lowCut - this.cutNow) * 0.3;
    if (Math.abs(this.lowCut - cut) < 0.01) cut = this.lowCut;
    this.cutNow = cut;
    if (cut > LOW_CUT_BYPASS) {
      const fc = Math.min(cut, 0.45 * sampleRate);
      const g = Math.tan((Math.PI * fc) / sampleRate);
      const k = Math.SQRT2;
      const a1 = 1 / (1 + g * (g + k));
      const a2 = g * a1;
      const a3 = g * a2;
      let i1 = this.ic1L;
      let i2 = this.ic2L;
      let j1 = this.ic1R;
      let j2 = this.ic2R;
      for (let i = 0; i < n; i++) {
        const xl = bufL[i]!;
        const v3 = xl - i2;
        const v1 = a1 * i1 + a2 * v3;
        const v2 = i2 + a2 * i1 + a3 * v3;
        i1 = 2 * v1 - i1;
        i2 = 2 * v2 - i2;
        bufL[i] = xl - k * v1 - v2;
        const xr = bufR[i]!;
        const w3 = xr - j2;
        const w1 = a1 * j1 + a2 * w3;
        const w2 = j2 + a2 * j1 + a3 * w3;
        j1 = 2 * w1 - j1;
        j2 = 2 * w2 - j2;
        bufR[i] = xr - k * w1 - w2;
      }
      // Flush denormals out of the filter state.
      this.ic1L = Math.abs(i1) < 1e-20 ? 0 : i1;
      this.ic2L = Math.abs(i2) < 1e-20 ? 0 : i2;
      this.ic1R = Math.abs(j1) < 1e-20 ? 0 : j1;
      this.ic2R = Math.abs(j2) < 1e-20 ? 0 : j2;
    } else {
      this.clearState();
    }

    const tL = this.targetL(audible);
    const tR = this.targetR(audible);
    const tCh = this.chorus;
    const tDl = this.delay;
    const tRv = this.reverb;
    const tDuck = this.duck * depth;
    let gL = this.gL;
    let gR = this.gR;
    let sCh = this.sCh;
    let sDl = this.sDl;
    let sRv = this.sRv;
    let sDuck = this.sDuck;
    let peak = this.peak;
    for (let i = 0; i < n; i++) {
      gL += (tL - gL) * coef;
      gR += (tR - gR) * coef;
      sCh += (tCh - sCh) * coef;
      sDl += (tDl - sDl) * coef;
      sRv += (tRv - sRv) * coef;
      sDuck += (tDuck - sDuck) * coef;
      const p = 1 - sDuck * (1 - pump[i]!);
      const l = bufL[i]! * gL * p;
      const r = bufR[i]! * gR * p;
      masterL[i] = masterL[i]! + l;
      masterR[i] = masterR[i]! + r;
      chL[i] = chL[i]! + l * sCh;
      chR[i] = chR[i]! + r * sCh;
      dlL[i] = dlL[i]! + l * sDl;
      dlR[i] = dlR[i]! + r * sDl;
      rvL[i] = rvL[i]! + l * sRv;
      rvR[i] = rvR[i]! + r * sRv;
      const a = l < 0 ? -l : l;
      const b = r < 0 ? -r : r;
      if (a > peak) peak = a;
      if (b > peak) peak = b;
    }
    // Snap a converged smoother onto its target so it never crawls through denormals.
    this.gL = Math.abs(tL - gL) < 1e-7 ? tL : gL;
    this.gR = Math.abs(tR - gR) < 1e-7 ? tR : gR;
    this.sCh = Math.abs(tCh - sCh) < 1e-7 ? tCh : sCh;
    this.sDl = Math.abs(tDl - sDl) < 1e-7 ? tDl : sDl;
    this.sRv = Math.abs(tRv - sRv) < 1e-7 ? tRv : sRv;
    this.sDuck = Math.abs(tDuck - sDuck) < 1e-7 ? tDuck : sDuck;
    this.peak = peak;
  }
}

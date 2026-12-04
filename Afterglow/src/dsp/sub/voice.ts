// One voice of the subtractive synth: two band-limited oscillators (with hard sync), a sub
// oscillator, noise, a ladder filter, an amp and a filter envelope, drift and glide.
// Before changing anything here, know the two clocks. Audio-rate work (oscillators, filter, amp
// envelope) runs per sample in `render`. Everything else runs in `control`, once per CR samples
// on a grid counted from the instrument's reset, and is ramped linearly across the next CR
// samples. Because the grid is absolute, rendering in blocks of any size gives identical samples;
// keep every state change on that grid (or at a note event) to keep it that way.

import { Adsr, Ladder, OSC_LATENCY, PolyBlepOsc, type OscShape, type Rng } from '../core';
import { AdaaDrive } from './drive';
import { DRIFT_CENTS, FILTER_ENV_OCTAVES, FILTER_VEL_OCTAVES, KEY_TRACK_PIVOT, LFO_CUTOFF_OCTAVES, P, PW_MOD_RANGE } from './params';

/** Samples per control tick. */
export const CR = 16;

/** Mixer sum into the filter: two full-level saws then reach about +-0.9. */
const MIX_SCALE = 0.5;
/** Steal fade: about 2 ms at 48 kHz, in control ticks. */
const STEAL_FADE_TICKS = 6;
/** End-of-release fade: about 1 ms, in control ticks. */
const END_FADE_TICKS = 3;
/** A released voice ends when its amp envelope has fallen 60 dB (the release time). */
const RELEASE_FLOOR = 1e-3;
const LN2_12 = Math.LN2 / 12;
/** Stereo positions of the eight poly voices, alternating sides so chords spread evenly. */
const POLY_PAN = [-0.25, 0.25, -0.75, 0.75, -0.5, 0.5, -1, 1];
/** Poly voices spread a little less than unison stacks, so a chord keeps a centre. */
const POLY_PAN_SCALE = 0.8;

export const SHAPES: readonly OscShape[] = ['saw', 'pulse', 'triangle', 'sine'];

/** Values the instrument computes once per control tick and every voice reads. */
export class Shared {
  /** Raw (clamped) parameter values, indexed by P. */
  readonly v: Float64Array;
  readonly sampleRate: number;
  readonly ticksPerSecond: number;
  /** Smoothed values, updated once per tick. */
  cutLog2 = 0;
  res = 0;
  drive = 0;
  l1 = 0;
  l2 = 0;
  ls = 0;
  ln = 0;
  pw1 = 0.5;
  pw2 = 0.5;
  /** Global LFO output, -1..1, held for the tick. */
  lfo = 0;
  /** The mode the voices were triggered in (poly pans voices by slot). */
  poly = true;

  constructor(sampleRate: number, count: number) {
    this.sampleRate = sampleRate;
    this.ticksPerSecond = sampleRate / CR;
    this.v = new Float64Array(count);
  }
}

function hz(pitch: number): number {
  return 440 * Math.exp((pitch - 69) * LN2_12);
}

export class Voice {
  readonly slot: number;
  private readonly osc1: PolyBlepOsc;
  private readonly osc2: PolyBlepOsc;
  private readonly sub: PolyBlepOsc;
  private readonly ladder: Ladder;
  /** Input drive, anti-aliased; the ladder's own drive stays at 0 (see drive.ts). */
  private readonly drv = new AdaaDrive();
  private readonly aenv: Adsr;
  private readonly fenv: Adsr;
  private noiseRng: Rng;
  private modRng: Rng;

  /** Rendering at all. A free voice costs nothing. */
  active = false;
  /** Key held. */
  gated = false;
  /** Note number this voice is playing (the glide target). */
  pitch = -1;
  velocity = 1;
  /** Note-on order, for stealing the oldest. */
  age = 0;
  /** Release order, for stealing the oldest released. */
  releasedAt = 0;
  /** Position in a unison stack, -1..1, and the stack's level normalisation. */
  uniPos = 0;
  norm = 1;

  // Waiting to start a note once the steal fade has finished.
  pending = false;
  pendingPitch = 0;
  pendingVel = 0;
  pendingFrom = 0;
  pendingReleased = false;

  /** Samples of oscillator latency left before the envelopes open (see OSC_LATENCY). */
  private startDelay = 0;
  /** 1 while sounding; ramps to 0 to end or steal the voice. */
  private fade = 1;
  private fadeStep = 0;
  private pitchNow = 60;
  private glideStep = 0;
  private driftA = 0;
  private driftB = 0;
  private driftTa = 0;
  private driftTb = 0;
  private driftTicks = 0;
  private cutOffset = 0;
  private lfoFade = 1;
  private releaseFloor = 0;
  private ticks = 0;
  private subRatio = 0.5;

  // Ramped per sample between control ticks.
  private l1 = 0;
  private d1 = 0;
  private l2 = 0;
  private d2 = 0;
  private ls = 0;
  private dls = 0;
  private ln = 0;
  private dln = 0;
  private cut = 1000;
  private dcut = 0;
  private res = 0;
  private drive = 0;
  private gL = 0;
  private dgL = 0;
  private gR = 0;
  private dgR = 0;
  private pw1 = 0.5;
  private dpw1 = 0;
  private pw2 = 0.5;
  private dpw2 = 0;
  private pwRamp = false;
  private run1 = true;
  private run2 = true;
  private runSub = false;
  private runNoise = false;
  private sync = false;
  private slope12 = false;

  constructor(sampleRate: number, slot: number, rng: Rng) {
    this.slot = slot;
    this.osc1 = new PolyBlepOsc(sampleRate);
    this.osc2 = new PolyBlepOsc(sampleRate);
    this.sub = new PolyBlepOsc(sampleRate);
    this.ladder = new Ladder(sampleRate);
    this.aenv = new Adsr(sampleRate);
    this.fenv = new Adsr(sampleRate / CR);
    this.noiseRng = rng.fork(2 * slot + 1);
    this.modRng = rng.fork(2 * slot + 2);
    this.initDrift();
  }

  /** Back to the state of a new voice, with fresh streams from the instrument's generator. */
  reset(rng: Rng): void {
    this.noiseRng = rng.fork(2 * this.slot + 1);
    this.modRng = rng.fork(2 * this.slot + 2);
    this.osc1.reset(0);
    this.osc2.reset(0);
    this.sub.reset(0);
    this.ladder.reset();
    this.aenv.reset();
    this.fenv.reset();
    this.active = false;
    this.gated = false;
    this.pending = false;
    this.pitch = -1;
    this.startDelay = 0;
    this.fade = 1;
    this.fadeStep = 0;
    this.gL = this.gR = this.dgL = this.dgR = 0;
    this.initDrift();
  }

  private initDrift(): void {
    const r = this.modRng;
    this.driftA = r.bipolar();
    this.driftB = r.bipolar();
    this.driftTa = r.bipolar();
    this.driftTb = r.bipolar();
    this.driftTicks = 0;
  }

  setShapes(s1: OscShape, s2: OscShape, subSine: boolean): void {
    this.osc1.setShape(s1);
    this.osc2.setShape(s2);
    if (subSine) this.sub.setShape('sine');
    else {
      this.sub.setShape('pulse');
      this.sub.setPulseWidth(0.5);
    }
  }

  setAmpEnv(a: number, d: number, s: number, r: number): void {
    this.aenv.set(a, d, s, r);
  }

  setFilterEnv(a: number, d: number, s: number, r: number): void {
    this.fenv.set(a, d, s, r);
  }

  /** Sounding normally (not fading out, not waiting to start). */
  get sounding(): boolean {
    return this.active && this.fadeStep === 0;
  }

  /** Fading out to end (not to start another note). Such a voice is as good as free. */
  get ending(): boolean {
    return this.active && this.fadeStep > 0 && !this.pending;
  }

  get stealing(): boolean {
    return this.active && this.pending;
  }

  /** Start a note from silence: restart the oscillators and filter, open after the latency. */
  start(pitch: number, vel: number, fromPitch: number, order: number, sh: Shared): void {
    const v = sh.v;
    this.subRatio = v[P.subOctave]! >= 0.5 ? 0.25 : 0.5;
    if (v[P.oscReset]! >= 0.5) {
      this.osc1.reset(0);
      this.osc2.reset(0);
      this.sub.reset(0);
    } else {
      const r = this.modRng;
      const p1 = r.next();
      this.osc1.reset(p1);
      this.osc2.reset(r.next());
      // The sub divides the first oscillator: its phase is the first's divided down, so its edges
      // fall on the first oscillator's wraps.
      this.sub.reset(p1 * this.subRatio);
    }
    this.ladder.reset();
    this.drv.reset();
    this.aenv.reset();
    this.fenv.reset();
    this.startDelay = OSC_LATENCY;
    this.active = true;
    this.gated = true;
    this.pending = false;
    this.fade = 1;
    this.fadeStep = 0;
    this.ticks = 0;
    this.pitch = pitch;
    this.velocity = vel;
    this.age = order;
    this.cutOffset = (v[P.drift]! * 0.15) * this.modRng.bipolar();
    this.lfoFade = v[P.lfoDelay]! > 0 ? 0 : 1;
    this.setGlide(pitch, fromPitch, sh);
    this.control(sh, false);
  }

  /** Play a new note on a voice that is sounding: the oscillators run on, the envelopes restart. */
  retrigger(pitch: number, vel: number, fromPitch: number, order: number, sh: Shared): void {
    this.pitch = pitch;
    this.velocity = vel;
    this.age = order;
    this.gated = true;
    if (this.startDelay === 0) {
      this.aenv.gate(true);
      this.fenv.gate(true);
    }
    this.lfoFade = sh.v[P.lfoDelay]! > 0 ? 0 : 1;
    this.setGlide(pitch, fromPitch, sh);
  }

  /** Change pitch without touching the envelopes (legato). */
  legato(pitch: number, sh: Shared): void {
    this.pitch = pitch;
    this.setGlide(pitch, this.pitchNow, sh);
  }

  /** Fade out over about 2 ms, then start this note. */
  steal(pitch: number, vel: number, fromPitch: number, order: number): void {
    this.pending = true;
    this.age = order;
    this.pendingPitch = pitch;
    this.pendingVel = vel;
    this.pendingFrom = fromPitch;
    this.pendingReleased = false;
    if (this.fadeStep < 1 / STEAL_FADE_TICKS) this.fadeStep = 1 / STEAL_FADE_TICKS;
  }

  release(order: number): void {
    if (this.pending) this.pendingReleased = true;
    if (!this.gated) return;
    this.gated = false;
    this.releasedAt = order;
    this.aenv.gate(false);
    this.fenv.gate(false);
    this.releaseFloor = this.aenv.value * RELEASE_FLOOR;
  }

  private setGlide(pitch: number, from: number, sh: Shared): void {
    const glide = sh.v[P.glide]!;
    if (glide > 0 && from >= 0 && from !== pitch) {
      this.pitchNow = from;
      this.glideStep = Math.abs(pitch - from) / Math.max(1, glide * sh.ticksPerSecond);
    } else {
      this.pitchNow = pitch;
      this.glideStep = 0;
    }
  }

  /** The pitch the voice is sounding now (mid-glide), in note numbers. */
  get currentPitch(): number {
    return this.pitchNow;
  }

  /**
   * Control-rate update. `advance` is true on the tick grid: the slow state moves one tick and
   * the per-sample ramps aim at the new values over the next CR samples. False at a note start:
   * the values are computed for now and held until the next tick.
   * Returns nothing; may free the voice or start a pending note.
   */
  control(sh: Shared, advance: boolean): void {
    const v = sh.v;
    if (advance) {
      if (this.fadeStep > 0 && this.fade <= 0) {
        // The fade has reached silence over the last ramp.
        if (this.pending) {
          const rel = this.pendingReleased;
          this.start(this.pendingPitch, this.pendingVel, this.pendingFrom, this.age, sh);
          if (rel) this.gated = false;
        } else {
          this.active = false;
          this.gL = this.gR = this.dgL = this.dgR = 0;
        }
        return;
      }
      this.ticks++;
      this.fenv.next();
      if (this.glideStep > 0) {
        const d = this.pitch - this.pitchNow;
        if (d > this.glideStep) this.pitchNow += this.glideStep;
        else if (d < -this.glideStep) this.pitchNow -= this.glideStep;
        else {
          this.pitchNow = this.pitch;
          this.glideStep = 0;
        }
      }
      // Drift: each oscillator wanders toward a random target, a new one every 0.4 to 1.6 s.
      if (--this.driftTicks <= 0) {
        const r = this.modRng;
        this.driftTa = r.bipolar();
        this.driftTb = r.bipolar();
        this.driftTicks = Math.floor(sh.ticksPerSecond * (0.4 + 1.2 * r.next()));
      }
      const kd = 2 / sh.ticksPerSecond;
      this.driftA += (this.driftTa - this.driftA) * kd;
      this.driftB += (this.driftTb - this.driftB) * kd;
      if (this.lfoFade < 1) {
        const delay = v[P.lfoDelay]!;
        this.lfoFade = delay > 0 ? Math.min(1, this.lfoFade + 1 / (delay * sh.ticksPerSecond)) : 1;
      }
      if (this.fadeStep > 0) this.fade = Math.max(0, this.fade - this.fadeStep);
      else if (!this.gated && this.startDelay === 0) {
        // Released: end at the release time (60 dB down), with a 1 ms fade from there.
        if (this.aenv.idle) {
          this.active = false;
          this.gL = this.gR = this.dgL = this.dgR = 0;
          return;
        }
        if (this.aenv.value < this.releaseFloor) this.fadeStep = 1 / END_FADE_TICKS;
      } else if (this.gated && this.startDelay === 0 && v[P.aenvS]! === 0 && this.ticks > v[P.aenvA]! * sh.ticksPerSecond + 2 && this.aenv.value < 1e-4) {
        // Held with no sustain and already silent: nothing more will be heard.
        this.active = false;
        this.gL = this.gR = this.dgL = this.dgR = 0;
        return;
      }
    }

    const lfo = sh.lfo * this.lfoFade;
    const f = this.fenv.value;
    const drift = (v[P.drift]! * DRIFT_CENTS) / 100;
    const uni = (this.uniPos * v[P.uniDetune]!) / 100;
    const vib = lfo * v[P.lfoPitch]!;
    const base = this.pitchNow + vib + uni;
    const f1 = hz(base + 12 * v[P.osc1Octave]! + drift * this.driftA);
    this.osc1.setFreq(f1);
    this.sub.setFreq(f1 * this.subRatio);
    this.osc2.setFreq(hz(base + v[P.osc2Semi]! + v[P.osc2Detune]! / 100 + v[P.osc2Env]! * f + drift * this.driftB));
    const pwMod = PW_MOD_RANGE * (v[P.lfoPw]! * lfo + v[P.fenvPw]! * f);
    let pw1t = sh.pw1 + pwMod;
    pw1t = pw1t < 0.05 ? 0.05 : pw1t > 0.95 ? 0.95 : pw1t;
    let pw2t = sh.pw2 + pwMod;
    pw2t = pw2t < 0.05 ? 0.05 : pw2t > 0.95 ? 0.95 : pw2t;

    let c =
      sh.cutLog2 +
      (v[P.filterKey]! * (this.pitchNow - KEY_TRACK_PIVOT)) / 12 +
      v[P.filterEnv]! * FILTER_ENV_OCTAVES * f +
      v[P.filterVel]! * FILTER_VEL_OCTAVES * (this.velocity - 1) +
      v[P.lfoCutoff]! * LFO_CUTOFF_OCTAVES * lfo +
      this.cutOffset;
    c = c < 4.33 ? 4.33 : c > 14.3 ? 14.3 : c; // 20 Hz .. 20 kHz
    const cutT = Math.exp(c * Math.LN2);

    const ampVel = v[P.ampVel]!;
    let g = this.norm * (1 - ampVel * (1 - this.velocity)) * (1 - v[P.lfoAmp]! * 0.5 * (1 + lfo)) * this.fade;
    if (!(g > 0)) g = 0;
    const pan = this.uniPos !== 0 || !sh.poly ? this.uniPos * v[P.spread]! : POLY_PAN[this.slot & 7]! * POLY_PAN_SCALE * v[P.spread]!;
    const a = (pan + 1) * (Math.PI / 4);
    const gLt = g * Math.cos(a);
    const gRt = g * Math.sin(a);

    const l1t = sh.l1 * MIX_SCALE;
    const l2t = sh.l2 * MIX_SCALE;
    const lst = sh.ls * MIX_SCALE;
    const lnt = sh.ln * MIX_SCALE;
    this.res = sh.res;
    this.drive = sh.drive;
    this.drv.set(sh.drive);
    if (advance) {
      const k = 1 / CR;
      this.d1 = (l1t - this.l1) * k;
      this.d2 = (l2t - this.l2) * k;
      this.dls = (lst - this.ls) * k;
      this.dln = (lnt - this.ln) * k;
      // A cutoff that has (nearly) settled is stepped instead of ramped: the ladder's coefficient
      // costs a tan, and a step of 0.01% (0.2 cents) is inaudible.
      const dc = cutT - this.cut;
      const tiny = this.cut * 1e-4;
      if (dc > tiny || dc < -tiny) this.dcut = dc * k;
      else {
        this.dcut = 0;
        this.cut = cutT;
      }
      this.dgL = (gLt - this.gL) * k;
      this.dgR = (gRt - this.gR) * k;
      this.dpw1 = (pw1t - this.pw1) * k;
      this.dpw2 = (pw2t - this.pw2) * k;
    } else {
      this.l1 = l1t;
      this.l2 = l2t;
      this.ls = lst;
      this.ln = lnt;
      this.cut = cutT;
      this.gL = gLt;
      this.gR = gRt;
      this.pw1 = pw1t;
      this.pw2 = pw2t;
      this.d1 = this.d2 = this.dls = this.dln = this.dcut = this.dgL = this.dgR = this.dpw1 = this.dpw2 = 0;
    }
    this.osc1.setPulseWidth(this.pw1);
    this.osc2.setPulseWidth(this.pw2);
    // Pulse width is ramped per sample only when it moves; a stepped width would make the
    // control rate audible as a faint buzz on slow pulse-width modulation.
    this.pwRamp = this.dpw1 !== 0 || this.dpw2 !== 0;
    if (this.dcut === 0) this.ladder.set(this.cut, this.res, 0);

    this.sync = v[P.osc2Sync]! >= 0.5;
    this.run2 = this.l2 > 0 || l2t > 0;
    this.run1 = this.l1 > 0 || l1t > 0 || (this.sync && this.run2);
    this.runSub = this.ls > 0 || lst > 0;
    this.runNoise = this.ln > 0 || lnt > 0;
    this.slope12 = v[P.filterSlope]! >= 0.5;
  }

  /** Add n samples into mixL/mixR from index off. Never called on a free voice. */
  render(mixL: Float64Array, mixR: Float64Array, off: number, n: number): void {
    const osc1 = this.osc1;
    const osc2 = this.osc2;
    const sub = this.sub;
    const run1 = this.run1;
    const run2 = this.run2;
    const runSub = this.runSub;
    const sync = this.sync;
    let k = off;
    const end = off + n;

    if (this.startDelay > 0) {
      // The oscillators fill their look-ahead; nothing is heard until it is full.
      const m = this.startDelay < n ? this.startDelay : n;
      for (let j = 0; j < m; j++) {
        if (run1) osc1.next();
        if (run2) {
          if (sync && osc1.wrapped) osc2.syncTo(osc1.wrapFraction);
          osc2.next();
        }
        if (runSub) sub.next();
      }
      this.l1 += this.d1 * m;
      this.l2 += this.d2 * m;
      this.ls += this.dls * m;
      this.ln += this.dln * m;
      this.cut += this.dcut * m;
      this.gL += this.dgL * m;
      this.gR += this.dgR * m;
      this.pw1 += this.dpw1 * m;
      this.pw2 += this.dpw2 * m;
      this.startDelay -= m;
      k += m;
      if (this.startDelay === 0 && this.gated) {
        this.aenv.gate(true);
        this.fenv.gate(true);
      }
      if (k >= end) return;
    }

    const ladder = this.ladder;
    const aenv = this.aenv;
    const noise = this.noiseRng;
    const runNoise = this.runNoise;
    const slope12 = this.slope12;
    const res = this.res;
    const drv = this.drv;
    const driven = this.drive > 0;
    const d1 = this.d1;
    const d2 = this.d2;
    const dls = this.dls;
    const dln = this.dln;
    const dcut = this.dcut;
    const dgL = this.dgL;
    const dgR = this.dgR;
    let l1 = this.l1;
    let l2 = this.l2;
    let ls = this.ls;
    let ln = this.ln;
    let cut = this.cut;
    let gL = this.gL;
    let gR = this.gR;
    const pwRamp = this.pwRamp;
    const dpw1 = this.dpw1;
    const dpw2 = this.dpw2;
    let pw1 = this.pw1;
    let pw2 = this.pw2;
    for (; k < end; k++) {
      if (pwRamp) {
        pw1 += dpw1;
        pw2 += dpw2;
        osc1.setPulseWidth(pw1);
        osc2.setPulseWidth(pw2);
      }
      let x = 0;
      if (run1) x = l1 * osc1.next();
      if (run2) {
        if (sync && osc1.wrapped) osc2.syncTo(osc1.wrapFraction);
        x += l2 * osc2.next();
      }
      if (runSub) x += ls * sub.next();
      if (runNoise) x += ln * noise.bipolar();
      if (driven) x = drv.process(x);
      else drv.track(x);
      if (dcut !== 0) {
        cut += dcut;
        ladder.set(cut, res, 0);
      }
      let y = ladder.process(x);
      if (slope12) y = ladder.lp2;
      y *= aenv.next();
      mixL[k] = mixL[k]! + y * gL;
      mixR[k] = mixR[k]! + y * gR;
      l1 += d1;
      l2 += d2;
      ls += dls;
      ln += dln;
      gL += dgL;
      gR += dgR;
    }
    this.l1 = l1;
    this.l2 = l2;
    this.ls = ls;
    this.ln = ln;
    this.cut = cut;
    this.gL = gL;
    this.gR = gR;
    this.pw1 = pw1;
    this.pw2 = pw2;
  }
}

// The subtractive synth as an Instrument: parameter handling, voice allocation (poly, mono with a
// note stack, unison stacks), the global LFO and parameter smoothing, and the output stage.
// Before changing anything here, know that the control grid (one tick every CR samples) is
// counted from reset, not from the start of each process call, and that note events compute a
// voice's control values at once; both are what make the output independent of the block size.
// `process` and `tick` call nothing that takes or returns a number (see voice.ts for why): the
// smoothers and the LFO are read through their block methods, and the output clip is written out.

import { type Instrument, MAX_BLOCK, clampParam } from '../../contracts';
import { Lfo, type LfoShape, Rng, Smoother, dbToGain } from '../core';
import { MODE_POLY, MODE_UNISON, P, SUB_PARAMS } from './params';
import { CR, SHAPES, Shared, Voice } from './voice';

export const VOICES = 8;
const LFO_SHAPES: readonly LfoShape[] = ['sine', 'triangle', 'saw', 'square', 'random'];
/**
 * Output scale: one full-velocity note at the defaults peaks near -6 dBFS (measured in
 * tests/dsp/sub/level.test.ts).
 */
const OUT_SCALE = 0.62;
/** The output is linear up to this level, then bends smoothly toward CLIP_CEIL. */
const CLIP_KNEE = 0.75;
const CLIP_CEIL = 1.5;
const CLIP_SPAN = CLIP_CEIL - CLIP_KNEE;
/** Smoothing of knob moves while notes sound, in ms. */
const SMOOTH_MS = 25;

const INDEX = new Map<string, number>(SUB_PARAMS.map((p, i) => [p.id, i]));

export class SubSynth implements Instrument {
  private readonly sampleRate: number;
  private readonly seed: number;
  private readonly sh: Shared;
  private readonly voices: Voice[] = [];
  private rng: Rng;
  private lfo: Lfo;
  private readonly smCut: Smoother;
  private readonly smRes: Smoother;
  private readonly smDrive: Smoother;
  private readonly smL1: Smoother;
  private readonly smL2: Smoother;
  private readonly smLs: Smoother;
  private readonly smLn: Smoother;
  private readonly smPw1: Smoother;
  private readonly smPw2: Smoother;
  private readonly smOut: Smoother;
  private readonly mixL = new Float64Array(MAX_BLOCK);
  private readonly mixR = new Float64Array(MAX_BLOCK);
  /** Output gain per sample while it is being smoothed. */
  private readonly gain = new Float64Array(MAX_BLOCK);
  /** The control-rate smoothers' and the LFO's values for one tick, in the order tick() reads them. */
  private readonly ctl = new Float64Array(10);
  /** Samples since the last control tick, 0..CR-1. */
  private phase = 0;
  private order = 0;
  private lastPitch = -1;
  private rr = 0;
  // Mono and unison: the held keys, newest last.
  private readonly stack = new Int16Array(128);
  private readonly stackVel = new Float64Array(128);
  private stackLen = 0;
  private monoPitch = -1;
  private groupSize = 1;
  private mode = MODE_POLY;

  constructor(sampleRate: number, seed: number) {
    this.sampleRate = sampleRate > 0 ? sampleRate : 48000;
    this.seed = seed;
    this.sh = new Shared(this.sampleRate, SUB_PARAMS.length);
    this.rng = new Rng(seed);
    for (let i = 0; i < VOICES; i++) this.voices.push(new Voice(this.sampleRate, i, this.rng));
    const ctl = this.sampleRate / CR;
    this.lfo = new Lfo(ctl, this.rng.fork(1000));
    this.smCut = new Smoother(ctl, SMOOTH_MS);
    this.smRes = new Smoother(ctl, SMOOTH_MS);
    this.smDrive = new Smoother(ctl, SMOOTH_MS);
    this.smL1 = new Smoother(ctl, SMOOTH_MS);
    this.smL2 = new Smoother(ctl, SMOOTH_MS);
    this.smLs = new Smoother(ctl, SMOOTH_MS);
    this.smLn = new Smoother(ctl, SMOOTH_MS);
    this.smPw1 = new Smoother(ctl, SMOOTH_MS);
    this.smPw2 = new Smoother(ctl, SMOOTH_MS);
    this.smOut = new Smoother(this.sampleRate, SMOOTH_MS);
    SUB_PARAMS.forEach((p, i) => {
      this.sh.v[i] = p.def;
    });
    this.sh.copyParams();
    for (let i = 0; i < SUB_PARAMS.length; i++) this.apply(i);
    this.snapSmoothers();
  }

  setParam(id: string, value: number): void {
    const i = INDEX.get(id);
    if (i === undefined) return;
    const spec = SUB_PARAMS[i]!;
    const v = clampParam(spec, value);
    if (this.sh.v[i] === v) return;
    this.sh.v[i] = v;
    this.sh.copyParams();
    this.apply(i);
    if (this.activeVoices() === 0) this.snapSmoothers();
  }

  setTempo(_bpm: number): void {
    // Nothing here is tempo-synced yet; the LFO runs in Hz.
  }

  noteOn(pitch: number, velocity: number): void {
    if (!Number.isFinite(pitch)) return;
    const p = clampPitch(pitch);
    const vel = velocity > -Infinity && velocity < Infinity ? (velocity > 0 ? (velocity < 1 ? velocity : 1) : 0) : 1;
    this.order++;
    if (this.mode === MODE_POLY) this.polyOn(p, vel);
    else this.monoOn(p, vel);
    this.lastPitch = p;
  }

  noteOff(pitch: number): void {
    if (!Number.isFinite(pitch)) return;
    const p = clampPitch(pitch);
    this.order++;
    if (this.mode === MODE_POLY) {
      for (let i = 0; i < VOICES; i++) {
        const v = this.voices[i]!;
        if (!v.active) continue;
        if (v.pending) {
          if (v.pendingPitch === p) v.release(this.order);
        } else if (v.pitch === p && v.gated) v.release(this.order);
      }
    } else this.monoOff(p);
  }

  allNotesOff(): void {
    this.order++;
    for (let i = 0; i < VOICES; i++) {
      const v = this.voices[i]!;
      if (v.active) v.release(this.order);
    }
    this.stackLen = 0;
    this.monoPitch = -1;
  }

  reset(): void {
    this.rng = new Rng(this.seed);
    for (let i = 0; i < VOICES; i++) this.voices[i]!.reset(this.rng);
    this.lfo = new Lfo(this.sampleRate / CR, this.rng.fork(1000));
    this.apply(P.lfoRate);
    this.apply(P.lfoShape);
    this.phase = 0;
    this.order = 0;
    this.lastPitch = -1;
    this.rr = 0;
    this.stackLen = 0;
    this.monoPitch = -1;
    this.groupSize = 1;
    this.snapSmoothers();
  }

  /** Voices currently rendering (for tests and meters). */
  activeVoices(): number {
    let n = 0;
    for (let i = 0; i < VOICES; i++) if (this.voices[i]!.active) n++;
    return n;
  }

  process(outL: Float32Array, outR: Float32Array, from: number, to: number): void {
    const n = Math.min(to - from, MAX_BLOCK);
    if (!(n > 0)) return;
    const mixL = this.mixL;
    const mixR = this.mixR;
    mixL.fill(0, 0, n);
    mixR.fill(0, 0, n);
    const voices = this.voices;
    let off = 0;
    while (off < n) {
      if (this.phase === 0) this.tick();
      const left = CR - this.phase;
      const m = n - off < left ? n - off : left;
      for (let i = 0; i < VOICES; i++) {
        const v = voices[i]!;
        if (v.active) v.render(this.sh, mixL, mixR, off, m);
      }
      off += m;
      this.phase = (this.phase + m) % CR;
    }
    const sm = this.smOut;
    const settled = sm.isSettled();
    const gain = this.gain;
    let g = sm.value * OUT_SCALE;
    if (!settled) sm.render(gain, 0, n);
    // Linear to the knee, then a smooth bend (fastTanh, written out) that never passes CLIP_CEIL;
    // NaN becomes 0.
    for (let i = 0; i < n; i++) {
      if (!settled) g = gain[i]! * OUT_SCALE;
      for (let ch = 0; ch < 2; ch++) {
        let x = (ch === 0 ? mixL[i]! : mixR[i]!) * g;
        if (x <= CLIP_KNEE && x >= -CLIP_KNEE) {
          // linear
        } else if (x > CLIP_KNEE) {
          const u = (x - CLIP_KNEE) / CLIP_SPAN;
          const u2 = u * u;
          x = CLIP_KNEE + CLIP_SPAN * (u >= 3 ? 1 : u <= -3 ? -1 : (u * (27 + u2)) / (27 + 9 * u2));
        } else if (x < -CLIP_KNEE) {
          const u = (-x - CLIP_KNEE) / CLIP_SPAN;
          const u2 = u * u;
          x = -CLIP_KNEE - CLIP_SPAN * (u >= 3 ? 1 : u <= -3 ? -1 : (u * (27 + u2)) / (27 + 9 * u2));
        } else x = 0;
        if (ch === 0) outL[from + i] = x;
        else outR[from + i] = x;
      }
    }
  }

  /** One control tick: smoothers and the LFO move, then every sounding voice updates. */
  private tick(): void {
    const sh = this.sh;
    const c = this.ctl;
    this.smCut.render(c, 0, 1);
    this.smRes.render(c, 1, 2);
    this.smDrive.render(c, 2, 3);
    this.smL1.render(c, 3, 4);
    this.smL2.render(c, 4, 5);
    this.smLs.render(c, 5, 6);
    this.smLn.render(c, 6, 7);
    this.smPw1.render(c, 7, 8);
    this.smPw2.render(c, 8, 9);
    this.lfo.render(c, 9, 10);
    sh.cutLog2 = c[0]!;
    sh.res = c[1]!;
    sh.drive = c[2]!;
    sh.l1 = c[3]!;
    sh.l2 = c[4]!;
    sh.ls = c[5]!;
    sh.ln = c[6]!;
    sh.pw1 = c[7]!;
    sh.pw2 = c[8]!;
    sh.lfo = c[9]!;
    for (let i = 0; i < VOICES; i++) {
      const v = this.voices[i]!;
      if (v.active) v.control(sh, true);
    }
  }

  private snapSmoothers(): void {
    const v = this.sh.v;
    const sh = this.sh;
    this.smCut.snap((sh.cutLog2 = Math.log2(v[P.cutoff]!)));
    this.smRes.snap((sh.res = v[P.res]!));
    this.smDrive.snap((sh.drive = v[P.drive]!));
    this.smL1.snap((sh.l1 = v[P.levelOsc1]!));
    this.smL2.snap((sh.l2 = v[P.levelOsc2]!));
    this.smLs.snap((sh.ls = v[P.levelSub]!));
    this.smLn.snap((sh.ln = v[P.levelNoise]!));
    this.smPw1.snap((sh.pw1 = v[P.osc1Pw]!));
    this.smPw2.snap((sh.pw2 = v[P.osc2Pw]!));
    this.smOut.snap(dbToGain(v[P.outGain]!));
  }

  /** Carry parameter i into the parts that hold it. */
  private apply(i: number): void {
    const v = this.sh.v;
    const val = v[i]!;
    switch (i) {
      case P.cutoff:
        this.smCut.set(Math.log2(val));
        break;
      case P.res:
        this.smRes.set(val);
        break;
      case P.drive:
        this.smDrive.set(val);
        break;
      case P.levelOsc1:
        this.smL1.set(val);
        break;
      case P.levelOsc2:
        this.smL2.set(val);
        break;
      case P.levelSub:
        this.smLs.set(val);
        break;
      case P.levelNoise:
        this.smLn.set(val);
        break;
      case P.osc1Pw:
        this.smPw1.set(val);
        break;
      case P.osc2Pw:
        this.smPw2.set(val);
        break;
      case P.outGain:
        this.smOut.set(dbToGain(val));
        break;
      case P.osc1Shape:
      case P.osc2Shape:
      case P.subShape: {
        const s1 = SHAPES[v[P.osc1Shape]!] ?? 'saw';
        const s2 = SHAPES[v[P.osc2Shape]!] ?? 'saw';
        const subSine = v[P.subShape]! >= 0.5;
        for (let k = 0; k < VOICES; k++) this.voices[k]!.setShapes(s1, s2, subSine);
        break;
      }
      case P.aenvA:
      case P.aenvD:
      case P.aenvS:
      case P.aenvR:
        for (let k = 0; k < VOICES; k++) this.voices[k]!.setAmpEnv(v[P.aenvA]!, v[P.aenvD]!, v[P.aenvS]!, v[P.aenvR]!);
        break;
      case P.fenvA:
      case P.fenvD:
      case P.fenvS:
      case P.fenvR:
        for (let k = 0; k < VOICES; k++) this.voices[k]!.setFilterEnv(v[P.fenvA]!, v[P.fenvD]!, v[P.fenvS]!, v[P.fenvR]!);
        break;
      case P.lfoRate:
        this.lfo.setRate(val);
        break;
      case P.lfoShape:
        this.lfo.setShape(LFO_SHAPES[val] ?? 'sine');
        break;
      case P.mode:
        if (val !== this.mode) {
          this.allNotesOff();
          this.mode = val;
          this.sh.poly = val === MODE_POLY;
        }
        break;
      default:
        break;
    }
  }

  private polyOn(p: number, vel: number): void {
    const sh = this.sh;
    sh.poly = true;
    const from = this.lastPitch;
    const voices = this.voices;
    // The same key again: play it on the voice that has it.
    for (let i = 0; i < VOICES; i++) {
      const v = voices[i]!;
      if (v.stealing && v.pendingPitch === p) {
        v.uniPos = 0;
        v.norm = 1;
        v.steal(p, vel, from, this.order);
        return;
      }
      if (v.sounding && v.pitch === p) {
        v.uniPos = 0;
        v.norm = 1;
        this.restart(v, p, vel, from);
        return;
      }
    }
    // A free voice, or one already fading out after its release, in turn.
    for (let k = 0; k < VOICES; k++) {
      const v = voices[(this.rr + k) % VOICES]!;
      if (!v.active || v.ending) {
        this.rr = (v.slot + 1) % VOICES;
        v.uniPos = 0;
        v.norm = 1;
        v.start(p, vel, from, this.order, sh);
        return;
      }
    }
    // Steal: the oldest released voice, else the oldest held one.
    let best: Voice | null = null;
    for (let i = 0; i < VOICES; i++) {
      const v = voices[i]!;
      if (!v.sounding || v.gated) continue;
      if (!best || v.releasedAt < best.releasedAt) best = v;
    }
    if (!best) {
      for (let i = 0; i < VOICES; i++) {
        const v = voices[i]!;
        if (!v.sounding) continue;
        if (!best || v.age < best.age) best = v;
      }
    }
    if (!best) {
      // Every voice is already fading to start another note: take over the oldest of those.
      for (let i = 0; i < VOICES; i++) {
        const v = voices[i]!;
        if (!best || v.age < best.age) best = v;
      }
    }
    // A voice left over from a unison stack plays the new note as a plain poly voice.
    best!.uniPos = 0;
    best!.norm = 1;
    best!.steal(p, vel, from, this.order);
  }

  /** A new note on a voice that is sounding. With phase reset on it fades and restarts. */
  private restart(v: Voice, p: number, vel: number, from: number): void {
    if (this.sh.v[P.oscReset]! >= 0.5) v.steal(p, vel, from, this.order);
    else v.retrigger(p, vel, from, this.order, this.sh);
  }

  private monoOn(p: number, vel: number): void {
    const wasHeld = this.stackLen > 0;
    this.removeFromStack(p);
    if (this.stackLen < 128) {
      this.stack[this.stackLen] = p;
      this.stackVel[this.stackLen] = vel;
      this.stackLen++;
    }
    const legato = this.sh.v[P.legato]! >= 0.5;
    if (!wasHeld) this.group(p, vel, true, !legato);
    else this.group(p, vel, !legato, true);
  }

  private monoOff(p: number): void {
    const wasTop = this.stackLen > 0 && this.stack[this.stackLen - 1] === p;
    this.removeFromStack(p);
    if (!wasTop || p !== this.monoPitch) return;
    if (this.stackLen > 0) {
      const top = this.stack[this.stackLen - 1]!;
      const legato = this.sh.v[P.legato]! >= 0.5;
      this.group(top, this.stackVel[this.stackLen - 1]!, !legato, true);
      this.lastPitch = top;
    } else {
      for (let i = 0; i < this.groupSize; i++) {
        const v = this.voices[i]!;
        if (v.active) v.release(this.order);
      }
      this.monoPitch = -1;
    }
  }

  private removeFromStack(p: number): void {
    let w = 0;
    for (let r = 0; r < this.stackLen; r++) {
      const q = this.stack[r]!;
      if (q === p) continue;
      this.stack[w] = q;
      this.stackVel[w] = this.stackVel[r]!;
      w++;
    }
    this.stackLen = w;
  }

  /**
   * Play `p` on the mono or unison stack (voices 0..N-1). `retrig` restarts the envelopes;
   * `glide` slides from the pitch sounding now when a glide time is set.
   */
  private group(p: number, vel: number, retrig: boolean, glide: boolean): void {
    const sh = this.sh;
    sh.poly = false;
    const u = sh.v[P.unison]!;
    const n = this.mode === MODE_UNISON ? (u > 2 ? (u < 6 ? u : 6) : 2) : 1;
    const lead = this.voices[0]!;
    const from = glide ? (lead.sounding ? lead.currentPitch : this.lastPitch) : -1;
    // A stack shrunk since the last note lets its extra voices go.
    for (let i = n; i < this.groupSize; i++) {
      const v = this.voices[i]!;
      if (v.active) v.release(this.order);
    }
    this.groupSize = n;
    const norm = 1 / Math.sqrt(n);
    for (let i = 0; i < n; i++) {
      const v = this.voices[i]!;
      v.uniPos = n === 1 ? 0 : (2 * i) / (n - 1) - 1;
      v.norm = norm;
      if (!v.active || v.ending) v.start(p, vel, from, this.order, sh);
      else if (v.stealing) v.steal(p, vel, from, this.order);
      else if (retrig) this.restart(v, p, vel, from);
      else v.legato(p, sh);
    }
    this.monoPitch = p;
  }
}

/** A note number from any input: rounded, 0..127. NaN never reaches here (callers check). */
function clampPitch(pitch: number): number {
  const p = Math.round(pitch);
  return p > 0 ? (p < 127 ? p : 127) : 0;
}

export function createSub(sampleRate: number, seed: number): SubSynth {
  return new SubSynth(sampleRate, seed);
}

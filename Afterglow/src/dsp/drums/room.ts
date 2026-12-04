// The gated room: a small, dense stereo reverb (six damped combs and two allpasses per side, the
// Schroeder and Moorer form) fed by the snare, clap and toms, followed by a gate that a hit opens,
// holds for `room.gate` ms and then shuts fast. That is the big 1980s snare: a room that blooms
// and then stops dead. At the top of the gate range the gate stays open and it is a plain room.
// Before changing anything here, know that while the gate is shut the room does no work and its
// buffers are cleared, so a closed gate costs nothing and the next hit starts in a quiet room;
// and that every decision is made per sample, so the output does not depend on the block size.

import { Allpass, Comb, flush } from '../core';

/** Comb delays at size 1, in seconds (a tuning of the classic Freeverb set, at 44.1 kHz). */
const COMB_S = [1116 / 44100, 1188 / 44100, 1277 / 44100, 1356 / 44100, 1422 / 44100, 1491 / 44100] as const;
const ALLPASS_S = [556 / 44100, 341 / 44100] as const;
/** Offset of the right channel's delays: what makes the room wide. */
const SPREAD_S = 23 / 44100;
const COMBS = COMB_S.length;
/**
 * Input scale into the comb bank. Measured at the default room.level (-2 dB): a snare at send 1
 * gives a room about as loud as the dry hit over its first 300 ms (2 dB louder); at the default
 * send of 0.3 the room sits 8 dB under the dry hit and 10 dB over the dry tail.
 */
const INPUT_GAIN = 0.7;
/** Damping of the comb loops: higher is a duller room. */
const DAMP = 0.25;

export class GatedRoom {
  private readonly sr: number;
  private readonly combL: Comb[] = [];
  private readonly combR: Comb[] = [];
  private readonly apL: Allpass[] = [];
  private readonly apR: Allpass[] = [];

  private feedback = 0.8;
  private holdSamples = 0;
  private openMode = false;
  private gain = 0;
  private targetGain = 0;
  private readonly gainCoef: number;
  private readonly attackCoef: number;
  private readonly releaseCoef: number;
  /** Samples of silence after which an open (ungated) room counts as decayed. */
  private readonly quietLimit: number;

  private hold = 0;
  private gate = 0;
  private running = false;
  private quiet = 0;

  constructor(sampleRate: number) {
    this.sr = sampleRate;
    for (let k = 0; k < COMBS; k++) {
      const max = Math.ceil((COMB_S[k]! + SPREAD_S) * sampleRate) + 2;
      this.combL.push(new Comb(max));
      this.combR.push(new Comb(max));
    }
    for (let k = 0; k < ALLPASS_S.length; k++) {
      const max = Math.ceil((ALLPASS_S[k]! + SPREAD_S) * sampleRate) + 2;
      const l = new Allpass(max);
      const r = new Allpass(max);
      l.setDelay(ALLPASS_S[k]! * sampleRate);
      r.setDelay((ALLPASS_S[k]! + SPREAD_S) * sampleRate);
      this.apL.push(l);
      this.apR.push(r);
    }
    // Level changes glide over about 10 ms; the gate opens in about 1 ms and, once its hold is
    // over, falls 60 dB in 12 ms.
    this.gainCoef = Math.exp(-1 / (0.002 * sampleRate));
    this.attackCoef = Math.exp(-1 / (0.0003 * sampleRate));
    this.releaseCoef = Math.exp(-Math.log(1000) / (0.012 * sampleRate));
    this.quietLimit = Math.ceil(0.05 * sampleRate);
    this.setSize(0.55);
    this.setGate(300, false);
  }

  /** Size 0..1: the comb delays from about 9 ms to 34 ms and the loop gain with them. */
  setSize(size: number): void {
    const s = 0.28 + 0.72 * size;
    for (let k = 0; k < COMBS; k++) {
      this.combL[k]!.setDelay(COMB_S[k]! * s * this.sr);
      this.combR[k]!.setDelay((COMB_S[k]! + SPREAD_S) * s * this.sr);
    }
    this.feedback = 0.7 + 0.24 * size;
  }

  /** Hold time in ms; `open` keeps the gate open for good. */
  setGate(ms: number, open: boolean): void {
    this.holdSamples = Math.max(1, Math.round((ms / 1000) * this.sr));
    this.openMode = open;
  }

  /** Output level as a gain (0 turns the room off). */
  setLevel(gain: number): void {
    this.targetGain = gain;
  }

  get idle(): boolean {
    return !this.running;
  }

  reset(): void {
    this.clearBuffers();
    this.hold = 0;
    this.gate = 0;
    this.running = false;
    this.quiet = 0;
    this.gain = this.targetGain;
  }

  /** Indexed loops, not for-of: this runs inside process when the gate shuts. */
  private clearBuffers(): void {
    for (let k = 0; k < COMBS; k++) {
      this.combL[k]!.clear();
      this.combR[k]!.clear();
    }
    for (let k = 0; k < this.apL.length; k++) {
      this.apL[k]!.clear();
      this.apR[k]!.clear();
    }
  }

  private clear(): void {
    this.clearBuffers();
    this.running = false;
    this.quiet = 0;
  }

  /**
   * Run frames [0, n) of the send buffer and ADD the room into outL/outR. A hit that opens the
   * gate happened at frame `openA` and frame `openB` (-1 for none): the gate (re)starts its hold
   * at both, and only the latest matters within one block.
   */
  process(send: Float64Array, outL: Float64Array, outR: Float64Array, n: number, openA: number, openB: number): void {
    if (!this.running && openA < 0 && openB < 0) {
      // Keep the level glide moving while idle, so a knob turned meanwhile is settled on the next hit.
      this.gain = this.targetGain;
      return;
    }
    const fb = this.feedback;
    const gainCoef = this.gainCoef;
    const attackCoef = this.attackCoef;
    const releaseCoef = this.releaseCoef;
    const target = this.targetGain;
    const cl = this.combL;
    const cr = this.combR;
    const c0l = cl[0]!, c1l = cl[1]!, c2l = cl[2]!, c3l = cl[3]!, c4l = cl[4]!, c5l = cl[5]!;
    const c0r = cr[0]!, c1r = cr[1]!, c2r = cr[2]!, c3r = cr[3]!, c4r = cr[4]!, c5r = cr[5]!;
    const a0l = this.apL[0]!, a1l = this.apL[1]!;
    const a0r = this.apR[0]!, a1r = this.apR[1]!;
    for (let i = 0; i < n; i++) {
      if (i === openA || i === openB) {
        this.hold = this.holdSamples;
        this.running = true;
        this.quiet = 0;
      }
      if (!this.running) continue;
      // The gate: open while holding (or always, in open mode), then a fast exponential close.
      let gate = this.gate;
      if (this.openMode || this.hold > 0) {
        gate = 1 + (gate - 1) * attackCoef;
        if (this.hold > 0) this.hold--;
      } else {
        gate *= releaseCoef;
        if (gate < 1e-5) {
          // Shut: nothing more can be heard, so stop and start the next hit in a clean room.
          this.gate = 0;
          this.clear();
          continue;
        }
      }
      this.gate = gate;
      this.gain = target + (this.gain - target) * gainCoef;
      const x = send[i]! * INPUT_GAIN;
      const sl = c0l.process(x, fb, DAMP) + c1l.process(x, fb, DAMP) + c2l.process(x, fb, DAMP) + c3l.process(x, fb, DAMP) + c4l.process(x, fb, DAMP) + c5l.process(x, fb, DAMP);
      const sr = c0r.process(x, fb, DAMP) + c1r.process(x, fb, DAMP) + c2r.process(x, fb, DAMP) + c3r.process(x, fb, DAMP) + c4r.process(x, fb, DAMP) + c5r.process(x, fb, DAMP);
      const yl = a1l.process(a0l.process(sl, 0.5), 0.5);
      const yr = a1r.process(a0r.process(sr, 0.5), 0.5);
      const g = gate * this.gain;
      outL[i] = outL[i]! + flush(yl * g);
      outR[i] = outR[i]! + flush(yr * g);
      // An open room is over when it has been all but silent for a while.
      if (this.openMode && this.hold === 0) {
        if (yl < 1e-7 && yl > -1e-7 && yr < 1e-7 && yr > -1e-7 && x === 0) {
          if (++this.quiet >= this.quietLimit) this.clear();
        } else this.quiet = 0;
      }
    }
  }
}

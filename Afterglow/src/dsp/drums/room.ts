// The gated room: a small, dense stereo reverb (six damped combs and two allpasses per side, the
// Schroeder and Moorer form) fed by the snare, clap and toms, followed by a gate that a hit opens,
// holds for `room.gate` ms and then shuts fast. That is the big 1980s snare: a room that blooms
// and then stops dead. At the top of the gate range the gate stays open and it is a plain room.
// Before changing anything here, know that while the gate is shut the room does no work and its
// buffers are cleared, so a closed gate costs nothing and the next hit starts in a quiet room;
// and that every decision is made per sample, so the output does not depend on the block size.
// It runs a block at a time (plan T04, Revision 2): between two gate openings, one local loop
// runs the gate and level glide and finds where the gate shuts; the combs and allpasses then run
// over that stretch as block loops written here (the core's Comb and Allpass work per sample and
// return a number, which boxes), with the same arithmetic as the core's, so the samples are the
// same as with them.

import { MAX_BLOCK } from '../../contracts';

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
/** Feedback of the allpasses. */
const AP_GAIN = 0.5;

function pow2AtLeast(n: number): number {
  let size = 4;
  while (size < n) size *= 2;
  return size;
}

/**
 * Feedback comb with a one-pole low-pass in the loop (the Freeverb comb), as src/dsp/core's Comb
 * but a block at a time. Delay is a whole number of samples (rounded, clamped to 1..maxSamples).
 */
export class BlockComb {
  private readonly buf: Float64Array;
  private readonly mask: number;
  private readonly max: number;
  private w = 0;
  private d = 1;
  private filt = 0;
  private feedback = 0;

  constructor(maxSamples: number) {
    this.max = Math.max(1, Math.ceil(maxSamples || 1));
    this.buf = new Float64Array(pow2AtLeast(this.max + 1));
    this.mask = this.buf.length - 1;
    this.d = this.max;
  }

  setDelay(samples: number): void {
    const d = Math.round(samples) || 1;
    this.d = d < 1 ? 1 : d > this.max ? this.max : d;
  }

  setFeedback(feedback: number): void {
    this.feedback = feedback;
  }

  /**
   * Run x[from, to) through the comb and write its output to sum[from, to), or add it there when
   * `add`. Per sample: the output is the line read D back; what goes in is
   * x + feedback * lowpass(output), with values that could become denormal flushed to 0. The
   * feedback is a field (setFeedback), not an argument: a number passed to a call the optimizer
   * does not inline is boxed.
   */
  run(x: Float64Array, sum: Float64Array, from: number, to: number, add: boolean): void {
    const feedback = this.feedback;
    const buf = this.buf;
    const mask = this.mask;
    const d = this.d;
    const keep = 1 - DAMP;
    let w = this.w;
    let filt = this.filt;
    for (let i = from; i < to; i++) {
      const out = buf[(w - d) & mask]!;
      const f = out * keep + filt * DAMP;
      filt = f > 1e-20 || f < -1e-20 ? f : 0;
      const v = x[i]! + filt * feedback;
      buf[w] = v > 1e-20 || v < -1e-20 ? v : 0;
      w = (w + 1) & mask;
      sum[i] = add ? sum[i]! + out : out;
    }
    this.w = w;
    this.filt = filt;
  }

  clear(): void {
    this.buf.fill(0);
    this.filt = 0;
  }
}

/**
 * Schroeder allpass, as src/dsp/core's Allpass but in place over a block:
 * y = -g * u + u[n - D], u = x + g * u[n - D].
 */
export class BlockAllpass {
  private readonly buf: Float64Array;
  private readonly mask: number;
  private readonly max: number;
  private w = 0;
  private d = 1;

  constructor(maxSamples: number) {
    this.max = Math.max(1, Math.ceil(maxSamples || 1));
    this.buf = new Float64Array(pow2AtLeast(this.max + 1));
    this.mask = this.buf.length - 1;
    this.d = this.max;
  }

  setDelay(samples: number): void {
    const d = Math.round(samples) || 1;
    this.d = d < 1 ? 1 : d > this.max ? this.max : d;
  }

  /** Filter io[from, to) in place. */
  run(io: Float64Array, from: number, to: number): void {
    const gain = AP_GAIN;
    const buf = this.buf;
    const mask = this.mask;
    const d = this.d;
    let w = this.w;
    for (let i = from; i < to; i++) {
      const delayed = buf[(w - d) & mask]!;
      const u = io[i]! + gain * delayed;
      buf[w] = u > 1e-20 || u < -1e-20 ? u : 0;
      w = (w + 1) & mask;
      io[i] = delayed - gain * u;
    }
    this.w = w;
  }

  clear(): void {
    this.buf.fill(0);
  }
}

export class GatedRoom {
  private readonly sr: number;
  private readonly combL: BlockComb[] = [];
  private readonly combR: BlockComb[] = [];
  private readonly apL: BlockAllpass[] = [];
  private readonly apR: BlockAllpass[] = [];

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

  // Scratch for one stretch: the input, the gate and level per sample, and the two sides.
  private readonly xBuf = new Float64Array(MAX_BLOCK);
  private readonly gateBuf = new Float64Array(MAX_BLOCK);
  private readonly gainBuf = new Float64Array(MAX_BLOCK);
  private readonly sumL = new Float64Array(MAX_BLOCK);
  private readonly sumR = new Float64Array(MAX_BLOCK);

  constructor(sampleRate: number) {
    this.sr = sampleRate;
    for (let k = 0; k < COMBS; k++) {
      const max = Math.ceil((COMB_S[k]! + SPREAD_S) * sampleRate) + 2;
      this.combL.push(new BlockComb(max));
      this.combR.push(new BlockComb(max));
    }
    for (let k = 0; k < ALLPASS_S.length; k++) {
      const max = Math.ceil((ALLPASS_S[k]! + SPREAD_S) * sampleRate) + 2;
      const l = new BlockAllpass(max);
      const r = new BlockAllpass(max);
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
    const feedback = 0.7 + 0.24 * size;
    for (let k = 0; k < COMBS; k++) {
      this.combL[k]!.setDelay(COMB_S[k]! * s * this.sr);
      this.combR[k]!.setDelay((COMB_S[k]! + SPREAD_S) * s * this.sr);
      this.combL[k]!.setFeedback(feedback);
      this.combR[k]!.setFeedback(feedback);
    }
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
    // Stretches between openings: an opening (re)starts the hold at its own sample.
    let i = 0;
    while (i < n) {
      if (i === openA || i === openB) {
        this.hold = this.holdSamples;
        this.running = true;
        this.quiet = 0;
      }
      let end = n;
      if (openA > i && openA < end) end = openA;
      if (openB > i && openB < end) end = openB;
      if (this.running) this.stretch(send, outL, outR, i, end);
      i = end;
    }
  }

  /** Run the room over [from, to), in which no gate opens, while it is running. */
  private stretch(send: Float64Array, outL: Float64Array, outR: Float64Array, from: number, to: number): void {
    const gainCoef = this.gainCoef;
    const attackCoef = this.attackCoef;
    const releaseCoef = this.releaseCoef;
    const target = this.targetGain;
    const openMode = this.openMode;
    const xBuf = this.xBuf;
    const gateBuf = this.gateBuf;
    const gainBuf = this.gainBuf;

    // The gate: open while holding (or always, in open mode), then a fast exponential close.
    // The hold only counts down here, so the samples where an open room may count as quiet (its
    // hold is over) run from `quietFrom` to the end.
    let gate = this.gate;
    let hold = this.hold;
    let gain = this.gain;
    let stop = to;
    let shut = false;
    let quietFrom = to;
    for (let i = from; i < to; i++) {
      if (openMode || hold > 0) {
        gate = 1 + (gate - 1) * attackCoef;
        if (hold > 0) hold--;
      } else {
        gate *= releaseCoef;
        if (gate < 1e-5) {
          // Shut: nothing more can be heard. This sample is silent, and the level glide stops.
          stop = i;
          shut = true;
          break;
        }
      }
      gain = target + (gain - target) * gainCoef;
      gateBuf[i] = gate;
      gainBuf[i] = gain;
      xBuf[i] = send[i]! * INPUT_GAIN;
      if (openMode && hold === 0 && quietFrom === to) quietFrom = i;
    }
    this.hold = hold;

    let cleared = -1;
    if (stop > from) {
      const cl = this.combL;
      const cr = this.combR;
      const sumL = this.sumL;
      const sumR = this.sumR;
      // Summed in comb order, as the per-sample form added them.
      cl[0]!.run(xBuf, sumL, from, stop, false);
      cr[0]!.run(xBuf, sumR, from, stop, false);
      for (let k = 1; k < COMBS; k++) {
        cl[k]!.run(xBuf, sumL, from, stop, true);
        cr[k]!.run(xBuf, sumR, from, stop, true);
      }
      this.apL[0]!.run(sumL, from, stop);
      this.apL[1]!.run(sumL, from, stop);
      this.apR[0]!.run(sumR, from, stop);
      this.apR[1]!.run(sumR, from, stop);

      const quietLimit = this.quietLimit;
      let quiet = this.quiet;
      for (let i = from; i < stop; i++) {
        const yl = sumL[i]!;
        const yr = sumR[i]!;
        const g = gateBuf[i]! * gainBuf[i]!;
        const ol = yl * g;
        const or = yr * g;
        outL[i] = outL[i]! + (ol > 1e-20 || ol < -1e-20 ? ol : 0);
        outR[i] = outR[i]! + (or > 1e-20 || or < -1e-20 ? or : 0);
        // An open room is over when it has been all but silent for a while.
        if (i >= quietFrom) {
          if (yl < 1e-7 && yl > -1e-7 && yr < 1e-7 && yr > -1e-7 && xBuf[i] === 0) {
            if (++quiet >= quietLimit) {
              cleared = i;
              break;
            }
          } else quiet = 0;
        }
      }
      this.quiet = quiet;
    }

    if (shut) {
      // Start the next hit in a clean room.
      this.gate = 0;
      this.gain = gain;
      this.clear();
    } else if (cleared >= 0) {
      // The combs ran past the quiet sample, but clearing them leaves no trace of that: an
      // all-zero line sounds the same wherever its write position is.
      this.gate = gateBuf[cleared]!;
      this.gain = gainBuf[cleared]!;
      this.clear();
    } else {
      this.gate = gate;
      this.gain = gain;
    }
  }
}

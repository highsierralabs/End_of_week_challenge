// The sound engine (plan T28): the chirp and the ambient bed mixed, cleaned of DC and held under
// a soft ceiling. A plain class, so the AudioWorklet (worklet.ts) wraps it and Node tests run it
// sample for sample, as an earlier build of this repository does.
//
// The one thing to know before changing anything: `handle` takes messages (it may allocate;
// they come from the port), `process` fills one block and allocates nothing, and `status()`
// fills one record kept for the engine's life when `statusDue` says a report is due, so the
// audio thread builds no object for a report (postMessage clones it). `right` may be null for a
// one-channel output, so the worklet needs no scratch array of the output's length.
import { AmbientBed } from './bed';
import { ChirpPlayer, VOICE_21, VOICE_33 } from './chirp';
import { DcBlocker, Smoother, softLimit } from './dsp/filters';
import { type SoundStatus, type ToSound } from './protocol';

/** The soft limiter: untouched below the knee, never past the ceiling. */
export const KNEE = 0.6;
export const CEILING = 0.95;
/** Seconds between two status reports. */
const STATUS_S = 0.1;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export class SoundEngine {
  readonly sampleRate: number;
  readonly chirp: ChirpPlayer;
  readonly bed: AmbientBed;
  private readonly dcL: DcBlocker;
  private readonly dcR: DcBlocker;
  private chirpOn = true;
  private bedOn = true;
  private level = 1;
  private readonly chirpGain: Smoother;
  private readonly bedGain: Smoother;
  private readonly master: Smoother;
  private readonly bufL = new Float32Array(128);
  private readonly bufR = new Float32Array(128);
  private sinceStatus = 0;
  /** True when a status report is due; `status()` or `skipStatus()` clears it. */
  statusDue = false;
  /**
   * The one status record, refilled by every `status()`. Its numbers start as fractions so V8
   * gives the fields a double representation from the first write (dsp/filters.ts says why).
   */
  private readonly report: Mutable<SoundStatus> = { type: 'status', shift: 0.5, heardHz: 0.5, outHz: 0.5, level: 0.5, strain: 0.5, gain: 0.5, state: 'idle', overtone: 0.5, lowVoice: 0.5 };

  constructor(sampleRate: number, seed = 1) {
    this.sampleRate = sampleRate;
    this.chirp = new ChirpPlayer(sampleRate);
    this.bed = new AmbientBed(sampleRate, seed);
    this.dcL = new DcBlocker(8, sampleRate);
    this.dcR = new DcBlocker(8, sampleRate);
    this.chirpGain = new Smoother(1, 0.03, sampleRate / 128);
    this.bedGain = new Smoother(1, 0.3, sampleRate / 128);
    this.master = new Smoother(1, 0.01, sampleRate);
  }

  handle(msg: ToSound): void {
    switch (msg.type) {
      case 'grid':
        // Rev 5: the harmonics' strains, when the history carries them, go to their own voices.
        this.chirp.push(msg.reset, msg.t0, msg.dt, msg.plus, msg.cross, msg.plus3 && msg.cross3 && msg.plus21 && msg.cross21 ? [msg.plus3, msg.cross3, msg.plus21, msg.cross21] : undefined);
        break;
      case 'clear':
        this.chirp.clear();
        break;
      case 'clock':
        this.chirp.setClock(msg.rate, msg.hold);
        break;
      case 'ambient':
        this.bed.setTargets(msg.drone, msg.droneHz, msg.bright, msg.roar, msg.creak, msg.wind);
        break;
      case 'mix':
        this.chirpOn = msg.chirp;
        this.bedOn = msg.ambient;
        this.level = Number.isFinite(msg.level) ? Math.min(Math.max(msg.level, 0), 1) : 0;
        break;
    }
  }

  /**
   * Fill `left` and `right` (any length; worked in blocks of up to 128). With `right` null the
   * output has one channel and gets the left side of the mix.
   */
  process(left: Float32Array, right: Float32Array | null): void {
    const n = right ? Math.min(left.length, right.length) : left.length;
    for (let off = 0; off < n; off += 128) {
      const m = Math.min(128, n - off);
      this.block(m);
      for (let i = 0; i < m; i++) left[off + i] = this.bufL[i]!;
      if (right) for (let i = 0; i < m; i++) right[off + i] = this.bufR[i]!;
    }
  }

  private block(n: number): void {
    const l = this.bufL;
    const r = this.bufR;
    l.fill(0);
    r.fill(0);
    const cg = this.chirpGain.step(this.chirpOn ? 1 : 0);
    const bg = this.bedGain.step(this.bedOn ? 1 : 0);
    // The chirp always runs, so its clock and its loudness keep up while it is switched off.
    this.chirp.process(l, r, n, cg);
    for (let i = 0; i < n; i++) {
      l[i] = this.dcL.step(l[i]!);
      r[i] = this.dcR.step(r[i]!);
    }
    if (bg > 1e-4) this.bed.process(l, r, n, bg);
    for (let i = 0; i < n; i++) {
      const g = this.master.step(this.level);
      l[i] = softLimit(l[i]! * g, KNEE, CEILING);
      r[i] = softLimit(r[i]! * g, KNEE, CEILING);
    }
    this.sinceStatus += n / this.sampleRate;
    if (this.sinceStatus >= STATUS_S) {
      this.sinceStatus = 0;
      this.statusDue = true;
    }
  }

  /**
   * The report the host shows. The same record every call, refilled: post it (the port clones it)
   * or copy what you keep before the next call.
   */
  status(): SoundStatus {
    this.statusDue = false;
    const c = this.chirp;
    const heard = c.state === 'playing' && c.audible && c.shiftReady ? c.heardHz : 0;
    const r = this.report;
    r.shift = c.shift;
    r.heardHz = heard;
    r.outHz = heard * Math.pow(2, c.shift);
    r.level = c.takeLevel();
    r.strain = c.strain;
    r.gain = c.amplification * this.level;
    r.state = c.state;
    // Rev 5: the voices' strength against the main wave, while it is heard.
    r.overtone = heard > 0 ? c.voiceRatio[VOICE_33]! : 0;
    r.lowVoice = heard > 0 ? c.voiceRatio[VOICE_21]! : 0;
    return r;
  }

  /** A report fell due and nobody will read it (a quiet worklet): clear it, and restart the level's average. */
  skipStatus(): void {
    this.statusDue = false;
    this.chirp.takeLevel();
  }
}

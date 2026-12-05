// The sound engine (plan T28): the chirp and the ambient bed mixed, cleaned of DC and held under
// a soft ceiling. A plain class, so the AudioWorklet (worklet.ts) wraps it and Node tests run it
// sample for sample, as an earlier build of this repository does.
//
// The one thing to know before changing anything: `handle` takes messages (it may allocate;
// they come from the port), `process` fills one block and allocates nothing, and the status the
// host shows is read from fields when `statusDue` says a report is due, so that the worklet, not
// the engine, makes the one object a report needs.
import { AmbientBed } from './bed';
import { ChirpPlayer } from './chirp';
import { DcBlocker, Smoother, softLimit } from './dsp/filters';
import { type SoundStatus, type ToSound } from './protocol';

/** The soft limiter: untouched below the knee, never past the ceiling. */
export const KNEE = 0.6;
export const CEILING = 0.95;
/** Seconds between two status reports. */
const STATUS_S = 0.1;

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
  /** True when a status report is due; `status()` clears it. */
  statusDue = false;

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
        this.chirp.push(msg.reset, msg.t0, msg.dt, msg.plus, msg.cross);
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

  /** Fill `left` and `right` (any length; worked in blocks of up to 128). */
  process(left: Float32Array, right: Float32Array): void {
    const n = Math.min(left.length, right.length);
    for (let off = 0; off < n; off += 128) {
      const m = Math.min(128, n - off);
      this.block(m);
      for (let i = 0; i < m; i++) {
        left[off + i] = this.bufL[i]!;
        right[off + i] = this.bufR[i]!;
      }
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

  /** The report the host shows (a new object: call it outside `process`). */
  status(): SoundStatus {
    this.statusDue = false;
    const c = this.chirp;
    const heard = c.state === 'playing' && c.audible && c.shiftReady ? c.heardHz : 0;
    return { type: 'status', shift: c.shift, heardHz: heard, outHz: heard * Math.pow(2, c.shift), level: c.takeLevel(), strain: c.strain, state: c.state };
  }
}

// The chirp (plan T28, architecture.md section 9): the strain the scene's observer receives,
// read from the wave history at the pace of the simulation and turned into sound. Runs inside
// the AudioWorklet (through engine.ts) and in Node tests.
//
// How it works:
// 1. The host sends the strain h+ and hx on the history's own even grid of simulation time. As
//    each sample arrives, DESA-2 (dsp/desa.ts) measures its quadrature and its frequency per grid
//    step, so each channel becomes the analytic signal z = h + i q = A e^(i phi): the wave's own
//    amplitude A and its phase phi, which is unwrapped from sample to sample with that frequency.
// 2. A read clock moves through simulation time at the rate the host reports (the warp the
//    simulation achieves), a little behind the newest sample. It runs at exactly that rate while
//    its lag stays in a safe range, is trimmed by at most one percent when it drifts out of it,
//    and waits, silent, when the data runs out or the scene pauses.
// 3. At true speed (shift 0) the output is the strain itself, read at the clock's position with
//    the windowed-sinc resampler (dsp/sinc.ts): the computed waveform, resampled.
// 4. Shifted by k octaves, the output is A cos(psi), where psi advances 2^k times as fast as phi
//    (phi read between grid samples by a cubic through the phases and their measured rates, A by
//    a straight line). The wave's pitch moves by k octaves while its loudness and its timing stay
//    its own: the chirp still sweeps when the picture does. Both polarisations then sound at the
//    stronger one's shifted phase, each at its own loudness. The shift is chosen with hysteresis
//    to bring the heard frequency into 30 Hz to 3 kHz (a wave heard from 15 Hz up plays unshifted);
//    changing it crossfades in 15 ms.
//
// The one thing to know before changing anything: `process` runs per 128-sample block on the
// audio thread and must not allocate; every buffer is made in the constructor. The plan's
// Approach named a granular replay for the shift; this is a departure recorded in the plan's
// Revisions: grains long enough to carry a few cycles of a wave heard at 1 Hz span seconds of
// the picture, and replay a chirp's whole recent sweep inside each grain.
import { desa, type DesaOut } from './dsp/desa';
import { onePoleCoefficient, wrapAngle } from './dsp/filters';
import { SHORT_SINC } from './dsp/sinc';
import { type ChirpState } from './protocol';

/** Samples the ring holds: four times the wave history's 4,096. */
export const RING = 16384;
const MASK = RING - 1;
/**
 * The band a shifted wave is brought into, hertz (plan T28). Rev 3: from 60 Hz, was 30. GW150914
 * at the scene's warp of 0.02 landed at 51 Hz, where small speakers give almost nothing and the
 * ear needs about 10 dB more than at 100 Hz to hear it as loud (equal-loudness contours, ISO 226);
 * it now lands at about 100 Hz.
 */
export const BAND_LOW = 60;
export const BAND_HIGH = 3000;
/**
 * A wave heard at or above this plays as it is, unshifted (plan T28 Rev 1): GW150914 at warp 1
 * starts near 18 Hz, and is heard at its own pitch from its first orbit, its lowest octave below
 * what most speakers give, as in the published recordings.
 */
export const TRUE_LOW = 15;
/** A shift is kept while its output stays inside this wider band (hysteresis); a true pitch down to KEEP_TRUE_LOW. */
export const KEEP_LOW = 42;
export const KEEP_TRUE_LOW = 10;
export const KEEP_HIGH = 4200;
/** A shifted wave returns to its true pitch once that lies between RETURN_LOW and this. */
export const RETURN_LOW = 30;
export const RETURN_HIGH = 2500;
/** Shortest time between two changes of the shift, seconds. */
const SHIFT_MIN_S = 0.4;
/** The frequency is measured this long, silently, before the first shift is chosen, seconds. */
export const SETTLE_S = 0.25;
/** The read clock starts this much wall time behind the newest readable sample, besides one grid step. */
const LAG_S = 0.1;
/** The most the read clock is sped up or slowed down to bring its lag back into range. */
export const RATE_TRIM = 0.01;
/** Fades at pauses, starts and jumps, seconds. */
export const FADE_S = 0.02;
/** Crossfade between the resampled strain and the shifted wave when the shift changes, seconds. */
const BLEND_S = 0.015;
/** Loudness: the level a strain at the reference amplitude plays at, and the reference's floor and time constants. */
export const TARGET = 0.25;
/** Strains below this are played quieter in proportion: about what a ground-based detector can hear. */
export const STRAIN_FLOOR = 1e-23;
const ATTACK_S = 3;
const RELEASE_S = 12;
/** Seconds over which a re-sampled grid's small phase difference is faded in. */
const JOIN_S = 0.5;
/** Phase lock at shift 0, per sample: keeps psi on the wave's own phase, so a later shift starts from it. */
const LOCK = 0.002;

/** Choose a power-of-two shift that brings `heard` hertz into the band; 0 when it is between TRUE_LOW and BAND_HIGH already. */
export function chooseShift(heard: number): number {
  if (!(heard > 0) || !Number.isFinite(heard)) return 0;
  if (heard >= TRUE_LOW && heard <= BAND_HIGH) return 0;
  const k = heard < BAND_LOW ? Math.ceil(Math.log2(BAND_LOW / heard) - 1e-12) : -Math.ceil(Math.log2(heard / BAND_HIGH) - 1e-12);
  return Math.max(-30, Math.min(80, k));
}

/** One channel's multiplied phase psi. */
class Shifter {
  /**
   * [psi, the previous phi, 1 once started, psi's advance on the last step (0 on a fresh start)].
   * A typed array, so writing it allocates nothing (dsp/filters.ts says why).
   */
  readonly st = new Float64Array(4);
  get psi(): number {
    return this.st[0]!;
  }
  /** How far psi moved on the last step, radians; 0 when that step started afresh. */
  get advance(): number {
    return this.st[3]!;
  }

  /**
   * Advance psi by s times the wave's phase advance. `phi` is continuous (unwrapped, joined across
   * re-sampled grids by the player); `dPred` is the advance expected, used while the clock holds.
   * Returns true when this step started afresh on the wave's own phase.
   */
  step(phi: number, dPred: number, s: number, moving: boolean): boolean {
    const st = this.st;
    const before = st[0]!;
    if (!moving) {
      st[0] = wrapAngle(before + s * dPred);
      st[3] = wrapAngle(st[0] - before);
      return false;
    }
    let psi = before;
    let fresh = false;
    if (st[2] === 0) {
      // The first sample: start on the wave's own phase.
      psi = wrapAngle(phi);
      st[2] = 1;
      fresh = true;
    } else {
      const d = phi - st[1]!;
      if (Number.isFinite(d)) psi = wrapAngle(psi + s * d);
    }
    if (s === 1) psi = wrapAngle(psi + LOCK * wrapAngle(phi - psi));
    st[0] = psi;
    st[1] = phi;
    st[3] = fresh ? 0 : wrapAngle(psi - before);
    return fresh;
  }
  /** Start afresh on the next sample. */
  reset(): void {
    this.st[2] = 0;
  }
}

export class ChirpPlayer {
  // The ring of grid samples per channel: strain, unwrapped phase, amplitude, frequency (radians per grid step).
  private readonly hp = new Float64Array(RING);
  private readonly hx = new Float64Array(RING);
  private readonly fp = new Float64Array(RING);
  private readonly fx = new Float64Array(RING);
  private readonly ap = new Float64Array(RING);
  private readonly ax = new Float64Array(RING);
  private readonly wp = new Float64Array(RING);
  private readonly wx = new Float64Array(RING);
  private readonly desaOut: DesaOut = { omega: 0, q: 0 };
  private readonly weights = new Float64Array(SHORT_SINC.maxTaps);
  /** Time of logical index 0, the grid step, and the logical range held: [lo, hi), phase known below qhi. */
  private t0 = 0;
  private dt = 1;
  private lo = 0;
  private hi = 0;
  private qhi = 0;
  /**
   * Where a re-sampled grid joins the old one, its phases are moved to meet the old ones exactly:
   * [whole turns P, small rest P, whole turns X, small rest X, the share of the rest still applied].
   * The rest fades out over JOIN_S, so the re-sampling's own small error (about a percent, plan
   * T25) is spread over half a second instead of jumping, which a shift of 2^k would multiply.
   */
  private readonly join = new Float64Array(5);
  private readonly joinStep: number;
  /** What `evalAt` gives: [phase P, phase X, amplitude P, amplitude X, rate P, rate X]. */
  private readonly ev = new Float64Array(6);

  private readonly fs: number;
  /** Simulation time being read (sim units). */
  tRead = 0;
  /** The rate asked for and the rate used (sim units per audio second). */
  private rate = 0;
  private rateEff = 0;
  /** The lowest lag of late (falls at once, rises slowly), sim units. */
  private lagLow = 0;
  private hold = false;
  private started = false;
  private starved = false;
  /** Grid steps per audio sample the last time the clock moved: the pitch a fade-out keeps. */
  private lastStep = 0;
  private fade = 0;
  private readonly fadeStep: number;
  private readonly tailK: number;
  /** What was sounding when a jump cut it: it decays to zero (time constant 10 ms) instead of stopping dead. */
  private tailL = 0;
  private tailR = 0;
  /** The last output before its fade, per side: what a cut leaves in the tail. */
  private lastL = 0;
  private lastR = 0;
  private readonly sp = new Shifter();
  private readonly sx = new Shifter();
  /** True while the cross polarisation is the stronger by a margin (hysteresis): its phase is the one shifted. */
  private crossLeads = false;
  /**
   * The one phase both shifted channels sound at: [psi out]. It advances by the leading
   * polarisation's own psi advance, so when the lead changes over (plus and cross are often a
   * quarter turn apart) only the rate it follows changes, never its value: no click. It is set
   * to the leading psi when the shifters start afresh, and at shift 0 drawn gently onto it.
   */
  private readonly out = new Float64Array(1);
  /** 1 plays the resampled strain, 0 the shifted wave; moves towards 1 at shift 0. */
  private blend = 1;
  private readonly blendStep: number;

  /** The shift applied now (the output is 2^shift times the speed-given pitch). */
  shift = 0;
  private shiftSet = false;
  private sinceShift = 1e9;
  private logHeard = 0;
  private heardValid = false;
  /** Seconds the frequency has been measured before the first shift is chosen. */
  private settle = 0;
  /** False while the wave at the read position is a thousandth of the loudness reference or less. */
  audible = false;
  /** True once the first shift has been chosen (the chirp is silent before). */
  get shiftReady(): boolean {
    return this.shiftSet;
  }
  private readonly heardA: number;

  private peakRef = STRAIN_FLOOR;
  private primedLevel = false;
  private readonly attackA: number;
  private readonly releaseA: number;
  private gain = 0;
  private readonly gainA: number;
  /**
   * Rev 3: what a unit of strain becomes in the output, before the mix level and the volume:
   * the loudness reference's gain, `TARGET / peakRef`. The status reports it, so the caption can
   * say by how much the wave was made louder to be heard.
   */
  get amplification(): number {
    return this.primedLevel ? TARGET / this.peakRef : 0;
  }
  private readonly lagUpA: number;

  /** For the status: the dominant amplitude of the last block, the frequency in hertz before the shift. */
  strain = 0;
  heardHz = 0;
  private sumSq = 0;
  private sumN = 0;
  state: ChirpState = 'idle';

  constructor(sampleRate: number) {
    this.fs = sampleRate;
    this.fadeStep = 1 / (FADE_S * sampleRate);
    this.blendStep = 1 / (BLEND_S * sampleRate);
    this.joinStep = 1 / (JOIN_S * sampleRate);
    this.tailK = onePoleCoefficient(0.01, sampleRate);
    const block = sampleRate / 128;
    this.heardA = onePoleCoefficient(0.1, block);
    this.attackA = onePoleCoefficient(ATTACK_S, block);
    this.releaseA = onePoleCoefficient(RELEASE_S, block);
    this.gainA = onePoleCoefficient(0.05, sampleRate);
    this.lagUpA = onePoleCoefficient(2, block);
  }

  /** Take strain samples (see GridMsg in protocol.ts). */
  push(reset: 'none' | 'soft' | 'hard', t0: number, dt: number, plus: Float64Array, cross: Float64Array): void {
    if (!(dt > 0) || !Number.isFinite(t0)) return;
    let mode = reset;
    if (mode === 'none' && (this.hi === 0 || Math.abs(t0 - (this.t0 + this.hi * this.dt)) > 0.01 * this.dt || Math.abs(dt - this.dt) > 1e-9 * dt)) mode = 'soft';
    // The phases being played now, to join a re-sampled grid onto.
    let joinOld = false;
    let oldP = 0;
    let oldX = 0;
    if (mode === 'soft' && this.started && this.qhi - this.lo > 4) {
      this.evalAt((this.tRead - this.t0) / this.dt);
      oldP = this.ev[0]!;
      oldX = this.ev[1]!;
      joinOld = true;
    }
    if (mode !== 'none') {
      if (mode === 'hard') this.cut(true);
      this.t0 = t0;
      this.dt = dt;
      this.lo = this.hi = this.qhi = 0;
      this.join.fill(0);
      if (mode === 'soft' && this.started && this.tRead < t0 + 4 * dt) {
        this.cut(false);
        joinOld = false;
      }
    }
    const n = Math.min(plus.length, cross.length);
    for (let i = 0; i < n; i++) {
      const j = this.hi & MASK;
      const p = plus[i]!;
      const x = cross[i]!;
      this.hp[j] = Number.isFinite(p) ? p : 0;
      this.hx[j] = Number.isFinite(x) ? x : 0;
      this.hi++;
      if (this.hi - this.lo > RING - 64) this.lo = this.hi - (RING - 64);
    }
    this.measure();
    if (joinOld) {
      const pos = (this.tRead - this.t0) / this.dt;
      if (pos >= this.lo + 2 && pos <= this.qhi - 2) {
        this.evalAt(pos);
        const dp = oldP - this.ev[0]!;
        const dx = oldX - this.ev[1]!;
        const rp = wrapAngle(dp);
        const rx = wrapAngle(dx);
        const j = this.join;
        j[0] = dp - rp;
        j[1] = rp;
        j[2] = dx - rx;
        j[3] = rx;
        j[4] = 1;
      } else this.cut(false);
    }
  }

  /** The two channels' phase (with the join), amplitude and rate per grid step at grid position `pos`, into `ev`. */
  private evalAt(pos: number): void {
    const top = this.qhi - 1;
    let ki = Math.floor(pos);
    let u = pos - ki;
    if (ki < this.lo) {
      ki = this.lo;
      u = 0;
    } else if (ki > top - 1) {
      ki = top - 1;
      u = 1;
    }
    // A cubic through the two grid samples' phases and rates (Hermite form).
    const k0 = ki & MASK;
    const k1 = (ki + 1) & MASK;
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const wp0 = this.wp[k0]!;
    const wp1 = this.wp[k1]!;
    const wx0 = this.wx[k0]!;
    const wx1 = this.wx[k1]!;
    // The slopes are the phases' own central differences (Catmull and Rom), so the cubic agrees
    // with its neighbours; the measured rates are noisier, and any wiggle here is multiplied by 2^k.
    const km = (ki > this.lo ? ki - 1 : ki) & MASK;
    const k2 = (ki + 2 <= top ? ki + 2 : ki + 1) & MASK;
    const fpm = this.fp[km]!;
    const fp0 = this.fp[k0]!;
    const fp1 = this.fp[k1]!;
    const fp2 = this.fp[k2]!;
    const fxm = this.fx[km]!;
    const fx0 = this.fx[k0]!;
    const fx1 = this.fx[k1]!;
    const fx2 = this.fx[k2]!;
    const sp0 = km === k0 ? fp1 - fp0 : 0.5 * (fp1 - fpm);
    const sp1 = k2 === k1 ? fp1 - fp0 : 0.5 * (fp2 - fp0);
    const sx0 = km === k0 ? fx1 - fx0 : 0.5 * (fx1 - fxm);
    const sx1 = k2 === k1 ? fx1 - fx0 : 0.5 * (fx2 - fx0);
    const j = this.join;
    const ev = this.ev;
    ev[0] = h00 * fp0 + h10 * sp0 + h01 * fp1 + h11 * sp1 + j[0]! + j[1]! * j[4]!;
    ev[1] = h00 * fx0 + h10 * sx0 + h01 * fx1 + h11 * sx1 + j[2]! + j[3]! * j[4]!;
    ev[2] = this.ap[k0]! * (1 - u) + this.ap[k1]! * u;
    ev[3] = this.ax[k0]! * (1 - u) + this.ax[k1]! * u;
    ev[4] = wp0 * (1 - u) + wp1 * u;
    ev[5] = wx0 * (1 - u) + wx1 * u;
  }

  /** Forget everything: an empty scene. */
  clear(): void {
    this.cut(true);
    this.lo = this.hi = this.qhi = 0;
    this.join.fill(0);
  }

  setClock(rate: number, hold: boolean): void {
    this.rate = rate > 0 && Number.isFinite(rate) ? rate : 0;
    this.hold = hold;
  }

  /** Stop where the chirp is: what was sounding decays away, and the next start is fresh. `level` also re-learns the loudness and the shift. */
  private cut(level: boolean): void {
    this.tailL += this.lastL * this.fade;
    this.tailR += this.lastR * this.fade;
    this.fade = 0;
    this.started = false;
    this.sp.reset();
    this.sx.reset();
    if (level) {
      this.primedLevel = false;
      this.shiftSet = false;
      this.heardValid = false;
    }
  }

  /** Phase, amplitude and frequency of every sample whose two neighbours on each side have arrived. */
  private measure(): void {
    const top = this.hi - 1;
    const o = this.desaOut;
    while (this.qhi <= this.hi - 3) {
      const j = this.qhi;
      const a = Math.max(j - 2, this.lo) & MASK;
      const b = Math.max(j - 1, this.lo) & MASK;
      const c = j & MASK;
      const d = Math.min(j + 1, top) & MASK;
      const e = Math.min(j + 2, top) & MASK;
      const first = j <= this.lo;
      const pj = (j - 1) & MASK;
      desa(this.hp[a]!, this.hp[b]!, this.hp[c]!, this.hp[d]!, this.hp[e]!, first ? 0 : this.wp[pj]!, o);
      this.wp[c] = o.omega;
      this.ap[c] = Math.sqrt(this.hp[c]! * this.hp[c]! + o.q * o.q);
      this.fp[c] = unwrap(first, this.fp[pj]!, this.wp[pj]!, o.omega, this.hp[c]!, o.q);
      desa(this.hx[a]!, this.hx[b]!, this.hx[c]!, this.hx[d]!, this.hx[e]!, first ? 0 : this.wx[pj]!, o);
      this.wx[c] = o.omega;
      this.ax[c] = Math.sqrt(this.hx[c]! * this.hx[c]! + o.q * o.q);
      this.fx[c] = unwrap(first, this.fx[pj]!, this.wx[pj]!, o.omega, this.hx[c]!, o.q);
      this.qhi++;
    }
  }

  /** Decide, once a block, how the read clock moves. */
  private plan(): void {
    this.sinceShift += 128 / this.fs;
    if (this.qhi - this.lo < 24) {
      this.rateEff = 0;
      this.state = this.hi === 0 ? 'idle' : 'waiting';
      return;
    }
    const stepNominal = this.rate / (this.fs * this.dt);
    const half = SHORT_SINC.taps(1 / Math.max(1, stepNominal)) / 2;
    const newest = this.t0 + (this.qhi - 1 - half) * this.dt;
    const earliest = this.t0 + (this.lo + half) * this.dt;
    const lagStart = this.dt + this.rate * LAG_S;
    if (this.rate === 0) {
      this.rateEff = 0;
      this.state = 'paused';
      return;
    }
    if (!this.started) {
      if (newest - earliest < lagStart) {
        this.rateEff = 0;
        this.state = 'waiting';
        return;
      }
      this.tRead = newest - lagStart;
      this.lagLow = lagStart;
      this.started = true;
      this.starved = false;
      this.sp.reset();
      this.sx.reset();
    }
    const lag = newest - this.tRead;
    if (lag > Math.max(8 * lagStart, lagStart + this.rate * 0.5) || this.tRead < earliest) {
      // Far behind the picture (a long stall, a suspended context): jump to now.
      this.cut(false);
      this.rateEff = 0;
      this.state = 'waiting';
      return;
    }
    if (lag <= 0) this.starved = true;
    else if (this.starved && lag >= 0.5 * lagStart) this.starved = false;
    if (this.starved) {
      this.rateEff = 0;
      this.state = 'waiting';
      return;
    }
    // New samples arrive in steps (a grid step, a frame), so the lag is a sawtooth. Its lowest
    // points are what matter: kept above a small margin and below a generous limit, the clock runs
    // at exactly the asked rate, and only outside that range is it trimmed, by at most 1 percent.
    if (lag < this.lagLow) this.lagLow = lag;
    else this.lagLow += (lag - this.lagLow) * this.lagUpA;
    const low = 0.5 * this.dt + this.rate * 0.01;
    const high = Math.max(6 * this.dt, this.rate * 0.25);
    const trim = this.lagLow < low ? -RATE_TRIM : this.lagLow > high ? RATE_TRIM : 0;
    this.rateEff = this.rate * (1 + trim);
    this.state = 'playing';
  }

  /**
   * Once a block, at the read position: the wave's amplitude (for the loudness reference) and its
   * frequency (for the shift). The shift is first chosen only after the frequency has been
   * measured for SETTLE_S, and the chirp stays silent until then: a wrong first guess, made from
   * the first samples of a new scene, would otherwise hold for the whole of a short merger.
   */
  private listen(): void {
    const pos = (this.tRead - this.t0) / this.dt;
    const top = this.qhi - 1;
    let k = Math.floor(pos);
    let u = pos - k;
    if (k < this.lo) {
      k = this.lo;
      u = 0;
    } else if (k > top - 1) {
      k = top - 1;
      u = 1;
    }
    const k0 = k & MASK;
    const k1 = (k + 1) & MASK;
    const aP = this.ap[k0]! * (1 - u) + this.ap[k1]! * u;
    const aX = this.ax[k0]! * (1 - u) + this.ax[k1]! * u;
    const a = aP >= aX ? aP : aX;
    const w = aP >= aX ? this.wp[k0]! * (1 - u) + this.wp[k1]! * u : this.wx[k0]! * (1 - u) + this.wx[k1]! * u;
    this.strain = a;
    if (a > 0 && Number.isFinite(a)) {
      if (!this.primedLevel) {
        this.peakRef = Math.max(a, STRAIN_FLOOR);
        this.gain = TARGET / this.peakRef;
        this.primedLevel = true;
      } else if (!this.hold && this.rateEff > 0) {
        const c = a > this.peakRef ? this.attackA : this.releaseA;
        this.peakRef = Math.max(STRAIN_FLOOR, this.peakRef + (a - this.peakRef) * c);
      }
    }
    this.audible = a > 1e-3 * this.peakRef;
    if (!(this.rate > 0) || !(w > 0) || !this.audible) return;
    const heard = (w * this.rate) / (this.dt * 2 * Math.PI);
    if (!(heard > 0) || !Number.isFinite(heard)) return;
    const l = Math.log2(heard);
    if (!this.heardValid) {
      this.logHeard = l;
      this.heardValid = true;
      this.settle = 0;
    } else this.logHeard += (l - this.logHeard) * this.heardA;
    const f = Math.pow(2, this.logHeard);
    this.heardHz = f;
    if (!this.shiftSet) {
      this.settle += 128 / this.fs;
      if (this.settle < SETTLE_S) return;
      this.shift = chooseShift(f);
      this.blend = this.shift === 0 ? 1 : 0;
      this.shiftSet = true;
      this.sinceShift = 0;
      return;
    }
    const out = f * Math.pow(2, this.shift);
    const low = this.shift === 0 ? KEEP_TRUE_LOW : KEEP_LOW;
    // The true pitch is preferred: a shifted wave goes back to its own pitch once that is well
    // inside hearing (a first choice made while the simulation was slow to start is undone).
    const backHome = this.shift !== 0 && f >= RETURN_LOW && f <= RETURN_HIGH;
    if ((backHome || out < low || out > KEEP_HIGH) && this.sinceShift >= SHIFT_MIN_S) {
      const next = chooseShift(f);
      if (next !== this.shift) {
        this.shift = next;
        this.sinceShift = 0;
      }
    }
  }

  /** Add the chirp, at `level` (0 to 1), into the two outputs. */
  process(left: Float32Array, right: Float32Array, n: number, level: number): void {
    this.plan();
    if (this.started) this.listen();
    const s = Math.pow(2, this.shift);
    const moving = this.rateEff > 0;
    const step = this.rateEff / (this.fs * this.dt);
    if (moving) this.lastStep = step;
    const target = moving && this.shiftSet ? 1 : 0;
    const blendTarget = this.shift === 0 ? 1 : 0;
    const cutoff = 1 / Math.max(1, this.rate / (this.fs * this.dt));
    const taps = SHORT_SINC.taps(cutoff);
    const top = this.qhi - 1;
    const lo = this.lo;
    const advance = this.rateEff / this.fs;
    const gainTarget = TARGET / this.peakRef;
    for (let i = 0; i < n; i++) {
      let yl = 0;
      let yr = 0;
      if (this.started && (this.fade > 0 || target > 0)) {
        const pos = (this.tRead - this.t0) / this.dt;
        // The resampled strain.
        let p = 0;
        let x = 0;
        if (this.blend > 0 || blendTarget > 0) {
          const first = SHORT_SINC.weights(pos, cutoff, this.weights);
          for (let j = 0; j < taps; j++) {
            let k = first + j;
            k = (k < lo ? lo : k > top ? top : k) & MASK;
            const w = this.weights[j]!;
            p += w * this.hp[k]!;
            x += w * this.hx[k]!;
          }
        }
        // The wave's phase between two grid samples, its amplitude and rate.
        this.evalAt(pos);
        const ev = this.ev;
        const phP = ev[0]!;
        const phX = ev[1]!;
        const aP = ev[2]!;
        const aX = ev[3]!;
        const oP = ev[4]!;
        const oX = ev[5]!;
        const jr = this.join[4]!;
        if (jr > 0) this.join[4] = jr > this.joinStep ? jr - this.joinStep : 0;
        const stepNow = moving ? step : this.lastStep;
        const freshP = this.sp.step(phP, oP * stepNow, s, moving);
        const freshX = this.sx.step(phX, oX * stepNow, s, moving);
        if (this.blend < blendTarget) this.blend = Math.min(blendTarget, this.blend + this.blendStep);
        else if (this.blend > blendTarget) this.blend = Math.max(blendTarget, this.blend - this.blendStep);
        // Shifted, both polarisations sound at the stronger one's phase: each channel's own small
        // phase errors, multiplied by 2^k, would make the two beat against each other.
        if (this.crossLeads ? aP > 1.2 * aX : aX > 1.2 * aP) this.crossLeads = !this.crossLeads;
        const lead = this.crossLeads ? this.sx : this.sp;
        const out = this.out;
        if (freshP || freshX) out[0] = lead.psi;
        else {
          let o = out[0]! + lead.advance;
          if (s === 1) o += LOCK * wrapAngle(lead.psi - o);
          out[0] = wrapAngle(o);
        }
        const c = Math.cos(out[0]!);
        const outP = this.blend * p + (1 - this.blend) * aP * c;
        const outX = this.blend * x + (1 - this.blend) * aX * c;
        this.gain += (gainTarget - this.gain) * this.gainA;
        if (this.fade < target) this.fade = Math.min(target, this.fade + this.fadeStep);
        else if (this.fade > target) this.fade = Math.max(target, this.fade - this.fadeStep);
        const ug = this.gain * level;
        let ul = (0.75 * outP + 0.25 * outX) * ug;
        let ur = (0.25 * outP + 0.75 * outX) * ug;
        if (!Number.isFinite(ul) || !Number.isFinite(ur)) ul = ur = 0;
        this.lastL = ul;
        this.lastR = ur;
        yl = ul * this.fade;
        yr = ur * this.fade;
        this.tRead += advance;
      } else if (moving) {
        this.tRead += advance;
      }
      // What a cut left behind, decaying.
      if (this.tailL !== 0 || this.tailR !== 0) {
        yl += this.tailL;
        yr += this.tailR;
        this.tailL -= this.tailL * this.tailK;
        this.tailR -= this.tailR * this.tailK;
        if (Math.abs(this.tailL) < 1e-7 || !Number.isFinite(this.tailL)) this.tailL = 0;
        if (Math.abs(this.tailR) < 1e-7 || !Number.isFinite(this.tailR)) this.tailR = 0;
      }
      left[i] = left[i]! + yl;
      right[i] = right[i]! + yr;
      this.sumSq += yl * yl + yr * yr;
      this.sumN += 2;
    }
  }

  /** Root-mean-square output since the last call, and reset. */
  takeLevel(): number {
    const r = this.sumN > 0 ? Math.sqrt(this.sumSq / this.sumN) : 0;
    this.sumSq = 0;
    this.sumN = 0;
    return r;
  }
}

/** The unwrapped phase of a new sample: the previous one plus the measured advance, corrected by the sample's own angle. */
function unwrap(first: boolean, prevPhase: number, prevOmega: number, omega: number, h: number, q: number): number {
  const angle = h === 0 && q === 0 ? Number.NaN : Math.atan2(q, h);
  if (first) return Number.isFinite(angle) ? angle : 0;
  const advance = 0.5 * (prevOmega + omega);
  const predicted = prevPhase + advance;
  const out = Number.isFinite(angle) ? predicted + wrapAngle(angle - predicted) : predicted;
  return Number.isFinite(out) ? out : 0;
}

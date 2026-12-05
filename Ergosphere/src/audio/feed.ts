// What the sound host sends the chirp (plan T28): the strain the scene's observer receives,
// computed with the contract's `strainAt` at every sample of the wave history (plan T25), and
// only what is new since the last frame. Pure: no DOM, no clock; the host and the tests call it.
//
// The one thing to know before changing anything: the chirp unwraps the wave's phase from sample
// to sample, so the message's `reset` must say the truth. `none` only when the samples continue
// the same grid; `soft` when the history was re-sampled onto a new grid (the same wave, so it
// plays on); `hard` when the wave itself changed (a new scene, time going back, a jump, another
// observer), which fades out and starts again.
//
// Rev 5: a history that carries the harmonics (`i3`, `j2`, CCR-11) is sent as three strains, the
// mass quadrupole's (the main (2,2) wave) in `plus`/`cross`, the octupole's ((3,3)) and the current
// quadrupole's ((2,1)) beside it, so the chirp can give each its own voice. Their sum is exactly
// what `strainAt` gives for the whole history; a history without them is sent as before.
import { strainAt, type GwHistory } from '../contracts/gw';
import { type GwObserver } from '../contracts/scene';
import { type GridMsg } from './protocol';

export class ChirpFeed {
  private last: GwHistory | null = null;
  private lastEpoch: number | null = null;
  private lastDt = 0;
  /** Simulation time of the newest sample sent. */
  private lastNewest = 0;
  private observer: GwObserver | null = null;
  private forceHard = true;

  /** The next update starts afresh (sound switched on, a scene loaded, a jump the history does not show). */
  restart(): void {
    this.forceHard = true;
  }

  /** The message for this frame's history, `{ type: 'clear' }` when the history went away, or null when nothing is new. */
  update(gw: GwHistory | null, observer: GwObserver): GridMsg | { readonly type: 'clear' } | null {
    if (!gw || !(gw.count >= 1) || !(gw.dt > 0)) {
      const had = this.last !== null;
      this.last = null;
      this.forceHard = true;
      return had ? { type: 'clear' } : null;
    }
    const sameObserver = this.observer !== null && this.observer.distance === observer.distance && this.observer.inclination === observer.inclination && this.observer.azimuth === observer.azimuth;
    if (gw === this.last && sameObserver && !this.forceHard) return null;
    const newest = gw.t0 + (gw.count - 1) * gw.dt;
    const epoch = epochOf(gw);
    let reset: GridMsg['reset'];
    let from = 0;
    if (this.forceHard || !sameObserver || this.last === null || newest < this.lastNewest - 0.5 * this.lastDt) {
      reset = 'hard';
    } else if (epoch !== this.lastEpoch || Math.abs(gw.dt - this.lastDt) > 1e-12 * gw.dt) {
      reset = 'soft';
    } else {
      const k = Math.round((this.lastNewest - gw.t0) / gw.dt) + 1;
      const aligned = Math.abs(gw.t0 + (k - 1) * gw.dt - this.lastNewest) < 1e-6 * gw.dt;
      if (aligned && k >= 1) {
        reset = 'none';
        from = k;
      } else reset = 'soft';
    }
    this.last = gw;
    this.lastEpoch = epoch;
    this.lastDt = gw.dt;
    this.observer = { distance: observer.distance, inclination: observer.inclination, azimuth: observer.azimuth };
    this.forceHard = false;
    if (reset === 'none' && from >= gw.count) return null;
    const n = gw.count - from;
    const plus = new Float64Array(n);
    const cross = new Float64Array(n);
    const last = gw.count - 1;
    // Rev 5: a history with the harmonics (CCR-11) is split into three strains, each its own voice.
    const parts = gw.i3 && gw.j2 ? this.split(gw) : null;
    const higher = parts ? { plus3: new Float64Array(n), cross3: new Float64Array(n), plus21: new Float64Array(n), cross21: new Float64Array(n) } : null;
    for (let i = 0; i < n; i++) {
      // The newest sample is asked for a hair inside the history: at exactly t0 + (count - 1) dt,
      // rounding can put it just past the end, and `strainAt` then answers zero (seen, a click).
      const k = from + i;
      const t = gw.t0 + (k === last && k > 0 ? k - 1e-9 : k) * gw.dt;
      if (parts && higher) {
        const h = strainAt(parts.quadrupole, observer, t);
        const o = strainAt(parts.octupole, observer, t);
        const c = strainAt(parts.current, observer, t);
        plus[i] = h.plus;
        cross[i] = h.cross;
        // `strainAt` is linear in each series, so these differences are the octupole's and the
        // current quadrupole's own strain, and the three add up to the full strain exactly.
        higher.plus3[i] = o.plus - h.plus;
        higher.cross3[i] = o.cross - h.cross;
        higher.plus21[i] = c.plus - h.plus;
        higher.cross21[i] = c.cross - h.cross;
      } else {
        const h = strainAt(gw, observer, t);
        plus[i] = h.plus;
        cross[i] = h.cross;
      }
    }
    this.lastNewest = newest;
    const msg: GridMsg = { type: 'grid', reset, t0: gw.t0 + from * gw.dt, dt: gw.dt, plus, cross };
    return higher ? { ...msg, ...higher } : msg;
  }

  /**
   * Rev 5: the history three ways, through the contract's own `strainAt`: the mass quadrupole
   * alone (the (2,2) wave), with the mass octupole (adds the (3,3) wave; the model carries no
   * (3,1)), and with the current quadrupole (adds the (2,1) wave). The zero series are kept and
   * reused while the history's length stays the same.
   */
  private split(gw: GwHistory): { quadrupole: GwHistory; octupole: GwHistory; current: GwHistory } {
    const n3 = gw.i3!.length;
    const n2 = gw.j2!.length;
    if (this.zero3.length !== n3) this.zero3 = new Float32Array(n3);
    if (this.zero2.length !== n2) this.zero2 = new Float32Array(n2);
    const base = { dt: gw.dt, t0: gw.t0, count: gw.count, q2: gw.q2, origin: gw.origin };
    return { quadrupole: base, octupole: { ...base, i3: gw.i3!, j2: this.zero2 }, current: { ...base, i3: this.zero3, j2: gw.j2! } };
  }
  private zero3 = new Float32Array(0);
  private zero2 = new Float32Array(0);
}

/** The wave system's epoch when the history carries one (plan T25's `GwExtra`), else null. */
function epochOf(gw: GwHistory): number | null {
  const e = (gw as { readonly epoch?: unknown }).epoch;
  return typeof e === 'number' ? e : null;
}

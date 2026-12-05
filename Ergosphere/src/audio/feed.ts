// What the sound host sends the chirp (plan T28): the strain the scene's observer receives,
// computed with the contract's `strainAt` at every sample of the wave history (plan T25), and
// only what is new since the last frame. Pure: no DOM, no clock; the host and the tests call it.
//
// The one thing to know before changing anything: the chirp unwraps the wave's phase from sample
// to sample, so the message's `reset` must say the truth. `none` only when the samples continue
// the same grid; `soft` when the history was re-sampled onto a new grid (the same wave, so it
// plays on); `hard` when the wave itself changed (a new scene, time going back, a jump, another
// observer), which fades out and starts again.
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
    for (let i = 0; i < n; i++) {
      // The newest sample is asked for a hair inside the history: at exactly t0 + (count - 1) dt,
      // rounding can put it just past the end, and `strainAt` then answers zero (seen, a click).
      const k = from + i;
      const h = strainAt(gw, observer, gw.t0 + (k === last && k > 0 ? k - 1e-9 : k) * gw.dt);
      plus[i] = h.plus;
      cross[i] = h.cross;
    }
    this.lastNewest = newest;
    return { type: 'grid', reset, t0: gw.t0 + from * gw.dt, dt: gw.dt, plus, cross };
  }
}

/** The wave system's epoch when the history carries one (plan T25's `GwExtra`), else null. */
function epochOf(gw: GwHistory): number | null {
  const e = (gw as { readonly epoch?: unknown }).epoch;
  return typeof e === 'number' ? e : null;
}

// What the wave system puts in every snapshot under `extras.gw` (plan T25): the whole wave
// history as the contract's `GwHistory`, with a few numbers beside it for the readers that want
// more than the history (the wave panel, the sound, the texture upload of the wave displays).
//
// The one thing to know before changing anything: the payload IS a `GwHistory`. The state store
// (plan T13) takes `extras.gw` as the history when it has the history's fields, and hands it to
// every display through `FrameContext.gw` and `AppServices.gw`; adding fields is safe, renaming
// one of the history's is not. A new payload object is made whenever a sample was added, and
// the same object is sent again when none was, so "is it the same object" is a cheap test for
// "did anything change".
import { type GwHistory } from '../../../contracts/gw';

/** The id of the wave system and its key in `SimSnapshot.extras`. */
export const GW_SYSTEM_ID = 'gw';

export interface GwExtra extends GwHistory {
  /**
   * Bumped when the samples are not the previous payload's plus new ones at the end: the grid
   * spacing was re-chosen, or the history was restarted. A reader that keeps a copy (a texture)
   * replaces all of it.
   */
  readonly epoch: number;
  /** Samples at the end of `q2` that the previous payload of the same epoch did not have. */
  readonly appended: number;
  /** The most samples the history holds. */
  readonly capacity: number;
  /**
   * Power being radiated now by the quadrupole formula, (1/5) of the square of the trace-free
   * third derivative, in sim units (G = c = 1, so in units of c^5 / G, about 3.63e52 W). From
   * the last two samples: good to about half a percent at the history's sampling.
   */
  readonly power: number;
  /**
   * Angular frequency of the strongest wave now, radians per sim time: twice the orbital
   * frequency of the pair of bodies that radiates most (or of the merger model while one is
   * playing). Zero when nothing orbits. Divide by 2 pi and by `SIM_TIME_S` for hertz.
   */
  readonly waveOmega: number;
}

/** True when `x` is the wave system's payload. */
export function isGwExtra(x: unknown): x is GwExtra {
  if (typeof x !== 'object' || x === null) return false;
  const h = x as Record<string, unknown>;
  return typeof h.dt === 'number' && typeof h.t0 === 'number' && typeof h.count === 'number' && h.q2 instanceof Float32Array
    && Array.isArray(h.origin) && typeof h.epoch === 'number' && typeof h.appended === 'number' && typeof h.power === 'number' && typeof h.waveOmega === 'number';
}

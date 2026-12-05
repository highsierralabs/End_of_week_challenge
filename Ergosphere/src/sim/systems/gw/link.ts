// How the merger system tells the wave system about a merger it is playing (plan T25): a list,
// one per world, of the models whose wave must be added to the history and whose two holes must
// not be counted as moving points while the model speaks for them.
//
// The one thing to know before changing anything: the two systems are made separately at every
// load and never hold each other. They meet only through this list, found by the world they
// share, so either one works alone: with no merger system the list stays empty, and with no
// wave system nobody reads it. Indices into the world go stale whenever a body is removed, so
// a model names its holes by id and `resolveHeld` looks the indices up again when they no
// longer match.
import { type World } from '../../../contracts/sim';

/** One merger being played, as the wave system needs it. Times are the world's. */
export interface WaveModel {
  /** Hand-over: the model's wave is added to the history after this time. */
  readonly t0: number;
  /** The model's wave is zero from here on. */
  readonly tEnd: number;
  /** The two holes the model speaks for. */
  readonly ids: readonly [string, string];
  /** True while those two are still two bodies of the world: their own motion about each other is then left out of the point-mass sum. */
  held: boolean;
  /** Where the two were at the last look. Kept up by `resolveHeld`. */
  i1: number;
  i2: number;
  /** Add the six components of the model's quadrupole second derivative at world time `t` to `out`. Must not allocate. */
  addQ2(t: number, out: Float64Array | number[]): void;
  /** The model's orbital frequency at world time `t`, radians per sim time: half the wave's. The history's grid follows it. */
  omegaAt(t: number): number;
  /**
   * Rev 5 (CCR-11), present only for a model that carries higher modes: add the third derivative
   * of its mass octupole (ten numbers) and the second derivative of its current quadrupole (six)
   * at world time `t` to the two arrays. Must not allocate.
   */
  addHigher?(t: number, i3: Float64Array | number[], j2: Float64Array | number[]): void;
}

export interface WaveSources {
  readonly models: WaveModel[];
}

const SOURCES = new WeakMap<World, WaveSources>();

/** The list for this world, made on first use. */
export function waveSourcesOf(world: World): WaveSources {
  let s = SOURCES.get(world);
  if (!s) {
    s = { models: [] };
    SOURCES.set(world, s);
  }
  return s;
}

/**
 * Make `model.i1` and `model.i2` the present indices of its two holes. False when the model
 * does not hold two bodies now (it is past its peak, or one of them is gone).
 */
export function resolveHeld(world: World, model: WaveModel): boolean {
  if (!model.held) return false;
  const meta = world.meta;
  if (!(model.i1 >= 0 && model.i1 < world.count && meta[model.i1]!.id === model.ids[0])) model.i1 = world.indexOf(model.ids[0]);
  if (!(model.i2 >= 0 && model.i2 < world.count && meta[model.i2]!.id === model.ids[1])) model.i2 = world.indexOf(model.ids[1]);
  return model.i1 >= 0 && model.i2 >= 0;
}

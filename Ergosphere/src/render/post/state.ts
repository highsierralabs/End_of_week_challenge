// What the three post layers share, one record per graphics kit: the bloom levels the first
// makes, the exposure the second works out from them, and the settings the third reads. Also
// the small control surface the app shell, the tour and the dev page use (`postControls`).
//
// The one thing to know before changing anything: the layers meet only here. The pipeline
// draws them in order through the registry and knows none of them, so each must cope with the
// others being absent or switched off: `mipsFresh` and `bloomFresh` are raised by the bloom
// layer and lowered by whoever uses them, and a layer that finds them down simply does without
// (no bloom in the picture, the exposure held where it was).
import { type GfxCore } from '../../contracts/render';
import { type Target } from '../../gfx/index';
import { BLOOM_SPREAD, BLOOM_WEIGHT } from './bloom';
import { clampStops } from './exposure';
import { DEFAULT_CURVE, type CurveId } from './tonemap';

/** What a dev page may change; the app leaves these alone. */
export interface PostSettings {
  /** Share of the picture taken from the bloom image. */
  bloomWeight: number;
  /** Share each bloom level takes from the level below it on the way up. */
  bloomSpread: number;
  /** False leaves the output undithered, to show the banding the dither hides. */
  dither: boolean;
  curve: CurveId;
}

export interface PostState {
  /** Frames the output layer has drawn; seeds the dither. */
  frame: number;
  /** The bloom chain, largest first. Level 0 is half the frame. */
  readonly levels: Target[];
  /** True when the levels hold this frame's averages and nobody has metered them yet. */
  mipsFresh: boolean;
  /** True when level 0 holds this frame's bloom image and the output layer has not used it yet. */
  bloomFresh: boolean;
  /** The automatic exposure in use, in stops, or null before the first measurement. */
  exposureStops: number | null;
  /** What the last measurement asks for, in stops, already limited to the sky's exposure. */
  meteredStops: number | null;
  /** The stops the exposure is held at, or null while it follows the measurements. */
  lockStops: number | null;
  /** True while a readback of the smallest level is on its way. */
  meterPending: boolean;
  /** Frames until the next readback may start. */
  meterWait: number;
  /** Counts the times the exposure was forgotten: a readback started before the last of them is of an old picture and is dropped. */
  meterEpoch: number;
  readonly settings: PostSettings;
}

const states = new WeakMap<object, PostState>();

/** The record of this kit, made on first use. */
export function postState(gfx: GfxCore): PostState {
  let state = states.get(gfx);
  if (!state) {
    state = {
      frame: 0,
      levels: [],
      mipsFresh: false,
      bloomFresh: false,
      exposureStops: null,
      meteredStops: null,
      lockStops: null,
      meterPending: false,
      meterWait: 0,
      meterEpoch: 0,
      settings: { bloomWeight: BLOOM_WEIGHT, bloomSpread: BLOOM_SPREAD, dither: true, curve: DEFAULT_CURVE },
    };
    states.set(gfx, state);
    newest = state;
  }
  return state;
}

let newest: PostState | null = null;

/**
 * The record made last, for a script that has the page but not the kit (a probe run against
 * the dev server imports this module and reads the exposure in use). The app does not need it.
 */
export function newestPostState(): PostState | null {
  return newest;
}

/** What the app shell, the tour, clips and the dev page may do to the post stage. */
export interface PostControls {
  /** The automatic exposure in use, in stops (0 before the first measurement). The visitor's trim is added on top of it. */
  readonly exposureStops: number;
  /** What the newest measurement asks for, or null before the first. */
  readonly meteredStops: number | null;
  readonly locked: boolean;
  /**
   * Hold the exposure: at the value in use now, or at `stops`. The tour and clip capture use
   * this so that a cut does not pump the brightness.
   */
  lockExposure(stops?: number): void;
  /** Let the exposure follow the picture again, easing from where it was held. */
  unlockExposure(): void;
  /** Forget the exposure, so that the next frame measures and jumps straight to it (a new scene). */
  resetExposure(): void;
  readonly settings: PostSettings;
  /** The bloom chain, largest first, for measurements. Empty until the bloom layer has drawn. */
  readonly bloomLevels: readonly Target[];
}

export function postControls(gfx: GfxCore): PostControls {
  const state = postState(gfx);
  return {
    get exposureStops() {
      return state.exposureStops ?? 0;
    },
    get meteredStops() {
      return state.meteredStops;
    },
    get locked() {
      return state.lockStops !== null;
    },
    lockExposure(stops) {
      state.lockStops = clampStops(stops ?? state.exposureStops ?? 0);
      state.exposureStops = state.lockStops;
    },
    unlockExposure() {
      state.lockStops = null;
    },
    resetExposure() {
      state.meterEpoch++;
      state.meteredStops = null;
      if (state.lockStops === null) state.exposureStops = null;
    },
    settings: state.settings,
    get bloomLevels() {
      return state.levels;
    },
  };
}

// The front door of the store: `createStore` for the app shell, and the names other plans may
// import from this folder.
//
// The one thing to know before changing anything: this file is the only one here that imports
// the scenario registry, which loads every `scenarios.ts` in the build. The store itself
// (store.ts) takes its scenarios as an argument, so it can be built and tested with none.
import { scenarios } from '../registry/scenarios';
import { buildStore, type Store, type StoreOptions } from './store';
import { type SimClientLike } from './types';

/** The store over this simulation client, finding scenarios in the registry unless others are given. */
export function createStore(client: SimClientLike, options: Partial<StoreOptions> = {}): Store {
  return buildStore(client, { ...options, scenarios: options.scenarios ?? scenarios });
}

export { buildStore, type CameraSource, type Store, type StoreOptions } from './store';
export { type ScenarioEntry, type ScenarioSource, eagerScenarioSource, entryOf, lazyScenarioSource } from './scenario-source';
export { type HistoryState, type LoadReason, type SceneRead, type ShareTime, type SimClientLike, type SoundPrefs, type TierChoice } from './types';
export { type ShareLink, LINK_WARN_CHARS, decodeShare, encodeShare, makeShareLink, shareDataOf, unpackTime } from './share';
export { type StorageLike, STORAGE_KEY } from './persist';
export { FILE_SUFFIX, readSceneFile, sceneFileName, sceneFileText } from './files';
export { type ApproachAdvisor, type WarpAdvice, APPROACH_WALL_S, approachAdvisorOf, holeTimeScaleS, nearestRung, rescaleFactor, warpForApproach } from './warp-advice';
export { MAX_FRAME_S, STEP_WALL_S, WARP_MAX, WARP_MIN, clampWarp, nextWarp } from './time';
export { type ResolvedUnit, AUTO_UNIT, DEFAULT_UNITS, RG_UNIT, autoUnitId, formatNumber, formatValue, parseNumber, parseValue, resolveUnit } from './units';

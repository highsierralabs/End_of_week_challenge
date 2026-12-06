// FROZEN contract (plan T00). Implemented by src/engine (plan T02):
//   createLocalEngine(): Engine   in src/engine/local.ts    (same thread: tests, fallback)
//   createWorkerEngine(): Engine  in src/engine/client.ts   (a module Web Worker)
import type { DetectorImage, Hypothesis, HypothesisResult, Peak, ReconResult } from './analysis';
import type { Placement } from './detector';
import type { Body } from './geometry';
import type { SiteDef } from './site';

export interface EngineConfig {
  site: SiteDef;
  /** hidden bodies: used only to draw counts, never by the reference expectation */
  secrets: Body[];
  seed: number;
  /** replay the station's pressure record, one entry per simulated day */
  weather: boolean;
  /** apply the same pressure correction to the reference expectation */
  barometer: boolean;
}

export interface ExposureState {
  /** simulated days run since the last configure or reset */
  day: number;
  /** sum over detectors of the days each has counted */
  detectorDays: number;
  /** muons counted by the detectors now placed */
  muons: number;
  /** pressure anomaly of the latest simulated day, hPa (0 without weather) */
  pressureAnomalyHpa: number;
  /** in placement order */
  images: DetectorImage[];
  peaks: Peak[];
}

export interface ExposeOptions {
  /** spread the run over about this much wall-clock time so it can be watched; 0 = as fast as
   *  possible (default) */
  durationMs?: number;
  onProgress?: (state: ExposureState) => void;
}

export interface Engine {
  /** start a fresh experiment: no detectors, day 0 */
  configure(config: EngineConfig): Promise<void>;
  /** Replace the detector list. A detector whose id, position, aim and size are unchanged keeps
   *  its counts; any other starts from zero. */
  setPlacements(placements: Placement[]): Promise<ExposureState>;
  /** count for `days` more days (whole days); resolves with the final state, or the state reached
   *  when stop() is called */
  expose(days: number, options?: ExposeOptions): Promise<ExposureState>;
  stop(): void;
  setBarometer(on: boolean): Promise<ExposureState>;
  /** how much better "there is this body" explains every count than "there is nothing" */
  hypothesis(h: Hypothesis): Promise<HypothesisResult>;
  reconstruct(): Promise<ReconResult>;
  /** forget every count; keep configuration and placements */
  reset(): Promise<ExposureState>;
  dispose(): void;
}

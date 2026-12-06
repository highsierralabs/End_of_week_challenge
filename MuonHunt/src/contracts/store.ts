// FROZEN contract (plan T00). Implemented by src/game (plan T05):
//   createStore(deps: StoreDeps): GameStore   in src/game/store.ts
// The UI (src/ui) reads these signals and calls these actions and touches nothing else; the app
// (src/app) mirrors signals into the scene and the audio.
import type { ReadonlySignal } from '@preact/signals';
import type { HypothesisResult, ReconResult } from './analysis';
import type { DetectorSize, Placement } from './detector';
import type { Engine, ExposureState } from './engine';
import type { Body, Vec3 } from './geometry';
import type { Claim, ClaimSign, LevelDef, LevelResult } from './level';
import type { SiteDef, SiteId } from './site';

export type Screen = 'title' | 'campaign' | 'level' | 'lab';

export type ImageMode = 'sigma' | 'counts' | 'expected' | 'thickness';

export interface ViewOptions {
  imageMode: ImageMode;
  /** the detector whose radiograph is shown */
  imageDetector: string | null;
  showRecon: boolean;
  reconThreshold: number;
  reconSlice: number | null;
  showBeams: boolean;
  barometer: boolean;
  muted: boolean;
}

export interface ClaimDraft { center: Vec3; radiusM: number; sign: ClaimSign }

export interface Progress {
  /** best stars per level id */
  stars: Record<string, number>;
}

/** What the lab hides: the visitor's own bodies. */
export interface LabState {
  secrets: Body[];
  /** draw the hidden bodies */
  revealed: boolean;
  weather: boolean;
}

export interface GameActions {
  openTitle(): void;
  openCampaign(): void;
  startLevel(id: string): void;
  startDaily(): void;
  openLab(siteId: SiteId): void;

  /** place a detector on a pad (default size: the largest the level allows) */
  addDetector(padId: string, size?: DetectorSize): void;
  removeDetector(id: string): void;
  moveDetector(id: string, padId: string): void;
  updateDetector(id: string, patch: Partial<Pick<Placement, 'azimuthDeg' | 'tiltDeg' | 'size' | 'position'>>): void;
  select(id: string | null): void;

  /** count for this many days (animated) */
  expose(days: number): void;
  stop(): void;
  resetCounts(): void;

  setView(patch: Partial<ViewOptions>): void;
  /** build or rebuild the 3D picture from the current counts */
  reconstruct(): void;
  revealHint(): void;

  startClaim(): void;
  updateClaim(patch: Partial<ClaimDraft>): void;
  cancelClaim(): void;
  /** final answer: judges and reveals */
  submit(claim: Claim): void;
  retry(): void;
  nextLevel(): void;
  dismissResult(): void;

  /** lab only */
  labSet(patch: Partial<LabState>): void;
  /** lab only: a random hidden room the visitor does not see */
  labSurprise(): void;
  /** a link that restores the current lab */
  shareLink(): string;
}

export interface GameStore {
  screen: ReadonlySignal<Screen>;
  /** null on title and campaign; the lab uses a synthetic level with order 0 */
  level: ReadonlySignal<LevelDef | null>;
  site: ReadonlySignal<SiteDef | null>;
  placements: ReadonlySignal<Placement[]>;
  selected: ReadonlySignal<string | null>;
  exposure: ReadonlySignal<ExposureState | null>;
  running: ReadonlySignal<boolean>;
  /** true while the engine is busy with something the visitor should wait for */
  busy: ReadonlySignal<boolean>;
  recon: ReadonlySignal<ReconResult | null>;
  view: ReadonlySignal<ViewOptions>;
  claim: ReadonlySignal<ClaimDraft | null>;
  /** the confidence of the draft claim; null when hidden or not computed */
  hypothesis: ReadonlySignal<HypothesisResult | null>;
  result: ReadonlySignal<LevelResult | null>;
  /** bodies the scene should show opened up: set after a result, or in the lab when revealed */
  revealed: ReadonlySignal<Body[] | null>;
  hintsShown: ReadonlySignal<number>;
  progress: ReadonlySignal<Progress>;
  lab: ReadonlySignal<LabState>;
  levels: LevelDef[];
  sites: Record<SiteId, SiteDef>;
  actions: GameActions;
  dispose(): void;
}

export interface StoreDeps {
  engine: Engine;
  levels: LevelDef[];
  sites: Record<SiteId, SiteDef>;
  /** the daily level for an ISO date (YYYY-MM-DD) */
  daily: (isoDate: string) => LevelDef;
  /** localStorage or a stand-in; every call may throw and must be survived */
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** today's date as YYYY-MM-DD */
  today: () => string;
}

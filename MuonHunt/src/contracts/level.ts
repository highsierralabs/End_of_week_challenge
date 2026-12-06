// FROZEN contract (plan T00). Level data lives in src/sites (plan T03).
import type { DetectorSize } from './detector';
import type { Body, Vec3 } from './geometry';
import type { SiteId } from './site';

export type ClaimSign = 'void' | 'dense';

export type Answer =
  /** put a marker on the target body (a secret): centre within toleranceM of the body's surface
   *  or inside it is right; within preciseM of its centre is precise */
  | { kind: 'locate'; targetId: string; sign: ClaimSign; toleranceM: number; preciseM: number }
  /** there is nothing there: the right claim is "nothing" */
  | { kind: 'nothing' }
  /** pick one of a few statements */
  | { kind: 'choose'; question: string; options: { id: string; label: string }[]; correct: string };

export interface LevelDef {
  id: string;
  /** 1-based position in the campaign; 0 for daily and lab */
  order: number;
  title: string;
  siteId: SiteId;
  /** field-book paragraphs */
  briefing: string[];
  goal: string;
  /** revealed one at a time */
  hints: string[];
  /** shown on the result screen: what this level taught */
  lesson: string;
  /** hidden bodies: the truth. They override the site's known bodies. */
  secrets: Body[];
  /** allowed pad ids; empty means every pad of the site */
  pads: string[];
  maxDetectors: number;
  sizes: DetectorSize[];
  /** detector-days a good solution needs */
  parDetectorDays: number;
  /** replay the real pressure record during exposure */
  weather: boolean;
  /** let the visitor switch the barometer correction off (it starts on, or off if offByDefault) */
  barometer: { toggle: boolean; offByDefault: boolean };
  /** 'live': the confidence meter follows the marker. 'after': only the result shows it. */
  meter: 'live' | 'after';
  answer: Answer;
}

export type Claim =
  | { kind: 'sphere'; center: Vec3; radiusM: number; sign: ClaimSign }
  | { kind: 'nothing' }
  | { kind: 'choice'; optionId: string };

export interface LevelResult {
  correct: boolean;
  precise: boolean;
  stars: 0 | 1 | 2 | 3;
  /** claim centre to target centre, m; null when there is no target */
  distanceM: number | null;
  detectorDays: number;
  parDetectorDays: number;
  /** the confidence of the claim given the data, if it was a marker */
  claimSigma: number | null;
  message: string;
}

// Site and level definitions (plan T03). Pure data: no DOM, no clocks, no unseeded randomness.
import type { LevelDef } from '../contracts';
import { CHAPTER2 } from './chapter2';
import { LEVELS as CHAPTER1 } from './levels';

export { SITES } from './sites';
export { DAILY_REGION, dailyLevel } from './daily';

/** The campaign in order: chapter 1 (levels 1 to 8, `levels.ts`) and chapter 2 (9 and up, `chapter2.ts`). */
export const LEVELS: LevelDef[] = [...CHAPTER1, ...CHAPTER2];

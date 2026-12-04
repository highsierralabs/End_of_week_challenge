// Plug-in point: scenarios. Every `scenarios.ts` anywhere under src/ (outside this folder and
// the contracts) exports `scenarios: ScenarioDef[]`.
//
// The one thing to know before changing anything: this file is itself named scenarios.ts, so
// the pattern excludes src/registry; without that exclusion it would import itself. The glob
// patterns must stay literal strings. Scenario modules must be pure (they are also run in Node).
import { type ScenarioDef } from '../contracts/scenario';
import { collect } from './collect';

export const scenarios: ScenarioDef[] = collect<ScenarioDef>(
  import.meta.glob(['../**/scenarios.ts', '!../registry/**', '!../contracts/**'], { eager: true }),
  'scenarios',
);

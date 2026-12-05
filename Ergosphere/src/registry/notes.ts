// Plug-in point: physics notes. Every `notes.ts` anywhere under src/ (outside this folder and
// the contracts) exports `notes: PhysicsNote[]`.
//
// The one thing to know before changing anything: this file and src/contracts/notes.ts are both
// named notes.ts, so the pattern excludes those two folders. The glob patterns must stay
// literal strings. Note modules hold text only and must import nothing with side effects.
import { type PhysicsNote } from '../contracts/notes';
import { collect } from './collect';

export const notes: PhysicsNote[] = /* @__PURE__ */ collect<PhysicsNote>(
  import.meta.glob(['../**/notes.ts', '!../registry/**', '!../contracts/**'], { eager: true }),
  'notes',
);

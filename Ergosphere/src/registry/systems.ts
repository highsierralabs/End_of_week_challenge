// Plug-in point: systems of the simulation worker. Every `src/sim/systems/<name>/system.ts`
// exports `systems: SimSystemDef[]`.
//
// The one thing to know before changing anything: this file is bundled into the worker, where
// there is no DOM. Nothing reachable from a system.ts may import a module that touches `window`
// or `document` when it loads. The glob pattern must stay a literal string. Since Rev 2 the main
// thread takes the systems' ids from the manifest (lazy.ts) and does not import this file.
import { type SimSystemDef } from '../contracts/sim';
import { collect } from './collect';

export const systems: SimSystemDef[] = /* @__PURE__ */ collect<SimSystemDef>(import.meta.glob('../sim/systems/*/system.ts', { eager: true }), 'systems');

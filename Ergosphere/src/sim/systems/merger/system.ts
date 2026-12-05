// The registry's door to the merger system (plan T25): src/registry/systems.ts finds this file
// by its name and bundles what it lists into the simulation worker.
//
// The one thing to know before changing anything: everything reachable from here runs in the
// worker, where there is no DOM. The system itself is in engine.ts; its id is the one the core
// looks for before it would combine two holes by its own plain rule.
import { type SimSystemDef } from '../../../contracts/sim';
import { mergerSystemDef } from './engine';

export const systems: SimSystemDef[] = [mergerSystemDef];

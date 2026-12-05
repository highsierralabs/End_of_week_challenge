// The registry's door to the wave system (plan T25): src/registry/systems.ts finds this file by
// its name and bundles what it lists into the simulation worker.
//
// The one thing to know before changing anything: everything reachable from here runs in the
// worker, where there is no DOM. The system itself is in engine.ts.
import { type SimSystemDef } from '../../../contracts/sim';
import { waveSystemDef } from './engine';

export const systems: SimSystemDef[] = [waveSystemDef];

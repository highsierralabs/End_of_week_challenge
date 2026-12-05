// The worker system that turns the holes' spin axes (plan T07 Rev 6, backlog B1). Two spinning
// holes in a pair drag each other's spins and their orbit round: Kidder 1995's precession
// equations (src/physics/nbody/spin.ts) are integrated as extra first-order state beside the
// bodies, so a hole's `chi` in every snapshot is its spin at that moment, the lens pass draws the
// tilted axis, and the merger system reads the turned spins at hand-over.
//
// The one thing to know before changing anything: this system's extra state IS `world.chi`. The
// core copies each substep's trial values into a system's own state array before the forces run
// (`rates.ts`, `toSystems`), so the spin-orbit forces of law 3 read the spins at that substep, and
// after a step the world's spins are the accepted ones. An edit of a spin is an ordinary edit of
// `world.chi`, which the core notices and hands back to the integrator (`fromSystems`). The core
// does not count the integrator's own change of `chi` as an edit (T08 Rev 5); without that every
// step would restart the integrator.
import { type SimSystem, type SimSystemDef, type World } from '../../../contracts/sim';
import { spinRates } from '../../../physics/nbody/spin';

export const SPIN_SYSTEM_ID = 'spin';

export function createSpinSystem(world: World): SimSystem {
  return { rates: spinRates(world) };
}

export const systems: SimSystemDef[] = [{ id: SPIN_SYSTEM_ID, order: 30, create: createSpinSystem }];

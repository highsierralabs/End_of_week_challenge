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
// step would restart the integrator. A hole whose spin another system holds (`hold.ts`: the merger
// system's held pair, Rev 7) gets a rate of exactly zero, so its trial spin inside every force
// evaluation is the value the holder fixed, not one turned by motion the holder draws.
import { type SimSystem, type SimSystemDef, type World } from '../../../contracts/sim';
import { spinRates } from '../../../physics/nbody/spin';
import { spinHeld, spinHoldOf } from './hold';

export const SPIN_SYSTEM_ID = 'spin';

export function createSpinSystem(world: World): SimSystem {
  const base = spinRates(world);
  const hold = spinHoldOf(world);
  return {
    rates: {
      state: base.state,
      size: base.size,
      rate(w: World, out: Float64Array): void {
        base.rate(w, out);
        if (hold.tests.length === 0) return;
        const n = w.count;
        for (let i = 0; i < n; i++) {
          if (!spinHeld(hold, w, i)) continue;
          out[3 * i] = 0;
          out[3 * i + 1] = 0;
          out[3 * i + 2] = 0;
        }
      },
    },
  };
}

export const systems: SimSystemDef[] = [{ id: SPIN_SYSTEM_ID, order: 30, create: createSpinSystem }];

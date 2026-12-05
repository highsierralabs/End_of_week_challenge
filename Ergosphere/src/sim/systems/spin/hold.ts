// Which holes' spins the spin system must leave alone (plan T07 Rev 7, Codex review of
// 2026-12-05). A system that moves a body by itself, the merger system for a pair it holds,
// registers here a test for "this body's spin is mine"; the spin system then gives that body a
// spin rate of exactly zero inside every force evaluation, so the integrator's trial spins for it
// are its spins at the start of the step, which the holder has fixed. Its spin still acts on the
// spins of every other body as before.
//
// The one thing to know before changing anything: the tests run inside every force evaluation,
// so they must not allocate, and there is one list per world, kept across scene loads (the core's
// world outlives its systems, which are made afresh at every load): a holder registers under its
// own key, and a second registration under that key replaces the first instead of adding to it.
import { type World } from '../../../contracts/sim';

/** True when body `index` of `world` has its spin fixed by the caller. Must not allocate. */
export type SpinHoldTest = (world: World, index: number) => boolean;

export interface SpinHold {
  readonly keys: string[];
  readonly tests: SpinHoldTest[];
}

const HOLDS = new WeakMap<World, SpinHold>();

/** The list of holders of `world`, made on first use. */
export function spinHoldOf(world: World): SpinHold {
  let h = HOLDS.get(world);
  if (!h) {
    h = { keys: [], tests: [] };
    HOLDS.set(world, h);
  }
  return h;
}

/** Register (or replace) the test of the holder named `key`. */
export function holdSpins(world: World, key: string, test: SpinHoldTest): void {
  const h = spinHoldOf(world);
  const k = h.keys.indexOf(key);
  if (k >= 0) h.tests[k] = test;
  else {
    h.keys.push(key);
    h.tests.push(test);
  }
}

/** True when some holder fixes the spin of body `index`. Does not allocate. */
export function spinHeld(hold: SpinHold, world: World, index: number): boolean {
  const tests = hold.tests;
  for (let k = 0; k < tests.length; k++) if (tests[k]!(world, index)) return true;
  return false;
}

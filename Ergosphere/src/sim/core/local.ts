// The core for the main thread, with the registry's systems: what the client loads when no
// worker can be started (plan T08 Rev 3).
//
// The one thing to know before changing anything: nothing may import this file statically. It
// exists so that the client's one dynamic `import('./local')` is the only way the core and its
// physics reach the main thread; a static import of it, or of core.ts, from anything the page
// loads at start puts the whole core back into the main bundle beside the worker's copy.
import { systems } from '../../registry/systems';
import { SimCore } from './core';

/** A core hosting every registered system, with a clock, and the ids of those systems. */
export function createLocalCore(now: () => number): { readonly core: SimCore; readonly systems: readonly string[] } {
  return { core: new SimCore({ now, systems }), systems: systems.map((s) => s.id) };
}

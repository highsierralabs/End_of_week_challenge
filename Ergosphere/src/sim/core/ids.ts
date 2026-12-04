// The few names of the simulation core that code outside the worker needs: ids and keys, with
// no code behind them (plan T08 Rev 3).
//
// The one thing to know before changing anything: this file must import nothing. A system, a
// layer or the app shell imports a name from here and gets a string. The same name imported from
// core.ts brings the whole core, with the integrator and the forces, into whatever bundle asked
// for it, which is how the core once came to sit in the page's main bundle beside the worker's
// copy.

/**
 * The id of the system that models mergers (plan T25). While one is running, two comparable
 * holes it has not claimed are combined by the plain rule only when their horizons touch; with
 * none, they are combined where their orbit ends (`plungeRadius` in absorb.ts).
 */
export const MERGER_SYSTEM_ID = 'merger';

/** The key in `SimSnapshot.extras` that lists the ids of systems disabled after an error. */
export const EXTRA_DISABLED = 'disabled';

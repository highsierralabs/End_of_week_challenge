// Whether the gas of a torn star radiates the heat its shocks make (plan T22 Rev 2): the visitor's
// choice between the two limits simulations use, kept here so that the disruption panel (T23)
// can set it and the driver can apply it to the fluid each frame. No DOM, no clock.
//
// The one thing to know before changing anything: neither limit is the truth. A real stream is
// somewhere between, and where depends on how opaque the gas is (Bonnerot, Rossi, Lodato and
// Price 2016, arXiv:1501.04635, sections 4.3 and 4.4). "Efficient" drops the heating of the
// artificial viscosity, so each particle keeps the entropy it started with (their locally
// isothermal runs keep each particle's thermal energy instead); the returning gas then settles
// into a thin ring near its circularisation radius, (1 + e) r_p for a star on an orbit of
// eccentricity e (their eq. 12). "Adiabatic" keeps every bit of that heat, as the first version
// of the fluid did; the gas then puffs up into a thick torus. Efficient is the default because it
// shows how a hole comes to eat a star, and the notes say so.

export const COOLING_MODES = ['efficient', 'adiabatic'] as const;
export type CoolingMode = (typeof COOLING_MODES)[number];

/** The mode a page starts in. */
export const DEFAULT_COOLING: CoolingMode = 'efficient';

let mode: CoolingMode = DEFAULT_COOLING;
const listeners = new Set<(m: CoolingMode) => void>();

export function coolingMode(): CoolingMode {
  return mode;
}

export function setCoolingMode(next: CoolingMode): void {
  if (!COOLING_MODES.includes(next) || next === mode) return;
  mode = next;
  for (const l of listeners) l(mode);
}

/** Called with the new mode whenever it changes; returns the unsubscribe. */
export function onCoolingMode(listener: (m: CoolingMode) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The share of shock heating the gas keeps in a mode: the fluid's `setShockHeating`. */
export function shockHeatingOf(m: CoolingMode): number {
  return m === 'adiabatic' ? 1 : 0;
}

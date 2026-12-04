// The door of src/physics/orbits: Kepler orbits in closed form, Peters' formulas for orbits that
// radiate, and circular orbits close to a hole (plan T07, architecture.md sections 5.5 and 5.6).
//
// The one thing to know before changing anything: everything here is a pure function of its
// arguments in sim units (G = c = 1, solar masses). Nothing here moves a body; that is
// src/physics/nbody.
export * from './kepler';
export * from './peters';
export * from './hole';

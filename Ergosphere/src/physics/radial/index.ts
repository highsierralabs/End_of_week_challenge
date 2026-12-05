// Radial motion about one Kerr hole, from constants of motion (plan T35): the effective
// potential, turning points and verdict (potential.ts), epicyclic and fundamental frequencies and
// precession (frequencies.ts), and the two-body reduction of a snapshot body (state.ts).
//
// The one thing to know before changing anything: R(r) is T02's; this folder rearranges and
// integrates it, and holds no second copy of the metric.
export * from './potential';
export * from './frequencies';
export * from './state';

// The ship's physics, as other plans may use it (plan T19, architecture.md section 5.8): its
// clock, its engine, what it measures on the spot, the tides it feels, what its path will do
// and the autopilot's burns.
//
// The one thing to know before changing anything: this folder computes nothing about gravity
// by itself. The metric, the geodesic equation, the observers' frames and the special radii are
// T02's (src/physics/kerr), and every function here either contracts those by hand where the
// worker's force loop may not allocate, with a test that compares it to T02's own version, or
// calls them. Everything is in one hole's own frame (hole at the origin, spin along +z).
export { FRAME_PLANE_FLOOR, FRAME_SPEED_FLOOR, clockRate, hoverGravity, orbitalFrameInto, planeNormalInto, properAccel, sliceSpeed, thrustAccelInto } from './frame';
export { addNewtonTide, kretschmann, riemann, symmetricEigenvalues, tidalTensor, tides, tidesOf, type Tides } from './tidal';
export { orbitConstants, orbitFacts, radialPotential, timeToRadius, type OrbitFacts, type OrbitKind, type TimeLeft } from './orbit';
export { circularizeBurn, periapsisBurn, rapidity, relativeSpeed, stopBurn, type Burn } from './autopilot';

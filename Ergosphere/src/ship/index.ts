// The ship as other plans may use it (plan T19): the pilot store, the link that turns the
// pilot's wishes into commands, the actions a button can call, and the rig's helpers.
//
// The one thing to know before changing anything: the app shell does not have to call anything
// here for the ship to work. The rig and the scenarios register themselves by file name, and
// the panel (src/ui/probe) attaches the link when it first shows. A shell that wants the keys
// to drive the engine before the panel has ever been opened may call `ensurePilotLink(app)` at
// boot; since Rev 3 attaching again shares the link already there, so no command goes twice.
export { LOCK_AXES, SHIP_RIG_ID, THROTTLE_DEFAULT, THROTTLE_MAX, THROTTLE_MIN, createPilot, pilot, resetPilot, type LookAt, type Pilot, type ThrustLock } from './pilot';
export { CHASE_DEFAULT, createShipRig, lookDirection, orientationTowards, shipIn, type ShipRig } from './shiprig';
export { RESEND_FRACTION, attachPilot, boardShip, enginesOff, ensurePilotLink, holdShip, launchShip, leaveShip, pilotedId, shipAt, shipReadout, shipState, tellProbe, throttleAccel } from './link';
export { SHIP_ID, scenarios } from './scenarios';

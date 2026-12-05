// From the pilot's wishes to the worker's commands (plan T19), over a real simulation core.
import { describe, expect, it } from 'vitest';
import { norm } from '../../src/contracts/math';
import { OFF_POS, OFF_VEL, indexOfBody, vecOf } from '../../src/contracts/sim';
import { circularOrbitState, kerrHole } from '../../src/physics/kerr/index';
import { orbitFacts } from '../../src/physics/probe/orbit';
import { accelFromG } from '../../src/physics/probe/units';
import { attachPilot, enginesOff, ensurePilotLink, holdShip, launchShip, leaveShip, pilotedId, shipAt, shipReadout, throttleAccel } from '../../src/ship/link';
import { createPilot } from '../../src/ship/pilot';
import { fakeApp, hole, probe } from './helpers';

const M = 1;
const h = kerrHole(M, 0);
const orbit = circularOrbitState(20, h, 1);
const thrusts = (sent: readonly unknown[]) => sent.filter((c): c is { type: 'thrust'; id: string; accel: readonly number[] } => (c as { type: string }).type === 'thrust');
const reports = (sent: readonly unknown[]) => sent.filter((c): c is { type: 'report'; payload: { type: string; accel?: unknown; on?: boolean } } => (c as { type: string }).type === 'report');

describe('the pilot link', () => {
  it('sends a lock as a thrust along the orbital frame, sized by the throttle and the local pull', () => {
    const f = fakeApp([hole(M), probe(orbit.pos, orbit.vel)]);
    const pilot = createPilot();
    const stop = attachPilot(f.app, pilot);
    f.tick(1);
    expect(f.sent).toEqual([{ type: 'report', system: 'probe', payload: { type: 'limit', accel: null } }]);
    pilot.throttle.value = 0.5;
    pilot.lock.value = 'prograde';
    const sent = thrusts(f.sent);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.id).toBe('ship');
    // The local pull at 20 M is M / d^2 = 1/400.
    expect(sent[0]!.accel[0]).toBeCloseTo(0.5 / 400, 9);
    expect(sent[0]!.accel.slice(1)).toEqual([0, 0]);
    expect(throttleAccel(0.5, shipReadout(f.app)!)).toBeCloseTo(0.5 / 400, 9);
    // The worker runs the engine; nothing is re-sent while the wish stands.
    f.tick(2);
    f.tick(3);
    expect(shipReadout(f.app)!.engine).toBe('thrust');
    expect(shipReadout(f.app)!.thrust).toBeCloseTo(0.5 / 400, 9);
    expect(thrusts(f.sent)).toHaveLength(1);
    pilot.lock.value = 'inward';
    expect(thrusts(f.sent)[1]!.accel[1]).toBeGreaterThan(0);
    pilot.lock.value = 'off';
    expect(thrusts(f.sent)[2]!.accel).toEqual([0, 0, 0]);
    f.tick(4);
    expect(shipReadout(f.app)!.engine).toBe('off');
    stop();
    pilot.lock.value = 'normal';
    expect(thrusts(f.sent)).toHaveLength(3);
  });

  it('shares one link between callers, so the panel and the touch controls send each command once (Rev 3)', () => {
    const f = fakeApp([hole(M), probe(orbit.pos, orbit.vel)]);
    const pilot = createPilot();
    const first = attachPilot(f.app, pilot);
    const second = attachPilot(f.app, pilot);
    ensurePilotLink(f.app, pilot);
    pilot.lock.value = 'prograde';
    expect(thrusts(f.sent)).toHaveLength(1);
    // One caller lets go: the link stays for the others.
    first();
    first();
    pilot.lock.value = 'inward';
    expect(thrusts(f.sent)).toHaveLength(2);
    second();
    // `ensurePilotLink` still holds it, for the life of the page.
    pilot.lock.value = 'outward';
    expect(thrusts(f.sent)).toHaveLength(3);
  });

  it('re-sends only when the wish has changed by more than two percent', () => {
    const f = fakeApp([hole(M), probe(orbit.pos, orbit.vel)]);
    const pilot = createPilot();
    attachPilot(f.app, pilot);
    pilot.lock.value = 'prograde';
    pilot.throttle.value = pilot.throttle.value * 1.01;
    expect(thrusts(f.sent)).toHaveLength(1);
    pilot.throttle.value = pilot.throttle.value * 1.05;
    expect(thrusts(f.sent)).toHaveLength(2);
  });

  it('sends the keys as a push along a fixed direction, only while the view is the ship\'s', () => {
    const f = fakeApp([hole(M), probe(orbit.pos, orbit.vel)]);
    const pilot = createPilot();
    attachPilot(f.app, pilot);
    pilot.keys.value = [0, 0, 1];
    expect(reports(f.sent).filter((r) => r.payload.type === 'push')).toHaveLength(0);
    f.rig.value = 'ship';
    pilot.keys.value = [0, 1, 0];
    const push = reports(f.sent).filter((r) => r.payload.type === 'push');
    expect(push).toHaveLength(1);
    expect((push[0]!.payload.accel as number[])[1]).toBeCloseTo(pilot.throttle.value / 400, 9);
    f.tick(1);
    expect(shipReadout(f.app)!.engine).toBe('push');
    // Releasing the keys switches the engine off, and a lock underneath comes back.
    pilot.lock.value = 'retrograde';
    expect(thrusts(f.sent)).toHaveLength(0);
    pilot.keys.value = [0, 0, 0];
    expect(thrusts(f.sent)).toHaveLength(1);
    expect(thrusts(f.sent)[0]!.accel[0]).toBeLessThan(0);
  });

  it('takes the lock off when the worker has ended the burn, and passes the limit on in sim units', () => {
    // Falling straight in and braking hard: the worker stops the retrograde burn when the ship has stopped.
    const f = fakeApp([hole(M), probe([0, 50, 0], [0, -0.05, 0])]);
    const pilot = createPilot();
    attachPilot(f.app, pilot);
    pilot.throttle.value = 5;
    pilot.lock.value = 'retrograde';
    for (let k = 1; k <= 60 && (pilot.lock.value as string) !== 'off'; k++) f.tick(k);
    expect(pilot.lock.value).toBe('off');
    expect(shipReadout(f.app)!.engine).toBe('off');
    pilot.limitG.value = 100;
    const limits = reports(f.sent).filter((r) => r.payload.type === 'limit');
    expect(limits[limits.length - 1]!.payload.accel).toBeCloseTo(accelFromG(100), 25);
    f.tick(100);
    expect(shipReadout(f.app)!.limit).toBeCloseTo(accelFromG(100), 25);
  });
});

describe('the ship\'s actions', () => {
  it('launch: a piloted probe where the camera is, on a circular orbit, and the view goes to it', () => {
    const f = fakeApp([hole(M, 0.6)]);
    const pilot = createPilot();
    expect(pilotedId(f.app)).toBeNull();
    f.cameraPos = [0, -30, 0];
    launchShip(f.app, pilot);
    const snap = f.tick(0.5);
    expect(pilotedId(f.app)).toBe('ship');
    expect(f.rig.value).toBe('ship');
    expect(pilot.look.value).toBe('hole');
    const i = indexOfBody(snap, 'ship');
    expect(norm(vecOf(snap, i, OFF_POS))).toBeCloseTo(30, 2);
    const facts = orbitFacts(vecOf(snap, i, OFF_POS), vecOf(snap, i, OFF_VEL), kerrHole(M, 0.6));
    expect(facts.kind).toBe('bound');
    expect(facts.apoapsis! / facts.periapsis!).toBeCloseTo(1, 3);
    // In the equatorial plane it goes round with the spin.
    expect(facts.lz).toBeGreaterThan(0);
    // A second launch adds nothing.
    const before = f.sent.length;
    launchShip(f.app, pilot);
    expect(f.sent.length).toBe(before);
    leaveShip(f.app);
    expect(f.rig.value).toBe('orbit');
  });

  it('launch: sensible in the awkward places', () => {
    const f = fakeApp([hole(M), probe([0, 40, 0], [0, 0, 0], false)]);
    const snap = f.snapshot.value;
    // An id nobody has.
    expect(shipAt(snap, [30, 0, 0]).id).toBe('ship-2');
    // Above the pole: a circular orbit through the axis.
    const polar = shipAt(snap, [0, 0, 25]);
    expect(norm(polar.vel)).toBeCloseTo(Math.sqrt(1 / 25), 6);
    expect(polar.vel[2]).toBeCloseTo(0, 12);
    // Just outside the horizon: moved out to 1.2 horizon radii, at rest (no circular orbit there).
    const near = shipAt(snap, [2.1, 0, 0]);
    expect(near.pos[0]).toBeCloseTo(2.4, 12);
    expect(near.vel).toEqual([0, 0, 0]);
    // Inside: taken as it is.
    expect(shipAt(snap, [1, 0, 0]).pos).toEqual([1, 0, 0]);
    // No snapshot, no hole: at rest where asked.
    expect(shipAt(null, [1, 2, 3]).vel).toEqual([0, 0, 0]);
  });

  it('hold and engines off', () => {
    const f = fakeApp([hole(M), probe(orbit.pos, orbit.vel)]);
    const pilot = createPilot();
    attachPilot(f.app, pilot);
    pilot.lock.value = 'prograde';
    f.tick(1);
    holdShip(f.app, true, pilot);
    expect(pilot.lock.value).toBe('off');
    for (let k = 2; k <= 6; k++) f.tick(k);
    expect(shipReadout(f.app)!.engine).toBe('hold');
    // A lock chosen while holding takes the engine back.
    pilot.lock.value = 'outward';
    f.tick(7);
    expect(shipReadout(f.app)!.engine).toBe('thrust');
    holdShip(f.app, true, pilot);
    f.tick(8);
    enginesOff(f.app, pilot);
    f.tick(9);
    expect(shipReadout(f.app)!.engine).toBe('off');
    expect(shipReadout(f.app)!.hold).toBe(false);
  });
});

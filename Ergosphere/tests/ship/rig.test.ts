// The ship's camera rig (plan T19): the observer it hands the lens pass is the piloted probe
// itself, so aberration and Doppler shift are those of the ship's real motion.
import { describe, expect, it } from 'vitest';
import { type Vec3, type Vec4, dot, norm, normalize, sub } from '../../src/contracts/math';
import { OFF_POS, OFF_VEL, holesOf, indexOfBody, vecOf } from '../../src/contracts/sim';
import { createCameraCore } from '../../src/camera/controller';
import { circularOrbitState, kerrHole, lowerTetrad, metricAt, metricDot, photonMomentum, sliceObserver } from '../../src/physics/kerr/index';
import { rigs as registered } from '../../src/registry/tools';
import { SHIP_RIG_ID, createPilot } from '../../src/ship/pilot';
import { rigs } from '../../src/ship/rig';
import { createShipRig, lookDirection, orientationTowards, shipIn } from '../../src/ship/shiprig';
import { radialInfall } from '../physics/probe/states';
import { coreWith, hole, input, probe, run } from './helpers';

const M = 2;
const orbit = circularOrbitState(10 * M, kerrHole(M, 0), 1);

describe('the ship rig', () => {
  it('registers as "ship" beside the free camera\'s rigs', () => {
    expect(rigs.map((r) => r.id)).toEqual([SHIP_RIG_ID]);
    expect(registered.map((r) => r.id)).toEqual(expect.arrayContaining(['orbit', 'fly', 'ship']));
  });

  it('is at the ship, with the ship\'s four-velocity and an orthonormal frame along the view', () => {
    const snap = run(coreWith([hole(M), probe(orbit.pos, orbit.vel)]), 3);
    const rig = createShipRig(createPilot());
    const state = rig.update(1 / 60, input(), snap);
    const i = indexOfBody(snap, 'ship');
    const pos = vecOf(snap, i, OFF_POS);
    const vel = vecOf(snap, i, OFF_VEL);
    expect(state.pos).toEqual(pos);
    expect(state.rig).toBe('ship');
    expect(state.moving).toBe(false);
    // u = u^t (1, v), normalised in the scene's metric.
    for (let c = 0; c < 3; c++) expect(state.u[c + 1]! / state.u[0]).toBeCloseTo(vel[c]!, 14);
    const g = metricAt(pos, holesOf(snap).map((h) => h.hole));
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) expect(metricDot(g, state.tetrad[a]!, state.tetrad[b]!)).toBeCloseTo(a === b ? (a === 0 ? -1 : 1) : 0, 12);
    expect(state.tetrad[0]).toEqual(state.u);
    // It differs from the free camera's observer at the same point: that one sits on the time slice.
    const slice = sliceObserver(pos, holesOf(snap).map((h) => h.hole), rig.axes());
    expect(Math.abs(state.u[2] - slice.u[2])).toBeGreaterThan(0.1);
  });

  it('far from any mass shows starlight from ahead bluer by sqrt((1 + v) / (1 - v))', () => {
    // The relativistic Doppler shift for a source dead ahead (Einstein 1905, section 7).
    const v = 0.6;
    const snap = run(coreWith([probe([0, 0, 0], [v, 0, 0])]), 1);
    const pilot = createPilot();
    const rig = createShipRig(pilot);
    rig.applyPose({ rig: 'ship', target: 'ship', offset: [0, 0, 0], distance: 1, orientation: orientationTowards([0, 0, 0], [1, 0, 0]), fovY: 1 });
    const state = rig.update(1 / 60, input(), snap);
    expect(rig.axes().forward[0]).toBeCloseTo(1, 12);
    const lower = lowerTetrad(state.pos, state.tetrad, []);
    // A photon arriving from straight ahead has unit energy in the ship's frame; in the frame of the stars it has -p_t.
    const ahead = photonMomentum({ lower }, [0, 0, 1]);
    expect(1 / -ahead[0]).toBeCloseTo(Math.sqrt((1 + v) / (1 - v)), 12);
    const behind = photonMomentum({ lower }, [0, 0, -1]);
    expect(1 / -behind[0]).toBeCloseTo(Math.sqrt((1 - v) / (1 + v)), 12);
    // Aberration: light the ship sees arriving from exactly abeam was, in the frame of the stars, travelling with a
    // component v along the ship's motion, so the star is behind abeam by asin(v) (Einstein 1905, section 7).
    const abeam = photonMomentum({ lower }, [1, 0, 0]);
    const travel: Vec3 = normalize([abeam[1], abeam[2], abeam[3]]);
    expect(travel[0]).toBeCloseTo(v, 12);
  });

  it('writes the thrust keys to the pilot store as a direction of the scene, and X switches the lock off', () => {
    const snap = run(coreWith([hole(M), probe(orbit.pos, orbit.vel)]), 0);
    const pilot = createPilot();
    const rig = createShipRig(pilot);
    rig.update(1 / 60, input(), snap);
    expect(pilot.keys.value).toEqual([0, 0, 0]);
    rig.update(1 / 60, input({ keys: new Set(['KeyW']) }), snap);
    const forward = rig.axes().forward;
    for (let c = 0; c < 3; c++) expect(pilot.keys.value[c]).toBeCloseTo(forward[c]!, 14);
    rig.update(1 / 60, input({ keys: new Set(['KeyW', 'KeyD', 'KeyE']) }), snap);
    expect(norm(pilot.keys.value)).toBeCloseTo(1, 12);
    rig.update(1 / 60, input({ stick: [0, 0, -0.5] }), snap);
    expect(dot(pilot.keys.value, forward)).toBeCloseTo(-0.5, 12);
    rig.update(1 / 60, input(), snap);
    expect(pilot.keys.value).toEqual([0, 0, 0]);
    pilot.lock.value = 'prograde';
    rig.update(1 / 60, input({ keys: new Set(['KeyX']) }), snap);
    expect(pilot.lock.value).toBe('off');
  });

  it('turns the view by a drag and by a look request, and steps back in the chase view', () => {
    const snap = run(coreWith([hole(M), probe(orbit.pos, orbit.vel)]), 0);
    const ship = shipIn(snap)!;
    const pilot = createPilot();
    const rig = createShipRig(pilot);
    rig.update(1 / 60, input(), snap);
    const before = rig.axes().forward;
    const turned = rig.update(1 / 60, input({ dragX: 100 }), snap);
    expect(turned.moving).toBe(true);
    expect(dot(before, rig.axes().forward)).toBeLessThan(0.999);
    for (const at of ['hole', 'prograde', 'retrograde', 'away', 'normal'] as const) {
      pilot.look.value = at;
      rig.update(1 / 60, input(), snap);
      expect(pilot.look.value).toBeNull();
      const want = lookDirection(at, ship)!;
      expect(dot(rig.axes().forward, want)).toBeCloseTo(1, 12);
    }
    expect(dot(lookDirection('hole', ship)!, normalize(sub([0, 0, 0], ship.pos)))).toBeCloseTo(1, 12);
    // Chase: behind the ship along the view, by two percent of the distance to the hole.
    pilot.look.value = 'prograde';
    pilot.chase.value = true;
    const chased = rig.update(1 / 60, input(), snap);
    const back = sub(chased.pos, ship.pos);
    expect(norm(back) / ship.distance).toBeGreaterThan(0.02);
    expect(norm(back) / ship.distance).toBeLessThan(0.021);
    expect(dot(normalize(back), rig.axes().forward)).toBeLessThan(-0.9);
    expect(rig.pose().distance).toBeCloseTo(0.02 * ship.distance, 10);
    // The wheel moves the chase camera, not the field of view.
    const fov = chased.fovY;
    const nearer = rig.update(1 / 60, input({ zoom: 2 }), snap);
    expect(nearer.fovY).toBe(fov);
    expect(norm(sub(nearer.pos, ship.pos))).toBeLessThan(norm(back));
  });

  it('keeps a pose it was given, takes the direction of a pose from another rig, and never NaN', () => {
    const rig = createShipRig(createPilot());
    const pose = { rig: 'ship', target: 'ship', offset: [0, 0, 0] as Vec3, distance: 0.01, orientation: orientationTowards([10, 0, 0], [0, 0, 0]), fovY: 1.2 };
    rig.applyPose(pose);
    expect(rig.pose()).toEqual(pose);
    rig.applyPose({ ...pose, rig: 'orbit', target: 'hole', distance: 500 });
    expect(rig.pose().rig).toBe('ship');
    // No ship in the scene: the free camera's observer, where the other rig's pose put the camera.
    const empty = run(coreWith([hole(M)]), 0);
    const state = rig.update(1 / 60, input(), empty);
    for (const leg of state.tetrad) for (const x of leg) expect(Number.isFinite(x)).toBe(true);
    expect(shipIn(empty)).toBeNull();
    expect(norm(sub(state.pos, [500, 0, 0]))).toBeLessThan(1e-9);
  });

  it('with no ship stands where the other camera stood, so a launch from there does not start inside a large hole', () => {
    // Taking over from the orbit camera 120 M from a hole whose horizon is far larger than the
    // rig's old fixed fallback point (60 sim lengths from the origin).
    const big = 100;
    const core = coreWith([hole(big)]);
    const snap = run(core, 0);
    const camera = createCameraCore({ rigs: registered, snapshot: () => snap, shortcuts: false });
    camera.update(1 / 60, input(), snap);
    camera.applyPose({ rig: 'orbit', target: 'hole', offset: [0, 0, 0], distance: 120 * big, orientation: orientationTowards([0, -1, 0], [0, 0, 0]), fovY: 1 });
    const before = camera.update(1 / 60, input(), snap);
    camera.setRig('ship');
    const after = camera.update(1 / 60, input(), snap);
    expect(after.rig).toBe('ship');
    expect(norm(sub(after.pos, before.pos))).toBeLessThan(1e-6 * 120 * big);
    expect(norm(after.pos)).toBeGreaterThan(2 * big);
    // And back: the orbit camera finds itself where it was.
    camera.setRig('orbit');
    const back = camera.update(1 / 60, input(), snap);
    expect(norm(sub(back.pos, before.pos))).toBeLessThan(1e-6 * 120 * big);
  });

  it('gives a finite, orthonormal frame all the way through the horizon', () => {
    const start = radialInfall(6 * M, M);
    const core = coreWith([hole(M), probe(start.x, start.v)]);
    const rig = createShipRig(createPilot());
    let inside = 0;
    for (let k = 1; k <= 400; k++) {
      const snap = run(core, k * 0.1);
      const ship = shipIn(snap);
      if (!ship) break;
      const state = rig.update(1 / 60, input(), snap);
      const g = metricAt(state.pos, holesOf(snap).map((h) => h.hole));
      const legs: readonly Vec4[] = state.tetrad;
      for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) expect(Math.abs(metricDot(g, legs[a]!, legs[b]!) - (a === b ? (a === 0 ? -1 : 1) : 0))).toBeLessThan(1e-8);
      expect(state.u[1] / state.u[0]).toBeCloseTo(ship.vel[0], 12);
      if (norm(ship.pos) < 2 * M) inside++;
    }
    expect(inside).toBeGreaterThan(3);
  });

  it('works inside the camera controller, which takes its exact axes for picking', () => {
    const core = coreWith([hole(M), probe(orbit.pos, orbit.vel)]);
    const snap = run(core, 0);
    const camera = createCameraCore({ rigs: registered, snapshot: () => snap, shortcuts: false });
    camera.update(1 / 60, input(), snap);
    camera.setRig('ship');
    const state = camera.update(1 / 60, input(), snap);
    expect(state.rig).toBe('ship');
    expect(camera.pose().rig).toBe('ship');
    expect(state.pos).toEqual(vecOf(snap, indexOfBody(snap, 'ship'), OFF_POS));
    // A point straight ahead of the ship lands in the middle of the canvas.
    const ray = camera.rayThrough(600, 400);
    const ahead: Vec3 = [state.pos[0] + ray.dir[0], state.pos[1] + ray.dir[1], state.pos[2] + ray.dir[2]];
    const at = camera.project(ahead)!;
    expect(at.x).toBeCloseTo(600, 6);
    expect(at.y).toBeCloseTo(400, 6);
  });
});

// The two rigs as mathematics: what a drag, a wheel notch and a held key do to the camera, that
// it follows a moving body, keeps out of solid things, and stays a rotation whatever is done to it.
import { describe, expect, it } from 'vitest';
import { type CameraRig } from '../../src/contracts/camera';
import { type Vec3, createRng, cross, dot } from '../../src/contracts/math';
import { type CameraState } from '../../src/contracts/render';
import { type SimSnapshot } from '../../src/contracts/sim';
import { FLY_BOOST, FLY_CRUISE, createFlyRig } from '../../src/camera/fly';
import { type FreeRig } from '../../src/camera/freecam';
import { ORBIT_RAD_PER_PX, createOrbitRig, turntable } from '../../src/camera/orbit';
import { FOV_MAX, FOV_MIN, placementOf, poseLookingAt } from '../../src/camera/pose';
import { axesOf } from '../../src/camera/quat';
import { rigs } from '../../src/camera/rig';
import { HORIZON_KEEP, INSIDE_FLOOR_M, SURFACE_KEEP, radiusAt, solidsOf } from '../../src/camera/solids';
import { hole, input, length, minus, planet, snap } from './helpers';

const DT = 1 / 60;
const spatial = (state: CameraState, leg: 1 | 2 | 3): Vec3 => [state.tetrad[leg][1], state.tetrad[leg][2], state.tetrad[leg][3]];

/** A rig with no gliding, so one update shows the whole effect of its input. */
function direct(make: () => FreeRig): FreeRig {
  const rig = make();
  rig.setOptions({ smooth: false });
  return rig;
}

/** Run a rig with no input until it stops moving; returns the last state. */
function rest(rig: CameraRig, snapshot: SimSnapshot, limit = 600): CameraState {
  let state = rig.update(DT, input(), snapshot);
  for (let i = 0; i < limit && state.moving; i++) state = rig.update(DT, input(), snapshot);
  expect(state.moving).toBe(false);
  return state;
}

// A small, light planet far from the origin: the scene is flat, so the tetrad's legs are the rig's axes.
const PIVOT: Vec3 = [1000, 2000, 3000];
const flat = snap([planet('p', 1, PIVOT)]);

describe('the registry entry', () => {
  it('offers orbit then fly, each a working rig', () => {
    expect(rigs.map((r) => r.id)).toEqual(['orbit', 'fly']);
    for (const def of rigs) {
      const state = def.create().update(DT, input(), flat);
      expect(state.rig).toBe(def.id);
      expect(state.pos.every(Number.isFinite)).toBe(true);
    }
  });
});

describe('orbit rig', () => {
  it('turns about the scene z axis by the drag times the rate, keeping its distance and looking at the pivot', () => {
    const rig = direct(createOrbitRig);
    rig.applyPose(poseLookingAt({ target: 'p', distance: 50, azimuth: 0, elevation: 0 }));
    const state = rig.update(DT, input({ dragX: 100 }), flat);
    // The scene follows the finger to the right, so the camera goes round to the left: azimuth -0.6.
    const az = -100 * ORBIT_RAD_PER_PX;
    const rel = minus(state.pos, PIVOT);
    expect(rel[0]).toBeCloseTo(50 * Math.cos(az), 9);
    expect(rel[1]).toBeCloseTo(50 * Math.sin(az), 9);
    expect(rel[2]).toBeCloseTo(0, 9);
    const forward = spatial(state, 3);
    expect(dot(forward, rel) / 50).toBeCloseTo(-1, 12);
    // Up is still the scene's z: a turntable does not roll.
    expect(spatial(state, 2)[2]).toBeCloseTo(1, 12);
  });

  it('rises by the drag times the rate when dragged down, and stops short of the axis', () => {
    const rig = direct(createOrbitRig);
    rig.applyPose(poseLookingAt({ target: 'p', distance: 50, azimuth: 0.3, elevation: 0 }));
    let state = rig.update(DT, input({ dragY: 50 }), flat);
    let rel = minus(state.pos, PIVOT);
    expect(Math.asin(rel[2] / 50)).toBeCloseTo(50 * ORBIT_RAD_PER_PX, 9);
    expect(Math.atan2(rel[1], rel[0])).toBeCloseTo(0.3, 9);
    state = rig.update(DT, input({ dragY: 5000 }), flat);
    rel = minus(state.pos, PIVOT);
    expect(Math.asin(rel[2] / length(rel))).toBeCloseTo(Math.PI / 2 - 0.002, 6);
    expect(length(rel)).toBeCloseTo(50, 9);
  });

  it('reads a drag in the rolled frame after a twist: the scene still follows the finger', () => {
    // Two fingers turn the picture a quarter turn anticlockwise: the scene's z axis now points
    // left on screen, so a drag to the left is a drag along the axis. It changes the elevation,
    // not the azimuth.
    const rolled = turntable(poseLookingAt({ target: null, distance: 1, azimuth: 0, elevation: 0 }).orientation, 0, 0);
    const rig = direct(createOrbitRig);
    rig.applyPose({ rig: 'orbit', target: 'p', offset: [0, 0, 0], distance: 50, orientation: rolled, fovY: 0.8 });
    rig.update(DT, input({ twist: Math.PI / 2 }), flat);
    const before = axesOf(rig.pose().orientation);
    expect(before.right[2]).toBeCloseTo(-1, 9);
    const state = rig.update(DT, input({ dragX: -50 }), flat);
    const rel = minus(state.pos, PIVOT);
    expect(Math.asin(rel[2] / 50)).toBeCloseTo(-50 * ORBIT_RAD_PER_PX, 9);
    expect(Math.atan2(rel[1], rel[0])).toBeCloseTo(0, 9);
  });

  it('dollies by the same factor for the same gesture at a thousand lengths and at a million million', () => {
    for (const distance of [1e3, 1e7, 1e12]) {
      const rig = direct(createOrbitRig);
      rig.applyPose(poseLookingAt({ target: null, offset: [0, 0, 0], distance, azimuth: 1, elevation: 0.4 }));
      rig.update(DT, input({ zoom: 2 }), snap([]));
      expect(rig.pose().distance / distance).toBeCloseTo(0.5, 12);
      rig.update(DT, input({ zoom: 1 / 8 }), snap([]));
      expect(rig.pose().distance / distance).toBeCloseTo(4, 11);
    }
  });

  it('glides to the new distance after a wheel notch, without overshoot', () => {
    const rig = createOrbitRig();
    rig.applyPose(poseLookingAt({ target: null, distance: 1000, azimuth: 0, elevation: 0 }));
    let state = rig.update(DT, input({ zoom: 1.25 }), snap([]));
    expect(state.moving).toBe(true);
    let previous = rig.pose().distance;
    expect(previous).toBeGreaterThan(900);
    for (let i = 0; i < 120; i++) {
      state = rig.update(DT, input(), snap([]));
      const d = rig.pose().distance;
      expect(d).toBeLessThanOrEqual(previous);
      expect(d).toBeGreaterThanOrEqual(800 - 1e-9);
      previous = d;
    }
    expect(state.moving).toBe(false);
    expect(rig.pose().distance).toBeCloseTo(800, 9);
  });

  it('near a surface dollies in the height above it, and never reaches the surface', () => {
    const scene = snap([planet('p', 100, [0, 0, 0])]);
    const rig = direct(createOrbitRig);
    rig.applyPose(poseLookingAt({ target: 'p', distance: 300, azimuth: 0, elevation: 0 }));
    const keep = SURFACE_KEEP * 100;
    rig.update(DT, input({ zoom: 2 }), scene);
    expect(rig.pose().distance - keep).toBeCloseTo((300 - keep) / 2, 9);
    for (let i = 0; i < 200; i++) rig.update(DT, input({ zoom: 4 }), scene);
    expect(rig.pose().distance).toBeGreaterThanOrEqual(keep);
    expect(rig.pose().distance).toBeLessThan(keep * 1.03);
    // And it can always back away again.
    for (let i = 0; i < 40; i++) rig.update(DT, input({ zoom: 0.5 }), scene);
    expect(rig.pose().distance).toBeGreaterThan(1e6);
  });

  it('close above a surface a drag turns the globe under the finger, not the camera at full rate', () => {
    const scene = snap([planet('p', 1000, [0, 0, 0])]);
    const keep = SURFACE_KEEP * 1000;
    const rig = direct(createOrbitRig);
    // 50 above the kept surface, field of view 1 rad, canvas 500 px high: a pixel at the surface is 2 tan(0.5) 50 / 500 long.
    rig.applyPose(poseLookingAt({ target: 'p', distance: keep + 50, azimuth: 0, elevation: 0, fovY: 1 }));
    const state = rig.update(DT, input({ dragX: 100, height: 500 }), scene);
    const turned = -Math.atan2(state.pos[1], state.pos[0]);
    expect(turned * keep).toBeCloseTo((100 * 2 * Math.tan(0.5) * 50) / 500, 9);
    expect(turned).toBeLessThan(100 * ORBIT_RAD_PER_PX * 0.02);
    // Far enough away that the planet is small on screen, the full rate applies.
    rig.applyPose(poseLookingAt({ target: 'p', distance: 1e6, azimuth: 0, elevation: 0, fovY: 1 }));
    const far = rig.update(DT, input({ dragX: 100, height: 500 }), scene);
    expect(-Math.atan2(far.pos[1], far.pos[0])).toBeCloseTo(100 * ORBIT_RAD_PER_PX, 12);
    // Beside a horizon the cut stops at a tenth: there is no surface to follow.
    const holeScene = snap([hole('h', 10)]);
    const near = direct(createOrbitRig);
    near.applyPose(poseLookingAt({ target: 'h', distance: 20.5, azimuth: 0, elevation: 0, fovY: 1 }));
    const beside = near.update(DT, input({ dragX: 100, height: 500 }), holeScene);
    expect(-Math.atan2(beside.pos[1], beside.pos[0])).toBeCloseTo(10 * ORBIT_RAD_PER_PX, 12);
  });

  it('keeps its offset from a body it follows as the body moves', () => {
    const rig = createOrbitRig();
    rig.applyPose(poseLookingAt({ target: 'p', offset: [3, -2, 1], distance: 40, azimuth: 2, elevation: -0.5 }));
    const a = rig.update(DT, input(), snap([planet('p', 1, [5, 6, 7])]));
    const moved: Vec3 = [5 + 1e9, 6 - 3e8, 7 + 2e7];
    const b = rig.update(DT, input(), snap([planet('p', 1, moved)]));
    const before = minus(a.pos, [5, 6, 7]);
    const after = minus(b.pos, moved);
    for (let k = 0; k < 3; k++) expect(after[k]).toBeCloseTo(before[k]!, 6);
    expect(rig.pose().offset).toEqual([3, -2, 1]);
    expect(b.moving).toBe(false);
  });

  it('glides its pivot to a newly set target and ends exactly on it', () => {
    const scene = snap([planet('a', 1, [0, 0, 0]), planet('b', 1, [500, 0, 0])]);
    const rig = createOrbitRig();
    rig.applyPose(poseLookingAt({ target: 'a', distance: 30, azimuth: -1.5, elevation: 0.2 }));
    const start = rig.update(DT, input(), scene);
    rig.setTarget('b');
    const first = rig.update(DT, input(), scene);
    // No jump on the frame the target changes.
    expect(length(minus(first.pos, start.pos))).toBeLessThan(60);
    const end = rest(rig, scene);
    expect(rig.pose()).toMatchObject({ target: 'b', offset: [0, 0, 0], distance: 30 });
    expect(length(minus(end.pos, [500, 0, 0]))).toBeCloseTo(30, 9);
  });

  it('pans the pivot so the scene follows the finger', () => {
    const rig = direct(createOrbitRig);
    rig.applyPose(poseLookingAt({ target: 'p', distance: 100, azimuth: -Math.PI / 2, elevation: 0, fovY: 1 }));
    rig.update(DT, input({ panX: 250, height: 500 }), flat);
    // Half the canvas height is tan(fov/2) times the distance; the finger moved that far right,
    // so the pivot went that far left. From -y looking along +y, left is -x.
    const off = rig.pose().offset;
    expect(off[0]).toBeCloseTo(-100 * Math.tan(0.5), 9);
    expect(off[1]).toBeCloseTo(0, 9);
    expect(off[2]).toBeCloseTo(0, 9);
  });

  it('changes the field of view, not the distance, while Alt is held, within the limits', () => {
    const rig = direct(createOrbitRig);
    rig.applyPose(poseLookingAt({ target: 'p', distance: 100, azimuth: 0, elevation: 0, fovY: 0.8 }));
    rig.update(DT, input({ zoom: 2, keys: ['AltLeft'] }), flat);
    expect(rig.pose().fovY).toBeCloseTo(0.4, 12);
    expect(rig.pose().distance).toBe(100);
    for (let i = 0; i < 40; i++) rig.update(DT, input({ zoom: 4, keys: ['AltLeft'] }), flat);
    expect(rig.pose().fovY).toBe(FOV_MIN);
    for (let i = 0; i < 40; i++) rig.update(DT, input({ zoom: 0.25, keys: ['AltLeft'] }), flat);
    expect(rig.pose().fovY).toBe(FOV_MAX);
  });

  it('stays outside a horizon unless told it may go in, and then stops short of the ring', () => {
    const scene = snap([hole('h', 10, [0, 0, 0], [0, 0, 0.9])]);
    const solid = solidsOf(scene, false)[0]!;
    const rig = direct(createOrbitRig);
    rig.applyPose(poseLookingAt({ target: 'h', distance: 200, azimuth: 0.4, elevation: 0.3 }));
    let state = rig.update(DT, input(), scene);
    for (let i = 0; i < 300; i++) state = rig.update(DT, input({ zoom: 3 }), scene);
    expect(radiusAt(solid, state.pos) / solid.size).toBeGreaterThanOrEqual(HORIZON_KEEP * (1 - 1e-9));
    expect(radiusAt(solid, state.pos) / solid.size).toBeLessThan(HORIZON_KEEP * 1.03);
    rig.setOptions({ goInside: true });
    for (let i = 0; i < 300; i++) state = rig.update(DT, input({ zoom: 3 }), scene);
    expect(radiusAt(solid, state.pos)).toBeLessThan(solid.size);
    expect(radiusAt(solid, state.pos) / 10).toBeGreaterThanOrEqual(INSIDE_FLOOR_M * (1 - 1e-9));
    expect(state.tetrad.flat().every(Number.isFinite)).toBe(true);
    // Forbidden again, it is put back outside.
    rig.setOptions({ goInside: false });
    state = rig.update(DT, input(), scene);
    expect(radiusAt(solid, state.pos) / solid.size).toBeGreaterThanOrEqual(HORIZON_KEEP * (1 - 1e-9));
  });

  it('does not swing through a body while orbiting a point beside it', () => {
    // The pivot is 30 from a star of radius 25, the camera 20 from the pivot: half of every turn would pass inside.
    const scene = snap([{ id: 's', kind: 'star', mass: 1, pos: [30, 0, 0], radius: 25 }]);
    const solid = solidsOf(scene, false)[0]!;
    const rig = createOrbitRig();
    rig.applyPose(poseLookingAt({ target: null, offset: [0, 0, 0], distance: 20, azimuth: Math.PI, elevation: 0 }));
    for (let i = 0; i < 400; i++) {
      const state = rig.update(DT, input({ dragX: 7, dragY: i % 50 < 25 ? 2 : -2 }), scene);
      expect(radiusAt(solid, state.pos)).toBeGreaterThanOrEqual(solid.keep * (1 - 1e-9));
    }
  });
});

describe('fly rig', () => {
  const flyAt = (pos: Vec3, lookAt: Vec3, scene: SimSnapshot, smooth = false): FreeRig => {
    const rig = createFlyRig();
    rig.setOptions({ smooth });
    const d = minus(pos, lookAt);
    const dist = length(d);
    rig.applyPose({ ...poseLookingAt({ rig: 'fly', target: null, offset: lookAt, distance: dist, azimuth: Math.atan2(d[1], d[0]), elevation: Math.asin(d[2] / dist) }) });
    rig.update(0, input(), scene);
    return rig;
  };

  it('closes the same fraction of the gap each second from a million radii and from a hundred', () => {
    const scene = snap([hole('h', 1)]);
    const keep = solidsOf(scene, false)[0]!.keep;
    for (const start of [1e12, 1e6, 100]) {
      const rig = flyAt([start, 0, 0], [0, 0, 0], scene);
      let state = rig.update(0, input(), scene);
      for (let i = 0; i < 60; i++) state = rig.update(DT, input({ keys: ['KeyW'] }), scene);
      const ratio = (length(state.pos) - keep) / (start - keep);
      // One second at the cruise rate: exp(-0.8), to the accuracy of sixty explicit steps.
      expect(ratio).toBeGreaterThan(Math.exp(-FLY_CRUISE) * 0.98);
      expect(ratio).toBeLessThan(Math.exp(-FLY_CRUISE) * 1.001);
      for (let i = 0; i < 60; i++) state = rig.update(DT, input({ keys: ['KeyW', 'ShiftLeft'] }), scene);
      const boosted = (length(state.pos) - keep) / (start - keep) / ratio;
      expect(boosted).toBeGreaterThan(Math.exp(-FLY_CRUISE * FLY_BOOST) * 0.9);
      expect(boosted).toBeLessThan(Math.exp(-FLY_CRUISE * FLY_BOOST) * 1.001);
    }
  });

  it('cannot be flown into a horizon or a star, however long the key is held or the frame took', () => {
    const scene = snap([hole('h', 4, [0, 0, 0], [0.3, 0, 0.9]), { id: 's', kind: 'star', mass: 1, pos: [0, 5000, 0], radius: 700 }]);
    const [h, s] = solidsOf(scene, false) as [ReturnType<typeof solidsOf>[number], ReturnType<typeof solidsOf>[number]];
    for (const dt of [DT, 0.1, 5]) {
      const rig = flyAt([900, 30, -20], [0, 0, 0], scene, true);
      let state = rig.update(0, input(), scene);
      for (let i = 0; i < 1500; i++) {
        state = rig.update(dt, input({ keys: ['KeyW', 'ShiftLeft'] }), scene);
        expect(radiusAt(h, state.pos)).toBeGreaterThanOrEqual(h.keep * (1 - 1e-9));
      }
      expect(radiusAt(h, state.pos)).toBeLessThan(h.keep * 1.05);
      const rig2 = flyAt([0, 100, 0], [0, 5000, 0], scene, true);
      for (let i = 0; i < 1500; i++) {
        state = rig2.update(dt, input({ keys: ['KeyW', 'ShiftLeft'] }), scene);
        expect(radiusAt(s, state.pos)).toBeGreaterThanOrEqual(s.keep * (1 - 1e-9));
      }
      expect(radiusAt(s, state.pos)).toBeLessThan(s.keep * 1.05);
    }
  });

  it('crosses the horizon when the visitor has chosen to, and stops short of the ring', () => {
    const scene = snap([hole('h', 4, [0, 0, 0], [0, 0, 0.998])]);
    const h = solidsOf(scene, false)[0]!;
    const rig = flyAt([60, 1, 0.5], [0, 0, 0], scene);
    rig.setOptions({ goInside: true });
    let state = rig.update(0, input(), scene);
    let least = Infinity;
    for (let i = 0; i < 1200; i++) {
      state = rig.update(DT, input({ keys: ['KeyW'] }), scene);
      least = Math.min(least, radiusAt(h, state.pos));
      expect(state.tetrad.flat().every(Number.isFinite)).toBe(true);
    }
    expect(least).toBeLessThan(h.size);
    expect(least / 4).toBeGreaterThanOrEqual(INSIDE_FLOOR_M * (1 - 1e-9));
  });

  it('coasts to a stop when the key is released, and stops at once under reduced motion', () => {
    const scene = snap([hole('h', 1)]);
    const rig = flyAt([1000, 0, 0], [0, 0, 0], scene, true);
    for (let i = 0; i < 30; i++) rig.update(DT, input({ keys: ['KeyW'] }), scene);
    const a = rig.update(DT, input(), scene);
    const b = rig.update(DT, input(), scene);
    expect(length(minus(b.pos, a.pos))).toBeGreaterThan(0);
    expect(b.moving).toBe(true);
    const end = rest(rig, scene);
    expect(length(end.pos)).toBeGreaterThan(100);

    const still = flyAt([1000, 0, 0], [0, 0, 0], scene, false);
    for (let i = 0; i < 30; i++) still.update(DT, input({ keys: ['KeyW'] }), scene);
    const c = still.update(DT, input(), scene);
    const d = still.update(DT, input(), scene);
    expect(d.pos).toEqual(c.pos);
    expect(d.moving).toBe(false);
  });

  it('looks where the drag pulls the scene: one field of view per canvas height', () => {
    const rig = flyAt([100, 0, 0], [0, 0, 0], snap([]));
    const fov = rig.pose().fovY;
    const before = rig.update(0, input(), snap([]));
    const after = rig.update(DT, input({ dragX: 500, height: 500 }), snap([]));
    // The scene went right, so the view turned left by the whole field of view, about the camera's up.
    const f0 = spatial(before, 3);
    const f1 = spatial(after, 3);
    expect(Math.acos(dot(f0, f1))).toBeCloseTo(fov, 9);
    expect(dot(cross(f0, f1), spatial(before, 2))).toBeGreaterThan(0);
    expect(after.pos).toEqual(before.pos);
  });

  it('moves with a body it is close to, and lets go when it has left', () => {
    const at = (x: number): SimSnapshot => snap([planet('p', 10, [x, 0, 0])]);
    const rig = flyAt([50, 0, 0], [0, 0, 0], at(0));
    rig.update(DT, input(), at(0));
    expect(rig.pose().target).toBe('p');
    const moved = rig.update(DT, input(), at(1e6));
    expect(moved.pos[0]).toBeCloseTo(1e6 + 50, 6);
    // Fly away backwards until well beyond twenty radii: the camera no longer goes with the planet.
    let state = moved;
    for (let i = 0; i < 400; i++) state = rig.update(DT, input({ keys: ['KeyS', 'ShiftLeft'] }), at(1e6));
    expect(rig.pose().target).toBe(null);
    const x = state.pos[0];
    state = rig.update(DT, input(), at(2e6));
    expect(state.pos[0]).toBe(x);
  });

  it('gives back the pose it was given until something moves', () => {
    const rig = createFlyRig();
    const pose = { ...poseLookingAt({ rig: 'fly', target: 'p', offset: [1, 2, 3], distance: 77, azimuth: 0.7, elevation: -0.2, fovY: 0.3 }) };
    rig.applyPose(pose);
    rig.update(DT, input(), flat);
    rig.update(DT, input(), flat);
    expect(rig.pose()).toEqual(pose);
    rig.update(DT, input({ dragX: 3 }), flat);
    expect(rig.pose()).not.toEqual(pose);
  });
});

describe('both rigs', () => {
  it('put the camera in the same place for the same pose', () => {
    const pose = poseLookingAt({ target: 'p', offset: [4, 5, 6], distance: 300, azimuth: -2, elevation: 0.9, fovY: 0.5 });
    const want = placementOf(pose, PIVOT);
    for (const def of rigs) {
      const rig = def.create();
      rig.applyPose(pose);
      const state = rig.update(DT, input(), flat);
      for (let k = 0; k < 3; k++) expect(state.pos[k]).toBeCloseTo(want.pos[k]!, 9);
      const a = axesOf(pose.orientation);
      expect(dot(spatial(state, 3), a.forward)).toBeCloseTo(1, 12);
      expect(dot(spatial(state, 2), a.up)).toBeCloseTo(1, 12);
      expect(dot(spatial(state, 1), a.right)).toBeCloseTo(1, 12);
      expect(state.fovY).toBe(0.5);
    }
  });

  it('let no NaN out, whatever the input frame and the time step hold', () => {
    const scene = snap([hole('h', 3, [0, 0, 0], [0, 0, 0.9]), planet('p', 2, [50, 0, 0])]);
    const bad = [Number.NaN, Infinity, -Infinity];
    for (const def of rigs) {
      const rig = def.create();
      rig.update(DT, input(), scene);
      for (const x of bad) {
        for (const dt of [DT, x, -1, 0]) {
          const state = rig.update(dt, input({ dragX: x, dragY: x, panX: x, panY: x, zoom: x, twist: x, stick: [x, x, x], width: x, height: x, keys: ['KeyW'] }), scene);
          expect(state.pos.every(Number.isFinite)).toBe(true);
          expect(state.tetrad.flat().every(Number.isFinite)).toBe(true);
          expect(Number.isFinite(state.fovY)).toBe(true);
        }
      }
      const pose = rig.pose();
      expect([...pose.offset, pose.distance, ...pose.orientation, pose.fovY].every(Number.isFinite)).toBe(true);
      // A pose of nonsense is brought inside the limits.
      rig.applyPose({ rig: def.id, target: null, offset: [Number.NaN, 0, 0], distance: -5, orientation: [0, 0, 0, 0], fovY: 99 });
      const state = rig.update(DT, input(), scene);
      expect(state.pos.every(Number.isFinite)).toBe(true);
      expect(state.fovY).toBe(FOV_MAX);
      expect(rig.pose().distance).toBeGreaterThan(0);
    }
  });

  it('are still exact rotations after 1e5 random updates', () => {
    for (const def of rigs) {
      const rng = createRng(def.id === 'orbit' ? 11 : 12);
      const r = (): number => rng.next() * 2 - 1;
      const rig = def.create();
      const empty = snap([]);
      const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyZ', 'KeyC', 'ArrowLeft', 'ArrowUp', 'ShiftLeft'];
      let state = rig.update(DT, input(), empty);
      for (let i = 0; i < 1e5; i++) {
        state = rig.update(rng.next() * 0.05, input({
          dragX: r() * 40, dragY: r() * 40, panX: r() * 10, panY: r() * 10, zoom: Math.exp(r() * 0.2), twist: r() * 0.3,
          keys: rng.next() < 0.3 ? [keys[Math.floor(rng.next() * keys.length)]!] : [],
        }), empty);
      }
      const q = rig.pose().orientation;
      expect(Math.hypot(q[0], q[1], q[2], q[3])).toBeCloseTo(1, 13);
      const right = spatial(state, 1);
      const up = spatial(state, 2);
      const forward = spatial(state, 3);
      for (const v of [right, up, forward]) expect(length(v)).toBeCloseTo(1, 12);
      expect(dot(right, up)).toBeCloseTo(0, 12);
      expect(dot(right, forward)).toBeCloseTo(0, 12);
      expect(dot(up, forward)).toBeCloseTo(0, 12);
      // Right-handed with the camera looking along -z: right x up points back.
      expect(dot(cross(right, up), forward)).toBeCloseTo(-1, 12);
      expect(state.pos.every(Number.isFinite)).toBe(true);
      expect(rig.pose().distance).toBeGreaterThan(0);
    }
  });
});

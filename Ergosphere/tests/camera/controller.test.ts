// The controller: moves between poses (and that they route round what is in the way), focus and
// framing, changing rig without moving the picture, reduced motion, and placing a loaded scene.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../src/contracts/math';
import { type CameraPose, emptyScene, type Scene } from '../../src/contracts/scene';
import { type SimSnapshot } from '../../src/contracts/sim';
import { FOCUS_SECONDS, createCameraCore, type CameraCore } from '../../src/camera/controller';
import { fitDistance, placementOf, poseLookingAt } from '../../src/camera/pose';
import { rigs } from '../../src/camera/rig';
import { HORIZON_KEEP, radiusAt, solidsOf } from '../../src/camera/solids';
import { avoid, ease, obstaclesFor, pathPoint } from '../../src/camera/transition';
import { hole, input, length, minus, planet, snap } from './helpers';

const DT = 1 / 60;

/** Run frames with no input for `seconds`; returns every camera position on the way. */
function run(core: CameraCore, scene: SimSnapshot, seconds: number): Vec3[] {
  const out: Vec3[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) out.push(core.update(DT, input(), scene).pos);
  return out;
}

const settled = async (p: Promise<void>): Promise<boolean> => {
  let done = false;
  void p.then(() => { done = true; });
  await Promise.resolve();
  await Promise.resolve();
  return done;
};

describe('goTo', () => {
  const scene = snap([hole('h', 2, [0, 0, 0], [0, 0, 0.7]), planet('p', 3, [400, 0, 0])]);
  const start = poseLookingAt({ target: 'h', distance: 120, azimuth: Math.PI, elevation: 0 });

  it('reaches the pose exactly at the end time, moving the whole way and not after', async () => {
    for (const rig of ['orbit', 'fly']) {
      const core = createCameraCore({ rigs });
      core.applyPose({ ...start, rig });
      core.update(DT, input(), scene);
      const pose: CameraPose = poseLookingAt({ rig, target: 'p', offset: [1, 2, 3], distance: 25, azimuth: 0.9, elevation: 0.4, fovY: 0.3 });
      const arrived = core.goTo(pose, 2);
      expect(core.isMoving()).toBe(true);
      const path = run(core, scene, 2 - 2 * DT);
      expect(core.pose()).not.toEqual(pose);
      expect(core.state()!.moving).toBe(true);
      expect(await settled(arrived)).toBe(false);
      // Every frame moved, and none by a leap.
      for (let i = 1; i < path.length; i++) expect(length(minus(path[i]!, path[i - 1]!))).toBeGreaterThan(0);
      run(core, scene, 3 * DT);
      expect(core.pose()).toEqual(pose);
      expect(await settled(arrived)).toBe(true);
      const state = core.update(DT, input(), scene);
      expect(state.moving).toBe(false);
      expect(core.isMoving()).toBe(false);
      const want = placementOf(pose, [400, 0, 0]).pos;
      for (let k = 0; k < 3; k++) expect(state.pos[k]).toBeCloseTo(want[k]!, 9);
    }
  });

  it('interpolates the distance to what it looks at in its logarithm', () => {
    const empty = snap([]);
    const core = createCameraCore({ rigs });
    core.applyPose(poseLookingAt({ target: null, distance: 1e12, azimuth: 0, elevation: 0 }));
    core.update(DT, input(), empty);
    void core.goTo(poseLookingAt({ target: null, distance: 100, azimuth: 0, elevation: 0 }), 4);
    const path = run(core, empty, 2);
    // Half way in time is half way in the eased parameter, so five of the ten decades are behind.
    expect(Math.log10(length(path[path.length - 1]!))).toBeCloseTo(7, 6);
    expect(ease(0.5)).toBe(0.5);
  });

  it('goes round a horizon that lies on the straight line, without a leap', () => {
    // From behind the hole to just in front of the planet: the line joining them runs through the hole's centre.
    const core = createCameraCore({ rigs });
    core.applyPose(start);
    core.update(DT, input(), scene);
    const h = solidsOf(scene, false)[0]!;
    const pose = poseLookingAt({ target: 'p', distance: 20, azimuth: Math.PI, elevation: 0 });
    void core.goTo(pose, 3);
    const path = [core.state()!.pos, ...run(core, scene, 3 + DT)];
    let least = Infinity;
    let fastest = 0;
    let jerk = 0;
    for (let i = 1; i < path.length; i++) {
      least = Math.min(least, radiusAt(h, path[i]!) / h.size);
      const b = minus(path[i]!, path[i - 1]!);
      fastest = Math.max(fastest, length(b));
      if (i > 1) jerk = Math.max(jerk, length(minus(b, minus(path[i - 1]!, path[i - 2]!))));
    }
    // No leap and no jerk: from one frame to the next the step never changes, in length or in
    // direction, by more than a seventh of the fastest step of the move. (A path that grazed the
    // hole turned through fifty degrees in a frame at full speed: 0.85 on this measure.)
    expect(fastest).toBeLessThan(12);
    expect(jerk).toBeLessThan(0.15 * fastest);
    // It passed the hole at a distance like the one it started from, not at a few horizon radii.
    expect(least * h.size).toBeGreaterThan(0.19 * 120);
    expect(core.pose()).toEqual(pose);
  });

  it('goes round the body it is looking at, never through it', () => {
    const core = createCameraCore({ rigs });
    core.applyPose(start);
    core.update(DT, input(), scene);
    const h = solidsOf(scene, false)[0]!;
    // To the exactly opposite side, three times closer: no shortest arc exists and the straight line is a diameter.
    const pose = poseLookingAt({ target: 'h', distance: 40, azimuth: 0, elevation: 0 });
    void core.goTo(pose, 2);
    const path = run(core, scene, 2 + DT);
    for (const p of path) expect(length(p)).toBeGreaterThanOrEqual(40 * (1 - 1e-9));
    for (const p of path) expect(radiusAt(h, p) / h.size).toBeGreaterThan(HORIZON_KEEP);
    expect(core.pose()).toEqual(pose);
  });

  it('enters a horizon only when the destination is inside, and then allows going inside', () => {
    const core = createCameraCore({ rigs });
    core.applyPose(start);
    core.update(DT, input(), scene);
    expect(core.goInside.value).toBe(false);
    const pose = poseLookingAt({ target: 'h', distance: 1.5, azimuth: 0.2, elevation: 0.5 });
    void core.goTo(pose, 1);
    run(core, scene, 1 + DT);
    expect(core.goInside.value).toBe(true);
    expect(core.pose()).toEqual(pose);
    const h = solidsOf(scene, false)[0]!;
    expect(radiusAt(h, core.state()!.pos)).toBeLessThan(h.size);
  });

  it('follows the destination body while it moves', () => {
    const at = (x: number): SimSnapshot => snap([hole('h', 2), planet('p', 3, [400 + x, 0, 0])]);
    const core = createCameraCore({ rigs });
    core.applyPose(start);
    core.update(DT, input(), at(0));
    const pose = poseLookingAt({ target: 'p', distance: 20, azimuth: 1, elevation: 0.3 });
    void core.goTo(pose, 1);
    let x = 0;
    for (let i = 0; i < 70; i++) core.update(DT, input(), at((x += 1000)));
    expect(core.pose()).toEqual(pose);
    const want = placementOf(pose, [400 + x, 0, 0]).pos;
    for (let k = 0; k < 3; k++) expect(core.state()!.pos[k]).toBeCloseTo(want[k]!, 6);
  });

  it('is a cut under reduced motion, and for zero seconds', async () => {
    const pose = poseLookingAt({ target: 'p', distance: 20, azimuth: 1, elevation: 0.3 });
    let reducedMotion = true;
    const core = createCameraCore({ rigs, reducedMotion: () => reducedMotion });
    core.applyPose(start);
    core.update(DT, input(), scene);
    expect(await settled(core.goTo(pose, 5))).toBe(true);
    expect(core.pose()).toEqual(pose);
    expect(core.isMoving()).toBe(false);
    expect(core.update(DT, input(), scene).moving).toBe(false);
    // A move in progress when the preference comes on arrives at once.
    reducedMotion = false;
    const back = core.goTo(start, 5);
    run(core, scene, 1);
    expect(await settled(back)).toBe(false);
    reducedMotion = true;
    core.update(DT, input(), scene);
    expect(core.pose()).toEqual(start);
    expect(await settled(back)).toBe(true);
    reducedMotion = false;
    expect(await settled(core.goTo(pose, 0))).toBe(true);
    expect(core.pose()).toEqual(pose);
  });

  it('gives way to the visitor: any input ends the move where it is', async () => {
    const core = createCameraCore({ rigs });
    core.applyPose(start);
    core.update(DT, input(), scene);
    const pose = poseLookingAt({ target: 'p', distance: 20, azimuth: 1, elevation: 0.3 });
    const moving = core.goTo(pose, 4);
    run(core, scene, 1);
    const before = core.state()!.pos;
    core.update(DT, input({ dragX: 4 }), scene);
    expect(await settled(moving)).toBe(true);
    run(core, scene, 1);
    expect(core.pose()).not.toEqual(pose);
    expect(length(minus(core.state()!.pos, before))).toBeLessThan(0.2 * length(before));
    // A new move replaces a running one, and the replaced one resolves.
    const first = core.goTo(pose, 4);
    const second = core.goTo(start, 0.5);
    expect(await settled(first)).toBe(true);
    run(core, scene, 0.5 + DT);
    expect(await settled(second)).toBe(true);
    expect(core.pose()).toEqual(start);
  });

  it('changes rig for a pose that names another, and keeps the rig for one that names none it knows', () => {
    const core = createCameraCore({ rigs });
    core.update(DT, input(), scene);
    void core.goTo(poseLookingAt({ rig: 'fly', target: 'h', distance: 50, azimuth: 0, elevation: 0 }), 0);
    expect(core.rig.value).toBe('fly');
    void core.goTo(poseLookingAt({ rig: 'ship', target: 'h', distance: 60, azimuth: 0, elevation: 0 }), 0);
    expect(core.rig.value).toBe('fly');
    expect(core.pose().rig).toBe('fly');
    expect(core.pose().distance).toBe(60);
  });
});

describe('the path of a move', () => {
  it('starts and ends exactly on its ends, and bumps smoothly round an obstacle dead ahead', () => {
    const scene = snap([{ id: 's', kind: 'star', mass: 1, pos: [0, 0, 0], radius: 10 }]);
    const solids = solidsOf(scene, false);
    const a: Vec3 = [-100, 0, 0];
    const b: Vec3 = [100, 0, 0];
    const obstacles = obstaclesFor(solids, a, b);
    expect(obstacles).toEqual([{ id: 's', radius: 15, berth: 20 }]);
    expect(avoid(a, solids, obstacles, a, b)).toEqual(a);
    expect(avoid(b, solids, obstacles, a, b)).toEqual(b);
    let previous = a;
    for (let i = 1; i <= 400; i++) {
      const s = i / 400;
      const p = avoid([-100 + 200 * s, 0, 0], solids, obstacles, a, b);
      // Never inside the berth, and no step much longer than the half unit the straight line takes.
      expect(length(p)).toBeGreaterThanOrEqual(20 * (1 - 1e-12));
      expect(length(minus(p, previous))).toBeLessThan(1);
      previous = p;
    }
  });

  it('lifts a path that would pass wide by less and less, with no edge where the lift stops', () => {
    const scene = snap([{ id: 's', kind: 'star', mass: 1, pos: [0, 0, 0], radius: 10 }]);
    const solids = solidsOf(scene, false);
    const a: Vec3 = [-100, 0, 0];
    const b: Vec3 = [100, 0, 0];
    const obstacles = obstaclesFor(solids, a, b);
    // Aimed dead centre, the point is carried to one side by the whole berth.
    expect(length(avoid([0, 0, 0], solids, obstacles, a, b))).toBeCloseTo(20, 9);
    let previous = avoid([0, 0.05, 0], solids, obstacles, a, b);
    for (let h = 0.1; h <= 200; h += 0.1) {
      const p = avoid([0, h, 0], solids, obstacles, a, b);
      // Abreast of the star, a point h to the side ends up sqrt(h^2 + 20^2) to the side.
      expect(p[1]).toBeCloseTo(Math.hypot(h, 20), 9);
      expect(p[1] - previous[1]).toBeLessThan(0.11);
      previous = p;
    }
    expect(previous[1] - 200).toBeLessThan(1);
  });

  it('does not step round a body that an end of the move is touching', () => {
    const scene = snap([{ id: 's', kind: 'star', mass: 1, pos: [0, 0, 0], radius: 10 }]);
    expect(obstaclesFor(solidsOf(scene, false), [-100, 0, 0], [10.1, 0, 0])).toEqual([]);
    expect(obstaclesFor(solidsOf(scene, false), [-100, 0, 0], [12, 0, 0])).toEqual([{ id: 's', radius: 12, berth: 0.2 * 12 }]);
  });

  it('is a spiral: distance from the point looked at changes by equal factors in equal steps', () => {
    const q = poseLookingAt({ target: null, distance: 1, azimuth: 0, elevation: 0 }).orientation;
    const from = { pos: [1000, 0, 0] as Vec3, q, dist: 1000, fovY: 1 };
    const to = { pos: [0, 10, 0] as Vec3, q, dist: 10, fovY: 0.01 };
    const mid = pathPoint(from, to, [0, 0, 0], 0.5);
    expect(length(mid.pos)).toBeCloseTo(100, 9);
    expect(Math.atan2(mid.pos[1], mid.pos[0])).toBeCloseTo(Math.PI / 4, 12);
    expect(mid.dist).toBeCloseTo(100, 9);
    expect(mid.fovY).toBeCloseTo(0.1, 12);
    expect(pathPoint(from, to, [0, 0, 0], 0)).toBe(from);
    expect(pathPoint(from, to, [0, 0, 0], 1)).toBe(to);
  });
});

describe('focus and frame', () => {
  const scene = snap([hole('h', 2, [0, 0, 0], [0, 0, 0.7]), planet('p', 3, [400, 0, 0]), planet('q', 5, [400, 300, 0])]);

  it('focus turns to a body and fits it in view, keeping the direction of view', () => {
    const core = createCameraCore({ rigs });
    const before = poseLookingAt({ target: 'h', distance: 500, azimuth: -1, elevation: 0.5 });
    core.applyPose(before);
    core.update(DT, input({ width: 1000, height: 500 }), scene);
    core.focus('p');
    run(core, scene, FOCUS_SECONDS + 2 * DT);
    const pose = core.pose();
    expect(pose).toMatchObject({ target: 'p', offset: [0, 0, 0], orientation: before.orientation });
    // A planet is given 1.6 radii of half-height: it fills about half the height of the view.
    expect(pose.distance).toBeCloseTo(fitDistance(1.6 * 3, before.fovY, 2), 9);
    expect(3 / (pose.distance * Math.tan(before.fovY / 2))).toBeCloseTo(1 / (1.6 * 1.15), 9);
    const mid = core.project([400, 0, 0])!;
    expect(mid.x).toBeCloseTo(500, 6);
    expect(mid.y).toBeCloseTo(250, 6);
  });

  it('frame fits several bodies in view on a tall canvas as well as a wide one', () => {
    for (const [width, height] of [[1000, 500], [400, 800]] as const) {
      const core = createCameraCore({ rigs });
      core.applyPose(poseLookingAt({ target: 'h', distance: 50, azimuth: 0.3, elevation: 1.2 }));
      core.update(DT, input({ width, height }), scene);
      core.frame(['h', 'p', 'q', 'not a body']);
      for (let i = 0; i < 100; i++) core.update(DT, input({ width, height }), scene);
      expect(core.pose().target).toBe('h');
      for (const p of [[0, 0, 0], [400, 0, 0], [400, 300, 0]] as Vec3[]) {
        const px = core.project(p)!;
        expect(px.x).toBeGreaterThan(0);
        expect(px.x).toBeLessThan(width);
        expect(px.y).toBeGreaterThan(0);
        expect(px.y).toBeLessThan(height);
      }
    }
  });

  it('do nothing for a body that is not there, and follow one that has not arrived yet', () => {
    const core = createCameraCore({ rigs });
    core.update(DT, input(), scene);
    const before = core.pose();
    core.focus('nobody');
    core.frame([]);
    core.frame(['nobody']);
    run(core, scene, 0.5);
    expect(core.pose()).toEqual(before);
    const early = createCameraCore({ rigs });
    early.focus('p');
    expect(early.pose().target).toBe('p');
  });
});

describe('rigs and options', () => {
  const scene = snap([hole('h', 2, [0, 0, 0], [0, 0, 0.7]), planet('p', 3, [400, 0, 0])]);

  it('changing rig does not move the camera, either way', () => {
    const core = createCameraCore({ rigs });
    expect(core.rigs()).toEqual(['orbit', 'fly']);
    expect(core.rigList()).toEqual([{ id: 'orbit', title: 'Orbit' }, { id: 'fly', title: 'Fly' }]);
    expect(core.rig.value).toBe('orbit');
    core.applyPose(poseLookingAt({ target: 'p', offset: [0, 1, 0], distance: 80, azimuth: 2, elevation: -0.3, fovY: 0.4 }));
    const a = core.update(DT, input(), scene);
    core.setRig('fly');
    const b = core.update(DT, input(), scene);
    expect(b.rig).toBe('fly');
    core.setRig('orbit');
    const c = core.update(DT, input(), scene);
    core.setRig('no such rig');
    expect(core.rig.value).toBe('orbit');
    for (const s of [b, c]) {
      for (let k = 0; k < 3; k++) expect(s.pos[k]).toBeCloseTo(a.pos[k]!, 9);
      for (let leg = 0; leg < 4; leg++) for (let k = 0; k < 4; k++) expect(s.tetrad[leg]![k]).toBeCloseTo(a.tetrad[leg]![k]!, 9);
      expect(s.fovY).toBeCloseTo(0.4, 12);
    }
  });

  it('V changes rig and I allows going inside, once per press', () => {
    const core = createCameraCore({ rigs });
    core.update(DT, input(), scene);
    core.update(DT, input({ keys: ['KeyV'] }), scene);
    core.update(DT, input({ keys: ['KeyV'] }), scene);
    expect(core.rig.value).toBe('fly');
    core.update(DT, input(), scene);
    core.update(DT, input({ keys: ['KeyV', 'KeyI'] }), scene);
    expect(core.rig.value).toBe('orbit');
    expect(core.goInside.value).toBe(true);
    const quiet = createCameraCore({ rigs, shortcuts: false });
    quiet.update(DT, input({ keys: ['KeyV', 'KeyI'] }), scene);
    expect(quiet.rig.value).toBe('orbit');
    expect(quiet.goInside.value).toBe(false);
  });

  it('a pose inside a horizon turns "go inside" on; otherwise the camera is put outside', () => {
    const h = solidsOf(scene, false)[0]!;
    const insidePose = poseLookingAt({ target: 'h', distance: 1.2, azimuth: 0, elevation: 0.4 });
    const core = createCameraCore({ rigs });
    core.applyPose(insidePose);
    const state = core.update(DT, input(), scene);
    expect(core.goInside.value).toBe(true);
    expect(radiusAt(h, state.pos)).toBeLessThan(h.size);
    core.setGoInside(false);
    expect(radiusAt(h, core.update(DT, input(), scene).pos) / h.size).toBeGreaterThanOrEqual(HORIZON_KEEP * (1 - 1e-9));
  });

  it('setFov clamps to the limits and keeps the placement', () => {
    const core = createCameraCore({ rigs });
    const before = core.update(DT, input(), scene);
    core.setFov(1e-9);
    expect(core.pose().fovY).toBeCloseTo((0.01 * Math.PI) / 180, 15);
    core.setFov(Number.NaN);
    core.setFov(0.25);
    const after = core.update(DT, input(), scene);
    expect(after.fovY).toBe(0.25);
    expect(after.pos).toEqual(before.pos);
  });

  it('with no rig there is no camera', () => {
    expect(() => createCameraCore({ rigs: [] })).toThrow(/at least one rig/);
  });
});

describe('placing a loaded scene', () => {
  const base: Scene = {
    ...emptyScene('test'),
    bodies: [
      { id: 'sun', kind: 'star', name: 'Sun', mass: 1, pos: [9000, 0, 0], vel: [0, 0, 0], radius: 470000, teff: 5772, polytrope: 3 },
      { id: 'bh', kind: 'blackhole', name: 'Hole', mass: 4, pos: [10, 20, 30], vel: [0, 0, 0], chi: [0, 0, 0.5], disk: { mdot: 0.1, outer: 30, displayKelvin: 6500 } },
    ],
  };

  it('uses the saved pose when the scene has one, and notices that it is inside a horizon', () => {
    const core = createCameraCore({ rigs });
    const camera = poseLookingAt({ rig: 'fly', target: 'bh', distance: 3, azimuth: 1, elevation: 0 });
    core.placeFor({ ...base, camera });
    expect(core.pose()).toEqual(camera);
    expect(core.rig.value).toBe('fly');
    expect(core.goInside.value).toBe(true);
    core.placeFor({ ...base, camera: poseLookingAt({ target: 'bh', distance: 300, azimuth: 1, elevation: 0 }) });
    expect(core.goInside.value).toBe(false);
    expect(core.rig.value).toBe('orbit');
  });

  it('otherwise looks at the focus, or the heaviest hole, from just above its disk plane with the disk in view', () => {
    const core = createCameraCore({ rigs });
    core.placeFor(base);
    const pose = core.pose();
    expect(pose.target).toBe('bh');
    // A disk out to 30 M is given 24 M of half-height, with a margin of 1.15.
    expect(pose.distance).toBeCloseTo((1.15 * 24 * 4) / Math.tan((25 * Math.PI) / 180), 9);
    const place = placementOf(pose, [10, 20, 30]);
    const rel = minus(place.pos, [10, 20, 30]);
    expect(rel[0]).toBeCloseTo(0, 9);
    expect(rel[1]).toBeLessThan(0);
    expect(Math.asin(rel[2] / length(rel))).toBeCloseTo(0.21, 12);
    core.placeFor({ ...base, focus: 'sun' });
    expect(core.pose().target).toBe('sun');
    expect(core.pose().distance).toBeGreaterThan(470000 * 1.6);
    core.placeFor(emptyScene());
    expect(core.pose().target).toBe(null);
    expect(core.pose().distance).toBeGreaterThan(0);
  });
});

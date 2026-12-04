// Projection and the picking ray are a pinhole camera in flat space, and each undoes the other.
import { describe, expect, it } from 'vitest';
import { type Vec3, add, createRng, scale } from '../../src/contracts/math';
import { createCameraCore } from '../../src/camera/controller';
import { poseLookingAt } from '../../src/camera/pose';
import { axesFromState, projectPoint, rayThroughPoint, type Pinhole } from '../../src/camera/project';
import { axesOf } from '../../src/camera/quat';
import { rigs } from '../../src/camera/rig';
import { hole, input, planet, snap } from './helpers';

describe('projection and the picking ray', () => {
  it('put the point looked at in the middle and the edges of the field of view on the edges of the canvas', () => {
    const a = axesOf(poseLookingAt({ target: null, distance: 1, azimuth: 0.3, elevation: 0.2 }).orientation);
    const cam: Pinhole = { pos: [10, 20, 30], axes: a, fovY: 1, width: 800, height: 400 };
    const ahead = add(cam.pos, scale(a.forward, 50));
    const centre = projectPoint(cam, ahead)!;
    expect(centre.x).toBeCloseTo(400, 9);
    expect(centre.y).toBeCloseTo(200, 9);
    // Up by tan(fov/2) per unit of depth is the top edge; right by twice that (the aspect) is the right edge.
    const top = projectPoint(cam, add(ahead, scale(a.up, 50 * Math.tan(0.5))))!;
    expect(top.x).toBeCloseTo(400, 9);
    expect(top.y).toBeCloseTo(0, 9);
    const right = projectPoint(cam, add(ahead, scale(a.right, 100 * Math.tan(0.5))))!;
    expect(right.x).toBeCloseTo(800, 9);
    expect(right.y).toBeCloseTo(200, 9);
    // The ray through the middle is the forward axis; the ray through the top right corner comes back to that corner.
    const mid = rayThroughPoint(cam, 400, 200);
    for (let k = 0; k < 3; k++) expect(mid.dir[k]).toBeCloseTo(a.forward[k]!, 12);
    const corner = rayThroughPoint(cam, 800, 0);
    const there = projectPoint(cam, add(corner.origin, scale(corner.dir, 7)))!;
    expect(there.x).toBeCloseTo(800, 9);
    expect(there.y).toBeCloseTo(0, 9);
    expect(projectPoint(cam, add(cam.pos, scale(a.forward, -1)))).toBe(null);
    expect(projectPoint(cam, cam.pos)).toBe(null);
  });

  it('are inverses, through the controller, for both rigs and from a telescope to a wide view', () => {
    const scene = snap([hole('h', 1), planet('p', 2, [4000, -300, 90])]);
    const rng = createRng(5);
    for (const rig of ['orbit', 'fly']) {
      for (const fovY of [0.0002, 0.05, 0.9, 1.7]) {
        const core = createCameraCore({ rigs });
        core.applyPose(poseLookingAt({ rig, target: 'p', distance: 5e4, azimuth: 2.2, elevation: -0.6, fovY }));
        core.update(1 / 60, input({ width: 1280, height: 720 }), scene);
        for (let i = 0; i < 50; i++) {
          const x = rng.next() * 1280;
          const y = rng.next() * 720;
          const ray = core.rayThrough(x, y);
          expect(Math.hypot(ray.dir[0], ray.dir[1], ray.dir[2])).toBeCloseTo(1, 12);
          expect(ray.origin).toEqual(core.state()!.pos);
          const depth = 10 ** (rng.next() * 12 - 2);
          const back = core.project(add(ray.origin, scale(ray.dir, depth)))!;
          // To a ten-thousandth of a pixel, at any depth the doubles can hold beside the camera's position.
          expect(back.x).toBeCloseTo(x, depth > 1 ? 4 : 1);
          expect(back.y).toBeCloseTo(y, depth > 1 ? 4 : 1);
        }
        // And the other way round: a point, its pixel, the ray through that pixel passes through the point.
        const p: Vec3 = [4000 + 30, -300 - 20, 90 + 10];
        const px = core.project(p);
        if (px) {
          const ray = core.rayThrough(px.x, px.y);
          const v: Vec3 = [p[0] - ray.origin[0], p[1] - ray.origin[1], p[2] - ray.origin[2]];
          const t = v[0] * ray.dir[0] + v[1] * ray.dir[1] + v[2] * ray.dir[2];
          expect(Math.hypot(v[0] - t * ray.dir[0], v[1] - t * ray.dir[1], v[2] - t * ray.dir[2]) / t).toBeLessThan(1e-9);
        }
      }
    }
  });

  it('answer before the first frame, from the pose alone', () => {
    const core = createCameraCore({ rigs });
    core.applyPose(poseLookingAt({ target: null, offset: [0, 0, 0], distance: 100, azimuth: 0, elevation: 0 }));
    expect(core.state()).toBe(null);
    const centre = core.project([0, 0, 0])!;
    expect(centre.x).toBeCloseTo(640, 9);
    expect(centre.y).toBeCloseTo(360, 9);
    expect(core.rayThrough(640, 360).origin).toEqual([100, 0, 0]);
  });

  it('take flat axes from a tetrad when a rig gives none, and those agree with the rig far from a hole', () => {
    const core = createCameraCore({ rigs });
    core.applyPose(poseLookingAt({ target: null, offset: [1e7, 0, 0], distance: 50, azimuth: 1, elevation: 0.5 }));
    const state = core.update(1 / 60, input(), snap([hole('h', 1)]));
    const fromState = axesFromState(state);
    const own = axesOf(core.pose().orientation);
    for (let k = 0; k < 3; k++) {
      expect(fromState.forward[k]).toBeCloseTo(own.forward[k]!, 6);
      expect(fromState.up[k]).toBeCloseTo(own.up[k]!, 6);
      expect(fromState.right[k]).toBeCloseTo(own.right[k]!, 6);
    }
  });
});

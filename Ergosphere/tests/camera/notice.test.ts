// Why the picture is black (QA rev, 2026-12-05): the shadow's size against the textbook formula,
// the notice for a camera inside a horizon or facing a shadow that fills the view, and the
// controller publishing it only after the view has stayed so.
import { describe, expect, it } from 'vitest';
import { NOTICE_HOLD_S, createCameraCore } from '../../src/camera/controller';
import { halfDiagonal, shadowAngle, viewNotice } from '../../src/camera/notice';
import { poseLookingAt } from '../../src/camera/pose';
import { rigs } from '../../src/camera/rig';
import { solidsOf } from '../../src/camera/solids';
import { type CameraState } from '../../src/contracts/render';
import { emptyScene } from '../../src/contracts/scene';
import { hole, input, snap } from './helpers';

const DEG = Math.PI / 180;

/** A camera at `pos` looking along -z (the scene's), with this field of view. */
function looking(pos: [number, number, number], fovY = 0.8, rig = 'orbit', forward: [number, number, number] = [0, 0, -1]): CameraState {
  return { pos, u: [1, 0, 0, 0], tetrad: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, ...forward]], fovY, rig, moving: false };
}

describe('the shadow of a hole without spin', () => {
  it('has the size the formula gives', () => {
    // Far away it subtends 3 sqrt(3) M / r (the shadow's radius at infinity, Bardeen 1973).
    expect(shadowAngle(1e6, 1)).toBeCloseTo((3 * Math.sqrt(3)) / 1e6, 9);
    // At the photon sphere, r = 3M, it is exactly half the sky.
    expect(shadowAngle(3 + 1e-9, 1)).toBeCloseTo(Math.PI / 2, 4);
    expect(shadowAngle(3 - 1e-9, 1)).toBeCloseTo(Math.PI / 2, 4);
    // Inside it, more than half; at the horizon, all of it.
    expect(shadowAngle(2.5, 1)).toBeGreaterThan(Math.PI / 2);
    expect(shadowAngle(2, 1)).toBe(Math.PI);
    // At 10 M about 27.7 degrees (sin = 0.5196 * 0.8944).
    expect(shadowAngle(10, 1) / DEG).toBeCloseTo(Math.asin(0.3 * Math.sqrt(3) * Math.sqrt(0.8)) / DEG, 9);
  });

  it('half the picture across its diagonal', () => {
    // A square picture 90 degrees high: the corner is atan(sqrt(2)) from the middle.
    expect(halfDiagonal(Math.PI / 2, 1)).toBeCloseTo(Math.atan(Math.SQRT2), 12);
  });
});

describe('the notice', () => {
  const scene = snap([hole('h', 1)]);
  const solids = solidsOf(scene, false);
  const names = (): string => 'the test hole';

  it('says nothing from afar', () => {
    expect(viewNotice(looking([0, 0, 40]), solids, 1.6, names, false)).toBeNull();
  });

  it('says the shadow fills the view, and how to back away, when it does', () => {
    const n = viewNotice(looking([0, 0, 3.2]), solids, 1.6, names, false);
    expect(n?.kind).toBe('shadow');
    expect(n?.text).toContain('The shadow of the test hole fills the view');
    expect(n?.text).toContain('about 3.2 gravitational radii');
    expect(n?.text).toContain('Hold S, or scroll out, to back away.');
    // Looking away from the hole the sky shows: no notice.
    expect(viewNotice(looking([0, 0, 3.2], 0.8, 'orbit', [0, 0, 1]), solids, 1.6, names, false)).toBeNull();
    // The ship's rig is told what is happening, without a key to press.
    expect(viewNotice(looking([0, 0, 3.2], 0.8, 'ship'), solids, 1.6, names, false)?.text).not.toContain('Hold S');
  });

  it('says the camera is inside a horizon, and the way out', () => {
    const n = viewNotice(looking([0, 0, 1.5]), solids, 1.6, names, true);
    expect(n?.kind).toBe('inside');
    expect(n?.text).toContain('inside the horizon of the test hole');
    expect(n?.text).toContain('Press I to bring the camera back out');
  });
});

describe('the controller publishes it', () => {
  it('only after the view has been black for a while, and clears it when a scene is placed', () => {
    const core = createCameraCore({ rigs });
    const scene = snap([hole('h', 1)]);
    // Facing the hole from 3.2 M: the shadow fills a 46 degree view.
    core.applyPose(poseLookingAt({ rig: 'orbit', target: 'h', distance: 3.2, azimuth: 0, elevation: 0 }));
    const dt = 1 / 60;
    let t = 0;
    while (t < NOTICE_HOLD_S - 0.2) {
      core.update(dt, input(), scene);
      t += dt;
    }
    expect(core.notice.peek()).toBeNull();
    while (t < NOTICE_HOLD_S + 0.3) {
      core.update(dt, input(), scene);
      t += dt;
    }
    expect(core.notice.peek()?.kind).toBe('shadow');
    core.placeFor(emptyScene('x'));
    expect(core.notice.peek()).toBeNull();
  });
});

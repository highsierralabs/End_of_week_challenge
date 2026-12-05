// Why the picture is black (QA rev, 2026-12-05): the shadow's size against the textbook formula,
// the notice for a camera inside a horizon or facing a shadow that fills the view, and the
// controller publishing it only after the view has stayed so.
import { describe, expect, it } from 'vitest';
import { NOTICE_HOLD_S, NOTICE_REPEAT_S, createCameraCore } from '../../src/camera/controller';
import { observerState } from '../../src/camera/freecam';
import { halfDiagonal, shadowAngle, viewNotice } from '../../src/camera/notice';
import { quatLooking } from '../../src/camera/quat';
import { poseLookingAt } from '../../src/camera/pose';
import { rigs } from '../../src/camera/rig';
import { solidsOf } from '../../src/camera/solids';
import { type CameraState } from '../../src/contracts/render';
import { emptyScene } from '../../src/contracts/scene';
import { holesOf } from '../../src/contracts/sim';
import { traceRay } from '../../src/physics/kerr/trace';
import { hole, input, snap } from './helpers';

const DEG = Math.PI / 180;

/**
 * A camera at `pos` looking along `forward` (the scene's -z by default), with this field of view,
 * as the free camera makes it: the slice observer's tetrad (Rev 3), not a flat-space frame.
 */
function looking(pos: [number, number, number], fovY = 0.8, rig = 'orbit', forward: [number, number, number] = [0, 0, -1]): CameraState {
  const back: [number, number, number] = [-forward[0], -forward[1], -forward[2]];
  return observerState(pos, quatLooking(back, [0, 1, 0]), fovY, rig, false, snap([hole('h', 1)])).state;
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
  const holes = holesOf(scene).map((h) => h.hole);
  const names = (): string => 'the test hole';

  it('says nothing from afar', () => {
    expect(viewNotice(looking([0, 0, 40]), solids, 1.6, names, false, holes)).toBeNull();
  });

  it('says the shadow fills the view, and how to back away, when it does', () => {
    const n = viewNotice(looking([0, 0, 3.2]), solids, 1.6, names, false, holes);
    expect(n?.kind).toBe('shadow');
    expect(n?.text).toContain('The shadow of the test hole fills the view');
    expect(n?.text).toContain('about 3.2 gravitational radii');
    expect(n?.text).toContain('Hold S, or scroll out, to back away.');
    // Looking away from the hole the sky shows: no notice.
    expect(viewNotice(looking([0, 0, 3.2], 0.8, 'orbit', [0, 0, 1]), solids, 1.6, names, false, holes)).toBeNull();
    // The ship's rig is told what is happening, without a key to press.
    expect(viewNotice(looking([0, 0, 3.2], 0.8, 'ship'), solids, 1.6, names, false, holes)?.text).not.toContain('Hold S');
  });

  it('says nothing while the corner rays of the free camera still reach the sky (Rev 3)', () => {
    // Codex review of 2026-12-05: at 4 M, facing the hole, 60 degrees high, 16:9. The static
    // observer's shadow (66.72 degrees) is wider than the half-diagonal (49.66 degrees), but the
    // free camera is the slice observer, falling in, whose shadow aberration makes smaller: the
    // ray through (0.95, 0.95) of the picture reaches the sky. Traced here with T02's tracer.
    const cam = looking([0, 0, 4], 60 * DEG);
    expect(shadowAngle(4, 1) / DEG).toBeCloseTo(66.72, 1);
    expect(halfDiagonal(60 * DEG, 16 / 9) / DEG).toBeCloseTo(49.66, 1);
    const t = Math.tan(30 * DEG);
    const ray = traceRay(cam, [0.95 * t * (16 / 9), 0.95 * t, 1], holes, { rtol: 1e-8 });
    expect(ray.outcome).toBe('escaped');
    expect(viewNotice(cam, solids, 16 / 9, names, false, holes)).toBeNull();
    // Nearer, at 2.5 M, the same view is black to its corners, and the notice says so.
    expect(viewNotice(looking([0, 0, 2.5], 60 * DEG), solids, 16 / 9, names, false, holes)?.kind).toBe('shadow');
  });

  it('says the camera is inside a horizon, and the way out', () => {
    const n = viewNotice(looking([0, 0, 1.5]), solids, 1.6, names, true, holes);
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

  it('says it again every few seconds while the view stays black, and stops once it is not (Rev 5)', () => {
    const core = createCameraCore({ rigs });
    const scene = snap([hole('h', 1)]);
    core.applyPose(poseLookingAt({ rig: 'orbit', target: 'h', distance: 3.2, azimuth: 0, elevation: 0 }));
    const dt = 1 / 60;
    const said: unknown[] = [];
    let last: unknown = null;
    // Twenty seconds facing the shadow: the first publication after the hold, then a fresh copy
    // every NOTICE_REPEAT_S, so the shell's seven-second caption never runs out.
    for (let t = 0; t < 20; t += dt) {
      core.update(dt, input(), scene);
      const n = core.notice.peek();
      if (n !== last) {
        said.push(n);
        last = n;
      }
    }
    expect(NOTICE_REPEAT_S).toBeLessThan(7);
    expect(said.length).toBe(1 + Math.floor((20 - NOTICE_HOLD_S) / NOTICE_REPEAT_S));
    for (const n of said) expect((n as { kind: string }).kind).toBe('shadow');
    // Turned away, the sky shows: the notice clears after the hold and is not said again.
    core.applyPose(poseLookingAt({ rig: 'orbit', target: 'h', distance: 30, azimuth: 0, elevation: 0 }));
    for (let t = 0; t < 10; t += dt) core.update(dt, input(), scene);
    expect(core.notice.peek()).toBeNull();
  });
});

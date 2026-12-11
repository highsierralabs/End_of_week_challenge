import { describe, expect, it } from 'vitest';
import { centroid, createFalcon, createFlock, defaultParams, stepFalcon, stepFlock } from '../../src/sim/index';

const DT = 1 / 60;

describe('falcon', () => {
  it('on autopilot passes within 20 m of the centroid at least twice in 40 simulated seconds', () => {
    const flock = createFlock(1000, 1000, 2);
    const params = defaultParams();
    const falcon = createFalcon();
    const c = { x: 0, y: 0, z: 0 };
    let passes = 0;
    let wasNear = false;
    let top = 0;
    for (let s = 0; s < 40 * 60; s++) {
      stepFalcon(falcon, null, flock, DT);
      stepFlock(flock, params, falcon, DT);
      centroid(flock, c);
      const near = Math.hypot(falcon.x - c.x, falcon.y - c.y, falcon.z - c.z) < 20;
      if (near && !wasNear) passes++;
      wasNear = near;
      top = Math.max(top, Math.hypot(falcon.vx, falcon.vy, falcon.vz));
      expect(Number.isFinite(falcon.x + falcon.y + falcon.z + falcon.vx + falcon.vy + falcon.vz)).toBe(true);
    }
    expect(falcon.autopilot).toBe(true);
    expect(passes).toBeGreaterThanOrEqual(2);
    expect(top).toBeLessThanOrEqual(45 + 1e-6);
    expect(top).toBeGreaterThan(30);
  });

  it('with a target flies to it and leaves autopilot', () => {
    const flock = createFlock(200, 200, 2);
    const falcon = createFalcon();
    const target = { x: 40, y: 50, z: -10 };
    let closest = Infinity;
    for (let s = 0; s < 10 * 60; s++) {
      stepFalcon(falcon, target, flock, DT);
      closest = Math.min(closest, Math.hypot(falcon.x - target.x, falcon.y - target.y, falcon.z - target.z));
    }
    expect(falcon.autopilot).toBe(false);
    expect(closest).toBeLessThan(8);
    stepFalcon(falcon, null, flock, DT);
    expect(falcon.autopilot).toBe(true);
  });
});

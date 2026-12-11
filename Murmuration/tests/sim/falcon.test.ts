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

  it('from rest is within 20 m of a target 120 m away after 1.5 s, and stays near a still target', () => {
    const flock = createFlock(200, 200, 2);
    const falcon = createFalcon();
    falcon.vx = 0;
    falcon.vy = 0;
    falcon.vz = 0;
    // 120 m away, straight across the screen.
    const target = { x: falcon.x + 120, y: falcon.y, z: falcon.z };
    const dist = (): number => Math.hypot(falcon.x - target.x, falcon.y - target.y, falcon.z - target.z);
    for (let s = 0; s < 90; s++) stepFalcon(falcon, target, flock, DT);
    expect(dist()).toBeLessThan(20);
    // With the pointer still it settles close by instead of orbiting widely.
    let far = 0;
    for (let s = 0; s < 4 * 60; s++) {
      stepFalcon(falcon, target, flock, DT);
      if (s >= 60) far = Math.max(far, dist());
      expect(Number.isFinite(falcon.x + falcon.y + falcon.z + falcon.vx + falcon.vy + falcon.vz)).toBe(true);
    }
    expect(far).toBeLessThan(15);
  });

  it('a narrow box (a phone) keeps the flock finite and inside its outer box while it uses the width', () => {
    const flock = createFlock(600, 600, 3);
    const params = defaultParams();
    params.boundsX = 40;
    const falcon = createFalcon();
    falcon.x = 300;
    falcon.y = 100;
    const c = { x: 0, y: 0, z: 0 };
    let lo = Infinity;
    let hi = -Infinity;
    for (let s = 0; s < 30 * 60; s++) {
      stepFlock(flock, params, falcon, DT);
      if (s % 30 === 0) {
        centroid(flock, c);
        lo = Math.min(lo, c.x);
        hi = Math.max(hi, c.x);
      }
    }
    let wide = 0;
    for (let i = 0; i < flock.count; i++) {
      expect(Number.isFinite(flock.px[i]! + flock.py[i]! + flock.pz[i]!)).toBe(true);
      // The screen's half width is boundsX / 0.55 (the camera's rule).
      if (Math.abs(flock.px[i]!) > 40 / 0.55) wide++;
    }
    expect(wide).toBeLessThan(flock.count * 0.05);
    expect(hi - lo).toBeGreaterThan(15);
  });
});

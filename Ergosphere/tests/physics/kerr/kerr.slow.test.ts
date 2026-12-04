// Long runs of the Kerr reference: a bound orbit followed for a thousand turns, the shadow of
// the extreme hole traced edge by edge, and a larger sample of geodesics. Each prints what it
// measured; timings are printed, never asserted.
import { describe, expect, it } from 'vitest';
import { createRng, type Vec3, type Vec4 } from '../../../src/contracts/math';
import {
  circularOrbit,
  circularOrbitState,
  constantsOfMotion,
  createGeodesicStepper,
  horizonRadius,
  kerrHole,
  ksRadius,
  momentumFromVelocity,
  ownFrame,
  photonMomentum,
  photonOrbitImpact,
  sliceObserver,
  traceRay,
  type RayResult,
} from '../../../src/physics/kerr/index';
import { axesLookingAtOrigin, follow, sceneHole } from './helpers';

describe('a bound orbit', () => {
  it('keeps its constants of motion for a thousand turns of a tilted, eccentric path', () => {
    // A body started at 12 M with the circular speed there but aimed 35 degrees out of the
    // equatorial plane and 10 percent slow, round a hole of spin 0.9: an eccentric orbit whose
    // plane precesses (Lense-Thirring) and whose ellipse turns. E, L_z and Carter's Q
    // (Bardeen, Press and Teukolsky 1972, eq 2.8) must not drift.
    const hole = kerrHole(1, 0.9);
    const { pos, vel } = circularOrbitState(12, hole, 1);
    const tilt = (35 * Math.PI) / 180;
    const speed = 0.9 * Math.hypot(vel[0], vel[1]);
    const v: Vec3 = [(vel[0] / Math.hypot(vel[0], vel[1])) * speed * Math.cos(tilt), (vel[1] / Math.hypot(vel[0], vel[1])) * speed * Math.cos(tilt), speed * Math.sin(tilt)];
    const p = momentumFromVelocity(pos, v, hole);
    const c0 = constantsOfMotion(pos, p, hole);
    expect(c0.energy).toBeLessThan(1);
    const geo = createGeodesicStepper([ownFrame(hole)], pos, p, 0.01, 1, { rtol: 1e-12 });
    const started = Date.now();
    let phi = Math.atan2(pos[1], pos[0]);
    let swept = 0;
    let steps = 0;
    let rMin = Infinity;
    let rMax = 0;
    let zMax = 0;
    const drift = { hm: 0, lz: 0, carter: 0 };
    while (swept < 2 * Math.PI * 1000 && steps < 5_000_000) {
      expect(geo.ode.step()).toBe(true);
      steps++;
      const x = geo.position();
      let d = Math.atan2(x[1], x[0]) - phi;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      swept += d;
      phi = Math.atan2(x[1], x[0]);
      if (steps % 16 === 0) {
        const c = constantsOfMotion(x, geo.momentum(), hole);
        drift.hm = Math.max(drift.hm, Math.abs(c.mu2 - c0.mu2) / 2);
        drift.lz = Math.max(drift.lz, Math.abs(c.lz - c0.lz) / Math.abs(c0.lz));
        drift.carter = Math.max(drift.carter, Math.abs(c.carter - c0.carter) / Math.abs(c0.carter));
        const r = ksRadius(x, hole.a);
        rMin = Math.min(rMin, r);
        rMax = Math.max(rMax, r);
        zMax = Math.max(zMax, Math.abs(x[2]));
      }
    }
    console.log(
      `T02 slow: 1000 turns, ${steps} steps, ${Date.now() - started} ms; r from ${rMin.toFixed(3)} to ${rMax.toFixed(3)} M, |z| up to ${zMax.toFixed(3)} M; ` +
        `drift Hm ${drift.hm.toExponential(2)}, L_z ${drift.lz.toExponential(2)}, Q ${drift.carter.toExponential(2)}`,
    );
    expect(swept).toBeGreaterThanOrEqual(2 * Math.PI * 1000);
    expect(rMin).toBeGreaterThan(horizonRadius(hole) * 2);
    expect(zMax).toBeGreaterThan(3);
    expect(drift.hm).toBeLessThan(1e-9);
    expect(drift.lz).toBeLessThan(1e-9);
    expect(drift.carter).toBeLessThan(1e-9);
    // The circular orbit it was derived from, for scale.
    expect(c0.energy).toBeLessThan(circularOrbit(12, hole, 1).energy);
  });
});

describe('the shadow of the extreme hole', () => {
  it('runs from -7M to +2M seen from the equatorial plane', () => {
    // The published limits at a = M (radii.test.ts says where they are read). At a = M the
    // prograde photon orbit and the horizon share r = M, so that edge cannot be resolved by a
    // margin outside the horizon; it is approached from a = 0.9999 M, where the formula gives
    // 2.03 M. The retrograde edge is traced at a = M itself.
    const started = Date.now();
    const edge = (chi: number, towards: number, margin: number): number => {
      const holes = [sceneHole(1, chi)];
      const pos: Vec3 = [200, 0, 0];
      const frame = sliceObserver(pos, holes, axesLookingAtOrigin(pos));
      const ray = (t: number): RayResult => traceRay({ pos, tetrad: frame.tetrad }, [Math.sin(t), 0, Math.cos(t)], holes, { rtol: 1e-11, horizonMargin: margin });
      // 0.002 rad at 200 M is an impact parameter of 0.4 M: inside the shadow on either side.
      let lo = towards * 0.002;
      let hi = towards * 0.1;
      expect(ray(lo).outcome).toBe('captured');
      expect(ray(hi).outcome).toBe('escaped');
      for (let i = 0; i < 40; i++) {
        const mid = 0.5 * (lo + hi);
        if (ray(mid).outcome === 'captured') lo = mid;
        else hi = mid;
      }
      const t = 0.5 * (lo + hi);
      const c = constantsOfMotion(pos, photonMomentum(frame, [Math.sin(t), 0, Math.cos(t)]), kerrHole(1, chi));
      return c.lz / c.energy;
    };
    const retro = edge(1, 1, 1e-3);
    const pro = edge(0.9999, -1, 1e-4);
    console.log(`T02 slow: shadow edges, a = M retrograde ${retro.toFixed(8)} M (published -7); a = 0.9999 M prograde ${pro.toFixed(8)} M (formula ${photonOrbitImpact(kerrHole(1, 0.9999), 1).toFixed(8)}, limit +2); ${Date.now() - started} ms`);
    expect(retro).toBeCloseTo(-7, 6);
    expect(pro).toBeCloseTo(photonOrbitImpact(kerrHole(1, 0.9999), 1), 5);
    expect(Math.abs(pro - 2)).toBeLessThan(0.04);
  });
});

describe('many geodesics', () => {
  it('keep Hm, L_z and Q along 10,000 of them, to tighter than the plan asks', () => {
    const rng = createRng(77001);
    const worst = { hm: 0, lz: 0, carter: 0 };
    const fate = { captured: 0, escaped: 0, running: 0 };
    let steps = 0;
    const started = Date.now();
    for (let n = 0; n < 10_000; n++) {
      const chi = 0.998 * rng.next() * (rng.next() < 0.5 ? -1 : 1);
      const hole = kerrHole(1, chi);
      const r0 = 2.2 + 40 * rng.next();
      const ct = 2 * rng.next() - 1;
      const st = Math.sqrt(1 - ct * ct);
      const ph = 2 * Math.PI * rng.next();
      const x: Vec3 = [r0 * st * Math.cos(ph), r0 * st * Math.sin(ph), r0 * ct];
      const frame = sliceObserver(x, [sceneHole(1, chi)], { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, 1] });
      const dc = 2 * rng.next() - 1;
      const ds = Math.sqrt(1 - dc * dc);
      const dp = 2 * Math.PI * rng.next();
      const k = photonMomentum(frame, [ds * Math.cos(dp), ds * Math.sin(dp), dc]);
      let p: Vec4 = k;
      if (n % 2 === 1) {
        const beta = 0.9 * rng.next();
        const gamma = 1 / Math.sqrt(1 - beta * beta);
        const e0 = frame.lower[0];
        p = [gamma * (e0[0] + beta * (k[0] - e0[0])), gamma * (e0[1] + beta * (k[1] - e0[1])), gamma * (e0[2] + beta * (k[2] - e0[2])), gamma * (e0[3] + beta * (k[3] - e0[3]))];
      }
      const end = follow(hole, x, p, { rOut: 150, affineMax: 1000, maxSteps: 60_000, rtol: 1e-12 });
      fate[end.outcome]++;
      steps += end.steps;
      worst.hm = Math.max(worst.hm, end.drift.hm);
      worst.lz = Math.max(worst.lz, end.drift.lz);
      worst.carter = Math.max(worst.carter, end.drift.carter);
    }
    console.log(
      `T02 slow: 10000 geodesics, ${steps} steps, ${Date.now() - started} ms; captured ${fate.captured}, escaped ${fate.escaped}, still bound ${fate.running}; ` +
        `worst drift Hm ${worst.hm.toExponential(2)}, L_z ${worst.lz.toExponential(2)}, Q ${worst.carter.toExponential(2)}`,
    );
    expect(worst.hm).toBeLessThan(1e-9);
    expect(worst.lz).toBeLessThan(1e-9);
    expect(worst.carter).toBeLessThan(1e-9);
  });
});

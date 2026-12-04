// The disk's redshift factor and the gas's four-velocity: against the closed form for a hole
// without spin, and against plan T02's Kerr metric (the gas must be on a geodesic of it).
import { describe, expect, it } from 'vitest';
import { createRng, type Vec3, type Vec4 } from '../../../src/contracts/math';
import { type HoleParams } from '../../../src/contracts/physics';
import { circularOrbitState, constantsOfMotion, geodesicAccel, iscoRadius, kerrHole, metricAt, metricDot, photonOrbitRadius, properTimeRate } from '../../../src/physics/kerr/index';
import { DISK_REDSHIFT_MAX, diskFourVelocity, diskOmega, diskRedshift, diskUt } from '../../../src/physics/disk/redshift';

describe('diskRedshift', () => {
  it('is sqrt(1 - 3M/r) for a face-on distant viewer of a hole without spin', () => {
    // A photon leaving along the axis has L_z = 0, so g = 1 / u^t, and the clock of a circular
    // orbit in Schwarzschild runs at dtau/dt = sqrt(1 - 3M/r) (Misner, Thorne and Wheeler 1973,
    // section 25.5: E and L of circular orbits; architecture.md section 10 lists the value).
    for (const r of [6, 9.55, 20, 100, 1e4]) expect(diskRedshift(r, 0, 0)).toBeCloseTo(Math.sqrt(1 - 3 / r), 14);
    // At the inner edge that is sqrt(1/2): light from there arrives with 0.707 of its energy.
    expect(diskRedshift(6, 0, 0)).toBeCloseTo(Math.SQRT1_2, 14);
  });

  it('makes the approaching side bluer by the Doppler factor', () => {
    // Without spin, g = sqrt(1 - 3/r) / (1 - Omega b) with Omega = r^(-3/2) (Kepler's law holds
    // exactly for the coordinate angular velocity in Schwarzschild; BPT72 eq. 2.16 with a = 0).
    for (const r of [6, 10, 30]) {
      for (const b of [-5, -1, 0, 2, 5]) {
        expect(diskRedshift(r, 0, b)).toBeCloseTo(Math.sqrt(1 - 3 / r) / (1 - b / r ** 1.5), 13);
      }
      // b has the sign of the gas's rotation where the gas comes towards the viewer.
      expect(diskRedshift(r, 0, 4)).toBeGreaterThan(diskRedshift(r, 0, 0));
      expect(diskRedshift(r, 0, -4)).toBeLessThan(diskRedshift(r, 0, 0));
    }
    // Far away and slow: the first-order Doppler shift Omega b, less the (3/2) M/r by which the
    // orbiting clock runs slow (M/2r from its speed and M/r from the hole's potential).
    expect(diskRedshift(1e6, 0, 1e5) - 1).toBeCloseTo(1e5 / 1e9 - 1.5e-6, 7);
  });

  it('is the energy ratio E / (-p . u) in the Kerr metric of plan T02, for any photon', () => {
    const rng = createRng(7);
    let worst = 0;
    for (let i = 0; i < 200; i++) {
      const spin = rng.next() * 0.998;
      const hole = kerrHole(1, spin);
      const r = iscoRadius(hole, 1) * (1 + 20 * rng.next());
      const { pos } = circularOrbitState(r, hole, 1, rng.next() * 2 * Math.PI);
      const u = diskFourVelocity(pos, spin);
      // Any covector with positive energy will do: the identity is linear in p.
      const p: Vec4 = [-1, rng.next() * 0.6 - 0.3, rng.next() * 0.6 - 0.3, rng.next() * 0.6 - 0.3];
      const c = constantsOfMotion(pos, p, hole);
      const measured = -(p[0] * u[0] + p[1] * u[1] + p[2] * u[2] + p[3] * u[3]);
      if (!(measured > 1 / DISK_REDSHIFT_MAX)) continue;
      const want = c.energy / measured;
      worst = Math.max(worst, Math.abs(diskRedshift(r, spin, c.lz / c.energy) / want - 1));
    }
    console.log(`diskRedshift against E / (-p . u): worst relative difference ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-11);
  });

  it('stays finite and inside its bounds', () => {
    for (const r of [NaN, 0, -1, 0.5, 1, 3, 6, 1e300, Infinity]) {
      for (const a of [NaN, -1, 0, 0.998, 1, 5]) {
        for (const b of [NaN, -1e9, -3, 0, 3, 1e9, Infinity]) {
          const g = diskRedshift(r, a, b);
          expect(g).toBeGreaterThanOrEqual(0);
          expect(g).toBeLessThanOrEqual(DISK_REDSHIFT_MAX);
        }
        expect(Number.isFinite(diskUt(r, a))).toBe(true);
        expect(Number.isFinite(diskOmega(r, a))).toBe(true);
        for (const v of diskFourVelocity([r, 1, 0], a)) expect(Number.isNaN(v)).toBe(false);
      }
    }
    // No gas circles inside the photon orbit; whatever is asked there is dark.
    const inside = photonOrbitRadius(kerrHole(1, 0), 1) * 0.9;
    expect(diskRedshift(inside, 0, 0)).toBeLessThan(1e-9);
    // A photon whose angular momentum the gas could not have given it contributes nothing.
    expect(diskRedshift(6, 0, 6 ** 1.5 * 1.01)).toBe(0);
  });
});

describe('diskFourVelocity', () => {
  it('is a unit timelike vector moving on a circular geodesic of the Kerr metric', () => {
    // This fixes three things at once against plan T02's metric: which way positive spin
    // turns, the angular velocity of the gas, and its u^t. If the gas turned the wrong way
    // round a spinning hole, the acceleration below would not be centripetal.
    let worstNorm = 0;
    let worstAccel = 0;
    let worstRate = 0;
    for (const spin of [0, 0.3, 0.9, 0.998]) {
      const hole = kerrHole(1, spin);
      const params: HoleParams = { mass: 1, chi: [0, 0, spin], pos: [0, 0, 0], vel: [0, 0, 0] };
      for (const factor of [1, 1.5, 4, 30]) {
        const r = iscoRadius(hole, 1) * factor;
        const { pos } = circularOrbitState(r, hole, 1, 0.7);
        const u = diskFourVelocity(pos, spin);
        worstNorm = Math.max(worstNorm, Math.abs(metricDot(metricAt(pos, [params]), u, u) + 1));
        const v: Vec3 = [u[1] / u[0], u[2] / u[0], u[3] / u[0]];
        const w = diskOmega(r, spin);
        const acc = geodesicAccel(pos, v, hole);
        // A rigid turn about z at rate w has acceleration -w^2 (x, y, 0).
        worstAccel = Math.max(worstAccel, Math.hypot(acc[0] + w * w * pos[0], acc[1] + w * w * pos[1], acc[2]) / (w * w * Math.hypot(pos[0], pos[1])));
        worstRate = Math.max(worstRate, Math.abs(properTimeRate(pos, v, hole) * diskUt(r, spin) - 1));
      }
    }
    console.log(`gas four-velocity in T02's metric: |u.u + 1| ${worstNorm.toExponential(2)}, acceleration off centripetal ${worstAccel.toExponential(2)}, |u^t dtau/dt - 1| ${worstRate.toExponential(2)}`);
    expect(worstNorm).toBeLessThan(1e-10);
    expect(worstAccel).toBeLessThan(1e-9);
    expect(worstRate).toBeLessThan(1e-10);
  });

  it('turns the way the hole does', () => {
    // Anticlockwise seen from +z, the direction of the spin: at (r, 0, 0) the gas moves along +y.
    const u = diskFourVelocity([10, 0, 0], 0.5);
    expect(u[2]).toBeGreaterThan(0);
    expect(u[1]).toBeCloseTo(0, 15);
    expect(u[3]).toBe(0);
  });
});

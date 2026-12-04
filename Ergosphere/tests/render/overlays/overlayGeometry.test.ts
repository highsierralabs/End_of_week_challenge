// The overlays' shapes against their defining equations: every vertex of the horizon and the
// ergosphere, the rings at T02's radii, the tidal radius, the grid's spacing.
import { describe, expect, it } from 'vitest';
import { mat3MulVec, type Vec3 } from '../../../src/contracts/math';
import { type HoleParams } from '../../../src/contracts/physics';
import { R_SUN_M, SIM_LENGTH_M } from '../../../src/contracts/units';
import { holeFrame, kerrHole, ksRadius } from '../../../src/physics/kerr/field';
import { ergosphereRadius, horizonRadius, iscoRadius, photonOrbitRadius } from '../../../src/physics/kerr/radii';
import {
  circlePoints,
  ergosphereMesh,
  ergosphereWire,
  holeRings,
  horizonWire,
  niceStep,
  planGrid,
  ringPoints,
  spinAxis,
  tidalRing,
  type Wire,
} from '../../../src/render/overlays/overlayGeometry';

const hole = (mass: number, chi: Vec3): HoleParams => ({ mass, chi, pos: [7, -3, 11], vel: [0, 0, 0] });
/** Holes with no spin, a moderate tilted spin, and the fastest spin the editor allows, tilted another way. */
const HOLES: HoleParams[] = [hole(1, [0, 0, 0]), hole(4e6, [0.3, -0.2, 0.5]), hole(10, [0.6, 0.6, -0.52]), hole(2, [0, 0, 0.998])];

/** Each point of a wire in the hole's own frame (spin along +z), with its normal. */
function ownFrame(wire: Wire, h: HoleParams): { p: Vec3; n: Vec3 }[] {
  const rot = holeFrame(h).rot;
  const out: { p: Vec3; n: Vec3 }[] = [];
  for (let i = 0; i < wire.points.length; i += 3) {
    out.push({
      p: mat3MulVec(rot, [wire.points[i]!, wire.points[i + 1]!, wire.points[i + 2]!]),
      n: mat3MulVec(rot, [wire.normals[i]!, wire.normals[i + 1]!, wire.normals[i + 2]!]),
    });
  }
  return out;
}

describe('the horizon', () => {
  it('has every vertex on the surface r = r+ of Kerr-Schild coordinates', () => {
    for (const h of HOLES) {
      const k = holeFrame(h).hole;
      const rPlus = horizonRadius(k);
      const points = ownFrame(horizonWire(h), h);
      expect(points.length).toBeGreaterThan(500);
      for (const { p, n } of points) {
        // The Kerr-Schild radius is the root of (x^2 + y^2)/(r^2 + a^2) + z^2/r^2 = 1 (Visser 2007, eq 47).
        expect(ksRadius(p, k.a) / rPlus).toBeCloseTo(1, 11);
        expect(Math.hypot(n[0], n[1], n[2])).toBeCloseTo(1, 9);
        // Outward: a spheroid about the origin is convex, so the normal points away from the centre.
        expect(n[0] * p[0] + n[1] * p[1] + n[2] * p[2]).toBeGreaterThan(0);
      }
    }
  });

  it('is a sphere of radius 2M without spin and a flattened ball with it', () => {
    // r+ = M + sqrt(M^2 - a^2): 2M at a = 0 (Bardeen, Press and Teukolsky 1972, eq 2.6 and the
    // sentence after it). At a = 0.6 M that is 1.8 M: polar radius 1.8 M, equatorial radius
    // sqrt(1.8^2 + 0.6^2) M in Kerr-Schild coordinates.
    for (const { p } of ownFrame(horizonWire(HOLES[0]!), HOLES[0]!)) expect(Math.hypot(p[0], p[1], p[2])).toBeCloseTo(2, 12);
    const h = hole(1, [0, 0, 0.6]);
    const points = ownFrame(horizonWire(h), h);
    const tall = Math.max(...points.map(({ p }) => Math.abs(p[2])));
    const wide = Math.max(...points.map(({ p }) => Math.hypot(p[0], p[1])));
    expect(tall).toBeCloseTo(1.8, 12);
    expect(wide).toBeCloseTo(Math.hypot(1.8, 0.6), 12);
  });

  it('is cut into strips that cover every point once', () => {
    const wire = horizonWire(HOLES[1]!, 12, 5, 72);
    expect(wire.strips.length).toBe((12 + 5) * 2);
    let next = 0;
    for (let s = 0; s < wire.strips.length; s += 2) {
      expect(wire.strips[s]).toBe(next);
      next += wire.strips[s + 1]!;
    }
    expect(next * 3).toBe(wire.points.length);
  });
});

describe('the ergosphere', () => {
  it('has every vertex on the static limit r = M + sqrt(M^2 - a^2 cos^2(theta))', () => {
    for (const h of HOLES) {
      const k = holeFrame(h).hole;
      for (const { p } of ownFrame(ergosphereWire(h), h)) {
        const r = ksRadius(p, k.a);
        // cos(theta) = z / r in these coordinates; the radius is BPT 1972 eq 2.7.
        expect(r / ergosphereRadius(k, p[2] / r)).toBeCloseTo(1, 10);
      }
    }
  });

  it('touches the horizon on the axis and reaches 2M at the equator, whatever the spin', () => {
    for (const h of HOLES.slice(1)) {
      const k = holeFrame(h).hole;
      const points = ownFrame(ergosphereWire(h), h);
      // The point on the axis, above the hole. (It is not the highest point: for a fast spin the
      // surface is dimpled at its poles and rises a little away from the axis.)
      const pole = points.filter(({ p }) => p[2] > 0).reduce((a, b) => (Math.hypot(b.p[0], b.p[1]) < Math.hypot(a.p[0], a.p[1]) ? b : a));
      expect(Math.hypot(pole.p[0], pole.p[1])).toBeLessThan(1e-9 * k.mass);
      expect(pole.p[2] / horizonRadius(k)).toBeCloseTo(1, 12);
      const widest = Math.max(...points.map(({ p }) => Math.hypot(p[0], p[1])));
      // On the equator r = 2M, which is cylindrical radius sqrt(4 M^2 + a^2).
      expect(widest / Math.hypot(2 * k.mass, k.a)).toBeCloseTo(1, 12);
      // Everywhere on or outside the horizon.
      for (const { p } of points) expect(ksRadius(p, k.a)).toBeGreaterThanOrEqual(horizonRadius(k) * (1 - 1e-12));
    }
  });

  it('has a mesh on the same surface, in units of the mass and in the hole\'s own frame', () => {
    const k = kerrHole(5, 0.9);
    const mesh = ergosphereMesh(k, 12, 24);
    expect(mesh.positions.length).toBe(12 * 24 * 18);
    const unit = kerrHole(1, 0.9);
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const p: Vec3 = [mesh.positions[i]!, mesh.positions[i + 1]!, mesh.positions[i + 2]!];
      const r = ksRadius(p, unit.a);
      // Float32 storage: good to a few parts in ten million.
      expect(r / ergosphereRadius(unit, p[2] / r)).toBeCloseTo(1, 5);
      expect(Math.hypot(mesh.normals[i]!, mesh.normals[i + 1]!, mesh.normals[i + 2]!)).toBeCloseTo(1, 5);
    }
  });
});

describe('the rings', () => {
  it('sit at the photon orbit and the innermost stable orbit of Bardeen, Press and Teukolsky', () => {
    // Without spin: photon orbit 3M (after eq 2.18), innermost stable orbit 6M (after eq 2.21).
    const still = holeRings(kerrHole(1, 0));
    expect(still.photonPrograde).toBeCloseTo(3, 12);
    expect(still.photonRetrograde).toBeCloseTo(3, 12);
    expect(still.iscoPrograde).toBeCloseTo(6, 12);
    expect(still.iscoRetrograde).toBeCloseTo(6, 12);
    // At a = M: photon orbits at M and 4M, innermost stable orbits at M and 9M (the same passages).
    const fast = holeRings(kerrHole(1, 1));
    expect(fast.photonPrograde).toBeCloseTo(1, 6);
    expect(fast.photonRetrograde).toBeCloseTo(4, 12);
    expect(fast.iscoPrograde).toBeCloseTo(1, 6);
    expect(fast.iscoRetrograde).toBeCloseTo(9, 12);
    // And they are T02's functions, not a copy.
    const k = kerrHole(3, 0.7);
    expect(holeRings(k)).toEqual({ photonPrograde: photonOrbitRadius(k, 1), photonRetrograde: photonOrbitRadius(k, -1), iscoPrograde: iscoRadius(k, 1), iscoRetrograde: iscoRadius(k, -1) });
  });

  it('are drawn in the equatorial plane at the Kerr-Schild radius of each orbit', () => {
    for (const h of HOLES) {
      const frame = holeFrame(h);
      const r = iscoRadius(frame.hole, -1);
      const ring = ringPoints(h, r, 64);
      expect(ring.length).toBe(65 * 3);
      for (let i = 0; i < ring.length; i += 3) {
        const p = mat3MulVec(frame.rot, [ring[i]!, ring[i + 1]!, ring[i + 2]!]);
        expect(Math.abs(p[2])).toBeLessThan(1e-9 * r);
        expect(ksRadius(p, frame.hole.a) / r).toBeCloseTo(1, 11);
        // Which is the cylindrical radius sqrt(r^2 + a^2), not r.
        expect(Math.hypot(p[0], p[1])).toBeCloseTo(Math.hypot(r, frame.hole.a), 9 - Math.ceil(Math.log10(r)));
      }
      // Closed: the last point is the first.
      expect([ring[192], ring[193], ring[194]]).toEqual([ring[0], ring[1], ring[2]]);
    }
  });

  it('draw any circle in the plane it is asked for', () => {
    for (const normal of [[0, 0, 1], [1, 0, 0], [0.6, 0, 0.8], [-0.36, 0.48, 0.8]] as Vec3[]) {
      const c = circlePoints(normal, 5, 12);
      for (let i = 0; i < c.length; i += 3) {
        expect(Math.hypot(c[i]!, c[i + 1]!, c[i + 2]!)).toBeCloseTo(5, 12);
        expect(Math.abs(c[i]! * normal[0] + c[i + 1]! * normal[1] + c[i + 2]! * normal[2])).toBeLessThan(1e-12);
      }
    }
    // A buffer that is big enough is reused.
    const buffer = new Float64Array(13 * 3);
    expect(circlePoints([0, 0, 1], 1, 12, buffer)).toBe(buffer);
    expect(spinAxis(hole(1, [0, 0, 0]))).toEqual([0, 0, 1]);
    const axis = spinAxis(hole(1, [0.3, 0, 0.4]));
    expect(axis[0]).toBeCloseTo(0.6, 12);
    expect(axis[2]).toBeCloseTo(0.8, 12);
  });
});

describe('the tidal radius', () => {
  const rSun = R_SUN_M / SIM_LENGTH_M;

  it('is R (M / m)^(1/3), and for the Sun at Sagittarius A* about three quarters of an astronomical unit', () => {
    // r_t = R* (M / m*)^(1/3) (Hills 1975; the expression as T21's `tidalRadius` documents it).
    // With R = 6.957e8 m and M / m = 4.3e6: 6.957e8 * 162.6 = 1.131e11 m, 0.756 au.
    const ring = tidalRing(hole(4.3e6, [0, 0, 0]), 1, rSun);
    expect((ring.radius * SIM_LENGTH_M) / 1.495978707e11).toBeCloseTo(0.756, 3);
    expect(ring.insideHorizon).toBe(false);
  });

  it('falls inside the horizon above about a hundred million solar masses for a star like the Sun', () => {
    // The Hills mass, where r_t = 2M without spin: (R c^2 / 2 G m^(1/3))^(3/2), 1.1e8 solar
    // masses for the Sun (Hills 1975, Nature 254, 295; the number as T21's tidal.ts states it).
    expect(tidalRing(hole(1.0e8, [0, 0, 0]), 1, rSun).insideHorizon).toBe(false);
    expect(tidalRing(hole(1.2e8, [0, 0, 0]), 1, rSun).insideHorizon).toBe(true);
    // Spin shrinks the horizon, so a hole a little above the limit can still pull the star apart outside it.
    expect(tidalRing(hole(1.2e8, [0, 0, 0.998]), 1, rSun).insideHorizon).toBe(false);
    expect(tidalRing(hole(1, [0, 0, 0]), 0, rSun)).toEqual({ radius: 0, insideHorizon: false });
  });
});

describe('the grid', () => {
  it('steps by 1, 2 or 5 times a power of ten', () => {
    expect(niceStep(1)).toBe(1);
    expect(niceStep(1.99)).toBe(1);
    expect(niceStep(2)).toBe(2);
    expect(niceStep(4.9)).toBe(2);
    expect(niceStep(7)).toBe(5);
    expect(niceStep(34000)).toBeCloseTo(20000, 6);
    expect(niceStep(0.03)).toBeCloseTo(0.02, 12);
    for (const bad of [0, -1, NaN, Infinity]) expect(niceStep(bad)).toBe(1);
  });

  it('puts about three rings between the centre and the camera, on round numbers of the unit', () => {
    // 170 units away: rings every 50, so the camera is over the fourth.
    const plan = planGrid(170 * 4e6, 4e6);
    expect(plan.stepInUnit).toBe(50);
    expect(plan.step).toBe(50 * 4e6);
    expect(plan.rings * plan.step).toBeGreaterThan(170 * 4e6);
    // Any distance, any unit: between 1.5 and 7.5 rings fit between the centre and the camera.
    for (const d of [3, 47, 1e4, 6.3e11]) {
      for (const u of [1, 677.2, 1.013e8]) {
        const p = planGrid(d, u);
        expect(d / p.step).toBeGreaterThanOrEqual(3 * (1 - 1e-12));
        expect(d / p.step).toBeLessThan(7.5);
        expect(p.step / u).toBeCloseTo(p.stepInUnit, 9);
      }
    }
    // Nonsense in: a finite, positive spacing out.
    const fallback = planGrid(NaN, 0);
    expect(fallback.step > 0 && Number.isFinite(fallback.step)).toBe(true);
  });
});

// The light-bending map of Beloborodov (2002) against rays integrated through the metric: the
// paper's own accuracy claims, and the two-ended use this build makes of it.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import {
  LENSMAP_MIN_RADIUS_M,
  geodesicRhs,
  kerrHole,
  lensmapApparent,
  lensmapEmissionAngle,
  lensmapImpact,
  lensmapValid,
  photonMomentum,
  sliceObserver,
  tetradFor,
  traceRay,
} from '../../../src/physics/kerr/index';
import { follow, sceneHole } from './helpers';

const hole = kerrHole(1, 0);
const holes = [sceneHole(1, 0)];

/** The true angle psi between the radial direction at radius R and the direction in which a photon emitted at angle alpha to it (as a static observer measures) finally travels. */
function truePsi(R: number, alpha: number): number {
  const x: Vec3 = [R, 0, 0];
  const frame = tetradFor(x, [1, 0, 0, 0], { right: [0, 1, 0], up: [0, 0, 1], forward: [1, 0, 0] }, holes);
  // Emitted along n = arriving from -n.
  const p = photonMomentum(frame, [-Math.sin(alpha), 0, -Math.cos(alpha)]);
  const end = follow(hole, x, p, { rOut: 1e6, affineMax: 1e8, rtol: 1e-12 });
  expect(end.outcome).toBe('escaped');
  const d = geodesicRhs(end.x, end.p, hole).dx;
  let psi = Math.atan2(d[2], d[1]);
  if (psi < 0) psi += 2 * Math.PI;
  return psi;
}

describe('the cosine relation', () => {
  it('has the accuracy the paper states at three Schwarzschild radii', () => {
    // Beloborodov 2002 (arXiv:astro-ph/0201117), section 2: the relation gives the bending
    // angle beta = psi - alpha with a fractional error e; "for R = 3 r_g the maximum error is
    // e_max = 3% (at alpha = 90 deg) and e < 1% for alpha < 75 deg". r_g = 2M, so R = 6M.
    const e = (deg: number): number => {
      const alpha = (deg * Math.PI) / 180;
      const beta = truePsi(6, alpha) - alpha;
      const approx = Math.acos(1 - (1 - Math.cos(alpha)) / (1 - 2 / 6)) - alpha;
      return Math.abs(approx - beta) / beta;
    };
    expect(e(90)).toBeGreaterThan(0.02);
    expect(e(90)).toBeLessThan(0.035);
    for (const deg of [10, 30, 50, 70, 74]) expect(e(deg)).toBeLessThan(0.01);
  });

  it('stays within that bound from 6 M to 100 M, and degrades towards 4 M for grazing rays only', () => {
    // "High accuracy is maintained for R > 2 r_g" (the same section): the error falls with
    // radius. Below R = 3 r_g the paper gives only a contour plot (its figure 2) and says the
    // error "peaks sharply" where alpha nears 90 degrees and R nears 2 r_g. Measured here: at
    // 4 M the bending angle is off by 3.6 percent at 75 degrees and by 44 percent at 90.
    let worstFar = 0;
    for (const R of [6, 8, 10, 20, 50, 100]) {
      for (const deg of [15, 45, 75, 90]) {
        const alpha = (deg * Math.PI) / 180;
        const beta = truePsi(R, alpha) - alpha;
        const approx = Math.acos(1 - (1 - Math.cos(alpha)) / (1 - 2 / R)) - alpha;
        worstFar = Math.max(worstFar, Math.abs(approx - beta) / beta);
      }
    }
    expect(worstFar).toBeLessThan(0.032);
    let worstNear = 0;
    let worstGrazing = 0;
    for (const R of [4, 5]) {
      for (const deg of [15, 45, 75, 90]) {
        const alpha = (deg * Math.PI) / 180;
        const beta = truePsi(R, alpha) - alpha;
        const approx = Math.acos(Math.max(-1, 1 - (1 - Math.cos(alpha)) / (1 - 2 / R))) - alpha;
        const e = Math.abs(approx - beta) / beta;
        if (deg === 90) worstGrazing = Math.max(worstGrazing, e);
        else worstNear = Math.max(worstNear, e);
      }
    }
    expect(worstNear).toBeLessThan(0.04);
    expect(worstGrazing).toBeGreaterThan(0.3);
    expect(worstGrazing).toBeLessThan(0.5);
  });
});

describe('lensmapImpact', () => {
  it('gives the impact parameter of the first image to half a percent', () => {
    // b = R sin(alpha)/sqrt(1 - r_g/R) is exact (the paper's eq 10); the approximation is only
    // in getting alpha from psi (eq 1). Compare b from the true psi with the exact b. Where
    // the angle is worst (grazing rays) sin(alpha) is flat, so b suffers least: measured
    // 0.35 percent at most, at 4 M.
    let worst = 0;
    for (const R of [4, 6, 10, 30, 100]) {
      for (const deg of [20, 50, 80, 90]) {
        const alpha = (deg * Math.PI) / 180;
        const exact = (R * Math.sin(alpha)) / Math.sqrt(1 - 2 / R);
        const psi = truePsi(R, alpha);
        expect(lensmapValid(R, 1)).toBe(true);
        worst = Math.max(worst, Math.abs(lensmapImpact(R, psi, 1) - exact) / exact);
        expect(Math.abs(lensmapEmissionAngle(R, psi, 1) - alpha)).toBeLessThan(0.06);
      }
    }
    expect(worst).toBeLessThan(0.005);
  });

  it('is R sin(psi) in flat space and for a point far from the hole', () => {
    expect(lensmapImpact(10, 1.1, 0)).toBeCloseTo(10 * Math.sin(1.1), 13);
    expect(lensmapImpact(1e6, 0.7, 1) / (1e6 * Math.sin(0.7))).toBeCloseTo(1, 5);
  });

  it('declares itself out of range below 4 M, and never returns NaN', () => {
    // The paper: "it applies at R >= 2 r_g only".
    expect(LENSMAP_MIN_RADIUS_M).toBe(4);
    expect(lensmapValid(3, 1)).toBe(false);
    expect(lensmapValid(4, 1)).toBe(true);
    expect(lensmapValid(30, 10)).toBe(false);
    // The map never returns an impact parameter below sqrt(8 M R) (see lensmapValid).
    for (const R of [4, 7, 20]) expect(lensmapImpact(R, Math.PI, 1)).toBeCloseTo(Math.sqrt(8 * R), 12);
    for (const R of [0, 1, 2, 3, 4, 1e9]) {
      for (const psi of [0, 1, Math.PI, 4]) {
        expect(Number.isFinite(lensmapImpact(R, psi, 1))).toBe(true);
        expect(Number.isFinite(lensmapEmissionAngle(R, psi, 1))).toBe(true);
      }
    }
  });
});

describe('lensmapApparent', () => {
  it('puts a point where a traced ray from the camera finds it', () => {
    // A camera 1,000 M away, raised 30 degrees above the plane z = 0, and points in that plane
    // at 10 M and 20 M, in front of, beside and behind the hole. The ray sent towards the
    // apparent position must cross the plane at the point's radius. This is the paper's
    // relation used at both ends of the ray (see lensmap.ts): accuracy measured here, a few
    // percent of the radius at worst for a point behind the hole.
    const cam: Vec3 = [1000 * Math.cos(Math.PI / 6), 0, 1000 * Math.sin(Math.PI / 6)];
    const axes = { right: [0, 1, 0] as Vec3, up: [-0.5, 0, Math.cos(Math.PI / 6)] as Vec3, forward: [-Math.cos(Math.PI / 6), 0, -0.5] as Vec3 };
    const frame = sliceObserver(cam, holes, axes);
    let worst = 0;
    for (const R of [10, 20]) {
      for (const deg of [0, 60, 120, 170]) {
        const phi = (deg * Math.PI) / 180;
        const point: Vec3 = [R * Math.cos(phi), R * Math.sin(phi), 0];
        const seen = lensmapApparent(point, cam, 1);
        const d: Vec3 = [seen[0] - cam[0], seen[1] - cam[1], seen[2] - cam[2]];
        const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const ray = traceRay({ pos: cam, tetrad: frame.tetrad }, [dot(d, axes.right), dot(d, axes.up), dot(d, axes.forward)], holes);
        expect(ray.crossings.length).toBeGreaterThanOrEqual(1);
        const hit = ray.crossings[0]!;
        worst = Math.max(worst, Math.hypot(hit.pos[0] - point[0], hit.pos[1] - point[1]) / R);
        // Without the map the same point would be missed by much more when it is behind the hole.
        if (deg === 170) {
          const flat: Vec3 = [point[0] - cam[0], point[1] - cam[1], point[2] - cam[2]];
          const straight = traceRay({ pos: cam, tetrad: frame.tetrad }, [dot(flat, axes.right), dot(flat, axes.up), dot(flat, axes.forward)], holes);
          const miss = straight.crossings.length > 0 ? Math.hypot(straight.crossings[0]!.pos[0] - point[0], straight.crossings[0]!.pos[1] - point[1]) / R : Infinity;
          expect(miss).toBeGreaterThan(0.1);
        }
      }
    }
    expect(worst).toBeLessThan(0.05);
  });

  it('leaves a point alone in flat space and returns finite positions at the edges', () => {
    expect(lensmapApparent([3, 4, 5], [100, 0, 0], 0)).toEqual([3, 4, 5]);
    for (const p of [[0, 0, 0], [50, 0, 0], [-50, 0, 0], [1, 0, 0]] as Vec3[]) {
      for (const c of lensmapApparent(p, [100, 0, 0], 1)) expect(Number.isFinite(c)).toBe(true);
    }
  });
});

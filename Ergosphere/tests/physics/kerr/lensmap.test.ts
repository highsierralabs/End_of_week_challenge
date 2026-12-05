// The light-bending map of Beloborodov (2002) against rays integrated through the metric: the
// paper's own accuracy claims, and the two-ended use this build makes of it.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import {
  LENSMAP_MIN_RADIUS_M,
  geodesicRhs,
  kerrHole,
  LENSMAP_SIGMA_MAX,
  lensmapApparent,
  lensmapApparentInto,
  lensmapEmissionAngle,
  lensmapImpact,
  lensmapSweep,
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

describe('lensmapApparent, Rev 2: the exact sweep', () => {
  /** The angle from the hole's direction at which the camera at (D, 0, 0) sees the image of `p` (radians). */
  const imageAngle = (p: Vec3, D: number): number => {
    const img = lensmapApparent(p, [D, 0, 0], 1);
    return Math.atan2(Math.hypot(img[1], img[2]), D - img[0]);
  };

  it('is the point-lens equation for a source far behind the hole', () => {
    // A lens of mass M at distance D, a source R behind it at angle beta from the lens:
    // theta^2 - beta theta - theta_E^2 = 0, theta_E^2 = 4 M R / (D (D + R)) (Schneider, Ehlers and
    // Falco 1992, Gravitational Lenses, eqs 2.6a and 2.24; Einstein 1936). The map is exact, so it
    // differs from this first-order equation by the second-order term, which shifts the ring by
    // about (15 pi / 32)(M / b_E) (Keeton and Petters 2005, arXiv:gr-qc/0511019): 0.1 percent
    // at D = R = 10^6 M, 1 percent at 10^4 M.
    const rows: string[] = [];
    for (const [D, R, tol] of [[1e6, 1e6, 1.2e-3], [1e6, 3e5, 1.8e-3], [1e4, 1e4, 1.2e-2]] as const) {
      const thetaE = Math.sqrt((4 * R) / (D * (D + R)));
      for (const k of [0, 1e-6, 0.3, 1, 8]) {
        const beta = k * thetaE;
        const p: Vec3 = [-R, (D + R) * Math.tan(beta), 0];
        const want = 0.5 * (beta + Math.sqrt(beta * beta + 4 * thetaE * thetaE));
        const got = imageAngle(p, D);
        rows.push(`D=${D} R=${R} beta=${k} thetaE: ${(got / thetaE).toFixed(6)} against ${(want / thetaE).toFixed(6)}`);
        expect(Math.abs(got / want - 1)).toBeLessThan(tol);
      }
    }
    console.log(rows.join('\n'));
    // The two cases of the report (plan T16): a source behind at the camera's distance, on its
    // Einstein ring (it was 2.00 times the ring before Rev 2), and one 8 ring radii off the axis,
    // whose image the equation puts at 8.1231 ring radii.
    const thetaE = Math.sqrt(2 / 1e4);
    expect(imageAngle([-1e4, 0, 0], 1e4) / thetaE).toBeCloseTo(1.0104, 3);
    expect(imageAngle([-1e4, 2e4 * Math.tan(8 * thetaE), 0], 1e4) / thetaE).toBeCloseTo(8.1244, 3);
  });

  it('agrees with traced rays for sources far behind the hole and for points near it', () => {
    // A camera 1,000 M away raised 30 degrees above the plane z = 0; points in that plane from
    // 10 M to 3,000 M, nearly straight behind the hole too. The ray sent towards the image must
    // cross the plane at the point: measured within 5e-12 of the distance (2026-12-04). The map
    // gives the angle a static observer sees, so the camera here is static (the slice observer
    // falls inwards at about 0.045 c at 1,000 M, and its aberration alone moves images by up to
    // 6e-3 of the distance).
    const cam: Vec3 = [1000 * Math.cos(Math.PI / 6), 0, 1000 * Math.sin(Math.PI / 6)];
    const axes = { right: [0, 1, 0] as Vec3, up: [-0.5, 0, Math.cos(Math.PI / 6)] as Vec3, forward: [-Math.cos(Math.PI / 6), 0, -0.5] as Vec3 };
    const frame = tetradFor(cam, [1, 0, 0, 0], axes, holes);
    const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    let worst = 0;
    for (const R of [10, 40, 300, 3000]) {
      for (const deg of [30, 150, 175, 179.5]) {
        const phi = (deg * Math.PI) / 180;
        const point: Vec3 = [R * Math.cos(phi), R * Math.sin(phi), 0];
        const seen = lensmapApparent(point, cam, 1);
        const d: Vec3 = [seen[0] - cam[0], seen[1] - cam[1], seen[2] - cam[2]];
        const ray = traceRay({ pos: cam, tetrad: frame.tetrad }, [dot(d, axes.right), dot(d, axes.up), dot(d, axes.forward)], holes, { rtol: 1e-12, farRadius: 1e5 });
        expect(ray.crossings.length).toBeGreaterThanOrEqual(1);
        const hit = ray.crossings[0]!;
        worst = Math.max(worst, Math.hypot(hit.pos[0] - point[0], hit.pos[1] - point[1]) / Math.hypot(d[0], d[1], d[2]));
      }
    }
    console.log(`lensmapApparent against traceRay: worst miss ${worst.toExponential(2)} of the distance`);
    expect(worst).toBeLessThan(1e-9);
  });

  it('orders its rays so that the sweep only grows, and writes into a given vector', () => {
    for (const [rFar, rNear] of [[1e6, 4], [10, 4], [4, 4], [1000, 20], [1e9, 1e9]] as Array<[number, number]>) {
      const uLo = 1 / rFar;
      const uHi = 1 / rNear;
      let prev = -1;
      for (let i = 0; i <= 3000; i++) {
        const f = lensmapSweep((i / 3000) * LENSMAP_SIGMA_MAX, uLo, uHi);
        expect(f).toBeGreaterThanOrEqual(prev - 1e-12);
        prev = f;
      }
      // Every angle up to pi is reached.
      expect(prev).toBeGreaterThan(Math.PI);
    }
    const out = new Float64Array(3);
    const p: Vec3 = [-30, 7, 2];
    const c: Vec3 = [200, -10, 40];
    expect(lensmapApparentInto(out, p, c, 1)).toBe(out);
    expect(Array.from(out)).toEqual([...lensmapApparent(p, c, 1)]);
    // Straight behind: on the Einstein ring, at the point's distance from the camera.
    const ring = lensmapApparent([-500, 0, 0], [500, 0, 0], 1);
    expect(Math.hypot(ring[0] - 500, ring[1], ring[2])).toBeCloseTo(1000, 9);
    expect(Math.hypot(ring[1], ring[2])).toBeGreaterThan(20);
  });
});

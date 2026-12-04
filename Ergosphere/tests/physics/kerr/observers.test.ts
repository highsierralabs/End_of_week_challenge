// Observers and their frames: orthonormal in the metric everywhere, the slice observer's
// closed form, and the photon momentum that belongs to a direction on the sky.
import { describe, expect, it } from 'vitest';
import { createRng, type Vec3, type Vec4 } from '../../../src/contracts/math';
import { type HoleParams } from '../../../src/contracts/physics';
import {
  createKerrField,
  hamiltonianHoles,
  horizonRadius,
  inverseMetricAt,
  kerrField,
  kerrHole,
  ksRadius,
  lowerTetrad,
  metricAt,
  metricDot,
  metricIsLorentzian,
  photonMomentum,
  sliceObserver,
  tetradFor,
  type CameraAxes,
  type ObserverFrame,
} from '../../../src/physics/kerr/index';
import { axesLookingAtOrigin, sceneHole } from './helpers';

const ETA = [-1, 1, 1, 1];

/** Largest departure of g(e_a, e_b) from the Minkowski metric, and of e_a contracted with the covector legs. */
function orthonormalityError(x: Vec3, holes: readonly HoleParams[], f: ObserverFrame): number {
  const g = metricAt(x, holes);
  let worst = 0;
  for (let a = 0; a < 4; a++) {
    for (let b = 0; b < 4; b++) {
      const want = a === b ? ETA[a]! : 0;
      worst = Math.max(worst, Math.abs(metricDot(g, f.tetrad[a]!, f.tetrad[b]!) - want));
      let c = 0;
      for (let i = 0; i < 4; i++) c += f.lower[a]![i]! * f.tetrad[b]![i]!;
      worst = Math.max(worst, Math.abs(c - want));
    }
  }
  return worst;
}

describe('the metric', () => {
  it('and its inverse multiply to the identity, for one hole and for several', () => {
    const sets: HoleParams[][] = [
      [sceneHole(1, 0.9)],
      [sceneHole(1, 0.5, [-5, 0, 0]), { mass: 2, chi: [0.3, -0.4, 0.2], pos: [6, 1, 0], vel: [0, 0, 0] }],
    ];
    for (const holes of sets) {
      const x: Vec3 = [1.2, -0.7, 0.9];
      const g = metricAt(x, holes);
      const gi = inverseMetricAt(x, holes);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          let s = 0;
          for (let k = 0; k < 4; k++) s += g[4 * i + k]! * gi[4 * k + j]!;
          expect(s).toBeCloseTo(i === j ? 1 : 0, 12);
        }
      }
    }
  });

  it('is Minkowski with no holes and Schwarzschild\'s g_tt without spin', () => {
    expect(Array.from(metricAt([1, 2, 3], []))).toEqual([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    expect(Array.from(inverseMetricAt([1, 2, 3], []))).toEqual([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    // g_tt = -(1 - 2M/r) (Visser 2007, arXiv:0706.0622, eq 40).
    expect(metricAt([0, 8, 0], [sceneHole(2, 0)])[0]).toBeCloseTo(-(1 - 4 / 8), 14);
  });
});

describe('frames', () => {
  it('are orthonormal in the metric to 1e-12, outside and inside the horizon', () => {
    const rng = createRng(31);
    let worst = 0;
    let insideCount = 0;
    for (let n = 0; n < 400; n++) {
      const chi = 0.998 * rng.next();
      const hole = kerrHole(1, chi);
      // Radii from a quarter of the horizon radius outwards.
      const r0 = horizonRadius(hole) * (0.25 + (n % 2 === 0 ? 0.7 * rng.next() : 20 * rng.next()));
      const ct = 2 * rng.next() - 1;
      const st = Math.sqrt(1 - ct * ct);
      const ph = 2 * Math.PI * rng.next();
      const x: Vec3 = [r0 * st * Math.cos(ph), r0 * st * Math.sin(ph), r0 * ct];
      if (ksRadius(x, hole.a) < horizonRadius(hole)) insideCount++;
      const holes = [sceneHole(1, chi)];
      const axes: CameraAxes = { right: [rng.next(), rng.next() - 0.5, 0.1], up: [0.1, rng.next(), rng.next() + 0.5], forward: [rng.next() - 0.5, 0.2, -1] };
      const slice = sliceObserver(x, holes, axes);
      worst = Math.max(worst, orthonormalityError(x, holes, slice));
      // A second observer moving at up to 0.9 c through the first one's frame.
      const beta = 0.9 * rng.next();
      const gamma = 1 / Math.sqrt(1 - beta * beta);
      const leg = slice.tetrad[1 + (n % 3)]!;
      const u: Vec4 = [gamma * (slice.u[0] + beta * leg[0]), gamma * (slice.u[1] + beta * leg[1]), gamma * (slice.u[2] + beta * leg[2]), gamma * (slice.u[3] + beta * leg[3])];
      worst = Math.max(worst, orthonormalityError(x, holes, tetradFor(x, u, axes, holes)));
    }
    expect(insideCount).toBeGreaterThan(100);
    expect(worst).toBeLessThan(1e-12);
  });

  it('are orthonormal in the superposed metric of several holes', () => {
    const holes: HoleParams[] = [
      { mass: 1, chi: [0, 0, 0.9], pos: [-14, 0, 0], vel: [0, 0, 0] },
      { mass: 1.5, chi: [0.5, 0.5, 0], pos: [15, 0.5, 0], vel: [0, 0, 0] },
      { mass: 0.2, chi: [0, 0, 0], pos: [0, 18, 1], vel: [0, 0, 0] },
    ];
    // Between the holes, just outside one of them, on its far side inside the horizon, far away.
    for (const x of [[0, 0, 0], [-11.5, 0.1, 0.2], [-15.2, 0.3, 0], [40, -30, 10]] as Vec3[]) {
      expect(metricIsLorentzian(x, holes)).toBe(true);
      expect(orthonormalityError(x, holes, sliceObserver(x, holes, axesLookingAtOrigin([1, 2, 3])))).toBeLessThan(1e-12);
    }
  });

  it('know where the summed metric of two close holes stops being a spacetime, and stay finite there', () => {
    // For two equal holes with no spin, at the midpoint H1 = H2 = M/d and l1.l2 = -2, so
    // det(g^{-1}) = -(1 - 16 M^2/d^2): the sum is a metric only for d > 4M, a separation of 8M
    // (this build's own algebra, from the matrix determinant lemma; see metricIsLorentzian).
    const pair = (d: number): HoleParams[] => [sceneHole(1, 0, [-d, 0, 0]), sceneHole(1, 0, [d, 0, 0])];
    expect(metricIsLorentzian([0, 0, 0], pair(4.01))).toBe(true);
    expect(metricIsLorentzian([0, 0, 0], pair(3.99))).toBe(false);
    expect(metricIsLorentzian([0, 0, 0], [sceneHole(1, 0.9, [0.5, 0, 0])])).toBe(true);
    // There the frame is built from the nearer hole alone: orthonormal in that hole's metric.
    const holes = pair(3);
    const x: Vec3 = [-0.5, 0.2, 0.1];
    const f = sliceObserver(x, holes, axesLookingAtOrigin([1, 2, 3]));
    for (const leg of [...f.tetrad, ...f.lower]) for (const c of leg) expect(Number.isFinite(c)).toBe(true);
    expect(orthonormalityError(x, [holes[0]!], f)).toBeLessThan(1e-12);
  });

  it('keep the look direction and replace a lost axis instead of returning NaN', () => {
    const holes = [sceneHole(1, 0.5)];
    const x: Vec3 = [30, 0, 0];
    // Far from the hole the frame is nearly the camera's own axes.
    const f = sliceObserver(x, holes, { right: [0, 1, 0], up: [0, 0, 1], forward: [-1, 0, 0] });
    expect(f.tetrad[3][1]).toBeLessThan(-0.9);
    expect(f.tetrad[1][2]).toBeGreaterThan(0.99);
    expect(f.tetrad[2][3]).toBeGreaterThan(0.99);
    // Degenerate axes: all three the same.
    const bad = sliceObserver(x, holes, { right: [1, 0, 0], up: [1, 0, 0], forward: [1, 0, 0] });
    for (const leg of bad.tetrad) for (const c of leg) expect(Number.isFinite(c)).toBe(true);
    expect(orthonormalityError(x, holes, bad)).toBeLessThan(1e-12);
  });
});

describe('sliceObserver', () => {
  it('has the four-velocity (1 + 2H, -2H l)/sqrt(1 + 2H) for one hole', () => {
    // The unit normal of the surfaces of constant Kerr-Schild time: n^mu = -alpha g^{mu t},
    // with g^{tt} = -(1 + 2H) (Visser 2007, arXiv:0706.0622, eq 51).
    const x: Vec3 = [2.5, -1, 0.7];
    const f = kerrField(createKerrField(), x[0], x[1], x[2], 1, 0.8);
    const u = sliceObserver(x, [sceneHole(1, 0.8)], axesLookingAtOrigin(x)).u;
    const n = Math.sqrt(1 + 2 * f.H);
    expect(u[0]).toBeCloseTo((1 + 2 * f.H) / n, 13);
    for (let i = 0; i < 3; i++) expect(u[i + 1]).toBeCloseTo((-2 * f.H * f.l[i]!) / n, 13);
  });

  it('is at rest far from the hole', () => {
    const x: Vec3 = [3e7, 4e7, 0];
    const u = sliceObserver(x, [sceneHole(1, 0.9)], axesLookingAtOrigin(x)).u;
    expect(u[0]).toBeCloseTo(1, 7);
    expect(Math.hypot(u[1], u[2], u[3])).toBeLessThan(1e-7);
  });
});

describe('tetradFor', () => {
  it('normalises the four-velocity it is given and falls back to the slice observer when it is not timelike', () => {
    const holes = [sceneHole(1, 0.3)];
    const x: Vec3 = [0, 12, 0];
    const axes = axesLookingAtOrigin(x);
    const f = tetradFor(x, [5, 0, 1, 0], axes, holes);
    expect(metricDot(metricAt(x, holes), f.u, f.u)).toBeCloseTo(-1, 13);
    expect(f.u[2] / f.u[0]).toBeCloseTo(0.2, 13);
    const spacelike = tetradFor(x, [1, 3, 0, 0], axes, holes);
    expect(spacelike.u).toEqual(sliceObserver(x, holes, axes).u);
  });
});

describe('photonMomentum', () => {
  it('is null, has unit energy for the observer, and arrives from the direction asked for', () => {
    const rng = createRng(8);
    for (let n = 0; n < 100; n++) {
      const chi = 0.998 * rng.next();
      const holes = [sceneHole(1, chi)];
      const x: Vec3 = [20 * rng.next() - 10, 20 * rng.next() - 10, 20 * rng.next() - 10];
      if (ksRadius(x, chi) < 0.3) continue;
      const frame = sliceObserver(x, holes, axesLookingAtOrigin(x));
      const dir: Vec3 = [rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5];
      const p = photonMomentum(frame, dir);
      const pScale = p[0] * p[0] + p[1] * p[1] + p[2] * p[2] + p[3] * p[3];
      expect(Math.abs(hamiltonianHoles(x, p, holes)) / pScale).toBeLessThan(1e-13);
      // -p.u = 1: contract the covector with the observer's four-velocity.
      expect(-(p[0] * frame.u[0] + p[1] * frame.u[1] + p[2] * frame.u[2] + p[3] * frame.u[3])).toBeCloseTo(1, 12);
      // Its components along the legs are minus the direction: it travels the other way.
      const d = Math.hypot(dir[0], dir[1], dir[2]);
      for (let a = 0; a < 3; a++) {
        const leg = frame.tetrad[a + 1]!;
        expect(p[0] * leg[0] + p[1] * leg[1] + p[2] * leg[2] + p[3] * leg[3]).toBeCloseTo(-dir[a]! / d, 12);
      }
    }
  });

  it('looks straight ahead when given no direction, and works from a CameraState\'s vectors alone', () => {
    const holes = [sceneHole(1, 0.6)];
    const x: Vec3 = [9, 2, -3];
    const frame = sliceObserver(x, holes, axesLookingAtOrigin(x));
    expect(photonMomentum(frame, [0, 0, 0])).toEqual(photonMomentum(frame, [0, 0, 1]));
    const lower = lowerTetrad(x, frame.tetrad, holes);
    for (let a = 0; a < 4; a++) for (let i = 0; i < 4; i++) expect(lower[a]![i]).toBeCloseTo(frame.lower[a]![i]!, 14);
  });
});

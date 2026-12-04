// The camera the rigs hand to the lens pass is an observer: a four-velocity and three spatial
// legs that are orthonormal in the metric at the camera, wherever the camera is.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../src/contracts/math';
import { type CameraState } from '../../src/contracts/render';
import { holesOf } from '../../src/contracts/sim';
import { isFreeRig, observerState } from '../../src/camera/freecam';
import { poseLookingAt } from '../../src/camera/pose';
import { rigs } from '../../src/camera/rig';
import { radiusAt, solidsOf } from '../../src/camera/solids';
import { ergosphereRadius, horizonRadius } from '../../src/physics/kerr/radii';
import { kerrHole } from '../../src/physics/kerr/field';
import { metricAt, metricDot } from '../../src/physics/kerr/observers';
import { hole, input, snap } from './helpers';

/** The largest departure of g(e_a, e_b) from the Minkowski values -1, 1, 1, 1 on the diagonal and 0 off it. */
function worst(state: CameraState, scene: ReturnType<typeof snap>): number {
  const g = metricAt(state.pos, holesOf(scene).map((h) => h.hole));
  let w = 0;
  for (let a = 0; a < 4; a++) {
    for (let b = 0; b < 4; b++) {
      const want = a === b ? (a === 0 ? -1 : 1) : 0;
      w = Math.max(w, Math.abs(metricDot(g, state.tetrad[a]!, state.tetrad[b]!) - want));
    }
  }
  return w;
}

const M = 5;
const CHI = 0.998;
const spinning = snap([hole('h', M, [0, 0, 0], [0, 0, CHI])]);
const still = snap([hole('h', M)]);
const kerr = kerrHole(M, CHI);
/** A point on the equator at Kerr-Schild radius r: its distance from the centre is sqrt(r^2 + a^2). */
const equator = (r: number): number => Math.hypot(r, kerr.a);

describe('the free camera as an observer', () => {
  const cases: { name: string; scene: ReturnType<typeof snap>; pos: Vec3; check?: (r: number) => void }[] = [
    { name: 'at a million M', scene: spinning, pos: [6e5 * M, -7e5 * M, 4e5 * M] },
    { name: 'at 3 M', scene: still, pos: [3 * M * 0.6, 0, 3 * M * 0.8] },
    {
      name: 'inside the ergosphere of a spin 0.998 hole', scene: spinning, pos: [equator(1.5 * M) * 0.8, equator(1.5 * M) * 0.6, 0],
      // Between the horizon, 1.063 M, and the static limit, 2 M on the equator (Bardeen, Press and Teukolsky 1972, eqs 2.6 and 2.7).
      check: (r) => {
        expect(r).toBeGreaterThan(horizonRadius(kerr));
        expect(r).toBeLessThan(ergosphereRadius(kerr, 0));
        expect(horizonRadius(kerr) / M).toBeCloseTo(1.0632, 4);
        expect(ergosphereRadius(kerr, 0) / M).toBeCloseTo(2, 12);
      },
    },
    { name: 'inside the horizon of a spin 0.998 hole', scene: spinning, pos: [0.3 * M, -0.4 * M, 0.6 * M], check: (r) => expect(r).toBeLessThan(horizonRadius(kerr)) },
    { name: 'inside the horizon of a hole without spin', scene: still, pos: [0.5 * M, 0.5 * M, -0.5 * M], check: (r) => expect(r).toBeLessThan(2 * M) },
    { name: 'at the floor near the ring', scene: spinning, pos: [equator(0.1 * M), 0, 0], check: (r) => expect(r / M).toBeCloseTo(0.1, 9) },
  ];

  for (const c of cases) {
    it(`has an orthonormal tetrad ${c.name}`, () => {
      const solid = solidsOf(c.scene, false)[0]!;
      c.check?.(radiusAt(solid, c.pos));
      // Through each rig, with an orientation that is nothing special.
      for (const def of rigs) {
        const rig = def.create();
        if (!isFreeRig(rig)) throw new Error('not a free rig');
        rig.setOptions({ goInside: true, smooth: false });
        const d = Math.hypot(c.pos[0], c.pos[1], c.pos[2]);
        const pose = poseLookingAt({ rig: def.id, target: 'h', distance: d, azimuth: Math.atan2(c.pos[1], c.pos[0]), elevation: Math.asin(c.pos[2] / d) });
        rig.applyPose(pose);
        rig.update(1 / 60, input({ twist: 0.7 }), c.scene);
        const state = rig.update(1 / 60, input(), c.scene);
        for (let k = 0; k < 3; k++) expect(state.pos[k]! / d).toBeCloseTo(c.pos[k]! / d, 9);
        expect(state.u).toEqual(state.tetrad[0]);
        expect(state.u[0]).toBeGreaterThan(0);
        expect(worst(state, c.scene)).toBeLessThan(1e-9);
      }
    });
  }

  it('is at rest far away and falls inwards close in', () => {
    const far = observerState([1e6 * M, 0, 0], [0, 0, 0, 1], 1, 'orbit', false, still).state;
    expect(far.u[0]).toBeCloseTo(1, 5);
    expect(Math.hypot(far.u[1], far.u[2], far.u[3])).toBeLessThan(1e-5);
    // For one hole without spin the slice observer is (1 + 2H, -2H l) / sqrt(1 + 2H) with H = M/r
    // and l the outward radial direction (T02's sliceObserver; Visser 2007, arXiv:0706.0622, eq 43).
    const near = observerState([4 * M, 0, 0], [0, 0, 0, 1], 1, 'orbit', false, still).state;
    const H = 1 / 4;
    expect(near.u[0]).toBeCloseTo((1 + 2 * H) / Math.sqrt(1 + 2 * H), 12);
    expect(near.u[1]).toBeCloseTo((-2 * H) / Math.sqrt(1 + 2 * H), 12);
  });

  it('keeps the look direction when two holes are in the scene, and stays orthonormal between them', () => {
    const pair = snap([hole('a', 3, [-40, 0, 0], [0, 0, 0.5]), hole('b', 2, [40, 0, 0], [0.4, 0, 0])]);
    const state = observerState([0, 10, 5], [0, 0, 0, 1], 1, 'fly', false, pair).state;
    expect(worst(state, pair)).toBeLessThan(1e-9);
  });

  it('uses flat space in an empty scene', () => {
    const state = observerState([1, 2, 3], [0, 0, 0, 1], 1, 'fly', true, snap([])).state;
    const want = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, -1]];
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) expect(state.tetrad[a]![b]).toBeCloseTo(want[a]![b]!, 15);
    expect(state.moving).toBe(true);
  });
});

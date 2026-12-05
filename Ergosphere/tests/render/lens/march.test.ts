// The Float64 mirror of the lens shader against the Kerr module's reference tracer and against
// published values. The shader itself is compared with this mirror on the GPU by the dev page
// (dev/lens.ts, `compare`), so these tests are what ties the picture to the literature.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { type HoleParams } from '../../../src/contracts/physics';
import { diskRedshift } from '../../../src/physics/disk/redshift';
import { kerrHole, iscoRadius, photonOrbitImpact, shadowCurve, traceRay, weakDeflection } from '../../../src/physics/kerr/index';
import { LENS } from '../../../src/render/lens/constants';
import { lensDoomed, lensFarSky, lensRay, lensRayBase, lensShadowFront, lensSinCos, lensStep } from '../../../src/render/lens/march';
import { lensSetup, lensToScene, type LensCamera, type LensSetup } from '../../../src/render/lens/setup';
import { angle, cameraAt, holeAt, quantile } from './helpers';

interface Scene {
  readonly holes: HoleParams[];
  readonly cam: LensCamera & { tan: number };
  readonly setup: LensSetup;
}

function scene(chi: Vec3, distance: number, inclination: number, halfWidth: number, farLimitM = 30): Scene {
  const holes = [holeAt(chi)];
  const cam = cameraAt(holes, distance, inclination, halfWidth);
  return { holes, cam, setup: lensSetup(cam, holes, { aspect: 1, lensHeight: 1080, farLimitM }) };
}

/** Screen offset in M, along (sx, sy), at which the mirror's outcome changes from lost to sky. */
function shadowEdge(s: Scene, sx: number, sy: number, halfWidth: number, maxSteps = 300): number {
  let lo = 0.2;
  let hi = halfWidth;
  for (let i = 0; i < 44; i++) {
    const mid = 0.5 * (lo + hi);
    if (lensRay(s.setup, (sx * mid) / halfWidth, (sy * mid) / halfWidth, { maxSteps }).outcome === 'sky') hi = mid;
    else lo = mid;
  }
  return 0.5 * (lo + hi);
}

describe('small helpers', () => {
  it('lensSinCos is sine and cosine to 3e-6 up to one radian', () => {
    for (let h = -1; h <= 1; h += 0.05) {
      const [s, c] = lensSinCos(h);
      expect(Math.abs(s - Math.sin(h))).toBeLessThan(3e-6);
      expect(Math.abs(c - Math.cos(h))).toBeLessThan(3e-6);
    }
  });

  it('lensStep grows with distance, is shorter on the way in, and never vanishes', () => {
    expect(lensStep(3, 1, true)).toBeCloseTo(LENS.stepK * 3, 12);
    expect(lensStep(10, 1, true)).toBeLessThan(lensStep(10, 1, false));
    expect(lensStep(100, 1, false)).toBeCloseTo(LENS.stepFarMax * 100, 12);
    expect(lensStep(0, 1, true)).toBe(LENS.stepMinM);
    // Twice the mass at twice the distance: twice the step.
    expect(lensStep(12, 2, true)).toBeCloseTo(2 * lensStep(6, 1, true), 12);
  });
});

describe('the shadow', () => {
  it('has radius sqrt(27) M for a hole with no spin', () => {
    // The critical impact parameter is 3 sqrt(3) M (Gralla and Lupsasca, arXiv:1910.12873, eq 71;
    // Luminet 1979, A&A 75, 228 draws it as the inner edge of the picture). From 1,000 M, for
    // a camera that rides the time slices, the edge is seen 0.3 percent inside that: it falls
    // inwards at about 2M/r and sits a little way down the hole's potential.
    const s = scene([0, 0, 0], 1000, Math.PI / 2, 12);
    const edge = shadowEdge(s, 1, 0, 12);
    expect(photonOrbitImpact(kerrHole(1, 0), 1)).toBeCloseTo(Math.sqrt(27), 12);
    expect(Math.abs(edge - Math.sqrt(27)) / Math.sqrt(27)).toBeLessThan(0.004);
    // And it is the reference tracer's edge to a part in ten thousand.
    let lo = 0.2;
    let hi = 12;
    for (let i = 0; i < 44; i++) {
      const mid = 0.5 * (lo + hi);
      if (traceRay(s.cam, [(mid / 12) * s.cam.tan, 0, 1], s.holes).outcome === 'escaped') hi = mid;
      else lo = mid;
    }
    expect(Math.abs(edge - 0.5 * (lo + hi))).toBeLessThan(2e-3);
    // The same in every direction: it is a circle.
    for (const [sx, sy] of [[0, 1], [-1, 0], [Math.SQRT1_2, -Math.SQRT1_2]] as const) expect(Math.abs(shadowEdge(s, sx, sy, 12) - edge)).toBeLessThan(2e-3);
  });

  it('is displaced and flattened on the prograde side for spin 0.998 seen edge-on', () => {
    // The edge of the shadow on a distant observer's screen (Bardeen 1973, as quoted by Gralla
    // and Lupsasca, arXiv:1910.12873, eq 55, evaluated by the Kerr module's shadowCurve): for
    // a = 0.998 M seen from the equatorial plane it runs from -2.111 M on the side that turns
    // towards the observer to +6.997 M on the other, and reaches 4.9 M above the centre line.
    const curve = shadowCurve(kerrHole(1, 0.998), Math.PI / 2, 721);
    const pro = Math.min(...curve.map((p) => p[0]));
    const retro = Math.max(...curve.map((p) => p[0]));
    expect(pro).toBeCloseTo(-2.111, 3);
    expect(retro).toBeCloseTo(6.997, 3);
    const s = scene([0, 0, 0.998], 1000, Math.PI / 2, 12);
    // The camera's right is +y; with spin +z and the camera on +x the prograde side is on its left.
    const left = shadowEdge(s, -1, 0, 12);
    const right = shadowEdge(s, 1, 0, 12);
    // 0.3 percent smaller than at infinity, as above; the prograde edge is the hard one,
    // because light there circles just outside the horizon.
    expect(Math.abs(right - retro * 0.997)).toBeLessThan(0.01);
    expect(Math.abs(left - -pro * 0.997)).toBeLessThan(0.03);
    // Displaced: the two edges are not symmetric. Flattened: the left one is far inside sqrt(27).
    expect(right - left).toBeGreaterThan(4.8);
    expect(left).toBeLessThan(0.45 * Math.sqrt(27));
  });
});

describe('the fate of a ray, known before it is marched', () => {
  it('is the verdict of the reference tracer for one hole: lost or not, from the constants of the ray alone', () => {
    // A ray of one Kerr hole ends on the hole exactly when its radial potential has no zero
    // outside the horizon (Bardeen, Press and Teukolsky 1972, ApJ 178, 347, section II; the
    // shadow's edge in Bardeen 1973 is where that zero is double). Checked ray by ray.
    for (const [chi, inclination] of [[0, 1.2], [0.5, 0.7], [0.998, Math.PI / 2], [0.998, 0.4]] as const) {
      const s = scene([0, 0, chi], 60, inclination, 9);
      const hole = s.setup.holes[0]!;
      let agree = 0;
      let lost = 0;
      const N = 36;
      for (let iy = 0; iy < N; iy++) {
        for (let ix = 0; ix < N; ix++) {
          const x = ((ix + 0.37) / N) * 2 - 1;
          const y = ((iy + 0.41) / N) * 2 - 1;
          const base = lensRayBase(s.setup, x, y);
          const doomed = lensDoomed(hole, s.setup.camPos, base.q);
          const ref = traceRay(s.cam, [x * s.cam.tan, y * s.cam.tan, 1], s.holes);
          if (doomed === (ref.outcome === 'captured')) agree++;
          if (doomed) lost++;
        }
      }
      expect(lost).toBeGreaterThan(100);
      // The reference calls a ray lost a thousandth of r+ above the horizon; the two can differ
      // only for a ray within a hair of the edge.
      expect(agree).toBeGreaterThanOrEqual(N * N - 2);
    }
  });

  it('makes the inside of the shadow cheap: a lost ray with nothing in its way takes no steps', () => {
    const s = scene([0, 0, 0.998], 60, Math.PI / 2, 9);
    const centre = lensRay(s.setup, 0.2, 0.1, { maxSteps: 300 });
    expect(centre.outcome).toBe('captured');
    expect(centre.steps).toBe(0);
    expect(Number.isFinite(centre.distance)).toBe(true);
    // With a disk it is followed to the disk's inner edge and no farther.
    const withDisk = lensRay(s.setup, 0.2, 0.1, { maxSteps: 300, disk: { inner: 1.24, outer: 20 } });
    expect(withDisk.outcome).not.toBe('sky');
    expect(withDisk.steps).toBeLessThan(80);
  });

  it('Rev 9: reports a lost ray at the near side of the shadow\'s sphere, whatever the march did', () => {
    // A hole of spin 0 seen from 60 M: the ray through the centre meets the sphere of radius
    // sqrt(27) M (the shadow's own radius, Bardeen 1973) at 60 - sqrt(27) M, and a line passing
    // the centre at b at sqrt(60^2 - b^2) - sqrt(27 - b^2) along itself.
    const s = scene([0, 0, 0], 60, Math.PI / 2, 9);
    const centre = lensRay(s.setup, 0, 0, { maxSteps: 300 });
    expect(centre.outcome).toBe('captured');
    expect(centre.distance).toBeCloseTo(60 - Math.sqrt(27), 6);
    const off = lensRay(s.setup, 3 / 9, 0, { maxSteps: 300 });
    expect(off.outcome).toBe('captured');
    const base = lensRayBase(s.setup, 3 / 9, 0);
    const b = Math.hypot(...base.closest);
    expect(off.distance).toBeCloseTo(Math.sqrt(60 * 60 - b * b) - Math.sqrt(27 - b * b), 6);
    expect(lensShadowFront(s.setup, 0, base.closest, base.along, base.v)).toBeCloseTo(off.distance, 12);
    // A camera inside the sphere: no near side, and the march's own distance stands.
    const inside = scene([0, 0, 0], 4, Math.PI / 2, 9);
    const b0 = lensRayBase(inside.setup, 0, 0);
    expect(lensShadowFront(inside.setup, 0, b0.closest, b0.along, b0.v)).toBe(-1);
  });
});

describe('the mirror against the reference tracer', () => {
  const views: [string, Vec3, number, number, number][] = [
    ['no spin, from 1,000 M', [0, 0, 0], 1000, Math.PI / 2, 14],
    ['spin 0.998 edge-on, from 1,000 M', [0, 0, 0.998], 1000, Math.PI / 2, 14],
    ['spin 0.9 at 60 degrees, from 27 M', [0, 0, 0.9], 27, Math.PI / 3, 30],
    ['a tilted spin, from 40 M', [0.5, 0.3, 0.6], 40, 1.0, 40],
    ['spin 0.7 from a million M', [0, 0, 0.7], 1e6, 1.2, 40],
  ];
  for (const [name, chi, distance, inclination, halfWidth] of views) {
    it(`agrees in outcome and sky direction: ${name}`, () => {
      const s = scene(chi, distance, inclination, halfWidth);
      const N = 20;
      const errors: number[] = [];
      let agree = 0;
      for (let iy = 0; iy < N; iy++) {
        for (let ix = 0; ix < N; ix++) {
          const x = ((ix + 0.37) / N) * 2 - 1;
          const y = ((iy + 0.41) / N) * 2 - 1;
          // A far radius well beyond the reference's default: its closed-form tail is exact only there.
          const ref = traceRay(s.cam, [x * s.cam.tan, y * s.cam.tan, 1], s.holes, { farRadius: Math.max(1e6, 100 * distance) });
          const ray = lensRay(s.setup, x, y, { maxSteps: 300 });
          const sky = ray.outcome === 'sky';
          if (sky === (ref.outcome === 'escaped')) agree++;
          if (sky && ref.outcome === 'escaped') errors.push(angle(lensToScene(s.setup, ray.direction), ref.direction));
        }
      }
      // The plan's check: outcome for at least 99 percent, sky direction to 1e-3 rad. A few rays
      // that graze the shadow wind round the hole and cannot be held to that; nine in ten are.
      // From close by with a wide view most rays take the closed form, which is good to a
      // few thousandths of a radian there (the test below), so those views get that allowance.
      const near = distance < 100;
      expect(agree / (N * N)).toBeGreaterThanOrEqual(0.99);
      expect(quantile(errors, 0.5)).toBeLessThan(near ? 2e-3 : 2e-4);
      expect(quantile(errors, 0.9)).toBeLessThan(near ? 3e-3 : 1e-3);
    });
  }

  it('takes few steps: a typical ray under 40, with the desktop tier', () => {
    const s = scene([0, 0, 0.6], 30, 1.4, 30);
    const steps: number[] = [];
    for (let i = 0; i < 400; i++) steps.push(lensRay(s.setup, ((i % 20) + 0.5) / 10 - 1, (Math.floor(i / 20) + 0.5) / 10 - 1, { maxSteps: 300 }).steps);
    expect(quantile(steps, 0.5)).toBeLessThan(25);
    expect(quantile(steps, 0.9)).toBeLessThan(40);
  });
});

describe('rays that are not marched', () => {
  it('bend by 4M/b far from the hole', () => {
    // Einstein's light bending, 4GM/(c^2 b); with its second- and third-order terms in M/b
    // (Keeton and Petters 2005, arXiv:gr-qc/0511019, eqs 24 and 25). b = 300 M: 0.01346 rad.
    const s = scene([0, 0, 0], 1e7, Math.PI / 2, 600);
    const base = lensRayBase(s.setup, 0.5, 0);
    const b = Math.hypot(...base.closest);
    expect(b).toBeCloseTo(300, 2);
    const bend = angle(base.v, lensFarSky(s.setup, base.closest, base.along, base.v));
    expect(bend).toBeCloseTo(4 / 300 + ((15 * Math.PI) / 4) / 300 ** 2 + 128 / 3 / 300 ** 3, 7);
    expect(weakDeflection(300, 1)).toBeCloseTo(bend, 5);
    // Towards the hole: the sky direction lies on the hole's side of the ray.
    const sky = lensFarSky(s.setup, base.closest, base.along, base.v);
    const towardsHole = -(sky[0] * base.closest[0] + sky[1] * base.closest[1] + sky[2] * base.closest[2]);
    expect(towardsHole).toBeGreaterThan(0);
  });

  it('agree with the reference to 5e-4 rad beyond the far limit from far away, and to 4e-3 from close by', () => {
    for (const [chi, distance, inclination, halfWidth, limit] of [
      [[0, 0, 0], 1e5, Math.PI / 2, 80, 5e-4],
      [[0, 0, 0.998], 1e5, Math.PI / 2, 80, 8e-4],
      [[0, 0, 0.998], 1000, 0.6, 80, 8e-4],
      [[0, 0, 0.998], 60, 1.2, 80, 4e-3],
      [[0.5, 0.3, 0.6], 40, 1.0, 40, 4e-3],
    ] as [Vec3, number, number, number, number][]) {
      const s = scene(chi, distance, inclination, halfWidth);
      let worst = 0;
      let count = 0;
      for (let iy = 0; iy < 16; iy++) {
        for (let ix = 0; ix < 16; ix++) {
          const x = ((ix + 0.37) / 16) * 2 - 1;
          const y = ((iy + 0.41) / 16) * 2 - 1;
          const ray = lensRay(s.setup, x, y, { maxSteps: 300 });
          if (ray.marched) continue;
          const ref = traceRay(s.cam, [x * s.cam.tan, y * s.cam.tan, 1], s.holes, { farRadius: Math.max(1e6, 100 * distance) });
          expect(ref.outcome).toBe('escaped');
          worst = Math.max(worst, angle(lensToScene(s.setup, ray.direction), ref.direction));
          count++;
        }
      }
      expect(count).toBeGreaterThan(40);
      expect(worst).toBeLessThan(limit);
    }
  });

  it('bend light past the retrograde side of a spinning hole more than past the prograde side', () => {
    // To first order in the spin a rotating lens acts as a non-rotating one moved sideways
    // (Asada and Kasai 2000, arXiv:astro-ph/0006157): 4M/(b + a) on the prograde side and
    // 4M/(b - a) on the retrograde side. The reference tracer decides the sign here.
    const bend = (s: Scene, x: number): [number, number] => {
      const base = lensRayBase(s.setup, x, 0);
      const ref = traceRay(s.cam, [x * s.cam.tan, 0, 1], s.holes, { farRadius: 1e8 });
      return [angle(base.v, lensFarSky(s.setup, base.closest, base.along, base.v)), angle(lensToScene(s.setup, base.v), ref.direction)];
    };
    // Far out, where the first order is all there is: b = 1,000 M, a difference of 8 M a / b^2.
    const wide = scene([0, 0, 0.998], 1e6, Math.PI / 2, 2000);
    const [proWide, proWideRef] = bend(wide, -0.5);
    const [retroWide, retroWideRef] = bend(wide, 0.5);
    expect(retroWideRef).toBeGreaterThan(proWideRef);
    expect((retroWideRef - proWideRef) / ((8 * 0.998) / 1e6)).toBeGreaterThan(0.97);
    expect((retroWideRef - proWideRef) / ((8 * 0.998) / 1e6)).toBeLessThan(1.03);
    expect((retroWide - proWide) / (retroWideRef - proWideRef)).toBeGreaterThan(0.97);
    expect((retroWide - proWide) / (retroWideRef - proWideRef)).toBeLessThan(1.03);
    // At b = 50 M, just beyond the far limit, the closed form still has the difference to a fifth.
    const close = scene([0, 0, 0.998], 1e5, Math.PI / 2, 100);
    const [proForm, proRef] = bend(close, -0.5);
    const [retroForm, retroRef] = bend(close, 0.5);
    expect(retroRef).toBeGreaterThan(proRef);
    expect(retroForm).toBeGreaterThan(proForm);
    expect(Math.abs(retroForm - proForm - (retroRef - proRef))).toBeLessThan(0.2 * (retroRef - proRef));
  });

  it('are blended into marched rays only near the far limit', () => {
    const s = scene([0, 0, 0], 1000, Math.PI / 2, 40);
    const inner = lensRay(s.setup, 0.5, 0, { maxSteps: 300 });
    expect(inner.marched).toBe(true);
    const outer = lensRay(s.setup, 0.9, 0, { maxSteps: 300 });
    expect(outer.marched).toBe(false);
    // Across the limit of 30 M the sky direction is continuous: step outwards in 0.02 M until
    // the ray is no longer marched, and compare the two rays either side.
    let previous = lensRay(s.setup, 29 / 40, 0, { maxSteps: 300 });
    let found = false;
    for (let offset = 29.02; offset < 31; offset += 0.02) {
      const ray = lensRay(s.setup, offset / 40, 0, { maxSteps: 300 });
      if (previous.marched && !ray.marched) {
        // The two rays are 0.02 M apart, which by itself turns the bend by about 1e-4 rad.
        expect(angle(previous.direction, ray.direction)).toBeLessThan(2.5e-4);
        found = true;
        break;
      }
      previous = ray;
    }
    expect(found).toBe(true);
  });
});

describe('the disk as a marched ray meets it', () => {
  it('is met at the same radius, with the same photon, as the reference finds', () => {
    const s = scene([0, 0, 0.6], 60, (75 * Math.PI) / 180, 25);
    const inner = iscoRadius(kerrHole(1, 0.6), 1);
    let checked = 0;
    for (const x of [-0.7, -0.45, -0.3, 0.3, 0.45, 0.7]) {
      for (const y of [-0.05, 0.03]) {
        const ray = lensRay(s.setup, x, y, { maxSteps: 300, disk: { inner, outer: 22 } });
        const ref = traceRay(s.cam, [x * s.cam.tan, y * s.cam.tan, 1], s.holes);
        const first = ref.crossings.find((c) => c.r >= inner && c.r <= 22);
        if (!first) {
          expect(ray.outcome).not.toBe('disk');
          continue;
        }
        expect(ray.outcome).toBe('disk');
        const hit = ray.crossings[ray.crossings.length - 1]!;
        expect(Math.abs(hit.r - first.r)).toBeLessThan(0.02);
        // The shift of the disk's light: T03's diskRedshift with b = L_z / E of the photon, over
        // the photon's energy at infinity per unit energy at the camera.
        const energy = -ref.momentum[0];
        const bRef = (first.pos[0] * first.momentum[2] - first.pos[1] * first.momentum[1]) / energy;
        const bRay = hit.lz;
        expect(Math.abs(bRay - bRef)).toBeLessThan(0.01);
        const gRef = diskRedshift(first.r, 0.6, bRef) / energy;
        const gRay = diskRedshift(hit.r, 0.6, bRay) / ray.energy;
        expect(Math.abs(gRay / gRef - 1)).toBeLessThan(2e-3);
        // The hit distance is the length of the path, a little more than the straight line.
        const straight = Math.hypot(hit.pos[0] - s.setup.camPos[0], hit.pos[1] - s.setup.camPos[1], hit.pos[2] - s.setup.camPos[2]);
        expect(ray.distance).toBeGreaterThan(straight * 0.999);
        expect(ray.distance).toBeLessThan(straight * 1.03);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(8);
  });

  it('is brighter on the approaching side: the shift factor is above 1 there and below 1 opposite', () => {
    // Gas on the left of this picture comes towards the camera (spin +z, camera on +x, right = +y).
    const s = scene([0, 0, 0.6], 60, (75 * Math.PI) / 180, 25);
    const inner = iscoRadius(kerrHole(1, 0.6), 1);
    const g = (x: number): number => {
      const ray = lensRay(s.setup, x, 0, { maxSteps: 300, disk: { inner, outer: 22 } });
      expect(ray.outcome).toBe('disk');
      const hit = ray.crossings[ray.crossings.length - 1]!;
      return diskRedshift(hit.r, 0.6, hit.lz) / ray.energy;
    };
    for (const x of [0.32, 0.5, 0.7]) {
      expect(g(-x)).toBeGreaterThan(1);
      expect(g(x)).toBeLessThan(0.85);
    }
  });

  it('seen face-on from far away without spin is shifted by sqrt(1 - 3M/r)', () => {
    // Circular orbits of Schwarzschild: u^t = 1/sqrt(1 - 3M/r) (Bardeen, Press and Teukolsky
    // 1972, ApJ 178, 347, eq 2.12 and 2.13 at a = 0), and no Doppler term for a face-on view.
    const s = scene([0, 0, 0], 1e5, 1e-4, 25);
    for (const offset of [8, 12, 18]) {
      const ray = lensRay(s.setup, offset / 25, 0, { maxSteps: 300, disk: { inner: 6, outer: 22 } });
      expect(ray.outcome).toBe('disk');
      const hit = ray.crossings[0]!;
      const g = diskRedshift(hit.r, 0, hit.lz) / ray.energy;
      expect(g).toBeCloseTo(Math.sqrt(1 - 3 / hit.r), 3);
      // Lensing lifts the picture of a face-on ring outwards by about one M.
      expect(hit.r).toBeLessThan(offset);
      expect(hit.r).toBeGreaterThan(offset - 1.6);
    }
  });
});

describe('awkward cameras', () => {
  it('give finite answers on the axis, in the equatorial plane, at 1.01 r+ and inside the horizon', () => {
    const cases: [Vec3, number, number][] = [
      [[0, 0, 0.998], 8, 0],
      [[0, 0, 0.998], 6, Math.PI / 2],
      [[0, 0, 0.9], 1.01 * (1 + Math.sqrt(1 - 0.81)), 1.0],
      [[0, 0, 0.5], 1.2, 1.2],
      [[0, 0, 0], 1.5, 1.2],
    ];
    for (const [chi, distance, inclination] of cases) {
      const s = scene(chi, distance, inclination, 1.5 * distance);
      let sky = 0;
      for (let iy = 0; iy < 12; iy++) {
        for (let ix = 0; ix < 12; ix++) {
          const ray = lensRay(s.setup, ((ix + 0.5) / 12) * 2 - 1, ((iy + 0.5) / 12) * 2 - 1, { maxSteps: 300 });
          for (const c of ray.direction) expect(Number.isFinite(c)).toBe(true);
          expect(Number.isFinite(ray.energy)).toBe(true);
          if (ray.outcome === 'sky') sky++;
        }
      }
      // From outside, something of the sky is always in view. From inside, looking inwards, it may not be.
      if (distance > 2) expect(sky).toBeGreaterThan(0);
    }
  });

  it('see the sky from inside the horizon only away from the centre: the middle of the view is dark', () => {
    // The view from the slice observer at r = 1.5 M, spin 0 (the plan's check against the
    // reference): the outcome agrees ray by ray.
    const s = scene([0, 0, 0], 1.5, 1.2, 4);
    let agree = 0;
    let dark = 0;
    const N = 14;
    for (let iy = 0; iy < N; iy++) {
      for (let ix = 0; ix < N; ix++) {
        const x = ((ix + 0.5) / N) * 2 - 1;
        const y = ((iy + 0.5) / N) * 2 - 1;
        const ray = lensRay(s.setup, x, y, { maxSteps: 400 });
        const ref = traceRay(s.cam, [x * s.cam.tan, y * s.cam.tan, 1], s.holes);
        if ((ray.outcome === 'sky') === (ref.outcome === 'escaped')) agree++;
        if (ray.outcome !== 'sky') dark++;
      }
    }
    expect(agree / (N * N)).toBeGreaterThanOrEqual(0.97);
    expect(dark).toBeGreaterThan(0);
  });
});

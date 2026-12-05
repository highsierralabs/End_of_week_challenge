// The "Trace a ray" tool's tracer (plan T20 Rev 5): it is the ray the lens pass draws in that
// pixel, its path is T02's reference integration, and its numbers are the published ones.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { pixelOffsets, replayEnd, segmentSphere, tracePixel } from '../../../src/interact/ray/trace';
import { kerrHole } from '../../../src/physics/kerr/field';
import { iscoRadius } from '../../../src/physics/kerr/radii';
import { lensRay } from '../../../src/render/lens/march';
import { lensSetup, lensToScene } from '../../../src/render/lens/setup';
import { OBLIQUITY_J2000 } from '../../../src/render/sky/frame';
import { angle, cameraAt, tonHole } from './helpers';

const DEG = Math.PI / 180;
const W = 640;
const H = 400;

describe('the pixel', () => {
  it('is the lens pass\'s: offsets -1 to 1 with y up, the centre at 0', () => {
    expect(pixelOffsets(0, 0, W, H)).toEqual({ x: -1, y: 1 });
    expect(pixelOffsets(W / 2, H / 2, W, H)).toEqual({ x: 0, y: 0 });
    expect(pixelOffsets(W, H, W, H)).toEqual({ x: 1, y: -1 });
  });

  it('a segment entering a sphere is found at the right fraction', () => {
    expect(segmentSphere(-2, 0, 0, 2, 0, 0, [0, 0, 0], 1)).toBeCloseTo(0.25, 12);
    expect(segmentSphere(-2, 2, 0, 2, 2, 0, [0, 0, 0], 1)).toBe(-1);
  });
});

describe('the path is T02\'s integration', () => {
  it('the replayed integration ends exactly where traceRay ends, for a disk, a sky, a shadow and a wound ray', () => {
    const hole = tonHole();
    const cam = cameraAt(hole, 60, 75 * DEG, 40 * DEG);
    for (const [px, py] of [[320, 100], [50, 50], [320, 200], [283.80209, 200]] as const) {
      const r = replayEnd(cam, px, py, W, H, [hole]);
      expect(r.steps).toBeGreaterThan(10);
      expect(r.replay).toEqual(r.reference);
    }
  });
});

describe('the tool\'s ray ends where the lens pass\'s pixel says', () => {
  // The lens pass's Float64 mirror (plan T04, src/render/lens/march.ts) for the same pixels,
  // with its disk between the prograde innermost stable orbit and the outer edge as the shader
  // has it. The mirror marches fixed-order Runge-Kutta under a step cap; the tool integrates
  // adaptively to 1e-9. They must agree except within a pixel or so of the shadow's edge.
  it.each([
    ['TON 618 at 60 M, 75 degrees', 60, 75],
    ['TON 618 at 25 M, 85 degrees', 25, 85],
    ['TON 618 at 200 M, 30 degrees', 200, 30],
  ])('%s', (_name, distanceM, incDeg) => {
    const hole = tonHole();
    const cam = cameraAt(hole, distanceM, incDeg * DEG, 40 * DEG);
    const setup = lensSetup(cam, [hole.hole], { aspect: W / H, lensHeight: H, farLimitM: 30, diskOuterM: [40] });
    const inner = iscoRadius(kerrHole(1, 0.5), 1);
    let same = 0;
    let total = 0;
    const sky: number[] = [];
    const disk: number[] = [];
    const misses: string[] = [];
    for (let j = 0; j < 20; j++) {
      for (let i = 0; i < 32; i++) {
        const px = (i + 0.5) * (W / 32);
        const py = (j + 0.5) * (H / 20);
        const off = pixelOffsets(px, py, W, H);
        const lens = lensRay(setup, off.x, off.y, { maxSteps: 4000, disk: { inner, outer: 40 } });
        const tool = tracePixel(cam, px, py, W, H, [hole], []);
        total++;
        const mapped = lens.outcome === 'captured' ? 'horizon' : lens.outcome;
        if (mapped === tool.source) {
          same++;
          if (tool.source === 'sky') sky.push(angle(lensToScene(setup, lens.direction), tool.sky!.dir));
          if (tool.source === 'disk') {
            const hit = lens.crossings.at(-1)!;
            disk.push(Math.abs(hit.r / setup.holes[0]!.mass - tool.disk!.rM) / tool.disk!.rM);
          }
        } else misses.push(`${px},${py}: lens ${lens.outcome}, tool ${tool.source}`);
      }
    }
    const q = (v: number[], f: number): number => {
      const s = [...v].sort((a, b) => a - b);
      return s.length ? s[Math.min(s.length - 1, Math.floor(f * s.length))]! : 0;
    };
    console.log(`${_name}: ${same}/${total} agree; sky (${sky.length}) median ${q(sky, 0.5).toExponential(2)}, 95th ${q(sky, 0.95).toExponential(2)}, worst ${q(sky, 1).toExponential(2)} rad; disk radius (${disk.length}) median ${q(disk, 0.5).toExponential(2)}, 95th ${q(disk, 0.95).toExponential(2)}, worst ${q(disk, 1).toExponential(2)} relative; ${misses.join('; ')}`);
    // T04's own check of the shader against traceRay asks 99 percent agreement in outcome and
    // 1e-3 rad in sky direction (plan T04, Checks). The mirror's fixed-order steps stray most for
    // rays that graze the photon orbit, a few pixels of the 640, and from far away the pass's
    // closed form for rays it does not march is good to about 2.6e-4 rad (plan T04, measured).
    // Measured 2026-12-05: outcomes 640 of 640 in all three; sky medians 1.0e-5, 3.7e-5 and
    // 1.5e-4 rad, 95th percentiles 2.8e-5, 1.2e-3 and 2.7e-4; disk radius medians 2e-5 to 2e-4.
    expect(same / total).toBeGreaterThanOrEqual(0.99);
    expect(q(sky, 0.5)).toBeLessThan(5e-4);
    expect(q(sky, 0.95)).toBeLessThan(2e-3);
    expect(q(disk, 0.5)).toBeLessThan(5e-4);
    expect(q(disk, 0.95)).toBeLessThan(2e-3);
  });
});

describe('what the read-out says', () => {
  it('a straight ray along the scene\'s +z (the ecliptic north pole) comes from RA 18h, Dec 90 degrees minus the obliquity', () => {
    // No holes: flat space. The scene's axes are the J2000 ecliptic (plan T05, frame.ts), whose
    // north pole is at RA 18h, Dec +66.56 degrees (90 degrees less the IAU 2006 obliquity,
    // 84381.406 arcseconds, Capitaine, Wallace and Chapront 2003).
    const cam = { pos: [0, 0, 0] as Vec3, tetrad: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, -1, 0], [0, 0, 0, 1]] as const, fovY: 0.5 };
    const t = tracePixel(cam, W / 2, H / 2, W, H, [], []);
    expect(t.source).toBe('sky');
    expect(t.sky!.ra).toBeCloseTo(Math.PI * 1.5, 9);
    expect(t.sky!.dec).toBeCloseTo(Math.PI / 2 - OBLIQUITY_J2000, 9);
    expect(t.bending).toBeLessThan(1e-12);
  });

  it('seen face-on from far away, a disk without spin is shifted by g = sqrt(1 - 3M/r) (Luminet 1979; T03 redshift.ts)', () => {
    // A camera on the axis gives every ray zero angular momentum about it (b = 0); the gas's
    // shift is then 1 / u^t = sqrt(1 - 3M/r), and the camera's own (static far away) factor is
    // 1/E = 1 / sqrt(1 - 2M/D) to within the slice observer's fall, which the tool reports as `energy`.
    const hole = tonHole([0, 0, 0], 0);
    const cam = cameraAt(hole, 1e4, 0.0, 0.004);
    for (const py of [100, 50, 20]) {
      const t = tracePixel(cam, W / 2, py, W, H, [hole], []);
      expect(t.source).toBe('disk');
      expect(Math.abs(t.bM)).toBeLessThan(1e-9);
      const expected = Math.sqrt(1 - 3 / t.disk!.rM) / t.energy;
      expect(t.disk!.g).toBeCloseTo(expected, 9);
      expect(t.disk!.seenKelvin).toBeCloseTo(t.disk!.g * t.disk!.kelvin, 6);
      expect(t.order).toBe(0);
    }
  });

  it('near the shadow of a hole without spin each sub-ring is e^pi times narrower than the last (Johnson et al. 2020, Science Advances 6, eaaz1310, text after eq 14: gamma = pi for Schwarzschild)', () => {
    // Face-on to a hole without spin, the sky only (no disk). The image order of a sky ray is
    // its bending in half turns; the pixel distance from the shadow's edge at which the order
    // steps from n - 1 to n shrinks by e^gamma per step, gamma = pi without spin.
    const hole = { ...tonHole([0, 0, 0], 0), disk: null };
    const cam = cameraAt(hole, 1000, 0.0, 1.2 * DEG);
    const row = H / 2;
    const at = (x: number) => tracePixel(cam, x, row, W, H, [hole], []);
    let inside = W / 2;
    let outside = W;
    for (let i = 0; i < 70; i++) {
      const mid = 0.5 * (inside + outside);
      if (at(mid).source === 'horizon') inside = mid;
      else outside = mid;
    }
    const edge = outside;
    const boundary = (n: number): number => {
      // Largest distance d from the edge whose ray has order >= n, by bisection in log d.
      let lo = Math.log(1e-13);
      let hi = Math.log(W - edge - 1);
      for (let i = 0; i < 70; i++) {
        const mid = 0.5 * (lo + hi);
        if ((at(edge + Math.exp(mid)).order ?? 0) >= n) lo = mid;
        else hi = mid;
      }
      return Math.exp(lo);
    };
    const d = [1, 2, 3, 4].map(boundary);
    const ratios = [d[0]! / d[1]!, d[1]! / d[2]!, d[2]! / d[3]!];
    console.log(`sub-ring boundaries (px from the edge): ${d.map((x) => x.toExponential(3)).join(', ')}; ratios ${ratios.map((x) => x.toFixed(2)).join(', ')}; e^pi = ${Math.exp(Math.PI).toFixed(2)}`);
    // The relation is asymptotic (large n); n = 1 to 2 is already within a few percent.
    for (const r of ratios.slice(1)) expect(Math.abs(r / Math.exp(Math.PI) - 1)).toBeLessThan(0.05);
    // And the rays there wind: n = 3 has gone more than once round.
    expect(at(edge + Math.sqrt(d[2]! * d[3]!)).orbits).toBeGreaterThan(1);
  });

  it('b and Q of a ray are those of the camera\'s photon: b = 0 and Q = -a^2 cos^2(i) for the ray at the hole\'s centre seen from the axis plane', () => {
    // For L_z = 0 and p_theta = 0 at the camera's latitude, Carter's Q = -a^2 cos^2(theta) E^2
    // (Carter 1968; Bardeen, Press and Teukolsky 1972, eq 2.10 with mu = 0): the identity, not a
    // fit. The centre pixel of a camera in the xz-plane looking at the hole is such a ray, up to
    // the slice observer's tilt, which is small at 1e4 M.
    const hole = tonHole([0, 0, 0], 0.9);
    const inc = 60 * DEG;
    const cam = cameraAt(hole, 1e4, inc, 0.01);
    const t = tracePixel(cam, W / 2, H / 2, W, H, [hole], []);
    // Measured 2026-12-05: b = 1.35e-4 M. Not zero: the slice observer is not the zero
    // angular momentum observer of Boyer-Lindquist time, and Kerr-Schild's x and y are twisted
    // against Boyer-Lindquist's azimuth near a spinning hole.
    expect(Math.abs(t.bM)).toBeLessThan(1e-3);
    expect(t.qM2).toBeCloseTo(-0.81 * Math.cos(inc) ** 2, 3);
    expect(t.source).toBe('horizon');
    expect(t.order).toBeNull();
  });
});

describe('a body on the straight part of the ray (Rev 6, final review finding 2)', () => {
  it('in a scene without holes, the ray along +z ends on a planet at z = 10 of radius 0.1, at its near surface, z = 9.9', () => {
    // Flat space: the reference tracer takes no step, so the body must be met on the straight escape ray.
    const cam = { pos: [0, 0, 0] as Vec3, tetrad: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, -1, 0], [0, 0, 0, 1]] as const, fovY: 0.5 };
    const planet = { id: 'p', name: 'Planet', kind: 'planet', pos: [0, 0, 10] as Vec3, radius: 0.1 };
    const t = tracePixel(cam, W / 2, H / 2, W, H, [], [planet]);
    expect(t.source).toBe('body');
    expect(t.body?.id).toBe('p');
    expect(t.sky).toBeNull();
    const end: Vec3 = [t.path[(t.count - 1) * 3]!, t.path[(t.count - 1) * 3 + 1]!, t.path[(t.count - 1) * 3 + 2]!];
    expect(end[0]).toBeCloseTo(0, 9);
    expect(end[1]).toBeCloseTo(0, 9);
    expect(end[2]).toBeCloseTo(9.9, 9);
    // The nearer of two bodies on the line is the one seen; one behind the camera is never hit.
    const near = { ...planet, id: 'near', pos: [0, 0, 5] as Vec3 };
    const behind = { ...planet, id: 'behind', pos: [0, 0, -3] as Vec3 };
    expect(tracePixel(cam, W / 2, H / 2, W, H, [], [planet, behind, near]).body?.id).toBe('near');
    expect(tracePixel(cam, W / 2, H / 2, W, H, [], [behind]).source).toBe('sky');
  });

  it('a ray bent by a hole that escapes ends on a body lying on its straight tail beyond the tracer\'s far radius', () => {
    const hole = tonHole();
    const cam = cameraAt(hole, 60, 75 * DEG, 40 * DEG);
    const px = W * 0.9;
    const py = H * 0.2;
    const free = tracePixel(cam, px, py, W, H, [hole], []);
    expect(free.source).toBe('sky');
    // The last integrated point (scene coordinates), and on along the escape direction twice as far again.
    const i = free.tailFrom - 1;
    const last: Vec3 = [free.anchor[0] + free.path[i * 3]!, free.anchor[1] + free.path[i * 3 + 1]!, free.anchor[2] + free.path[i * 3 + 2]!];
    const L = 2 * Math.hypot(free.path[i * 3]!, free.path[i * 3 + 1]!, free.path[i * 3 + 2]!);
    const d = free.sky!.dir;
    const radius = 0.01 * L;
    const body = { id: 'far', name: 'Far star', kind: 'star', pos: [last[0] + d[0] * L, last[1] + d[1] * L, last[2] + d[2] * L] as Vec3, radius };
    const t = tracePixel(cam, px, py, W, H, [hole], [body]);
    expect(t.source).toBe('body');
    expect(t.body?.id).toBe('far');
    const j = t.count - 1;
    const end: Vec3 = [t.anchor[0] + t.path[j * 3]!, t.anchor[1] + t.path[j * 3 + 1]!, t.anchor[2] + t.path[j * 3 + 2]!];
    // The end is on the body's near surface, one radius from its centre (to the tracer's tolerance of the direction).
    expect(Math.abs(Math.hypot(end[0] - body.pos[0], end[1] - body.pos[1], end[2] - body.pos[2]) / radius - 1)).toBeLessThan(1e-6);
  });
});

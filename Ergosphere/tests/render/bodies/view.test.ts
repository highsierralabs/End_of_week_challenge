// The straight-line camera of the rasterized layers: its axes, its projection, and the reason it
// exists, which is that positions must be taken relative to the camera in Float64 before they
// become Float32.
import { describe, expect, it } from 'vitest';
import { toRender } from '../../../src/contracts/render';
import { AU_M, SIM_LENGTH_M } from '../../../src/contracts/units';
import { type Vec3 } from '../../../src/contracts/math';
import { type HoleParams } from '../../../src/contracts/physics';
import { type CameraState } from '../../../src/contracts/render';
import { sliceObserver } from '../../../src/physics/kerr/index';
import { apparentRadiusPx, apparentRel, createFlatView, pixelScale, projectRel, relToCamera, setFlatView } from '../../../src/render/bodies/view';
import { lensRayBase } from '../../../src/render/lens/march';
import { lensSetup, lensToScene } from '../../../src/render/lens/setup';
import { frameAt, makeCamera, movingCamera } from './helpers';

describe('the camera\'s optics', () => {
  it('change nothing for a camera at rest far from every hole', () => {
    const view = setFlatView(createFlatView(), makeCamera([5, 6, 7], [0, 0, -1], [0, 1, 0]), frameAt(), 1600, 900);
    const out = [0, 0, 0];
    for (const p of [[1, 2, -30], [-40, 3, 9], [0.001, 0, -1e9]] as const) {
      apparentRel(view, p[0], p[1], p[2], out);
      for (let c = 0; c < 3; c++) expect(out[c]).toBeCloseTo(p[c]!, 9);
    }
  });

  it('crowd the view of a moving camera forward by the aberration of light', () => {
    // A camera moving at beta sees light that arrives from angle theta (in the frame where the
    // source is at rest) at theta' with cos(theta') = (cos(theta) + beta) / (1 + beta cos(theta))
    // (Einstein 1905, Annalen der Physik 17, 891, section 7; Rybicki and Lightman 1979, Radiative
    // Processes in Astrophysics, eq 4.8; quoted from memory).
    const beta = 0.6;
    const view = setFlatView(createFlatView(), movingCamera([0, 0, 0], beta), frameAt(), 1000, 1000);
    const out = [0, 0, 0];
    for (const theta of [0.05, 0.3, 0.7, 1.2]) {
      const p: Vec3 = [Math.sin(theta), 0, -Math.cos(theta)];
      apparentRel(view, 50 * p[0], 50 * p[1], 50 * p[2], out);
      expect(Math.hypot(out[0]!, out[1]!, out[2]!)).toBeCloseTo(50, 9);
      const seen = Math.atan2(out[0]!, -out[2]!);
      expect(Math.cos(seen)).toBeCloseTo((Math.cos(theta) + beta) / (1 + beta * Math.cos(theta)), 12);
      expect(seen).toBeLessThan(theta);
    }
  });

  it('send a line of sight to the pixel whose ray the lens pass sends along it', () => {
    // The lens pass builds each pixel's ray in lensRayBase (T04); this is its inverse. For a
    // camera riding the time slices near a spinning hole, inside the lens zone and far outside it.
    const hole: HoleParams = { mass: 3, chi: [0.2, -0.3, 0.8], pos: [10, -4, 2], vel: [0, 0, 0] };
    for (const at of [[60, 40, 25], [2500, -900, 700]] as const) {
      const pos: Vec3 = [hole.pos[0] + at[0], hole.pos[1] + at[1], hole.pos[2] + at[2]];
      const toHole: Vec3 = [-at[0], -at[1], -at[2]];
      const n = Math.hypot(...toHole);
      const forward: Vec3 = [toHole[0] / n, toHole[1] / n, toHole[2] / n];
      const up: Vec3 = [0, 0, 1];
      const right: Vec3 = [forward[1] * up[2] - forward[2] * up[1], forward[2] * up[0] - forward[0] * up[2], forward[0] * up[1] - forward[1] * up[0]];
      const frame = sliceObserver(pos, [hole], { right, up, forward });
      const camera: CameraState = { pos, u: frame.u, tetrad: frame.tetrad, fovY: 0.9, rig: 'test', moving: false };
      const view = setFlatView(createFlatView(), camera, frameAt(), 1280, 720);
      const setup = lensSetup(camera, [hole], { aspect: 1280 / 720, lensHeight: 720, farLimitM: 30 });
      const out = [0, 0, 0];
      const spot = [0, 0, 0];
      let moved = 0;
      for (const [x, y] of [[0, 0], [0.7, -0.4], [-0.9, 0.95], [0.2, 0.6]] as const) {
        const v = lensToScene(setup, lensRayBase(setup, x, y).v);
        apparentRel(view, 100 * v[0], 100 * v[1], 100 * v[2], out);
        expect(projectRel(view, out[0]!, out[1]!, out[2]!, spot)).toBe(true);
        expect((2 * spot[0]!) / 1280 - 1).toBeCloseTo(x, 9);
        expect((2 * spot[1]!) / 720 - 1).toBeCloseTo(y, 9);
        // Without the optics the flat view puts the same line of sight elsewhere near the hole.
        projectRel(view, v[0], v[1], v[2], spot);
        moved = Math.max(moved, Math.abs((2 * spot[0]!) / 1280 - 1 - x) * 640);
      }
      if (at[0] === 60) expect(moved).toBeGreaterThan(1);
    }
  });
});

describe('the flat view', () => {
  it('takes orthonormal axes from the camera, keeping the look direction', () => {
    const view = setFlatView(createFlatView(), makeCamera([1, 2, 3], [0, 0, -1], [0, 1, 0]), frameAt(), 1600, 900);
    const axes = [view.fx, view.fy, view.fz, view.rx, view.ry, view.rz, view.ux, view.uy, view.uz];
    [0, 0, -1, 1, 0, 0, 0, 1, 0].forEach((want, i) => expect(axes[i]).toBeCloseTo(want, 15));
    expect(view.tanY).toBeCloseTo(Math.tan(0.4), 14);
    expect(view.tanX).toBeCloseTo((Math.tan(0.4) * 16) / 9, 14);
    expect(view.focal).toBeCloseTo(450 / Math.tan(0.4), 10);
  });

  it('straightens legs that are skewed or lost, and never returns NaN', () => {
    const camera = makeCamera([0, 0, 0]);
    // Legs as a camera near a hole has them: not unit length, not perpendicular as coordinate vectors.
    const skew = { ...camera, tetrad: [camera.tetrad[0], [0.1, 1.2, 0.3, -0.2], [0, 0.1, 0.9, -0.4], [0.3, 0.05, 0.02, -1.7]] as typeof camera.tetrad };
    const v = setFlatView(createFlatView(), skew, frameAt(), 800, 600);
    const dots = [v.rx * v.ux + v.ry * v.uy + v.rz * v.uz, v.rx * v.fx + v.ry * v.fy + v.rz * v.fz, v.ux * v.fx + v.uy * v.fy + v.uz * v.fz];
    for (const d of dots) expect(Math.abs(d)).toBeLessThan(1e-14);
    for (const n of [Math.hypot(v.rx, v.ry, v.rz), Math.hypot(v.ux, v.uy, v.uz), Math.hypot(v.fx, v.fy, v.fz)]) expect(n).toBeCloseTo(1, 14);
    // Forward is the leg kept exactly.
    expect(v.fz / v.fx).toBeCloseTo(-1.7 / 0.05, 10);

    const lost = { ...camera, tetrad: [camera.tetrad[0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]] as typeof camera.tetrad };
    const w = setFlatView(createFlatView(), lost, { origin: [0, 0, 0], unit: 0, holeId: null }, 0, 0);
    for (const x of Object.values(w)) {
      if (x instanceof Float64Array) for (const y of x) expect(Number.isFinite(y)).toBe(true);
      else expect(Number.isFinite(x)).toBe(true);
    }
    expect(w.unit).toBe(1);
    // With the legs lost, the camera's optics fall back to the flat view: a point stays where it is.
    const out = [0, 0, 0];
    apparentRel(w, 3, -4, 12, out);
    out.forEach((v, i) => expect(v).toBeCloseTo([3, -4, 12][i]!, 12));
  });

  it('projects the point straight ahead to the middle and the edges of the field to the edges', () => {
    const view = setFlatView(createFlatView(), makeCamera([0, 0, 0]), frameAt(), 1000, 500);
    const out = [0, 0, 0];
    expect(projectRel(view, 0, 0, -10, out)).toBe(true);
    expect(out).toEqual([500, 250, 10]);
    expect(projectRel(view, 10 * view.tanX, 10 * view.tanY, -10, out)).toBe(true);
    expect(out[0]).toBeCloseTo(1000, 9);
    expect(out[1]).toBeCloseTo(500, 9);
    expect(projectRel(view, 0, 0, 10, out)).toBe(false);
    expect(projectRel(view, 1, 1, 0, out)).toBe(false);
  });

  it('gives the size of a sphere on screen from the cone of lines of sight that touch it', () => {
    const view = setFlatView(createFlatView(), makeCamera([0, 0, 0]), frameAt(), 1000, 500);
    // tan of the angular radius is R / sqrt(d^2 - R^2).
    expect(apparentRadiusPx(view, 3, 5)).toBeCloseTo(view.focal * (3 / 4), 10);
    expect(apparentRadiusPx(view, 1, 1e6)).toBeCloseTo(view.focal * 1e-6, 12);
    expect(apparentRadiusPx(view, 5, 5)).toBe(0);
    expect(apparentRadiusPx(view, 0, 5)).toBe(0);
  });

  it('equals the difference of two render positions, with the frame origin cancelled', () => {
    const frame = frameAt([1e9, -2e9, 3e9], 4e6);
    const camera = makeCamera([1e9 + 5e7, -2e9, 3e9 + 1e7]);
    const view = setFlatView(createFlatView(), camera, frame, 800, 600);
    const p: [number, number, number] = [1e9 + 6e7, -2e9 + 3e6, 3e9];
    const rel = [0, 0, 0];
    relToCamera(view, p[0], p[1], p[2], rel);
    const a = toRender(frame, p);
    const b = toRender(frame, camera.pos);
    for (let c = 0; c < 3; c++) expect(rel[c]).toBeCloseTo(a[c]! - b[c]!, 9);
  });

  it('keeps a planet 40 au from the origin steady seen from 1,000 km, where Float32 positions could not', () => {
    // Neptune's distance, a frame centred on a one-solar-mass hole, a camera 1,000 km from a point on the planet.
    const au = AU_M / SIM_LENGTH_M;
    const km = 1000 / SIM_LENGTH_M;
    const frame = frameAt([0, 0, 0], 1);
    const camera = makeCamera([40 * au, 0, 0]);
    const view = setFlatView(createFlatView(), camera, frame, 1920, 1080);
    const point: [number, number, number] = [40 * au + 600 * km, 300 * km, -740 * km];
    const rel = new Float32Array(3);
    relToCamera(view, point[0], point[1], point[2], rel);
    // Camera-relative, then Float32: good to a part in ten million of 1,000 km, about ten centimetres.
    expect(Math.abs(rel[0]! - 600 * km)).toBeLessThan(1e-4);
    expect(Math.abs(rel[1]! - 300 * km)).toBeLessThan(1e-4);
    expect(Math.abs(rel[2]! + 740 * km)).toBeLessThan(1e-4);
    // The other order, Float32 first: at 4e9 render units a Float32 steps by 256, so the same
    // point lands hundreds of units (hundreds of kilometres) off. This is the shaking the view prevents.
    const wrong = Math.fround(toRender(frame, point)[0]) - Math.fround(toRender(frame, camera.pos)[0]);
    expect(Math.abs(wrong - 600 * km)).toBeGreaterThan(50);
  });

  it('scales lines with the picture and falls back to 1 without a canvas', () => {
    expect(pixelScale({ clientWidth: 800 }, 1600)).toBe(2);
    expect(pixelScale({ clientWidth: 800 }, 80000)).toBe(4);
    expect(pixelScale({}, 1600)).toBe(1);
    expect(pixelScale(null, 1600)).toBe(1);
  });
});

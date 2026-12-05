// What the lens shader is told about disks and nearby bodies, the exposure, and the shift of a
// body's light.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { MAX_HOLES, MAX_SPHERES, type DiskSpec } from '../../../src/contracts/physics';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type BodyMeta, type SimSnapshot } from '../../../src/contracts/sim';
import { T_EFF_SUN_K } from '../../../src/contracts/units';
import { blackbodyRadiance } from '../../../src/physics/disk/blackbody';
import { DISK_PATTERN_PHASE_FLOATS, diskModulationPhase } from '../../../src/physics/disk/modulation';
import { DISK_PARAM_FLOATS, diskShaderParams, pageThorneFluxNorm } from '../../../src/physics/disk/params';
import { diskRedshift } from '../../../src/physics/disk/redshift';
import { STAR_SUN_RADIANCE, starDisplayScale } from '../../../src/render/bodies/appearance';
import { LENS } from '../../../src/render/lens/constants';
import { LENS_SCENE_UNIFORMS } from '../../../src/render/lens/lens.glsl';
import { createLensSceneData, diskDisplayScale, diskLogExposure, lensSceneValues, packLensDisks, packLensFrames, packLensSpheres, skyLod, starLogExposure } from '../../../src/render/lens/scene';
import { lensSetup } from '../../../src/render/lens/setup';
import { bodyRedshift } from '../../../src/render/lens/shift';
import { EQUATORIAL_TO_ECLIPTIC } from '../../../src/render/sky/frame';
import { cameraAt, holeAt } from './helpers';

const OPTIONS = { aspect: 1, lensHeight: 720, farLimitM: 30 };
const DISK: DiskSpec = { mdot: 0.1, outer: 20, displayKelvin: 4500 };
const VIEW = { trueColour: false, diskTexture: true };
const luminance = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

const meta = (id: string, kind: BodyMeta['kind'], temperature: number | null = null, color: string | null = null): BodyMeta => ({ id, kind, name: id, color, disk: null, temperature, polytrope: null, type: null, piloted: false, ghost: false });

function snapshotOf(bodies: { meta: BodyMeta; pos: Vec3; vel?: Vec3; mass?: number; radius?: number }[]): SimSnapshot {
  const state = new Float64Array(bodies.length * BODY_STRIDE);
  bodies.forEach((b, i) => {
    state.set(b.pos, i * BODY_STRIDE + OFF_POS);
    state.set(b.vel ?? [0, 0, 0], i * BODY_STRIDE + OFF_VEL);
    state[i * BODY_STRIDE + OFF_MASS] = b.mass ?? 0;
    state[i * BODY_STRIDE + OFF_RADIUS] = b.radius ?? 0;
  });
  return { t: 0, rev: 1, n: bodies.length, state, meta: bodies.map((b) => b.meta), events: [], warpAchieved: 0, limiter: 'none', diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras: {} };
}

describe('the exposure', () => {
  it('draws the hottest ring of a disk at the peak radiance, and a hotter surface brighter', () => {
    const log = diskLogExposure(4500);
    // The table's colours have luminance 1 by the exact sRGB matrix; these rounded weights are good to 1e-4.
    expect(luminance(blackbodyRadiance(4500, log))).toBeCloseTo(LENS.peakRadiance, 3);
    expect(luminance(blackbodyRadiance(1.3 * 4500, log))).toBeGreaterThan(2 * LENS.peakRadiance);
    // Whatever the disk is shown at, the result fits a half-float target with room to spare.
    for (const kelvin of [2000, 4500, 1e5, 1e7]) {
      expect(luminance(blackbodyRadiance(2 * kelvin, diskLogExposure(kelvin)))).toBeLessThan(6e4);
      expect(Number.isFinite(diskLogExposure(kelvin))).toBe(true);
    }
    expect(diskLogExposure(0)).toBe(starLogExposure());
    expect(diskLogExposure(Number.NaN)).toBe(starLogExposure());
  });

  it('gives a star the bodies layer\'s scale: the Sun\'s surface at its radiance', () => {
    expect(luminance(blackbodyRadiance(T_EFF_SUN_K, starLogExposure()))).toBeCloseTo(STAR_SUN_RADIANCE, 3);
  });
});

describe('packLensDisks', () => {
  const hole = holeAt([0, 0, 0.6], 10);
  const setup = lensSetup(cameraAt([hole], 400, 1.3, 300), [hole], OPTIONS);

  it('writes the disk module\'s sixteen floats for each hole with a disk and zeros for one without', () => {
    const out = createLensSceneData();
    const hottest = packLensDisks(out, setup, [{ hole, disk: DISK }], VIEW, 1234);
    const p = diskShaderParams(DISK, hole);
    expect(hottest).toBe(4500);
    expect(out.disk[0]).toBeCloseTo(0.6, 6);
    expect(out.disk[1]).toBeCloseTo(p.inner, 5);
    expect(out.disk[2]).toBe(20);
    expect(out.disk[3]).toBe(4500);
    expect(out.disk[12]).toBeGreaterThan(0);
    expect(out.disk.length).toBe(DISK_PARAM_FLOATS * MAX_HOLES);
    expect(out.logExposure).toBe(diskLogExposure(4500));
    // The fine structure's phases (plan T03 Rev 2), in the hole's own M: time 1234 over mass 10.
    expect(out.diskPhase.length).toBe(DISK_PATTERN_PHASE_FLOATS * MAX_HOLES);
    expect(Array.from(out.diskPhase.slice(0, DISK_PATTERN_PHASE_FLOATS))).toEqual(Array.from(Float32Array.from(diskModulationPhase(123.4))));
    // The display view carries its brightness scale: the disk's total brightness, on the disk's own scale.
    expect(out.disk[13]).toBeCloseTo(diskDisplayScale(p), 3);

    packLensDisks(out, setup, [{ hole, disk: null }], VIEW, 0);
    expect(Array.from(out.disk.slice(0, 16)).every((x) => x === 0)).toBe(true);
    expect(out.logExposure).toBe(starLogExposure());
  });

  it('shows a change of accretion rate in the display view (plan T03 Rev 3)', () => {
    const at = (mdot: number): Float32Array => {
      const out = createLensSceneData();
      packLensDisks(out, setup, [{ hole, disk: { ...DISK, mdot } }], VIEW, 0);
      return out.disk;
    };
    const ref = at(0.1);
    const flare = at(10);
    // A hundred times the rate: a hundred times the brightness, the fourth root of it in temperature.
    expect(flare[13]! / ref[13]!).toBeCloseTo(100, 3);
    expect(flare[3]! / ref[3]!).toBeCloseTo(100 ** 0.25, 5);
    expect(ref[3]).toBe(4500);
  });

  it('follows the view: true colour shows the real temperature without the pattern, and the pattern can be switched off', () => {
    const out = createLensSceneData();
    const hottest = packLensDisks(out, setup, [{ hole, disk: DISK }], { trueColour: true, diskTexture: true }, 0);
    expect(hottest).toBeCloseTo(diskShaderParams({ ...DISK, displayKelvin: null }, hole).truePeakKelvin, 0);
    expect(hottest).toBeGreaterThan(1e5);
    expect(out.disk[12]).toBe(0);
    expect(out.disk[13]).toBe(0);
    packLensDisks(out, setup, [{ hole, disk: DISK }], { trueColour: false, diskTexture: false }, 0);
    expect(out.disk[12]).toBe(0);
    expect(out.disk[3]).toBe(4500);
  });

});

describe('diskDisplayScale', () => {
  const faceOnPeak = (spin: number, outer = 40): number => {
    const p = diskShaderParams({ mdot: 0.1, outer, displayKelvin: 5500 }, holeAt([0, 0, spin], 10));
    const scale = diskDisplayScale(p);
    // Brute force on a finer grid than the function's own: the brightest ring seen along the axis.
    let best = 0;
    for (let i = 0; i <= 20000; i++) {
      const r = p.inner + ((p.outer - p.inner) * i) / 20000;
      best = Math.max(best, pageThorneFluxNorm(r, p.spin, p.roots, p.coef) * diskRedshift(r, p.spin, 0) ** 4);
    }
    return scale * best;
  };

  it('draws the brightest ring seen face-on at the face-on radiance, whatever the spin', () => {
    for (const spin of [0, 0.5, 0.9, 0.998]) expect(faceOnPeak(spin)).toBeCloseTo(LENS.faceOnRadiance, 3);
    // A disk cut off inside its natural peak too.
    expect(faceOnPeak(0.5, 6)).toBeCloseTo(LENS.faceOnRadiance, 3);
  });

  it('lifts the disk of a fast-spinning hole, whose hottest ring is dimmed by the pull', () => {
    const scaleOf = (spin: number): number => diskDisplayScale(diskShaderParams({ mdot: 0.1, outer: 40, displayKelvin: 5500 }, holeAt([0, 0, spin], 10)));
    // Seen along the axis, g = 1/u^t (Bardeen, Press and Teukolsky 1972, eq. 2.12 and 2.13, with
    // b = 0). At spin 0.998 the hottest ring is near 3.5 M, deep in the pull, against 11 M at
    // spin 0, so the same face-on brightness needs a scale many times larger (measured: about 20).
    expect(scaleOf(0)).toBeGreaterThan(0);
    expect(scaleOf(0.998) / scaleOf(0)).toBeGreaterThan(10);
    expect(diskDisplayScale({ spin: 0, inner: 6, outer: 6, roots: [0, 0, 0, 0], coef: [0, 0, 0, 0] })).toBe(0);
  });
});

describe('packLensSpheres', () => {
  const hole = holeAt([0, 0, 0.5], 10);
  const camera = cameraAt([hole], 600, 1.2, 400);
  const setup = lensSetup(camera, [hole], OPTIONS);
  const snapshot = snapshotOf([
    { meta: meta('hole', 'blackhole'), pos: [0, 0, 0], mass: 10 },
    { meta: meta('star', 'star', 9000), pos: [150, 0, 0], vel: [0, 0.2, 0], mass: 1e-5, radius: 12 },
    { meta: meta('planet', 'planet', null, '#ff8040'), pos: [0, 220, 30], mass: 1e-9, radius: 5 },
    { meta: meta('probe', 'probe'), pos: [50, 50, 0] },
  ]);

  it('puts stars and planets in lens coordinates, in units of the hole\'s mass', () => {
    const out = createLensSceneData();
    expect(packLensSpheres(out, setup, snapshot, [1, 2, 3], camera)).toBe(2);
    expect(out.sphereCount).toBe(2);
    expect(Array.from(out.sphere.slice(0, 4)).map((x) => +x.toFixed(4))).toEqual([15, 0, 0, 1.2]);
    expect(out.sphere[4 + 1]).toBeCloseTo(22, 5);
    expect(out.sphere[4 + 3]).toBeCloseTo(0.5, 6);
    // The star: kind 0, its temperature, a clock running slow by its speed and the hole's pull.
    expect(out.sphereKind[0]).toBe(0);
    expect(out.sphereKind[1]).toBe(9000);
    expect(out.sphereKind[2]).toBeGreaterThan(1 / Math.sqrt(1 - 0.04));
    expect(out.sphereKind[2]).toBeLessThan(1.2);
    expect(out.sphereVel[1]).toBeCloseTo(0.2, 6);
    expect(out.sphere.length).toBe(4 * MAX_SPHERES);
  });

  it('carries the display-view factor of a star in w, 1 in true colour, as the bodies layer applies it (Rev 10)', () => {
    const out = createLensSceneData();
    packLensSpheres(out, setup, snapshot, [1, 2], camera);
    expect(out.sphereKind[3]).toBe(1);
    packLensSpheres(out, setup, snapshot, [1, 2], camera, true);
    expect(out.sphereKind[3]).toBeCloseTo(starDisplayScale(9000), 6);
    expect(out.sphereKind[3]).toBeLessThan(1);
  });

  it('gives a planet its own colour, a lamp and the lamp\'s tint, as the bodies layer does', () => {
    const out = createLensSceneData();
    packLensSpheres(out, setup, snapshot, [1, 2], camera);
    expect(out.sphereKind[4]).toBe(1);
    // '#ff8040' as linear light: red 1, green about 0.216, blue about 0.051.
    expect(out.sphereColour[4]).toBeCloseTo(1, 6);
    expect(out.sphereColour[5]).toBeCloseTo(0.2159, 3);
    expect(out.sphereColour[6]).toBeCloseTo(0.0513, 3);
    // Lit by the star: the unit vector from the planet towards it.
    const want = [150, -220, -30].map((c) => c / Math.hypot(150, 220, 30));
    for (let i = 0; i < 3; i++) expect(out.sphereLight[4 + i]).toBeCloseTo(want[i]!, 5);
    expect(out.sphereLight[7]).toBe(1);
    // A star at 9,000 K is blue-white: more blue than red in its tint, the largest channel 1.
    expect(Math.max(out.sphereTint[4]!, out.sphereTint[5]!, out.sphereTint[6]!)).toBeCloseTo(1, 6);
    expect(out.sphereTint[6]).toBeGreaterThan(out.sphereTint[4]!);
  });

  it('lights a planet with no lamp from over the camera\'s shoulder, and skips bodies it cannot draw', () => {
    const alone = snapshotOf([
      { meta: meta('hole', 'blackhole'), pos: [0, 0, 0], mass: 10 },
      { meta: meta('planet', 'planet'), pos: [0, 220, 30], mass: 1e-9, radius: 5 },
      { meta: { ...meta('ghost', 'star', 5000), ghost: true }, pos: [100, 0, 0], radius: 5 },
      { meta: meta('flat', 'star', 5000), pos: [100, 100, 0], radius: 0 },
    ]);
    const out = createLensSceneData();
    expect(packLensSpheres(out, setup, alone, [1, 2, 3, 99], camera)).toBe(1);
    expect(out.sphereLight[3]).toBe(1);
    expect(Math.hypot(out.sphereLight[0]!, out.sphereLight[1]!, out.sphereLight[2]!)).toBeCloseTo(1, 5);
  });

  it('never takes more than MAX_SPHERES', () => {
    const many = snapshotOf([{ meta: meta('hole', 'blackhole'), pos: [0, 0, 0], mass: 10 }, ...Array.from({ length: 12 }, (_, i) => ({ meta: meta(`s${i}`, 'star' as const, 5000), pos: [100 + 10 * i, 0, 0] as Vec3, radius: 3 }))]);
    const out = createLensSceneData();
    expect(packLensSpheres(out, setup, many, Array.from({ length: 12 }, (_, i) => i + 1), camera)).toBe(MAX_SPHERES);
  });
});

describe('frames and the sky', () => {
  it('turns a lens direction to the sky cube\'s axes: back to the scene with the hole\'s rotation, then into the cube with the sky\'s', () => {
    const hole = holeAt([0.3, 0.2, 0.5]);
    const setup = lensSetup(cameraAt([hole], 50, 1, 30), [hole], OPTIONS);
    const out = createLensSceneData();
    packLensFrames(out, setup, EQUATORIAL_TO_ECLIPTIC);
    // The hole's spin axis is +z in lens axes.
    const m = out.sceneFromLens;
    const axisScene = [m[2]!, m[5]!, m[8]!];
    const n = Math.hypot(0.3, 0.2, 0.5);
    expect(axisScene[0]).toBeCloseTo(0.3 / n, 6);
    expect(axisScene[1]).toBeCloseTo(0.2 / n, 6);
    expect(axisScene[2]).toBeCloseTo(0.5 / n, 6);
    // And in the cube's axes it is the transpose of the sky's matrix applied to that.
    const s = out.skyFromLens;
    const axisSky = [s[2]!, s[5]!, s[8]!];
    const e = EQUATORIAL_TO_ECLIPTIC;
    for (let i = 0; i < 3; i++) expect(axisSky[i]).toBeCloseTo(e[i]! * axisScene[0]! + e[3 + i]! * axisScene[1]! + e[6 + i]! * axisScene[2]!, 6);
    // Without a sky the cube's axes are the scene's.
    packLensFrames(out, setup, null);
    expect(Array.from(out.skyFromLens)).toEqual(Array.from(out.sceneFromLens));
  });

  it('picks the mip level at which a lens pixel covers a texel', () => {
    // 60 degrees over 1,440 rows is 0.8 mrad a pixel; a 2,048 cube has 0.98 mrad texels: level 0.
    expect(skyLod(Math.tan(Math.PI / 6), 1440, 2048)).toBe(0);
    // A quarter of the rows: two levels up, less the same fraction.
    expect(skyLod(Math.tan(Math.PI / 6), 360, 2048)).toBeCloseTo(Math.log2((2 * Math.tan(Math.PI / 6)) / 360 / (2 / 2048)), 9);
    expect(skyLod(Number.NaN, 0, 0)).toBe(0);
  });

  it('names every scene uniform', () => {
    const values = lensSceneValues(createLensSceneData(), {});
    for (const key of ['disk', 'diskPhase', 'logExposure', 'logExposureStar', 'sphereCount', 'sphere', 'sphereKind', 'sphereVel', 'sphereLight', 'sphereColour', 'sphereTint', 'sphereAxis', 'skyFromLens', 'sceneFromLens'] as const) {
      expect(values[LENS_SCENE_UNIFORMS[key]]).toBeDefined();
    }
  });
});

describe('bodyRedshift', () => {
  const hole = holeAt([0, 0, 0], 1);

  it('is sqrt(1 - 2M/r) for a body at rest seen from far away', () => {
    // The gravitational redshift of a static source in Schwarzschild (Misner, Thorne and
    // Wheeler 1973, eq 25.26 with the static observer's clock rate; the Kerr module's
    // properTimeRate pins the same number).
    const far = cameraAt([hole], 1e6, 1.1, 100);
    for (const r of [40, 100, 1000]) {
      const g = bodyRedshift(far, [hole], [0, r, 0], [0, 0, 0]);
      expect(g).toBeCloseTo(Math.sqrt(1 - 2 / r), 4);
    }
  });

  it('is the Doppler factor for a body moving along the line of sight far from any hole', () => {
    // g = sqrt(1 - v^2) / (1 + v) receding, / (1 - v) approaching (special relativity).
    const far = cameraAt([hole], 1e7, Math.PI / 2, 100);
    // The camera is on +x and so is the body, so +x is towards the camera.
    const away = bodyRedshift(far, [hole], [5e5, 0, 0], [-0.3, 0, 0]);
    const towards = bodyRedshift(far, [hole], [5e5, 0, 0], [0.3, 0, 0]);
    expect(away).toBeCloseTo(Math.sqrt(1 - 0.09) / 1.3, 3);
    expect(towards).toBeCloseTo(Math.sqrt(1 - 0.09) / 0.7, 3);
  });

  it('is 1 with no hole and no motion, and finite for nonsense', () => {
    const cam = cameraAt([], 100, 1, 50);
    expect(bodyRedshift(cam, [], [0, 0, 0], [0, 0, 0])).toBeCloseTo(1, 12);
    expect(bodyRedshift(cam, [], cam.pos, [0, 0, 0])).toBe(1);
    expect(Number.isFinite(bodyRedshift(cam, [hole], [0, 3, 0], [0.99, 0.99, 0]))).toBe(true);
  });
});

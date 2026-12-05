// What the lens shader is told about the things a ray can meet (plan T04): each hole's disk,
// the nearby stars and planets drawn as spheres, and the exposure of the blackbody colours.
// Pure and Float64 until the last step.
//
// The one thing to know before changing anything: the disk's brightness scale is set here, not
// in the disk module. In the display view each disk's brightest ring as seen from far along its
// axis is drawn at `LENS.faceOnRadiance` (`diskDisplayScale`); in true colour the hottest ring
// of the brightest disk, seen without any shift, is drawn at `LENS.peakRadiance`. Every ratio
// inside a disk is the physics of plan T03. Stars and planets use the bodies layer's scale and look (plan T16), so a body that
// crosses into the lens zone does not change as it does.
import { mat3MulVec, sub, scale, type Mat3, type Vec3 } from '../../contracts/math';
import { MAX_HOLES, MAX_SPHERES, type DiskSpec, type HoleParams } from '../../contracts/physics';
import { type CameraState } from '../../contracts/render';
import { type ViewSettings } from '../../contracts/scene';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type SimSnapshot } from '../../contracts/sim';
import { T_EFF_SUN_K } from '../../contracts/units';
import { blackbodyLookup } from '../../physics/disk/blackbody';
import { displayBrightness } from '../../physics/disk/flux';
import { DISK_PATTERN_PHASE_FLOATS, diskModulationPhase } from '../../physics/disk/modulation';
import { DISK_PARAM_FLOATS, diskParamsInto, diskShaderParams, pageThorneFluxNorm, type DiskShaderParams } from '../../physics/disk/params';
import { diskRedshift } from '../../physics/disk/redshift';
import { STAR_SUN_RADIANCE, bodyTint, planetLook, starDisplayScale } from '../bodies/appearance';
import { lampOf } from '../bodies/pack';
import { createFlatView, setFlatView } from '../bodies/view';
import { LENS } from './constants';
import { LENS_SCENE_UNIFORMS } from './lens.glsl';
import { type LensSetup } from './setup';
import { bodyClockRate } from './shift';

/** A hole of the scene with its disk, as `holesOf` gives it. */
export interface LensHoleInput {
  readonly hole: HoleParams;
  readonly disk: DiskSpec | null;
}

/** The arrays behind the scene uniforms. Made once and refilled every frame. */
export interface LensSceneData {
  readonly disk: Float32Array;
  readonly diskPhase: Float32Array;
  /** Per hole: spin, inner edge, outer edge and the display scale worked out for them, so it is found once, not every frame. */
  readonly diskScaleCache: Float64Array;
  logExposure: number;
  logExposureStar: number;
  sphereCount: number;
  readonly sphere: Float32Array;
  readonly sphereKind: Float32Array;
  readonly sphereVel: Float32Array;
  readonly sphereLight: Float32Array;
  readonly sphereColour: Float32Array;
  readonly sphereTint: Float32Array;
  readonly sphereAxis: Float32Array;
  readonly skyFromLens: Float32Array;
  readonly sceneFromLens: Float32Array;
}

export function createLensSceneData(): LensSceneData {
  const four = (): Float32Array => new Float32Array(4 * MAX_SPHERES);
  return {
    disk: new Float32Array(DISK_PARAM_FLOATS * MAX_HOLES),
    diskPhase: new Float32Array(DISK_PATTERN_PHASE_FLOATS * MAX_HOLES),
    diskScaleCache: new Float64Array(4 * MAX_HOLES),
    logExposure: 0,
    logExposureStar: starLogExposure(),
    sphereCount: 0,
    sphere: four(),
    sphereKind: four(),
    sphereVel: four(),
    sphereLight: four(),
    sphereColour: four(),
    sphereTint: four(),
    sphereAxis: four(),
    skyFromLens: new Float32Array(9),
    sceneFromLens: new Float32Array(9),
  };
}

/**
 * The log exposure at which a star's surface has the bodies layer's radiance: the Sun's surface
 * at `STAR_SUN_RADIANCE`, other temperatures by the blackbody table.
 */
export function starLogExposure(): number {
  return blackbodyLookup(T_EFF_SUN_K)[3] - Math.log(STAR_SUN_RADIANCE);
}

/**
 * The log exposure of the disks: the natural log of the luminance that is drawn as radiance 1,
 * chosen so that the hottest ring on screen has `LENS.peakRadiance` when its light is not
 * shifted. Without a disk the stars' exposure is returned, so the number is always finite.
 */
export function diskLogExposure(shownPeakKelvin: number): number {
  if (!(shownPeakKelvin > 0) || !Number.isFinite(shownPeakKelvin)) return starLogExposure();
  return blackbodyLookup(shownPeakKelvin)[3] - Math.log(LENS.peakRadiance);
}

/** Radii sampled, evenly in log r from the inner to the outer edge, to find a disk's brightest ring seen face-on. */
const FACE_ON_SAMPLES = 256;

/**
 * The display view's brightness scale of one disk: the factor on `flux g^4` (flux relative to
 * the disk's hottest ring) that draws its brightest ring, seen from far along its axis, at
 * `LENS.faceOnRadiance`. Seen that way a photon leaves with no angular momentum about the axis,
 * so g = 1/u^t of the gas (`diskRedshift` with b = 0, plan T03), which is what dims the inner
 * disk of a fast-spinning hole. Any view then differs from that one by the physics alone. Zero
 * for a disk with no light.
 */
export function diskDisplayScale(p: Pick<DiskShaderParams, 'spin' | 'inner' | 'outer' | 'roots' | 'coef'>): number {
  if (!(p.outer > p.inner) || !(p.inner > 0)) return 0;
  const span = Math.log(p.outer / p.inner);
  let best = 0;
  for (let i = 0; i <= FACE_ON_SAMPLES; i++) {
    const r = p.inner * Math.exp((span * i) / FACE_ON_SAMPLES);
    const g = diskRedshift(r, p.spin, 0);
    const v = pageThorneFluxNorm(r, p.spin, p.roots, p.coef) * g * g * g * g;
    if (v > best) best = v;
  }
  return best > 0 && Number.isFinite(best) ? LENS.faceOnRadiance / best : 0;
}

/** `diskDisplayScale` for hole slot k, worked out again only when the disk's spin or edges changed. */
function cachedDisplayScale(cache: Float64Array, k: number, p: DiskShaderParams): number {
  const o = 4 * k;
  if (cache[o] !== p.spin || cache[o + 1] !== p.inner || cache[o + 2] !== p.outer || !(cache[o + 3]! > 0)) {
    cache[o] = p.spin;
    cache[o + 1] = p.inner;
    cache[o + 2] = p.outer;
    cache[o + 3] = diskDisplayScale(p);
  }
  return cache[o + 3]!;
}

/** A rotation matrix (row-major) transposed into a Float32Array. */
function transposeInto(out: Float32Array, m: Mat3): void {
  out[0] = m[0];
  out[1] = m[3];
  out[2] = m[6];
  out[3] = m[1];
  out[4] = m[4];
  out[5] = m[7];
  out[6] = m[2];
  out[7] = m[5];
  out[8] = m[8];
}

/**
 * Fill the disks of the uploaded holes. `inputs` are the scene's holes in the order the set-up
 * took them (heaviest first, positive masses, at most MAX_HOLES). `time` is simulation time.
 * Returns the hottest temperature any disk is shown at, or 0.
 */
export function packLensDisks(out: LensSceneData, setup: LensSetup, inputs: readonly LensHoleInput[], view: Pick<ViewSettings, 'trueColour' | 'diskTexture'>, time: number): number {
  out.disk.fill(0);
  out.diskPhase.fill(0);
  let hottest = 0;
  const n = Math.min(inputs.length, setup.holes.length, MAX_HOLES);
  for (let k = 0; k < n; k++) {
    const input = inputs[k]!;
    if (!input.disk || !(input.disk.outer > 0)) continue;
    const spec: DiskSpec = view.trueColour ? { ...input.disk, displayKelvin: null } : input.disk;
    const params = diskShaderParams(spec, input.hole);
    if (!(params.outer > params.inner) || !(params.shownPeakKelvin > 0)) continue;
    diskParamsInto(out.disk, DISK_PARAM_FLOATS * k, params);
    if (!view.diskTexture) out.disk[DISK_PARAM_FLOATS * k + 12] = 0;
    // Float 13 (unused by the disk module): the display view's brightness scale, whose brightness
    // is the disk's total brightness (`diskDisplayScale`, always above 0); 0 for true colour,
    // which is the visible band of the real temperature.
    // Since Rev 5 the scale also follows the accretion rate (plan T03 Rev 3): a disk fed at
    // DISPLAY_REFERENCE_MDOT draws its face-on brightest ring at LENS.faceOnRadiance, and one fed
    // faster or slower is brighter or dimmer in proportion, so a flare shows.
    out.disk[DISK_PARAM_FLOATS * k + 13] = spec.displayKelvin === null ? 0 : cachedDisplayScale(out.diskScaleCache, k, params) * displayBrightness(spec);
    hottest = Math.max(hottest, params.shownPeakKelvin);
    // The pattern's clock runs in the hole's own M; simulation time is in the same length unit as its mass.
    diskModulationPhase(time / input.hole.mass, out.diskPhase, DISK_PATTERN_PHASE_FLOATS * k);
  }
  out.logExposure = diskLogExposure(hottest);
  return hottest;
}

/** Colour of the light on a planet whose lamp is a hole's disk: the bodies layer's value (its pack.ts keeps it private). */
const DISK_LIGHT: readonly [number, number, number] = [1, 0.95, 0.88];
const tint = new Float32Array(3);
const flat = createFlatView();
const NO_FRAME = { origin: [0, 0, 0] as Vec3, unit: 1, holeId: null };

/**
 * Fill the spheres: the stars and planets at the snapshot indices in `indices` (the pipeline's
 * `lensSpheres`), in lens coordinates, with the look the bodies layer gives them. Rev 10: a star's
 * `sphereKind` w is the factor on its surface radiance: `starDisplayScale(T)` when `display` is true
 * (the display view), 1 in true colour, exactly as the bodies layer's `packBodies` applies it.
 */
export function packLensSpheres(out: LensSceneData, setup: LensSetup, snapshot: SimSnapshot, indices: readonly number[], camera: Pick<CameraState, 'pos' | 'tetrad'>, display = false): number {
  const s = snapshot.state;
  setFlatView(flat, camera as CameraState, NO_FRAME, 1, 1);
  let count = 0;
  for (const i of indices) {
    if (count >= MAX_SPHERES) break;
    const meta = snapshot.meta[i];
    if (!meta || (meta.kind !== 'star' && meta.kind !== 'planet') || meta.ghost) continue;
    const k = i * BODY_STRIDE;
    const pos: Vec3 = [s[k + OFF_POS] ?? 0, s[k + OFF_POS + 1] ?? 0, s[k + OFF_POS + 2] ?? 0];
    const vel: Vec3 = [s[k + OFF_VEL] ?? 0, s[k + OFF_VEL + 1] ?? 0, s[k + OFF_VEL + 2] ?? 0];
    const radius = (s[k + OFF_RADIUS] ?? 0) / setup.unit;
    if (!(radius > 0) || !pos.every(Number.isFinite) || !vel.every(Number.isFinite)) continue;
    const x = scale(mat3MulVec(setup.rot, sub(pos, setup.origin)), 1 / setup.unit);
    const v = mat3MulVec(setup.rot, vel);
    const rate = bodyClockRate(setup, x, v);
    const o = 4 * count;
    out.sphere[o] = x[0];
    out.sphere[o + 1] = x[1];
    out.sphere[o + 2] = x[2];
    out.sphere[o + 3] = radius;
    out.sphereVel[o] = v[0];
    out.sphereVel[o + 1] = v[1];
    out.sphereVel[o + 2] = v[2];
    out.sphereVel[o + 3] = 0;
    out.sphereKind[o] = meta.kind === 'star' ? 0 : 1;
    const kelvin = meta.temperature !== null && meta.temperature > 0 ? meta.temperature : T_EFF_SUN_K;
    out.sphereKind[o + 1] = kelvin;
    out.sphereKind[o + 2] = 1 / Math.max(rate, 0.02);
    out.sphereKind[o + 3] = meta.kind === 'star' ? (display ? starDisplayScale(kelvin) : 1) : 0;
    out.sphereLight.fill(0, o, o + 4);
    out.sphereColour.fill(0, o, o + 4);
    out.sphereTint.fill(1, o, o + 4);
    out.sphereAxis.fill(0, o, o + 4);
    out.sphereAxis[o + 2] = 1;
    if (meta.kind === 'planet') {
      const look = planetLook(meta.id, s[k + OFF_MASS] ?? 0, meta.color);
      out.sphereColour.set(look.base, o);
      out.sphereAxis.set(look.axis, o);
      out.sphereKind[o + 3] = look.seed;
      out.sphereVel[o + 3] = look.banded ? 1 : 0;
      // The lamp, its colour and the light with no lamp are the bodies layer's choices (pack.ts there).
      const lamp = lampOf(snapshot, i);
      let lx = -0.6 * flat.fx + 0.55 * flat.ux - 0.55 * flat.rx;
      let ly = -0.6 * flat.fy + 0.55 * flat.uy - 0.55 * flat.ry;
      let lz = -0.6 * flat.fz + 0.55 * flat.uz - 0.55 * flat.rz;
      if (lamp >= 0) {
        const h = lamp * BODY_STRIDE;
        lx = (s[h + OFF_POS] ?? 0) - pos[0];
        ly = (s[h + OFF_POS + 1] ?? 0) - pos[1];
        lz = (s[h + OFF_POS + 2] ?? 0) - pos[2];
        const lampMeta = snapshot.meta[lamp]!;
        if (lampMeta.kind === 'star') {
          bodyTint(lampMeta.id, 'star', null, lampMeta.temperature, tint);
          out.sphereTint.set(tint, o);
        } else {
          out.sphereTint[o] = DISK_LIGHT[0];
          out.sphereTint[o + 1] = DISK_LIGHT[1];
          out.sphereTint[o + 2] = DISK_LIGHT[2];
        }
      }
      const len = Math.hypot(lx, ly, lz);
      if (len > 0 && Number.isFinite(len)) {
        out.sphereLight[o] = lx / len;
        out.sphereLight[o + 1] = ly / len;
        out.sphereLight[o + 2] = lz / len;
        out.sphereLight[o + 3] = 1;
      }
    }
    count++;
  }
  out.sphereCount = count;
  return count;
}

/** The rotations the shader needs: lens axes to the sky cube's axes, and lens axes to the scene's. */
export function packLensFrames(out: LensSceneData, setup: LensSetup, skyToSim: Mat3 | null): void {
  transposeInto(out.sceneFromLens, setup.rot);
  if (!skyToSim) {
    out.skyFromLens.set(out.sceneFromLens);
    return;
  }
  // sky = transpose(skyToSim) * scene, scene = transpose(rot) * lens; written row-major.
  const a = skyToSim;
  const r = setup.rot;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      // (a^T r^T)[i][j] = sum_m a[m][i] r[j][m]
      out.skyFromLens[3 * i + j] = a[i]! * r[3 * j]! + a[3 + i]! * r[3 * j + 1]! + a[6 + i]! * r[3 * j + 2]!;
    }
  }
}

/** The mip level of the sky cube at which one lens pixel covers about one texel. */
export function skyLod(tanHalfFovY: number, lensHeight: number, cubeSize: number): number {
  const pixel = (2 * tanHalfFovY) / Math.max(1, lensHeight);
  const texel = 2 / Math.max(1, cubeSize);
  const lod = Math.log2(pixel / texel);
  return Number.isFinite(lod) ? Math.min(Math.max(lod, 0), 12) : 0;
}

/** The scene uniforms as a record from name to value. `out` is reused so the frame does not allocate. */
export function lensSceneValues(data: LensSceneData, out: Record<string, number | Float32Array>): Record<string, number | Float32Array> {
  const S = LENS_SCENE_UNIFORMS;
  out[S.disk] = data.disk;
  out[S.diskPhase] = data.diskPhase;
  out[S.logExposure] = data.logExposure;
  out[S.logExposureStar] = data.logExposureStar;
  out[S.sphereCount] = data.sphereCount;
  out[S.sphere] = data.sphere;
  out[S.sphereKind] = data.sphereKind;
  out[S.sphereVel] = data.sphereVel;
  out[S.sphereLight] = data.sphereLight;
  out[S.sphereColour] = data.sphereColour;
  out[S.sphereTint] = data.sphereTint;
  out[S.sphereAxis] = data.sphereAxis;
  out[S.skyFromLens] = data.skyFromLens;
  out[S.sceneFromLens] = data.sceneFromLens;
  return out;
}

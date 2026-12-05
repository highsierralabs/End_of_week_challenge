// The per-frame set-up of the lens pass (plan T04): the camera and the holes put into the lens
// pass's own coordinates in Float64, and packed into the Float32 uniforms the shader reads.
//
// The one thing to know before changing anything: the shader never sees a scene coordinate.
// Everything here is first moved to *lens coordinates*: origin at the centre of the holes
// (the one hole, when there is one), axes turned so that a single hole's spin is +z, and lengths
// in units of the holes' total mass. That keeps every number near a hole of order one whatever
// frame the pipeline chose, lets the one-hole shader skip a rotation in every step, and is the
// Float64 subtraction that architecture.md section 4 demands. A far camera is described by
// its distance and by the parts of its frame at right angles to the line to the centre, so a
// ray's impact parameter is never the small difference of two large Float32 numbers.
import { dot, mat3MulVec, norm, scale, sub, type Mat3, type Vec3, type Vec4 } from '../../contracts/math';
import { MAX_HOLES, type HoleParams } from '../../contracts/physics';
import { holeFrame, type HoleFrame } from '../../physics/kerr/field';
import { holeFrames } from '../../physics/kerr/geodesic';
import { lowerTetrad } from '../../physics/kerr/observers';
import { horizonRadius, photonOrbitRadius } from '../../physics/kerr/radii';
import { createKerrUniformData, kerrUniformValues, packKerrUniforms, packTetradLower, type KerrUniformData } from '../../physics/kerr/uniforms';
import { LENS } from './constants';

/** The fields of a `CameraState` the lens pass reads. */
export interface LensCamera {
  readonly pos: Vec3;
  readonly tetrad: readonly [Vec4, Vec4, Vec4, Vec4];
  readonly fovY: number;
}

export interface LensSetupOptions {
  /** Width over height of the picture. */
  readonly aspect: number;
  /** Rows of the lens target, for the rule that a hole smaller than half a pixel is not marched. */
  readonly lensHeight: number;
  /** The budget's far limit, in M of each hole. */
  readonly farLimitM: number;
  /** Outer radius of each hole's disk in M of that hole, in the order of `holes`; 0 or absent for no disk. */
  readonly diskOuterM?: readonly number[];
}

/** One hole as the shader's bookkeeping wants it, in lens units. */
export interface LensHole {
  readonly mass: number;
  /** Spin length a = chi M. */
  readonly a: number;
  /** Unit spin axis in lens axes. */
  readonly axis: Vec3;
  readonly pos: Vec3;
  /** A ray that comes inside this Kerr-Schild radius from outside, or moves inwards below it, is lost. */
  readonly capture: number;
  /** Kerr-Schild radius of the horizon. */
  readonly horizon: number;
  /** Rays that pass farther than this are not marched (the far limit, or beyond the disk when that is larger); 0 for a hole too small on screen to march. */
  readonly far: number;
}

/** Everything the shader and its Float64 mirror need to turn a pixel into a ray. Lens coordinates, Float64. */
export interface LensSetup {
  /** True when exactly one hole is uploaded: the one-hole shader, lens axes along its spin. */
  readonly single: boolean;
  /** Sim lengths per lens unit: the holes' total mass, or 1 without holes. */
  readonly unit: number;
  /** Sim position of the lens origin. */
  readonly origin: Vec3;
  /** Rotation from the scene's axes to lens axes, row-major. */
  readonly rot: Mat3;
  /** The uploaded holes as `HoleParams` in lens coordinates, for the Kerr module's functions. */
  readonly holeParams: readonly HoleParams[];
  readonly frames: readonly HoleFrame[];
  readonly holes: readonly LensHole[];
  readonly camPos: Vec3;
  /** Covector legs of the camera's frame (time, right, up, forward), spatial parts in lens axes. */
  readonly lower: readonly [Vec4, Vec4, Vec4, Vec4];
  /** tan(fovX / 2), tan(fovY / 2). */
  readonly tanFov: readonly [number, number];
  /** Distance of the camera from the lens origin, and the unit vector from the camera to it. */
  readonly camDist: number;
  readonly toCentre: Vec3;
  /**
   * The camera's contravariant legs split along `toCentre` and at right angles to it: right
   * (times tan of the half field of view), up (the same), forward, and the spatial part of the
   * four-velocity. `par[i]` is the part along `toCentre`.
   */
  readonly perp: readonly [Vec3, Vec3, Vec3, Vec3];
  readonly par: readonly [number, number, number, number];
  /** Radius of the sphere rays are marched in. */
  readonly zone: number;
  /** True when the camera is inside it: rays then start at the camera itself. */
  readonly inside: boolean;
}

const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const finite = (x: number, fallback: number): number => (Number.isFinite(x) ? x : fallback);

/**
 * Build the set-up for one frame. `holes` are the scene's holes in sim units and scene
 * coordinates, heaviest first (`holesOf`); only the first MAX_HOLES are used.
 */
export function lensSetup(camera: LensCamera, holes: readonly HoleParams[], options: LensSetupOptions): LensSetup {
  const kept = holes.map((hole, i) => ({ hole, outer: Math.max(0, options.diskOuterM?.[i] ?? 0) })).filter((e) => e.hole.mass > 0 && Number.isFinite(e.hole.mass)).slice(0, MAX_HOLES);
  const used = kept.map((e) => e.hole);
  const single = used.length === 1;
  let unit = 0;
  for (const h of used) unit += h.mass;
  if (!(unit > 0)) unit = 1;

  // The centre: the one hole, or the centre of mass of several.
  let origin: Vec3 = [camera.pos[0], camera.pos[1], camera.pos[2]];
  if (used.length > 0) {
    let x = 0;
    let y = 0;
    let z = 0;
    for (const h of used) {
      x += (h.mass / unit) * h.pos[0];
      y += (h.mass / unit) * h.pos[1];
      z += (h.mass / unit) * h.pos[2];
    }
    origin = single ? used[0]!.pos : [x, y, z];
  }
  const rot: Mat3 = single ? holeFrame(used[0]!).rot : IDENTITY;
  const toLens = (p: Vec3): Vec3 => scale(mat3MulVec(rot, sub(p, origin)), 1 / unit);
  const turn = (v: Vec3): Vec3 => mat3MulVec(rot, v);

  const holeParams: HoleParams[] = used.map((h) => ({ mass: h.mass / unit, chi: turn(h.chi), pos: toLens(h.pos), vel: [0, 0, 0] }));
  const frames = holeFrames(holeParams);

  const tanY = Math.tan(Math.min(Math.max(finite(camera.fovY, 1), 1e-9), Math.PI - 1e-6) / 2);
  const tanX = tanY * (options.aspect > 0 && Number.isFinite(options.aspect) ? options.aspect : 1);
  // One lens pixel as an angle at the centre of the picture.
  const pixel = (2 * tanY) / Math.max(1, options.lensHeight);

  const camPos = toLens(camera.pos);
  const lensHoles: LensHole[] = frames.map((f, k) => {
    const rPlus = horizonRadius(f.hole);
    const rPhoton = photonOrbitRadius(f.hole, 1);
    const dist = norm(sub(camPos, f.pos));
    const outer = Number.isFinite(kept[k]!.outer) ? kept[k]!.outer : 0;
    // The shadow is about 2 sqrt(27) M across (Bardeen 1973; the Kerr module's tests pin the
    // number); a disk is as wide as its outer edge.
    const onScreen = dist > 0 ? (2 * Math.max(Math.sqrt(27), outer) * f.hole.mass) / dist / pixel : Infinity;
    // Every ray that could cross the disk is marched: a straight piece of a ray would meet the
    // disk in the wrong place, and the join would show as a seam across it.
    const reach = Math.max(Math.max(0, options.farLimitM), LENS.diskReach * outer);
    return {
      mass: f.hole.mass,
      a: f.hole.a,
      axis: [f.rot[6], f.rot[7], f.rot[8]],
      pos: f.pos,
      capture: rPlus + LENS.captureFraction * (rPhoton - rPlus),
      horizon: rPlus,
      far: onScreen < LENS.skipPixels ? 0 : reach * f.hole.mass,
    };
  });

  const lowerScene = lowerTetrad(camera.pos, camera.tetrad, used);
  const turn4 = (v: Vec4): Vec4 => {
    const s = turn([v[1], v[2], v[3]]);
    return [v[0], s[0], s[1], s[2]];
  };
  const lower = [turn4(lowerScene[0]), turn4(lowerScene[1]), turn4(lowerScene[2]), turn4(lowerScene[3])] as const;

  const camDist = norm(camPos);
  const forward = turn([camera.tetrad[3][1], camera.tetrad[3][2], camera.tetrad[3][3]]);
  // With the camera on the centre there is no line to it; any unit vector serves, since every ray then marches.
  const toCentre: Vec3 = camDist > 1e-12 ? scale(camPos, -1 / camDist) : norm(forward) > 0 ? scale(forward, 1 / norm(forward)) : [0, 0, 1];
  const legs: Vec3[] = [
    scale(turn([camera.tetrad[1][1], camera.tetrad[1][2], camera.tetrad[1][3]]), tanX),
    scale(turn([camera.tetrad[2][1], camera.tetrad[2][2], camera.tetrad[2][3]]), tanY),
    forward,
    turn([camera.tetrad[0][1], camera.tetrad[0][2], camera.tetrad[0][3]]),
  ];
  const par = legs.map((e) => dot(e, toCentre)) as [number, number, number, number];
  const perp = legs.map((e, i) => sub(e, scale(toCentre, par[i]!))) as [Vec3, Vec3, Vec3, Vec3];

  let extent = 0;
  let total = 0;
  let reachMost = 0;
  for (const h of lensHoles) {
    extent = Math.max(extent, norm(h.pos));
    total += h.mass;
    reachMost = Math.max(reachMost, norm(h.pos) + 1.2 * h.far);
  }
  // The zone holds every hole with its margin, and every disk with room to spare.
  const zone = Math.max(extent + LENS.zoneM * Math.max(total, 0), reachMost);

  return {
    single,
    unit,
    origin,
    rot,
    holeParams,
    frames,
    holes: lensHoles,
    camPos,
    lower,
    tanFov: [tanX, tanY],
    camDist,
    toCentre,
    perp,
    par,
    zone,
    inside: lensHoles.length > 0 && camDist < zone,
  };
}

/** The Float32 arrays the shader's set-up uniforms take. Made once and refilled every frame. */
export interface LensUniformData {
  readonly kerr: KerrUniformData;
  /** vec4 per hole: capture radius, horizon radius, far limit, spare. */
  readonly holeAux: Float32Array;
  readonly camPos: Float32Array;
  readonly tetradLower: Float32Array;
  /** vec3 each: the four legs at right angles to the line to the centre. */
  readonly perp: Float32Array;
  readonly par: Float32Array;
  readonly toCentre: Float32Array;
  readonly tanFov: Float32Array;
  /** Camera distance, zone radius, 1 when the camera is inside the zone, spare. */
  readonly zone: Float32Array;
}

export function createLensUniformData(): LensUniformData {
  return {
    kerr: createKerrUniformData(),
    holeAux: new Float32Array(4 * MAX_HOLES),
    camPos: new Float32Array(3),
    tetradLower: new Float32Array(16),
    perp: new Float32Array(12),
    par: new Float32Array(4),
    toCentre: new Float32Array(3),
    tanFov: new Float32Array(2),
    zone: new Float32Array(4),
  };
}

/** Names of the set-up uniforms in the lens shader. */
export const LENS_UNIFORMS = {
  holeAux: 'u_holeAux',
  camPos: 'u_camPos',
  tetradLower: 'u_tetradLower',
  perp: 'u_legPerp',
  par: 'u_legPar',
  toCentre: 'u_toCentre',
  tanFov: 'u_tanFov',
  zone: 'u_zone',
} as const;

const LENS_ORIGIN_FRAME = { origin: [0, 0, 0] as Vec3, unit: 1, holeId: null };

/** Write a set-up into the arrays. This is where Float64 becomes Float32. */
export function packLensUniforms(setup: LensSetup, out: LensUniformData = createLensUniformData()): LensUniformData {
  packKerrUniforms(setup.holeParams, LENS_ORIGIN_FRAME, out.kerr);
  out.holeAux.fill(0);
  setup.holes.forEach((h, k) => {
    out.holeAux[4 * k] = h.capture;
    out.holeAux[4 * k + 1] = h.horizon;
    out.holeAux[4 * k + 2] = h.far;
  });
  out.camPos.set(setup.camPos);
  packTetradLower(setup.lower, out.tetradLower);
  for (let i = 0; i < 4; i++) {
    out.perp.set(setup.perp[i]!, 3 * i);
    out.par[i] = setup.par[i]!;
  }
  out.toCentre.set(setup.toCentre);
  out.tanFov[0] = setup.tanFov[0];
  out.tanFov[1] = setup.tanFov[1];
  // The shader squares this distance, so it is held where the square still fits a Float32.
  out.zone[0] = Math.min(setup.camDist, 1e15);
  out.zone[1] = setup.zone;
  out.zone[2] = setup.inside ? 1 : 0;
  out.zone[3] = 0;
  return out;
}

/** The packed set-up as a record from uniform name to value, for the kit's `uniforms`. */
export function lensUniformValues(data: LensUniformData): Record<string, number | Float32Array> {
  return {
    ...kerrUniformValues(data.kerr),
    [LENS_UNIFORMS.holeAux]: data.holeAux,
    [LENS_UNIFORMS.camPos]: data.camPos,
    [LENS_UNIFORMS.tetradLower]: data.tetradLower,
    [LENS_UNIFORMS.perp]: data.perp,
    [LENS_UNIFORMS.par]: data.par,
    [LENS_UNIFORMS.toCentre]: data.toCentre,
    [LENS_UNIFORMS.tanFov]: data.tanFov,
    [LENS_UNIFORMS.zone]: data.zone,
  };
}

/** A direction in lens axes turned back to the scene's axes. */
export function lensToScene(setup: LensSetup, v: Vec3): Vec3 {
  const m = setup.rot;
  return [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
}

// One pixel's light ray, traced back from the camera through the Kerr spacetime for the "Trace a
// ray" tool (plan T20 Rev 5): where it came from, how it got there, and the path itself as points
// in the scene. Pure: no page, no clock; Float64 throughout.
//
// The one thing to know before changing anything: this must be the ray the lens pass draws in
// that pixel. So the pixel's direction is built the way the lens shader builds it (plan T04's
// `lensRayBase`: forward + x tan(fovX/2) right + y tan(fovY/2) up, through the camera's tetrad),
// in the lens pass's own coordinates (T04's `lensSetup`: centred on the holes, lengths in their
// total mass), and the ray is followed by plan T02's reference tracer `traceRay`, the oracle T04
// is tested against. `traceRay` gives the outcome but not the path, so the path is the same
// integration run a second time step for step (`replay`): the same frames, momentum, first step
// and tolerance, so the same numbers. A test holds the replay's last point equal to
// `traceRay`'s, bit for bit; if T02 changes how `traceRay` starts, that test fails first.
import { type Vec3, type Vec4 } from '../../contracts/math';
import { MAX_HOLES, type DiskSpec, type HoleParams } from '../../contracts/physics';
import { diskTemperature } from '../../physics/disk/flux';
import { orbitIscoRadius } from '../../physics/disk/orbit';
import { diskRedshift } from '../../physics/disk/redshift';
import { ksRadius, type HoleFrame } from '../../physics/kerr/field';
import { carterConstant, holeFrames } from '../../physics/kerr/geodesic';
import { lowerTetrad, photonMomentum } from '../../physics/kerr/observers';
import { createGeodesicStepper, traceRay, type RayResult } from '../../physics/kerr/trace';
import { lensSetup, type LensSetup } from '../../render/lens/setup';
import { dirToRaDec } from '../../render/sky/cubemap';
import { SKY_TO_SIM } from '../../render/sky/frame';

/** The fields of a `CameraState` the tracer reads. */
export interface RayToolCamera {
  readonly pos: Vec3;
  readonly tetrad: readonly [Vec4, Vec4, Vec4, Vec4];
  readonly fovY: number;
}

/** A hole as `holesOf` gives it, heaviest first. */
export interface RayHole {
  readonly id: string;
  readonly hole: HoleParams;
  readonly disk: DiskSpec | null;
}

/** A body a ray can end on: a star, a planet, a probe (not a hole). */
export interface RayBody {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly pos: Vec3;
  readonly radius: number;
}

export type RaySource = 'sky' | 'disk' | 'horizon' | 'body' | 'unresolved';

export interface RayTrace {
  /** The pixel, CSS pixels from the canvas's top left, and the canvas it was measured on. */
  readonly px: number;
  readonly py: number;
  readonly width: number;
  readonly height: number;
  /** Where the light came from. */
  readonly source: RaySource;
  /** Sky: the direction the light came from, scene axes, and the same as right ascension and declination (radians, J2000). */
  readonly sky: { readonly dir: Vec3; readonly ra: number; readonly dec: number } | null;
  /** Disk: the hole, the radius (sim lengths and in that hole's M), the gas's temperature (kelvin), the shift g and the temperature it is seen at, g T. */
  readonly disk: { readonly holeId: string; readonly r: number; readonly rM: number; readonly kelvin: number; readonly g: number; readonly seenKelvin: number } | null;
  /** Horizon: the hole. Body: the body. */
  readonly holeId: string | null;
  readonly body: { readonly id: string; readonly name: string; readonly kind: string } | null;
  /** The hole the ray came closest to (in its own M), or null without holes. */
  readonly nearId: string | null;
  /** Closest approach to that hole: Boyer-Lindquist r in sim lengths and in its M. */
  readonly closest: number;
  readonly closestM: number;
  /** How far round that hole the ray went: the angle its position swept about the hole, radians. */
  readonly sweep: number;
  /** Times round the hole: sweep over a full turn. */
  readonly orbits: number;
  /**
   * The image order n of Johnson et al. (2020): the number of half-orbits. For the disk, the
   * number of times the ray crossed the disk's plane before the crossing it came from; for the
   * sky and a body, the bending angle in half turns, rounded down; null for the horizon.
   */
  readonly order: number | null;
  /** Impact parameter b = L_z / E about the nearest hole's spin axis (in its M), and Carter's constant Q / E^2 (in M^2), at the camera. */
  readonly bM: number;
  readonly qM2: number;
  /** How much the ray's direction turned along its whole way, radians (more than pi when it went round). */
  readonly bending: number;
  /** Photon energy at infinity over its energy at the camera (the camera's own share of g). */
  readonly energy: number;
  /** The path from the camera to where the ray ended (and, for the sky, on outwards): x, y, z per point, scene coordinates relative to `anchor`, sim lengths. */
  readonly path: Float64Array;
  readonly count: number;
  /** Index of the first point of the straight tail added past the tracer's far radius (= count when there is none). */
  readonly tailFrom: number;
  /** Scene position the path is measured from (the anchor hole's when the ray was traced), and that hole's id. */
  readonly anchor: Vec3;
  readonly anchorId: string | null;
  /** The reference tracer's own record: steps taken, and |H| over E^2 where it stopped. */
  readonly steps: number;
  readonly nullError: number;
}

export interface RayTraceOptions {
  /** Relative tolerance of the tracer. Default 1e-9 (T02's default is 1e-10; 1e-9 is a tenth of the time for the same path to the eye). */
  readonly rtol?: number;
  /** Step cap. Default 60,000. */
  readonly maxSteps?: number;
  /** Most points kept for drawing. Default 6,000. */
  readonly maxPoints?: number;
}

/** Equatorial-plane crossings the tracer records: enough for a ray wound many times round the photon ring. */
const MAX_CROSSINGS = 64;
/** Hermite points per accepted step in the drawn path, so a long step near the hole bends smoothly. */
const SUBSTEPS = 4;

/** Normalised offsets of a pixel from the picture's centre, each -1 to 1, y up: the lens pass's (x, y). */
export function pixelOffsets(px: number, py: number, width: number, height: number): { readonly x: number; readonly y: number } {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  return { x: (px / w) * 2 - 1, y: 1 - (py / h) * 2 };
}

/** The direction a pixel looks along, as components on the camera's right, up and forward legs: what `lensRayBase` builds. */
export function pixelDirection(x: number, y: number, tanX: number, tanY: number): Vec3 {
  return [x * tanX, y * tanY, 1];
}

/** The camera's contravariant legs turned into lens axes (lengths are ratios and do not change with the lens unit). */
export function lensTetrad(setup: LensSetup, tetrad: RayToolCamera['tetrad']): readonly [Vec4, Vec4, Vec4, Vec4] {
  const m = setup.rot;
  const turn = (v: Vec4): Vec4 => [v[0], m[0] * v[1] + m[1] * v[2] + m[2] * v[3], m[3] * v[1] + m[4] * v[2] + m[5] * v[3], m[6] * v[1] + m[7] * v[2] + m[8] * v[3]];
  return [turn(tetrad[0]), turn(tetrad[1]), turn(tetrad[2]), turn(tetrad[3])];
}

/** The holes the lens pass uploads, in its order: positive finite mass, at most MAX_HOLES (as `lensSetup` keeps them). */
export function keptHoles(holes: readonly RayHole[]): RayHole[] {
  return holes.filter((h) => h.hole.mass > 0 && Number.isFinite(h.hole.mass)).slice(0, MAX_HOLES);
}

function holeLocal(f: HoleFrame, x: ArrayLike<number>, o = 0): Vec3 {
  const m = f.rot;
  const ox = x[o]! - f.pos[0];
  const oy = x[o + 1]! - f.pos[1];
  const oz = x[o + 2]! - f.pos[2];
  return [m[0] * ox + m[1] * oy + m[2] * oz, m[3] * ox + m[4] * oy + m[5] * oz, m[6] * ox + m[7] * oy + m[8] * oz];
}

function turnTo(f: HoleFrame, v: ArrayLike<number>, o = 0): Vec3 {
  const m = f.rot;
  return [m[0] * v[o]! + m[1] * v[o + 1]! + m[2] * v[o + 2]!, m[3] * v[o]! + m[4] * v[o + 1]! + m[5] * v[o + 2]!, m[6] * v[o]! + m[7] * v[o + 1]! + m[8] * v[o + 2]!];
}

function angleBetween(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const cx = ay * bz - az * by;
  const cy = az * bx - ax * bz;
  const cz = ax * by - ay * bx;
  const d = ax * bx + ay * by + az * bz;
  const s = Math.hypot(cx, cy, cz);
  return s > 0 || d !== 0 ? Math.atan2(s, d) : 0;
}

/** The first point where the segment from a to b enters the sphere (centre c, radius r): its fraction along the segment, or -1. */
export function segmentSphere(ax: number, ay: number, az: number, bx: number, by: number, bz: number, c: Vec3, r: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const fx = ax - c[0];
  const fy = ay - c[1];
  const fz = az - c[2];
  const A = dx * dx + dy * dy + dz * dz;
  const B = 2 * (fx * dx + fy * dy + fz * dz);
  const C = fx * fx + fy * fy + fz * fz - r * r;
  if (C <= 0) return 0;
  if (!(A > 0)) return -1;
  const disc = B * B - 4 * A * C;
  if (!(disc >= 0)) return -1;
  const t = (-B - Math.sqrt(disc)) / (2 * A);
  return t >= 0 && t <= 1 ? t : -1;
}

/**
 * The nearest body the straight ray from (ax, ay, az) along `d` meets going forward (a ray, not a
 * segment: it runs on to the sky), and the point where it enters it; null when it meets none.
 */
export function rayFirstSolid<B>(ax: number, ay: number, az: number, d: ArrayLike<number>, solids: readonly { readonly b: B; readonly c: Vec3; readonly r: number }[]): { readonly b: B; readonly x: number; readonly y: number; readonly z: number } | null {
  const len = Math.hypot(d[0]!, d[1]!, d[2]!);
  if (!(len > 0) || !Number.isFinite(len)) return null;
  const dx = d[0]! / len;
  const dy = d[1]! / len;
  const dz = d[2]! / len;
  let best = Infinity;
  let found: B | null = null;
  for (const sol of solids) {
    const fx = ax - sol.c[0];
    const fy = ay - sol.c[1];
    const fz = az - sol.c[2];
    const b = fx * dx + fy * dy + fz * dz;
    const c = fx * fx + fy * fy + fz * fz - sol.r * sol.r;
    let t: number;
    if (c <= 0) t = 0;
    else {
      const disc = b * b - c;
      if (!(disc >= 0)) continue;
      // The nearer root; written as c / (-b + sqrt) to keep its digits when the body is far away and small.
      const q = -b + Math.sqrt(disc);
      if (!(q > 0)) continue;
      t = c / q;
    }
    if (t >= 0 && t < best) {
      best = t;
      found = sol.b;
    }
  }
  return found === null ? null : { b: found, x: ax + best * dx, y: ay + best * dy, z: az + best * dz };
}

/** Where the traced ray first meets a disk, as the lens pass would draw it: the crossing's index and the hole's index, or null. */
function diskHit(result: RayResult, kept: readonly RayHole[], frames: readonly HoleFrame[]): { readonly crossing: number; readonly hole: number; readonly perHole: number } | null {
  const seen = new Array<number>(frames.length).fill(0);
  for (let i = 0; i < result.crossings.length; i++) {
    const c = result.crossings[i]!;
    const spec = kept[c.hole]?.disk;
    const f = frames[c.hole];
    const n = seen[c.hole]!;
    seen[c.hole] = n + 1;
    if (!spec || !f) continue;
    const M = f.hole.mass;
    // The lens pass's edges (T03's `diskShaderParams`): the prograde innermost stable orbit to the outer radius.
    const inner = orbitIscoRadius(Math.abs(f.hole.a) / M) * M;
    const outer = Math.max(spec.outer, inner / M) * M;
    if (c.r >= inner && c.r <= outer) return { crossing: i, hole: c.hole, perHole: n };
  }
  return null;
}

/**
 * Trace the light arriving in pixel (px, py) of a `width` by `height` canvas (CSS pixels) back
 * through the holes and bodies of the scene. `holes` heaviest first (`holesOf`).
 */
export function tracePixel(camera: RayToolCamera, px: number, py: number, width: number, height: number, holes: readonly RayHole[], bodies: readonly RayBody[], options: RayTraceOptions = {}): RayTrace {
  const kept = keptHoles(holes);
  const setup = lensSetup(camera, kept.map((h) => h.hole), { aspect: width / Math.max(1, height), lensHeight: height, farLimitM: 30, diskOuterM: kept.map((h) => h.disk?.outer ?? 0) });
  const off = pixelOffsets(px, py, width, height);
  const direction = pixelDirection(off.x, off.y, setup.tanFov[0], setup.tanFov[1]);
  const cam = { pos: setup.camPos, tetrad: lensTetrad(setup, camera.tetrad) };
  const rtol = options.rtol ?? 1e-9;
  const maxSteps = options.maxSteps ?? 60_000;
  const result = traceRay(cam, direction, setup.holeParams, { rtol, maxSteps, maxCrossings: MAX_CROSSINGS });

  // ---- the same integration again, step for step, keeping the points (see the header) ----
  const holeParams = setup.holeParams;
  const frames = holeFrames(holeParams);
  const lower = lowerTetrad(cam.pos, cam.tetrad, holeParams);
  const p0 = photonMomentum({ lower }, direction);
  let mTot = 0;
  for (const f of frames) mTot += f.hole.mass;
  const scaleLen = mTot > 0 ? mTot / Math.max(1, frames.length) : 1;
  let nearest = Infinity;
  for (const f of frames) nearest = Math.min(nearest, Math.hypot(cam.pos[0] - f.pos[0], cam.pos[1] - f.pos[1], cam.pos[2] - f.pos[2]));
  // traceRay's first step, written the same way (trace.ts in src/physics/kerr).
  const h0 = -0.01 * Math.max(Number.isFinite(nearest) ? nearest : 1, 0.1 * scaleLen);
  const geo = createGeodesicStepper(frames, cam.pos, p0, h0, scaleLen, { rtol });
  const ode = geo.ode;

  const hit = diskHit(result, kept, frames);
  const stopAffine = hit ? result.crossings[hit.crossing]!.affine : Infinity;

  // Bodies in lens coordinates.
  const unit = setup.unit;
  const rot = setup.rot;
  const toLens = (p: Vec3): Vec3 => {
    const x = p[0] - setup.origin[0];
    const y = p[1] - setup.origin[1];
    const z = p[2] - setup.origin[2];
    return [(rot[0] * x + rot[1] * y + rot[2] * z) / unit, (rot[3] * x + rot[4] * y + rot[5] * z) / unit, (rot[6] * x + rot[7] * y + rot[8] * z) / unit];
  };
  const solids = bodies.filter((b) => b.radius > 0 && Number.isFinite(b.radius)).map((b) => ({ b, c: toLens(b.pos), r: b.radius / unit }));

  const maxPoints = Math.max(16, options.maxPoints ?? 6000);
  const perStep = result.steps * SUBSTEPS < 4 * maxPoints ? SUBSTEPS : 1;
  let pts = new Float64Array(Math.min(maxPoints * 4, (result.steps * perStep + 4) * 3) + 12);
  let count = 0;
  const push = (x: number, y: number, z: number): void => {
    if (count * 3 + 3 > pts.length) {
      const next = new Float64Array(pts.length * 2);
      next.set(pts);
      pts = next;
    }
    pts[count * 3] = x;
    pts[count * 3 + 1] = y;
    pts[count * 3 + 2] = z;
    count++;
  };
  push(cam.pos[0], cam.pos[1], cam.pos[2]);

  // The nearest hole by closest approach in its own M; the sweep and bending are about it.
  const closestR = frames.map((f) => ksRadius(holeLocal(f, cam.pos), f.hole.a));
  const sweeps = frames.map(() => 0);
  const lastRel = frames.map((f) => [cam.pos[0] - f.pos[0], cam.pos[1] - f.pos[1], cam.pos[2] - f.pos[2]] as [number, number, number]);
  let bending = 0;
  let tx = -ode.dy[1]!;
  let ty = -ode.dy[2]!;
  let tz = -ode.dy[3]!;
  const mid = new Float64Array(7);
  let bodyHit: { readonly b: RayBody } | null = null;

  const visit = (x: number, y: number, z: number): void => {
    frames.forEach((f, k) => {
      const r = ksRadius(holeLocal(f, [x, y, z]), f.hole.a);
      if (r < closestR[k]!) closestR[k] = r;
      const rx = x - f.pos[0];
      const ry = y - f.pos[1];
      const rz = z - f.pos[2];
      const prev = lastRel[k]!;
      sweeps[k] = sweeps[k]! + angleBetween(prev[0], prev[1], prev[2], rx, ry, rz);
      prev[0] = rx;
      prev[1] = ry;
      prev[2] = rz;
    });
  };

  let stopped = false;
  for (let s = 0; s < result.steps && !stopped; s++) {
    if (!ode.step()) break;
    for (let j = 1; j <= perStep && !stopped; j++) {
      const theta = j / perStep;
      if (j < perStep) ode.interpolate(theta, mid);
      else mid.set(ode.y);
      let x = mid[1]!;
      let y = mid[2]!;
      let z = mid[3]!;
      // A disk hit ends the path at the crossing.
      const sNow = ode.s - ode.hLast * (1 - theta);
      if (Math.abs(sNow) >= stopAffine && hit) {
        const pc = result.crossings[hit.crossing]!.pos;
        const f = frames[hit.hole]!;
        const m = f.rot;
        x = f.pos[0] + m[0] * pc[0] + m[3] * pc[1] + m[6] * pc[2];
        y = f.pos[1] + m[1] * pc[0] + m[4] * pc[1] + m[7] * pc[2];
        z = f.pos[2] + m[2] * pc[0] + m[5] * pc[1] + m[8] * pc[2];
        stopped = true;
      }
      const ax = pts[(count - 1) * 3]!;
      const ay = pts[(count - 1) * 3 + 1]!;
      const az = pts[(count - 1) * 3 + 2]!;
      for (const sol of solids) {
        const t = segmentSphere(ax, ay, az, x, y, z, sol.c, sol.r);
        if (t >= 0) {
          x = ax + t * (x - ax);
          y = ay + t * (y - ay);
          z = az + t * (z - az);
          bodyHit = { b: sol.b };
          stopped = true;
          break;
        }
      }
      visit(x, y, z);
      push(x, y, z);
    }
    // The ray's direction turns by the angle between successive tangents (backwards: -dx/dlambda).
    const nx = -ode.dy[1]!;
    const ny = -ode.dy[2]!;
    const nz = -ode.dy[3]!;
    bending += angleBetween(tx, ty, tz, nx, ny, nz);
    tx = nx;
    ty = ny;
    tz = nz;
  }

  let source: RaySource = result.outcome === 'captured' ? 'horizon' : result.outcome === 'escaped' ? 'sky' : 'unresolved';
  if (bodyHit) source = 'body';
  else if (hit) source = 'disk';

  // The escape: the rest of the bend, in closed form, is in traceRay's final direction.
  const tailFrom = count;
  let sky: RayTrace['sky'] = null;
  if (source === 'sky') {
    const d = result.direction;
    bending += angleBetween(tx, ty, tz, d[0], d[1], d[2]);
    const lx = pts[(count - 1) * 3]!;
    const ly = pts[(count - 1) * 3 + 1]!;
    const lz = pts[(count - 1) * 3 + 2]!;
    // Rev 6 (final review finding 2): past the last integrated point the ray runs straight on, to
    // the sky only if no body lies on that line. In flat space (no holes) the tracer takes no step
    // at all and this is the whole ray; with holes it is the tail beyond the tracer's far radius.
    const ahead = rayFirstSolid(lx, ly, lz, d, solids);
    if (ahead) {
      visit(ahead.x, ahead.y, ahead.z);
      push(ahead.x, ahead.y, ahead.z);
      bodyHit = { b: ahead.b };
      source = 'body';
    }
  }
  if (source === 'sky') {
    const d = result.direction;
    const lx = pts[(count - 1) * 3]!;
    const ly = pts[(count - 1) * 3 + 1]!;
    const lz = pts[(count - 1) * 3 + 2]!;
    frames.forEach((f, k) => {
      const prev = lastRel[k]!;
      sweeps[k] = sweeps[k]! + angleBetween(prev[0], prev[1], prev[2], d[0], d[1], d[2]);
    });
    const reach = Math.max(Math.hypot(lx, ly, lz), 100 * Math.max(mTot, 1e-300));
    for (let i = 1; i <= 4; i++) push(lx + d[0] * reach * (i / 4), ly + d[1] * reach * (i / 4), lz + d[2] * reach * (i / 4));
    const m = setup.rot;
    const dir: Vec3 = [m[0] * d[0] + m[3] * d[1] + m[6] * d[2], m[1] * d[0] + m[4] * d[1] + m[7] * d[2], m[2] * d[0] + m[5] * d[1] + m[8] * d[2]];
    // The star map is drawn in the equatorial frame; SKY_TO_SIM turns it into the scene's, so its transpose turns back.
    const q = SKY_TO_SIM;
    const eq: Vec3 = [q[0] * dir[0] + q[3] * dir[1] + q[6] * dir[2], q[1] * dir[0] + q[4] * dir[1] + q[7] * dir[2], q[2] * dir[0] + q[5] * dir[1] + q[8] * dir[2]];
    const rd = dirToRaDec(eq);
    sky = { dir, ra: rd.ra, dec: rd.dec };
  }

  // The nearest hole, in its own M.
  let near = -1;
  let best = Infinity;
  frames.forEach((f, k) => {
    const v = closestR[k]! / f.hole.mass;
    if (v < best) {
      best = v;
      near = k;
    }
  });
  const fNear = near >= 0 ? frames[near]! : null;
  const M = fNear ? fNear.hole.mass : 1;
  const energy = -p0[0];
  let bM = 0;
  let qM2 = 0;
  if (fNear && energy > 0) {
    const xl = holeLocal(fNear, cam.pos);
    const pl = turnTo(fNear, p0, 1);
    bM = (xl[0] * pl[1] - xl[1] * pl[0]) / energy / M;
    qM2 = carterConstant(xl, [p0[0], pl[0], pl[1], pl[2]], 0, fNear.hole) / (energy * energy) / (M * M);
  }

  let disk: RayTrace['disk'] = null;
  if (source === 'disk' && hit) {
    const c = result.crossings[hit.crossing]!;
    const f = frames[hit.hole]!;
    const own = kept[hit.hole]!;
    const Mk = f.hole.mass;
    const e = -c.momentum[0];
    const b = e > 0 ? (c.pos[0] * c.momentum[2] - c.pos[1] * c.momentum[1]) / e : 0;
    // As the lens shader: g = diskRedshift(r, spin, b) times the camera's own factor 1 / E (lens.glsl.ts, `lensDisk`).
    const g = energy > 0 ? diskRedshift(c.r / Mk, Math.abs(f.hole.a) / Mk, b / Mk) / energy : 0;
    const r = c.r * unit;
    const kelvin = own.disk ? diskTemperature(r, own.disk, own.hole) : 0;
    disk = { holeId: own.id, r, rM: c.r / Mk, kelvin, g, seenKelvin: g * kelvin };
  }

  const sweep = near >= 0 ? sweeps[near]! : 0;
  let order: number | null = null;
  if (source === 'disk' && hit) order = hit.perHole;
  else if (source === 'sky' || source === 'body') order = Math.floor(bending / Math.PI + 1e-9);

  // Back to scene coordinates, relative to the anchor hole (the nearest, or the camera without holes).
  const anchorIdx = near >= 0 ? near : -1;
  const anchor: Vec3 = anchorIdx >= 0 ? kept[anchorIdx]!.hole.pos : [camera.pos[0], camera.pos[1], camera.pos[2]];
  const out = new Float64Array(count * 3);
  const shiftX = setup.origin[0] - anchor[0];
  const shiftY = setup.origin[1] - anchor[1];
  const shiftZ = setup.origin[2] - anchor[2];
  for (let i = 0; i < count; i++) {
    const x = pts[i * 3]! * unit;
    const y = pts[i * 3 + 1]! * unit;
    const z = pts[i * 3 + 2]! * unit;
    out[i * 3] = rot[0] * x + rot[3] * y + rot[6] * z + shiftX;
    out[i * 3 + 1] = rot[1] * x + rot[4] * y + rot[7] * z + shiftY;
    out[i * 3 + 2] = rot[2] * x + rot[5] * y + rot[8] * z + shiftZ;
  }

  const ended = bodyHit as { readonly b: RayBody } | null;
  return {
    px,
    py,
    width,
    height,
    source,
    sky,
    disk,
    holeId: source === 'horizon' && result.hole >= 0 ? kept[result.hole]?.id ?? null : source === 'disk' && disk ? disk.holeId : null,
    body: ended ? { id: ended.b.id, name: ended.b.name, kind: ended.b.kind } : null,
    nearId: near >= 0 ? kept[near]!.id : null,
    closest: near >= 0 ? closestR[near]! * unit : Infinity,
    closestM: near >= 0 ? closestR[near]! / M : Infinity,
    sweep,
    orbits: sweep / (2 * Math.PI),
    order,
    bM,
    qM2,
    bending,
    energy,
    path: out,
    count,
    tailFrom,
    anchor: [anchor[0], anchor[1], anchor[2]],
    anchorId: anchorIdx >= 0 ? kept[anchorIdx]!.id : null,
    steps: result.steps,
    nullError: result.nullError,
  };
}

/** For tests: the replayed integration's position after `steps` steps, in lens coordinates, to hold equal to `traceRay`'s. */
export function replayEnd(camera: RayToolCamera, px: number, py: number, width: number, height: number, holes: readonly RayHole[], rtol = 1e-9, maxSteps = 60_000): { readonly replay: Vec3; readonly reference: Vec3; readonly steps: number } {
  const kept = keptHoles(holes);
  const setup = lensSetup(camera, kept.map((h) => h.hole), { aspect: width / Math.max(1, height), lensHeight: height, farLimitM: 30 });
  const off = pixelOffsets(px, py, width, height);
  const direction = pixelDirection(off.x, off.y, setup.tanFov[0], setup.tanFov[1]);
  const cam = { pos: setup.camPos, tetrad: lensTetrad(setup, camera.tetrad) };
  const result = traceRay(cam, direction, setup.holeParams, { rtol, maxSteps, maxCrossings: MAX_CROSSINGS });
  const frames = holeFrames(setup.holeParams);
  const p0 = photonMomentum({ lower: lowerTetrad(cam.pos, cam.tetrad, setup.holeParams) }, direction);
  let mTot = 0;
  for (const f of frames) mTot += f.hole.mass;
  const scaleLen = mTot > 0 ? mTot / Math.max(1, frames.length) : 1;
  let nearest = Infinity;
  for (const f of frames) nearest = Math.min(nearest, Math.hypot(cam.pos[0] - f.pos[0], cam.pos[1] - f.pos[1], cam.pos[2] - f.pos[2]));
  const geo = createGeodesicStepper(frames, cam.pos, p0, -0.01 * Math.max(Number.isFinite(nearest) ? nearest : 1, 0.1 * scaleLen), scaleLen, { rtol });
  for (let s = 0; s < result.steps; s++) if (!geo.ode.step()) break;
  return { replay: geo.position(), reference: result.position, steps: result.steps };
}

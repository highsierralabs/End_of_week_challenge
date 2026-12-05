// The straight-line camera of the rasterized layers (plan T16): the bodies, the trails and the
// diagram overlays are drawn with ordinary perspective from the camera's position, along the
// spatial directions of its frame. Everything here is Float64 and allocates nothing per call.
//
// The one thing to know before changing anything: positions leave this file relative to the
// CAMERA, in render units, and only then become Float32. That is the frame-origin subtraction
// of architecture.md section 4 taken one step further: `toRender(frame, p) - toRender(frame,
// camera)` with the origin cancelled exactly, so a planet 40 au from the origin seen from
// 1,000 km keeps all its digits. Nothing here may be kept from one frame to the next.
import { type CameraState, type RenderFrame } from '../../contracts/render';

/** A pinhole camera in the scene's axes. Every field is overwritten by `setFlatView`. */
export interface FlatView {
  /** Camera position, scene coordinates, sim units. */
  cx: number;
  cy: number;
  cz: number;
  /** Orthonormal right, up and forward directions in the scene's axes. */
  rx: number;
  ry: number;
  rz: number;
  ux: number;
  uy: number;
  uz: number;
  fx: number;
  fy: number;
  fz: number;
  /** Tangents of half the horizontal and the vertical field of view. */
  tanX: number;
  tanY: number;
  /** Size of the picture in device pixels. */
  width: number;
  height: number;
  /** Sim lengths per render unit (the frame's). */
  unit: number;
  /** Device pixels per radian at the centre of the picture. */
  focal: number;
  /**
   * The camera's own optics, for `apparentRel` (plan T16 Rev 2): the inverse of the matrix whose
   * columns are the spatial parts of the tetrad's right, up and forward legs (row-major), and
   * that inverse applied to the spatial part of the time leg. Identity and zero for a camera at
   * rest in flat space, where `apparentRel` changes nothing.
   */
  readonly legInverse: Float64Array;
  readonly legDrift: Float64Array;
}

export function createFlatView(): FlatView {
  return { cx: 0, cy: 0, cz: 0, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0, fx: 0, fy: 0, fz: -1, tanX: 1, tanY: 1, width: 1, height: 1, unit: 1, focal: 1, legInverse: new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), legDrift: new Float64Array(3) };
}

/**
 * Fill `out` from a camera, a frame of reference and a picture size. The spatial parts of the
 * tetrad's forward, right and up legs are made orthonormal in that order (Gram-Schmidt in flat
 * space), so the look direction is the one kept exactly. Near a hole or for a fast camera the
 * legs are not orthonormal as coordinate vectors, and a straight-line picture is an
 * approximation there anyway: the lens stage draws what is close to a hole.
 */
export function setFlatView(out: FlatView, camera: CameraState, frame: RenderFrame, width: number, height: number): FlatView {
  out.cx = camera.pos[0];
  out.cy = camera.pos[1];
  out.cz = camera.pos[2];

  const f = camera.tetrad[3];
  let fx = f[1];
  let fy = f[2];
  let fz = f[3];
  let n = Math.hypot(fx, fy, fz);
  if (!(n > 0) || !Number.isFinite(n)) {
    fx = 0;
    fy = 0;
    fz = -1;
    n = 1;
  }
  fx /= n;
  fy /= n;
  fz /= n;

  const r = camera.tetrad[1];
  let d = r[1] * fx + r[2] * fy + r[3] * fz;
  let rx = r[1] - d * fx;
  let ry = r[2] - d * fy;
  let rz = r[3] - d * fz;
  n = Math.hypot(rx, ry, rz);
  if (!(n > 1e-12) || !Number.isFinite(n)) {
    // A lost right leg: any direction perpendicular to forward will do.
    const ax = Math.abs(fx) < 0.9 ? 1 : 0;
    const ay = ax === 1 ? 0 : 1;
    d = ax * fx + ay * fy;
    rx = ax - d * fx;
    ry = ay - d * fy;
    rz = -d * fz;
    n = Math.hypot(rx, ry, rz);
  }
  rx /= n;
  ry /= n;
  rz /= n;

  const u = camera.tetrad[2];
  const df = u[1] * fx + u[2] * fy + u[3] * fz;
  const dr = u[1] * rx + u[2] * ry + u[3] * rz;
  let ux = u[1] - df * fx - dr * rx;
  let uy = u[2] - df * fy - dr * ry;
  let uz = u[3] - df * fz - dr * rz;
  n = Math.hypot(ux, uy, uz);
  if (!(n > 1e-12) || !Number.isFinite(n)) {
    // A lost up leg: the remaining perpendicular, with the handedness of a camera looking along -z.
    ux = ry * fz - rz * fy;
    uy = rz * fx - rx * fz;
    uz = rx * fy - ry * fx;
    n = Math.hypot(ux, uy, uz);
  }
  ux /= n;
  uy /= n;
  uz /= n;

  out.rx = rx;
  out.ry = ry;
  out.rz = rz;
  out.ux = ux;
  out.uy = uy;
  out.uz = uz;
  out.fx = fx;
  out.fy = fy;
  out.fz = fz;

  const w = width > 0 ? width : 1;
  const h = height > 0 ? height : 1;
  const half = Math.min(Math.max(camera.fovY, 1e-6), Math.PI - 1e-6) / 2;
  out.tanY = Math.tan(half);
  out.tanX = out.tanY * (w / h);
  out.width = w;
  out.height = h;
  out.unit = frame.unit > 0 && Number.isFinite(frame.unit) ? frame.unit : 1;
  out.focal = h / (2 * out.tanY);
  setOptics(out, camera);
  return out;
}

/**
 * The camera's optics from its tetrad: the inverse of the 3 by 3 matrix A whose columns are the
 * spatial parts of the right, up and forward legs, and A^-1 times the spatial part of the time
 * leg. Where A cannot be inverted, the flat view's own axes stand in (no correction).
 */
function setOptics(out: FlatView, camera: CameraState): void {
  const [e0, e1, e2, e3] = camera.tetrad;
  // A, row-major: row i holds component i of each leg.
  const a00 = e1[1];
  const a01 = e2[1];
  const a02 = e3[1];
  const a10 = e1[2];
  const a11 = e2[2];
  const a12 = e3[2];
  const a20 = e1[3];
  const a21 = e2[3];
  const a22 = e3[3];
  const c00 = a11 * a22 - a12 * a21;
  const c01 = a02 * a21 - a01 * a22;
  const c02 = a01 * a12 - a02 * a11;
  const det = a00 * c00 + a10 * c01 + a20 * c02;
  const scale = Math.max(Math.hypot(a00, a10, a20) * Math.hypot(a01, a11, a21) * Math.hypot(a02, a12, a22), 1e-300);
  const m = out.legInverse;
  const d = out.legDrift;
  if (!(Math.abs(det) > 1e-9 * scale) || !Number.isFinite(det)) {
    m[0] = out.rx;
    m[1] = out.ry;
    m[2] = out.rz;
    m[3] = out.ux;
    m[4] = out.uy;
    m[5] = out.uz;
    m[6] = out.fx;
    m[7] = out.fy;
    m[8] = out.fz;
    d.fill(0);
    return;
  }
  const inv = 1 / det;
  m[0] = c00 * inv;
  m[1] = c01 * inv;
  m[2] = c02 * inv;
  m[3] = (a12 * a20 - a10 * a22) * inv;
  m[4] = (a00 * a22 - a02 * a20) * inv;
  m[5] = (a02 * a10 - a00 * a12) * inv;
  m[6] = (a10 * a21 - a11 * a20) * inv;
  m[7] = (a01 * a20 - a00 * a21) * inv;
  m[8] = (a00 * a11 - a01 * a10) * inv;
  const tx = e0[1];
  const ty = e0[2];
  const tz = e0[3];
  d[0] = m[0] * tx + m[1] * ty + m[2] * tz;
  d[1] = m[3] * tx + m[4] * ty + m[5] * tz;
  d[2] = m[6] * tx + m[7] * ty + m[8] * tz;
  let finite = Number.isFinite(d[0]! + d[1]! + d[2]!);
  for (let i = 0; i < 9; i++) finite = finite && Number.isFinite(m[i]!);
  if (!finite) {
    m[0] = out.rx;
    m[1] = out.ry;
    m[2] = out.rz;
    m[3] = out.ux;
    m[4] = out.uy;
    m[5] = out.uz;
    m[6] = out.fx;
    m[7] = out.fy;
    m[8] = out.fz;
    d.fill(0);
  }
}

/**
 * Where the camera sees a point, as a camera-relative offset for the flat view to project
 * (plan T16 Rev 2). `x, y, z` is the point's offset from the camera in any length unit, a
 * straight coordinate line of sight (already moved to its first lensed image, if it is one);
 * `out` gets an offset of the same length whose flat projection lands on the pixel the lens
 * pass gives that line of sight.
 *
 * The lens pass (T04, `lensRayBase` in src/render/lens/march.ts) turns a pixel with direction n
 * in the camera's frame into a ray whose coordinate tangent, traced backwards, is
 * sum_i n^i e_i - e_0 (the tetrad's legs). Here that is inverted: with A the matrix of the spatial
 * legs and c = A^-1 e_0, the spatial tangent is a multiple of the line of sight v when
 * n = lambda A^-1 v + c, and |n| = 1 fixes lambda > 0. For a camera at rest far from every hole
 * this is the flat view itself. Near a hole, or for a moving camera, it carries the aberration
 * and the bending of the coordinates' axes that the flat view leaves out. No allocation.
 */
export function apparentRel(view: FlatView, x: number, y: number, z: number, out: Float64Array | number[], offset = 0): void {
  const dist = Math.hypot(x, y, z);
  out[offset] = x;
  out[offset + 1] = y;
  out[offset + 2] = z;
  if (!(dist > 0) || !Number.isFinite(dist)) return;
  const m = view.legInverse;
  const c = view.legDrift;
  const vx = x / dist;
  const vy = y / dist;
  const vz = z / dist;
  const wx = m[0]! * vx + m[1]! * vy + m[2]! * vz;
  const wy = m[3]! * vx + m[4]! * vy + m[5]! * vz;
  const wz = m[6]! * vx + m[7]! * vy + m[8]! * vz;
  const ww = wx * wx + wy * wy + wz * wz;
  const wc = wx * c[0]! + wy * c[1]! + wz * c[2]!;
  const cc = c[0]! * c[0]! + c[1]! * c[1]! + c[2]! * c[2]!;
  const disc = wc * wc - ww * (cc - 1);
  if (!(ww > 0) || !(disc >= 0)) return;
  const lambda = (-wc + Math.sqrt(disc)) / ww;
  if (!(lambda > 0)) return;
  const n1 = lambda * wx + c[0]!;
  const n2 = lambda * wy + c[1]!;
  const n3 = lambda * wz + c[2]!;
  const nn = Math.hypot(n1, n2, n3);
  if (!(nn > 0) || !Number.isFinite(nn)) return;
  const k = dist / nn;
  out[offset] = k * (n1 * view.rx + n2 * view.ux + n3 * view.fx);
  out[offset + 1] = k * (n1 * view.ry + n2 * view.uy + n3 * view.fy);
  out[offset + 2] = k * (n1 * view.rz + n2 * view.uz + n3 * view.fz);
}

/**
 * A scene position (sim units) relative to the camera, in render units, into `out[offset..]`.
 * Equal to `toRender(frame, p) - toRender(frame, camera.pos)`: the frame's origin cancels, and
 * subtracting the camera directly keeps every digit Float64 has.
 */
export function relToCamera(view: FlatView, x: number, y: number, z: number, out: Float64Array | Float32Array | number[], offset = 0): void {
  out[offset] = (x - view.cx) / view.unit;
  out[offset + 1] = (y - view.cy) / view.unit;
  out[offset + 2] = (z - view.cz) / view.unit;
}

/**
 * Where a camera-relative point lands in the picture: `out` = (x, y, w) with x and y in device
 * pixels from the bottom left corner and w the distance along the look direction in the point's
 * own units. Returns false (and leaves x and y alone) for a point at or behind the camera's
 * plane.
 */
export function projectRel(view: FlatView, x: number, y: number, z: number, out: Float64Array | number[]): boolean {
  const w = x * view.fx + y * view.fy + z * view.fz;
  out[2] = w;
  if (!(w > 0)) return false;
  const xv = (x * view.rx + y * view.ry + z * view.rz) / (w * view.tanX);
  const yv = (x * view.ux + y * view.uy + z * view.uz) / (w * view.tanY);
  out[0] = (xv * 0.5 + 0.5) * view.width;
  out[1] = (yv * 0.5 + 0.5) * view.height;
  return true;
}

/**
 * Radius in device pixels of the picture of a sphere of radius `radius` whose centre is at
 * camera-relative distance `distance` (same units), near the centre of the picture. Zero for a
 * camera inside the sphere or a sphere of no size.
 */
export function apparentRadiusPx(view: FlatView, radius: number, distance: number): number {
  if (!(radius > 0) || !(distance > radius)) return 0;
  const s = radius / distance;
  return (view.focal * s) / Math.sqrt(1 - s * s);
}

/**
 * Device pixels per CSS pixel of the canvas this picture is for, for line widths and dash
 * lengths given in CSS pixels. A capture larger than the canvas gets wider lines, as a larger
 * print of the same picture would. 1 where there is no canvas element to ask.
 */
export function pixelScale(canvas: unknown, width: number): number {
  const client = (canvas as { clientWidth?: unknown } | null)?.clientWidth;
  if (typeof client !== 'number' || !(client > 0) || !(width > 0)) return 1;
  return Math.min(4, Math.max(0.5, width / client));
}

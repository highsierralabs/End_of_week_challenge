// The Kerr metric in Kerr-Schild Cartesian coordinates, reduced to the two fields everything
// else is built from: the scalar H and the null covector l of g = eta + 2 H l l, with their
// analytic spatial gradients (architecture.md section 5.1).
//
// The one thing to know before changing anything: `kerrField` in this file and `kerrField` in
// kerr.glsl.ts are the same arithmetic, line for line, and the GPU self-test compares them. The
// shader runs in Float32, which is why the root for r is taken two ways (no cancellation inside
// the ring's disc), why everything is first divided by the mass (r^4 neither overflows nor
// underflows), and why the gradients are closed forms and not differences. Change both files
// together or not at all.
import { basisFromAxis, mat3FromRows, norm, type Mat3, type Vec3 } from '../../contracts/math';
import { type HoleParams } from '../../contracts/physics';

/**
 * One hole in its own frame: at the origin, at rest, spin along +z. `a` is the spin length
 * `chi * mass` (sim length units); a negative `a` is a spin along -z.
 */
export interface KerrHole {
  readonly mass: number;
  readonly a: number;
}

/**
 * The Kerr-Schild radius is never allowed below this many gravitational radii. The ring
 * singularity sits at r = 0 on the equator; flooring r keeps H and l finite there, so no NaN
 * leaves a function. The same number is in the shader.
 */
export const KERR_R_FLOOR = 1e-3;

/** A hole in its own frame from a mass and a dimensionless spin along +z (clamped to [-1, 1]). */
export function kerrHole(mass: number, chi: number): KerrHole {
  const m = mass > 0 && Number.isFinite(mass) ? mass : 0;
  const c = Number.isFinite(chi) ? Math.min(1, Math.max(-1, chi)) : 0;
  return { mass: m, a: c * m };
}

/** A hole of the scene, with the rotation into its spin frame. */
export interface HoleFrame {
  readonly hole: KerrHole;
  /** Scene position of the hole, sim units. */
  readonly pos: Vec3;
  /** Velocity of the hole in the scene, units of c. The frozen metric ignores it; callers that move bodies subtract it. */
  readonly vel: Vec3;
  /** Rows are the spin frame's axes: `rot` times a scene vector gives its components in the hole's frame. */
  readonly rot: Mat3;
}

/**
 * The hole's own frame from its scene parameters. The spin axis becomes +z through
 * `basisFromAxis`, the one basis rule of the build, so `a` is never negative here. A spin
 * magnitude above 1 is clamped to 1: the functions below stay finite up to the extreme hole.
 */
export function holeFrame(h: HoleParams): HoleFrame {
  const chi = Math.min(1, norm(h.chi));
  const [ex, ey, ez] = basisFromAxis(h.chi);
  return { hole: kerrHole(h.mass, Number.isFinite(chi) ? chi : 0), pos: h.pos, vel: h.vel, rot: mat3FromRows(ex, ey, ez) };
}

/**
 * The Kerr-Schild radius r of a point in a hole's own frame: the positive root of
 * (x^2 + y^2)/(r^2 + a^2) + z^2/r^2 = 1 (Visser 2007, arXiv:0706.0622, eqs 33 and 47).
 * Not floored: it is exactly 0 on the disc spanned by the ring.
 */
export function ksRadius(x: Vec3, a: number): number {
  return Math.sqrt(ksRadiusSquared(x[0], x[1], x[2], a));
}

/**
 * r^2 from Visser's eq 47, written two ways. With w = R^2 - a^2 the root is (w + s)/2,
 * s = sqrt(w^2 + 4 a^2 z^2); for w < 0 that is a difference of nearly equal numbers, so the
 * conjugate form 2 a^2 z^2 / (s - w) is used there. s is formed as a scaled hypotenuse so that
 * w^2 cannot overflow in the shader's Float32 copy of these lines.
 */
function ksRadiusSquared(x: number, y: number, z: number, a: number): number {
  const w = x * x + y * y + z * z - a * a;
  const p = 2 * Math.abs(a * z);
  const hi = Math.max(Math.abs(w), p);
  const lo = Math.min(Math.abs(w), p);
  if (!(hi > 0)) return 0;
  const s = hi * Math.sqrt(1 + (lo / hi) * (lo / hi));
  return w >= 0 ? 0.5 * (w + s) : (0.5 * p * p) / (s - w);
}

/**
 * H, l and their gradients at one point, in a hole's own frame. A scratch record: `kerrField`
 * fills one in place so that the integrators' inner loops do not allocate.
 */
export interface KerrField {
  /** Kerr-Schild radius, floored at KERR_R_FLOOR gravitational radii. */
  r: number;
  /** The scalar of g = eta + 2 H l l: M r^3 / (r^4 + a^2 z^2). */
  H: number;
  /** Spatial part of the null covector l_mu = (1, l). */
  readonly l: Float64Array;
  /** Gradient of H. */
  readonly gradH: Float64Array;
  /** Gradient of l, row-major: `gradL[3 * i + j]` is the derivative of `l[i]` along axis j. */
  readonly gradL: Float64Array;
}

export function createKerrField(): KerrField {
  return { r: 0, H: 0, l: new Float64Array(3), gradH: new Float64Array(3), gradL: new Float64Array(9) };
}

/**
 * Fill `out` with the Kerr-Schild fields of a hole of mass `mass` and spin length `a` at the
 * point (x, y, z) of its own frame.
 *
 * H = M r^3 / (r^4 + a^2 z^2) and l = (1, (r x + a y)/(r^2 + a^2), (r y - a x)/(r^2 + a^2), z/r)
 * are Visser 2007 (arXiv:0706.0622) eqs 43 and 44, the form Kerr gave in 1963. The gradients
 * follow by differentiating eq 33 implicitly: with S = r^4 + a^2 z^2,
 * grad r = (r^3 x, r^3 y, r (r^2 + a^2) z) / S.
 *
 * A mass that is not positive gives flat space: every field zero.
 */
export function kerrField(out: KerrField, x: number, y: number, z: number, mass: number, a: number): KerrField {
  const { l, gradH, gradL } = out;
  if (!(mass > 0)) {
    out.r = 0;
    out.H = 0;
    l.fill(0);
    gradH.fill(0);
    gradL.fill(0);
    return out;
  }
  // Work in units of the mass, so that a point a million radii out and a point on the floor
  // both keep r^4 inside Float32's range in the shader's copy of these lines.
  const inv = 1 / mass;
  const X = x * inv;
  const Y = y * inv;
  const Z = z * inv;
  const A = a * inv;

  const r2raw = ksRadiusSquared(X, Y, Z, A);
  const floored = !(r2raw >= KERR_R_FLOOR * KERR_R_FLOOR);
  const r = floored ? KERR_R_FLOOR : Math.sqrt(r2raw);
  // Everything below is written with ratios that stay of order one (z/r, a/r) and never with
  // r^4 or S = r^4 + a^2 z^2 themselves: with k = a z / r^2, S = r^4 (1 + k^2).
  const ir = 1 / r;
  const ar = A * ir;
  const c = Z * ir;
  const k = ar * c;
  const d = 1 / (1 + k * k);
  const H = ir * d;

  // grad r = (x, y, (1 + a^2/r^2) z) / (r (1 + k^2)). Where r is held at the floor it no longer
  // varies, so its gradient is zero there.
  const g = floored ? 0 : ir * d;
  const rx = X * g;
  const ry = Y * g;
  const rz = (1 + ar * ar) * Z * g;

  // grad H = [(3 k^2 - 1) grad r - 2 (a/r)^2 (z/r) ez] / (r^2 (1 + k^2)^2).
  const hd = ir * ir * d * d;
  const hr = (3 * k * k - 1) * hd;
  const hz = -2 * ar * ar * c * hd;

  const q = 1 / (r * r + A * A);
  const lx = (r * X + A * Y) * q;
  const ly = (r * Y - A * X) * q;
  const lz = Math.min(1, Math.max(-1, c));
  // d l_x = [(x - 2 r l_x) grad r + r ex + a ey] / (r^2 + a^2), and the same for l_y with
  // (y - 2 r l_y) and r ey - a ex; d l_z = ez / r - z grad r / r^2.
  const cx = (X - 2 * r * lx) * q;
  const cy = (Y - 2 * r * ly) * q;
  const cz = -c * ir;

  out.r = r * mass;
  out.H = H;
  l[0] = lx;
  l[1] = ly;
  l[2] = lz;
  gradH[0] = hr * rx * inv;
  gradH[1] = hr * ry * inv;
  gradH[2] = (hr * rz + hz) * inv;
  gradL[0] = (cx * rx + r * q) * inv;
  gradL[1] = (cx * ry + A * q) * inv;
  gradL[2] = cx * rz * inv;
  gradL[3] = (cy * rx - A * q) * inv;
  gradL[4] = (cy * ry + r * q) * inv;
  gradL[5] = cy * rz * inv;
  gradL[6] = cz * rx * inv;
  gradL[7] = cz * ry * inv;
  gradL[8] = (cz * rz + ir) * inv;
  return out;
}

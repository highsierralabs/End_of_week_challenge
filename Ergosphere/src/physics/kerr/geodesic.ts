// Geodesics of the Kerr-Schild metric two ways: Hamilton's equations in an affine parameter
// (photons and bodies, one hole or several superposed), and the coordinate-time acceleration of
// a body with a given velocity (architecture.md sections 5.1, 5.4 and 5.5). Also the constants
// of motion the tests and the disk use.
//
// The one thing to know before changing anything: momenta here are covariant, ordered
// (p_t, p_x, p_y, p_z), and the right-hand side is the plain Hamiltonian flow of
// Hm = (1/2) g^{mu nu} p_mu p_nu. A camera ray is the real photon's momentum integrated
// *backwards* (a negative affine step), never a reversed momentum integrated forwards: around a
// spinning hole those are different curves. The inner routines write into module-level scratch
// records, so they are not re-entrant; nothing here is asynchronous, so that is safe.
import { IDENTITY_MAT3, ZERO3, type Vec3, type Vec4 } from '../../contracts/math';
import { type HoleParams } from '../../contracts/physics';
import { createKerrField, holeFrame, kerrField, ksRadius, KERR_R_FLOOR, type HoleFrame, type KerrHole } from './field';

const F = createKerrField();
const RHS = new Float64Array(7);
const STATE = new Float64Array(7);
const ACC = new Float64Array(3);

/** The frame of a hole that is already in its own frame: no shift, no rotation. */
export function ownFrame(hole: KerrHole): HoleFrame {
  return { hole, pos: ZERO3, vel: ZERO3, rot: IDENTITY_MAT3 };
}

/** The frames of a list of scene holes, for the functions that take `HoleFrame[]`. Build once per scene, not per step. */
export function holeFrames(holes: readonly HoleParams[]): HoleFrame[] {
  return holes.map(holeFrame);
}

/**
 * Hamilton's equations for Hm = (1/2)(eta^{mu nu} - sum 2 H l^mu l^nu) p_mu p_nu, the
 * superposed Kerr-Schild inverse metric of architecture.md section 5.4 (for one hole, exactly
 * Kerr: Visser 2007, arXiv:0706.0622, eqs 45 and 46, with l^mu = (-1, l)).
 *
 * With P = l^mu p_mu = -p_t + l.p for each hole:
 *   dt/dlambda   = -p_t + sum 2 H P
 *   dx_i/dlambda =  p_i - sum 2 H P l_i
 *   dp_i/dlambda =  sum [ P^2 d_i H + 2 H P (d_i l_j) p_j ]
 * and p_t is constant because nothing depends on t.
 *
 * `state` is (t, x, y, z, p_x, p_y, p_z); `out` receives its derivative. No allocation.
 */
export function geodesicRhsInto(out: Float64Array, state: Float64Array, pt: number, frames: readonly HoleFrame[]): void {
  const x = state[1]!;
  const y = state[2]!;
  const z = state[3]!;
  const px = state[4]!;
  const py = state[5]!;
  const pz = state[6]!;
  let st = 0;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  let fx = 0;
  let fy = 0;
  let fz = 0;
  for (let k = 0; k < frames.length; k++) {
    const f = frames[k]!;
    const m = f.rot;
    const ox = x - f.pos[0];
    const oy = y - f.pos[1];
    const oz = z - f.pos[2];
    // Into the hole's spin frame: positions and covariant momenta rotate alike.
    const X = m[0] * ox + m[1] * oy + m[2] * oz;
    const Y = m[3] * ox + m[4] * oy + m[5] * oz;
    const Z = m[6] * ox + m[7] * oy + m[8] * oz;
    const qx = m[0] * px + m[1] * py + m[2] * pz;
    const qy = m[3] * px + m[4] * py + m[5] * pz;
    const qz = m[6] * px + m[7] * py + m[8] * pz;
    kerrField(F, X, Y, Z, f.hole.mass, f.hole.a);
    const l = F.l;
    const gH = F.gradH;
    const gL = F.gradL;
    const P = -pt + l[0]! * qx + l[1]! * qy + l[2]! * qz;
    const c = 2 * F.H * P;
    const ax = -c * l[0]!;
    const ay = -c * l[1]!;
    const az = -c * l[2]!;
    const bx = P * P * gH[0]! + c * (gL[0]! * qx + gL[3]! * qy + gL[6]! * qz);
    const by = P * P * gH[1]! + c * (gL[1]! * qx + gL[4]! * qy + gL[7]! * qz);
    const bz = P * P * gH[2]! + c * (gL[2]! * qx + gL[5]! * qy + gL[8]! * qz);
    // Back to the scene's axes with the transpose.
    st += c;
    sx += m[0] * ax + m[3] * ay + m[6] * az;
    sy += m[1] * ax + m[4] * ay + m[7] * az;
    sz += m[2] * ax + m[5] * ay + m[8] * az;
    fx += m[0] * bx + m[3] * by + m[6] * bz;
    fy += m[1] * bx + m[4] * by + m[7] * bz;
    fz += m[2] * bx + m[5] * by + m[8] * bz;
  }
  out[0] = -pt + st;
  out[1] = px + sx;
  out[2] = py + sy;
  out[3] = pz + sz;
  out[4] = fx;
  out[5] = fy;
  out[6] = fz;
}

/** The derivative of position (dt, dx, dy, dz) and of spatial momentum along the affine parameter. */
export interface GeodesicRhs {
  readonly dx: Vec4;
  readonly dp: Vec3;
}

function rhsOf(x: Vec3, p: Vec4, frames: readonly HoleFrame[]): GeodesicRhs {
  STATE[0] = 0;
  STATE[1] = x[0];
  STATE[2] = x[1];
  STATE[3] = x[2];
  STATE[4] = p[1];
  STATE[5] = p[2];
  STATE[6] = p[3];
  geodesicRhsInto(RHS, STATE, p[0], frames);
  return { dx: [RHS[0]!, RHS[1]!, RHS[2]!, RHS[3]!], dp: [RHS[4]!, RHS[5]!, RHS[6]!] };
}

/** Hamilton's equations for one hole in its own frame. Valid for null and timelike momenta. */
export function geodesicRhs(x: Vec3, p: Vec4, hole: KerrHole): GeodesicRhs {
  return rhsOf(x, p, [ownFrame(hole)]);
}

/** The same for the scene's holes superposed, each in its own position and spin frame. */
export function geodesicRhsHoles(x: Vec3, p: Vec4, holes: readonly HoleParams[]): GeodesicRhs {
  return rhsOf(x, p, holeFrames(holes));
}

/** Hm = (1/2) g^{mu nu} p_mu p_nu for prepared frames: 0 for light, -1/2 for a body of unit mass. */
export function hamiltonianFrames(x: Vec3, p: Vec4, frames: readonly HoleFrame[]): number {
  let hm = 0.5 * (-p[0] * p[0] + p[1] * p[1] + p[2] * p[2] + p[3] * p[3]);
  for (const f of frames) {
    const m = f.rot;
    const ox = x[0] - f.pos[0];
    const oy = x[1] - f.pos[1];
    const oz = x[2] - f.pos[2];
    kerrField(F, m[0] * ox + m[1] * oy + m[2] * oz, m[3] * ox + m[4] * oy + m[5] * oz, m[6] * ox + m[7] * oy + m[8] * oz, f.hole.mass, f.hole.a);
    const qx = m[0] * p[1] + m[1] * p[2] + m[2] * p[3];
    const qy = m[3] * p[1] + m[4] * p[2] + m[5] * p[3];
    const qz = m[6] * p[1] + m[7] * p[2] + m[8] * p[3];
    const P = -p[0] + F.l[0]! * qx + F.l[1]! * qy + F.l[2]! * qz;
    hm -= F.H * P * P;
  }
  return hm;
}

export function hamiltonian(x: Vec3, p: Vec4, hole: KerrHole): number {
  return hamiltonianFrames(x, p, [ownFrame(hole)]);
}

export function hamiltonianHoles(x: Vec3, p: Vec4, holes: readonly HoleParams[]): number {
  return hamiltonianFrames(x, p, holeFrames(holes));
}

/**
 * The coordinate acceleration d^2 x / dt^2 of a freely falling body at (x, y, z) with coordinate
 * velocity (vx, vy, vz), in a hole's own frame, written to `out[offset..offset+2]`. No
 * allocation: this is the form the worker's force loop calls.
 *
 * It is the geodesic equation with t as the parameter (architecture.md section 5.5, law 2),
 *   a^i = -Gamma^i_{ab} v^a v^b + Gamma^0_{ab} v^a v^b v^i,   v^a = (1, v),
 * with the connection of g = eta + 2 H l l contracted by hand so that only H, l and their
 * gradients appear. Writing L = l_a v^a = 1 + l.v, D = v.grad, and lowering with
 * W_c = g_{cd} Gamma^d_{ab} v^a v^b = v^a v^b d_a h_{cb} - (1/2) d_c h_{ab} v^a v^b for
 * h = 2 H l l:
 *   W_0 = 2 L DH + 2 H (v.Dl)
 *   W_i = 2 L (DH l_i + H Dl_i) + 2 H l_i (v.Dl) - L^2 d_i H - 2 H L (v.d_i l)
 * and raising with g^{-1} = eta - 2 H l l, with C = l^c W_c = -W_0 + l.W:
 *   Gamma^0 = -W_0 + 2 H C,   Gamma^i = W_i - 2 H l_i C.
 * This derivation is this build's own; tests/physics/kerr/accel.test.ts checks it against the
 * Hamiltonian flow above, which shares only H and l with it.
 */
export function geodesicAccelInto(out: Float64Array | number[], offset: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, mass: number, a: number): void {
  kerrField(F, x, y, z, mass, a);
  const l = F.l;
  const gH = F.gradH;
  const gL = F.gradL;
  const H = F.H;
  const lx = l[0]!;
  const ly = l[1]!;
  const lz = l[2]!;
  const L = 1 + lx * vx + ly * vy + lz * vz;
  const DH = gH[0]! * vx + gH[1]! * vy + gH[2]! * vz;
  // Dl_i = v_j d_j l_i, and B_j = v_i d_j l_i.
  const dlx = gL[0]! * vx + gL[1]! * vy + gL[2]! * vz;
  const dly = gL[3]! * vx + gL[4]! * vy + gL[5]! * vz;
  const dlz = gL[6]! * vx + gL[7]! * vy + gL[8]! * vz;
  const bx = gL[0]! * vx + gL[3]! * vy + gL[6]! * vz;
  const by = gL[1]! * vx + gL[4]! * vy + gL[7]! * vz;
  const bz = gL[2]! * vx + gL[5]! * vy + gL[8]! * vz;
  const A = vx * dlx + vy * dly + vz * dlz;
  const W0 = 2 * L * DH + 2 * H * A;
  const Wx = 2 * L * (DH * lx + H * dlx) + 2 * H * lx * A - L * L * gH[0]! - 2 * H * L * bx;
  const Wy = 2 * L * (DH * ly + H * dly) + 2 * H * ly * A - L * L * gH[1]! - 2 * H * L * by;
  const Wz = 2 * L * (DH * lz + H * dlz) + 2 * H * lz * A - L * L * gH[2]! - 2 * H * L * bz;
  const C = -W0 + lx * Wx + ly * Wy + lz * Wz;
  const G0 = -W0 + 2 * H * C;
  out[offset] = -(Wx - 2 * H * lx * C) + G0 * vx;
  out[offset + 1] = -(Wy - 2 * H * ly * C) + G0 * vy;
  out[offset + 2] = -(Wz - 2 * H * lz * C) + G0 * vz;
}

/** The coordinate acceleration of a test body with coordinate velocity `v`, in a hole's own frame. */
export function geodesicAccel(x: Vec3, v: Vec3, hole: KerrHole): Vec3 {
  geodesicAccelInto(ACC, 0, x[0], x[1], x[2], v[0], v[1], v[2], hole.mass, hole.a);
  return [ACC[0]!, ACC[1]!, ACC[2]!];
}

/**
 * dtau/dt = sqrt(-g_{ab} v^a v^b) for a body with coordinate velocity `v` in a hole's own frame
 * (architecture.md section 5.8): sqrt(1 - v^2 - 2 H (1 + l.v)^2). Zero when the velocity is not
 * slower than light there, never NaN.
 */
export function properTimeRate(x: Vec3, v: Vec3, hole: KerrHole): number {
  kerrField(F, x[0], x[1], x[2], hole.mass, hole.a);
  const L = 1 + F.l[0]! * v[0] + F.l[1]! * v[1] + F.l[2]! * v[2];
  const s = 1 - (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) - 2 * F.H * L * L;
  return s > 0 ? Math.sqrt(s) : 0;
}

/**
 * Whether the coordinate velocity `v` at `x` belongs to a body: (1, v) timelike in the metric,
 * (dtau/dt)^2 = 1 - v^2 - 2 H (1 + l.v)^2 > 0. Then it is also future-directed, because the
 * Kerr-Schild t is a time function everywhere (g^tt = -1 - 2H < 0) and dt/dtau > 0. The same
 * test as `properTimeRate(x, v, hole) > 0`.
 */
export function isTimelikeVelocity(x: Vec3, v: Vec3, hole: KerrHole): boolean {
  return properTimeRate(x, v, hole) > 0;
}

/**
 * The covariant momentum per unit mass, p_mu = g_{mu nu} u^nu, of a body with coordinate
 * velocity `v` in a hole's own frame.
 *
 * For a velocity that no body can have (`isTimelikeVelocity` false: at or beyond the local
 * light cone) it returns four NaNs, on purpose and as the one exception to the build's rule
 * against NaN: there is no momentum to give, and before Rev 2 a floored normalisation turned
 * such a velocity into an energy as large as 1e143 (plan T02, Rev 2). Callers that may pass
 * such a velocity test `isTimelikeVelocity` first, or `Number.isFinite(p[0])` after.
 */
export function momentumFromVelocity(x: Vec3, v: Vec3, hole: KerrHole): Vec4 {
  kerrField(F, x[0], x[1], x[2], hole.mass, hole.a);
  const L = 1 + F.l[0]! * v[0] + F.l[1]! * v[1] + F.l[2]! * v[2];
  const s = 1 - (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) - 2 * F.H * L * L;
  if (!(s > 0) || !Number.isFinite(s)) return [Number.NaN, Number.NaN, Number.NaN, Number.NaN];
  const ut = 1 / Math.sqrt(s);
  const c = 2 * F.H * L * ut;
  return [-ut + c, ut * v[0] + c * F.l[0]!, ut * v[1] + c * F.l[1]!, ut * v[2] + c * F.l[2]!];
}

/** The coordinate velocity dx/dt of the geodesic with covariant momentum `p`, in a hole's own frame. */
export function velocityFromMomentum(x: Vec3, p: Vec4, hole: KerrHole): Vec3 {
  const { dx } = geodesicRhs(x, p, hole);
  const dt = dx[0] !== 0 ? dx[0] : 1e-300;
  return [dx[1] / dt, dx[2] / dt, dx[3] / dt];
}

/** The conserved quantities of a geodesic of one hole, in that hole's own frame. */
export interface ConstantsOfMotion {
  /** E = -p_t, the energy at infinity. */
  readonly energy: number;
  /** L_z = x p_y - y p_x, the angular momentum about the spin axis. */
  readonly lz: number;
  /** Carter's constant Q. */
  readonly carter: number;
  /** The squared rest mass, -g^{mu nu} p_mu p_nu: 0 for light, 1 for a body of unit mass. */
  readonly mu2: number;
}

/**
 * Energy, axial angular momentum and Carter's constant of the geodesic through `x` with
 * covariant momentum `p`, in a hole's own frame.
 *
 * E = -p_t and L = p_phi are the Killing constants, and
 * Q = p_theta^2 + cos^2(theta) [a^2 (mu^2 - p_t^2) + p_phi^2 / sin^2(theta)]
 * is Carter's (Bardeen, Press and Teukolsky 1972, ApJ 178, 347, eq 2.8). Kerr-Schild and
 * Boyer-Lindquist coordinates share r and theta, and t and phi differ only by functions of r,
 * so p_theta, p_t and p_phi are the same numbers in both. With
 * x + i y = (r + i a) sin(theta) e^{i phi} and z = r cos(theta),
 * p_theta = cot(theta) (x p_x + y p_y) - r sin(theta) p_z, and since
 * (x p_x + y p_y)^2 + (x p_y - y p_x)^2 = (r^2 + a^2) sin^2(theta) (p_x^2 + p_y^2),
 *   Q = c^2 (r^2 + a^2)(p_x^2 + p_y^2) - 2 z (x p_x + y p_y) p_z + (r^2 - z^2) p_z^2
 *       + c^2 a^2 (mu^2 - E^2),          c = cos(theta) = z / r,
 * which has no pole on the axis. For a = 0 it is L^2 - L_z^2.
 */
export function constantsOfMotion(x: Vec3, p: Vec4, hole: KerrHole): ConstantsOfMotion {
  const mu2 = -2 * hamiltonian(x, p, hole);
  return { energy: -p[0], lz: x[0] * p[2] - x[1] * p[1], carter: carterConstant(x, p, mu2, hole), mu2 };
}

/**
 * Carter's constant Q of the geodesic through `x` with covariant momentum `p` and squared rest
 * mass `mu2` (0 for light), in a hole's own frame: the formula of `constantsOfMotion`, alone,
 * for a caller that knows mu2 (the GLSL chunk has the same function). Bardeen, Press and
 * Teukolsky 1972, eq 2.8, in the form without a pole on the axis derived above.
 */
export function carterConstant(x: Vec3, p: Vec4, mu2: number, hole: KerrHole): number {
  const a = hole.a;
  const r = Math.max(ksRadius(x, a), KERR_R_FLOOR * hole.mass);
  const energy = -p[0];
  const c = r > 0 ? Math.min(1, Math.max(-1, x[2] / r)) : 0;
  const pp = p[1] * p[1] + p[2] * p[2];
  return c * c * (r * r + a * a) * pp - 2 * x[2] * (x[0] * p[1] + x[1] * p[2]) * p[3] + (r * r - x[2] * x[2]) * p[3] * p[3] + c * c * a * a * (mu2 - energy * energy);
}

/**
 * The radial potential of a Kerr geodesic, R(r) = [E (r^2 + a^2) - a L]^2
 * - Delta [mu^2 r^2 + (L - a E)^2 + Q], Delta = r^2 - 2 M r + a^2 (Bardeen, Press and Teukolsky
 * 1972, eq 2.9; Carter 1968): (Sigma dr/dlambda)^2 = R(r), so a geodesic moves only where R >= 0
 * and turns where R = 0. E, L = L_z and Q as `constantsOfMotion` gives them; mu2 0 for light.
 */
export function radialPotential(r: number, energy: number, lz: number, carter: number, mu2: number, hole: KerrHole): number {
  const a = hole.a;
  const w = energy * (r * r + a * a) - a * lz;
  const k = lz - a * energy;
  return w * w - (r * r - 2 * hole.mass * r + a * a) * (mu2 * r * r + k * k + carter);
}

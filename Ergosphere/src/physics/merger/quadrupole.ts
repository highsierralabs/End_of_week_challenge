// The quadrupole formula for any set of moving masses (architecture.md section 5.6): the mass
// quadrupole, its second and third time derivatives written out from positions, velocities,
// accelerations and jerks, and the power and angular momentum the waves carry off. The second
// derivative is what the worker stores in the wave history (contracts/gw.ts); `strainAt` there
// turns it into the two polarisations an observer measures.
//
// The one thing to know before changing anything: nothing here differentiates positions
// numerically. A simulated position is noisy at the level of the integrator's tolerance and two
// numerical derivatives of it would be noise; the derivatives below are exact for the state they
// are given. Six components everywhere, in the contract's order xx, xy, xz, yy, yz, zz. Sim
// units, G = c = 1. The functions ending in `Into` allocate nothing.
//
// Formulas: Blanchet, "Post-Newtonian theory for gravitational waves", Living Rev. Relativ.
// (arXiv:1310.1528, the 2024 revision v6), section 1.1.2: equation 4 (the trace-free moment),
// equation 5 (the power) and equation 6 (the angular momentum flux).
import { type Vec3, ZERO3 } from '../../contracts/math';
import { GW_STRIDE } from '../../contracts/gw';

/** Six numbers of a symmetric tensor: xx, xy, xz, yy, yz, zz. */
export type Sym6 = Float64Array | number[];

/** The double contraction A_ij B_ij of two symmetric tensors. */
export function contract6(a: ArrayLike<number>, b: ArrayLike<number>): number {
  return a[0]! * b[0]! + a[3]! * b[3]! + a[5]! * b[5]! + 2 * (a[1]! * b[1]! + a[2]! * b[2]! + a[4]! * b[4]!);
}

/** Remove the trace in place: Q_ij - delta_ij Q_kk / 3. */
export function traceFree6(q: Sym6): Sym6 {
  const third = (q[0]! + q[3]! + q[5]!) / 3;
  q[0]! -= third;
  q[3]! -= third;
  q[5]! -= third;
  return q;
}

/**
 * The trace-free mass quadrupole Q_ij = sum m (x_i x_j - delta_ij x^2 / 3) of the first `count`
 * bodies about `origin` (Blanchet's equation 4 for point masses). `pos` holds three numbers per
 * body.
 */
export function quadrupoleInto(out: Sym6, count: number, mass: ArrayLike<number>, pos: ArrayLike<number>, origin: Vec3 = ZERO3): Sym6 {
  for (let c = 0; c < GW_STRIDE; c++) out[c] = 0;
  for (let i = 0; i < count; i++) {
    const m = mass[i]!;
    const x = pos[3 * i]! - origin[0];
    const y = pos[3 * i + 1]! - origin[1];
    const z = pos[3 * i + 2]! - origin[2];
    out[0]! += m * x * x;
    out[1]! += m * x * y;
    out[2]! += m * x * z;
    out[3]! += m * y * y;
    out[4]! += m * y * z;
    out[5]! += m * z * z;
  }
  return traceFree6(out);
}

/** The trace-free mass quadrupole of a set of bodies about the origin, as a new array. */
export function quadrupole(masses: ArrayLike<number>, positions: ArrayLike<number>, origin: Vec3 = ZERO3): number[] {
  return quadrupoleInto([0, 0, 0, 0, 0, 0], Math.min(masses.length, Math.floor(positions.length / 3)), masses, positions, origin) as number[];
}

/**
 * The second time derivative of sum m x_i x_j about a point moving at constant velocity:
 * sum m (a_i x_j + 2 v_i v_j + x_i a_j), with x and v taken relative to `origin` and
 * `originVel`. The trace is kept, as the wave history allows (every reader projects it away);
 * call `traceFree6` for the trace-free tensor. When `origin` is the barycentre, an acceleration
 * of the barycentre itself would drop out, because sum m x is then zero.
 */
export function quadrupole2Into(out: Sym6, count: number, mass: ArrayLike<number>, pos: ArrayLike<number>, vel: ArrayLike<number>, acc: ArrayLike<number>, origin: Vec3 = ZERO3, originVel: Vec3 = ZERO3): Sym6 {
  for (let c = 0; c < GW_STRIDE; c++) out[c] = 0;
  for (let i = 0; i < count; i++) {
    const m = mass[i]!;
    const x = pos[3 * i]! - origin[0];
    const y = pos[3 * i + 1]! - origin[1];
    const z = pos[3 * i + 2]! - origin[2];
    const vx = vel[3 * i]! - originVel[0];
    const vy = vel[3 * i + 1]! - originVel[1];
    const vz = vel[3 * i + 2]! - originVel[2];
    const ax = acc[3 * i]!;
    const ay = acc[3 * i + 1]!;
    const az = acc[3 * i + 2]!;
    out[0]! += 2 * m * (ax * x + vx * vx);
    out[1]! += m * (ax * y + ay * x + 2 * vx * vy);
    out[2]! += m * (ax * z + az * x + 2 * vx * vz);
    out[3]! += 2 * m * (ay * y + vy * vy);
    out[4]! += m * (ay * z + az * y + 2 * vy * vz);
    out[5]! += 2 * m * (az * z + vz * vz);
  }
  return out;
}

/**
 * The third time derivative of sum m x_i x_j:
 * sum m (j_i x_j + 3 a_i v_j + 3 v_i a_j + x_i j_j), `jerk` being the rate of change of the
 * acceleration (`pointMassJerkInto` gives it for bodies under Newtonian gravity).
 */
export function quadrupole3Into(out: Sym6, count: number, mass: ArrayLike<number>, pos: ArrayLike<number>, vel: ArrayLike<number>, acc: ArrayLike<number>, jerk: ArrayLike<number>, origin: Vec3 = ZERO3, originVel: Vec3 = ZERO3): Sym6 {
  for (let c = 0; c < GW_STRIDE; c++) out[c] = 0;
  for (let i = 0; i < count; i++) {
    const m = mass[i]!;
    const x = pos[3 * i]! - origin[0];
    const y = pos[3 * i + 1]! - origin[1];
    const z = pos[3 * i + 2]! - origin[2];
    const vx = vel[3 * i]! - originVel[0];
    const vy = vel[3 * i + 1]! - originVel[1];
    const vz = vel[3 * i + 2]! - originVel[2];
    const ax = acc[3 * i]!;
    const ay = acc[3 * i + 1]!;
    const az = acc[3 * i + 2]!;
    const jx = jerk[3 * i]!;
    const jy = jerk[3 * i + 1]!;
    const jz = jerk[3 * i + 2]!;
    out[0]! += 2 * m * (jx * x + 3 * ax * vx);
    out[1]! += m * (jx * y + jy * x + 3 * (ax * vy + ay * vx));
    out[2]! += m * (jx * z + jz * x + 3 * (ax * vz + az * vx));
    out[3]! += 2 * m * (jy * y + 3 * ay * vy);
    out[4]! += m * (jy * z + jz * y + 3 * (ay * vz + az * vy));
    out[5]! += 2 * m * (jz * z + 3 * az * vz);
  }
  return out;
}

/**
 * The rate of change of the Newtonian acceleration of each point mass: Newton's law
 * a_i = sum m_j d / d^3 differentiated once in time, with d = x_j - x_i and u = v_j - v_i:
 * sum m_j (u / d^3 - 3 (d . u) d / d^5). Three numbers per body into `out`. Two bodies at the
 * same point contribute nothing rather than a NaN.
 */
export function pointMassJerkInto(out: Float64Array | number[], count: number, mass: ArrayLike<number>, pos: ArrayLike<number>, vel: ArrayLike<number>): Float64Array | number[] {
  for (let i = 0; i < 3 * count; i++) out[i] = 0;
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      const dx = pos[3 * j]! - pos[3 * i]!;
      const dy = pos[3 * j + 1]! - pos[3 * i + 1]!;
      const dz = pos[3 * j + 2]! - pos[3 * i + 2]!;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (!(d2 > 0)) continue;
      const ux = vel[3 * j]! - vel[3 * i]!;
      const uy = vel[3 * j + 1]! - vel[3 * i + 1]!;
      const uz = vel[3 * j + 2]! - vel[3 * i + 2]!;
      const inv3 = 1 / (d2 * Math.sqrt(d2));
      const radial = (3 * (dx * ux + dy * uy + dz * uz)) / d2;
      const jx = inv3 * (ux - radial * dx);
      const jy = inv3 * (uy - radial * dy);
      const jz = inv3 * (uz - radial * dz);
      if (!Number.isFinite(jx + jy + jz)) continue;
      out[3 * i]! += mass[j]! * jx;
      out[3 * i + 1]! += mass[j]! * jy;
      out[3 * i + 2]! += mass[j]! * jz;
      out[3 * j]! -= mass[i]! * jx;
      out[3 * j + 1]! -= mass[i]! * jy;
      out[3 * j + 2]! -= mass[i]! * jz;
    }
  }
  return out;
}

/**
 * The power carried off by the waves, from the third derivative of the quadrupole:
 * (1/5) Q3_ij Q3_ij with the trace removed (Blanchet's equation 5 with G = c = 1). The trace is
 * removed here, so either form of the tensor may be passed.
 */
export function radiatedPower(q3: ArrayLike<number>): number {
  const third = (q3[0]! + q3[3]! + q3[5]!) / 3;
  const xx = q3[0]! - third;
  const yy = q3[3]! - third;
  const zz = q3[5]! - third;
  return 0.2 * (xx * xx + yy * yy + zz * zz + 2 * (q3[1]! * q3[1]! + q3[2]! * q3[2]! + q3[4]! * q3[4]!));
}

/**
 * The angular momentum carried off by the waves per unit time, as a vector:
 * (2/5) epsilon_iab Q2_ac Q3_bc (Blanchet's equation 6 with G = c = 1). The trace of either
 * tensor drops out of this product, so it need not be removed.
 */
export function angularMomentumFlux(q2: ArrayLike<number>, q3: ArrayLike<number>): Vec3 {
  // Rows of the two symmetric matrices.
  const a: readonly [Vec3, Vec3, Vec3] = [
    [q2[0]!, q2[1]!, q2[2]!],
    [q2[1]!, q2[3]!, q2[4]!],
    [q2[2]!, q2[4]!, q2[5]!],
  ];
  const b: readonly [Vec3, Vec3, Vec3] = [
    [q3[0]!, q3[1]!, q3[2]!],
    [q3[1]!, q3[3]!, q3[4]!],
    [q3[2]!, q3[4]!, q3[5]!],
  ];
  // m(r, s) = sum_c Q2_rc Q3_sc; the flux along i is (2/5) (m(j, k) - m(k, j)), i j k cyclic.
  const m = (r: 0 | 1 | 2, s: 0 | 1 | 2): number => a[r][0] * b[s][0] + a[r][1] * b[s][1] + a[r][2] * b[s][2];
  return [0.4 * (m(1, 2) - m(2, 1)), 0.4 * (m(2, 0) - m(0, 2)), 0.4 * (m(0, 1) - m(1, 0))];
}

// The kick: the velocity a merged hole is left with because the last waves of the merger carry
// momentum off unevenly (architecture.md section 5.6). The fit is the one Gerosa and Kesden
// (2016, Phys. Rev. D 93, 124066; arXiv:1605.01067) assemble in their section V C, equations 44
// to 47, from the numerical-relativity results of Gonzalez et al. (2007), Campanelli et al.
// (2007) and Lousto and Zlochower (2008, 2011, 2012, 2013).
//
// The one thing to know before changing anything: the part of the kick along the orbit's axis
// depends on where in their last orbit the two holes are when they merge (the cosine of the
// angle called Theta below), and the direction of the part in the orbital plane depends on it
// too. No simple formula predicts that phase; in nature it is as good as random. Here it is
// taken from the positions of the two holes at hand-over, so the same scene always gives the
// same kick, and `speedPeak` says what the kick would be at the most favourable phase.
import { cross, dot, norm, normalize, scale, sub, type Vec3 } from '../../contracts/math';
import { C_M_S } from '../../contracts/units';

/**
 * The coefficients, in km/s, as Gerosa and Kesden 2016 list them after their equation 47:
 * A and B from Gonzalez et al. 2007 (whose abstract and fit give A = 1.20e4, B = -0.93, read
 * there too); H and the angle zeta from Lousto and Zlochower 2008; V11, VA, VB, VC from Lousto
 * et al. 2012; C2 and C3 from Lousto and Zlochower 2013.
 */
export const KICK_FIT = {
  A: 1.2e4,
  B: -0.93,
  H: 6.9e3,
  /** Angle between the mass term and the in-plane spin term, degrees. */
  zetaDegrees: 145,
  V11: 3677.76,
  VA: 2481.21,
  VB: 1792.45,
  VC: 1506.52,
  C2: 1140,
  C3: 2481,
} as const;

const KM_S = 1000 / C_M_S;

export interface Recoil {
  /** The kick relative to the pair's centre of mass, units of c. */
  readonly kick: Vec3;
  /** Its size, units of c. */
  readonly speed: number;
  /** The size it would have at the most favourable orbital phase at merger (cos Theta = 1). */
  readonly speedPeak: number;
  /** The three terms of the fit, signed, units of c: unequal masses, spin in the plane's direction, spin along the axis. */
  readonly massTerm: number;
  readonly spinInPlaneTerm: number;
  readonly spinAxisTerm: number;
  /** The cosine of the phase angle Theta that was used. */
  readonly cosTheta: number;
}

/**
 * The recoil of the remnant of holes `m1` and `m2` with dimensionless spin vectors `chi1` and
 * `chi2`. `lHat` is the unit vector along the orbital angular momentum and `from2to1` the
 * position of hole 1 relative to hole 2 at hand-over, which fixes the phase.
 *
 * With hole "1" the heavier, q = m2/m1 and eta = q/(1+q)^2 (Gerosa and Kesden's equations 36
 * and 44 to 47):
 *   Delta = (chi1 - q chi2)/(1+q),  chi~ = (chi1 + q^2 chi2)/(1+q)^2,
 *   v_m = A eta^2 (1-q)/(1+q) (1 + B eta),
 *   v_s,perp = H eta^2 Delta_par,
 *   v_s,par = 16 eta^2 [Delta_perp (V11 + 2 VA chi~_par + 4 VB chi~_par^2 + 8 VC chi~_par^3)
 *             + 2 chi~_perp Delta_par (C2 + 2 C3 chi~_par)] cos Theta,
 *   speed^2 = v_m^2 + 2 v_m v_s,perp cos zeta + v_s,perp^2 + v_s,par^2.
 * As a vector (Campanelli et al. 2007, ApJ 659, L5, equation 2):
 *   v = v_m e1 + v_s,perp (cos zeta e1 + sin zeta e2) + v_s,par lHat,
 * with e1 and e2 "orthogonal unit vectors in the orbital plane". The papers do not tie e1 to the
 * holes' positions; here e1 points from the heavier hole to the lighter one at hand-over and
 * e2 = lHat x e1 (our choice), and Theta is the angle between the in-plane part of Delta and
 * e1, without the fits' constant offset, which belongs to their simulations' starting points.
 */
export function recoil(m1: number, m2: number, chi1: Vec3, chi2: Vec3, lHat: Vec3, from2to1: Vec3): Recoil {
  const none: Recoil = { kick: [0, 0, 0], speed: 0, speedPeak: 0, massTerm: 0, spinInPlaneTerm: 0, spinAxisTerm: 0, cosTheta: 1 };
  if (!(m1 > 0) || !(m2 > 0) || !Number.isFinite(m1 + m2)) return none;
  // The fit's hole 1 is the heavier one.
  const swap = m2 > m1;
  const q = swap ? m1 / m2 : m2 / m1;
  const big = swap ? chi2 : chi1;
  const small = swap ? chi1 : chi2;
  const eta = q / ((1 + q) * (1 + q));
  const ez = normalize(lHat);
  // From the heavier hole to the lighter one, made perpendicular to the axis.
  const toLighter = swap ? from2to1 : scale(from2to1, -1);
  const inPlane = sub(toLighter, scale(ez, dot(toLighter, ez)));
  const fallback = normalize(cross(ez, Math.abs(ez[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const e1 = normalize(inPlane, fallback);
  const e2 = cross(ez, e1);

  const delta = scale(sub(big, scale(small, q)), 1 / (1 + q));
  const chiT: Vec3 = [(big[0] + q * q * small[0]) / ((1 + q) * (1 + q)), (big[1] + q * q * small[1]) / ((1 + q) * (1 + q)), (big[2] + q * q * small[2]) / ((1 + q) * (1 + q))];
  const deltaPar = dot(delta, ez);
  const deltaInPlane = sub(delta, scale(ez, deltaPar));
  const deltaPerp = norm(deltaInPlane);
  const chiPar = dot(chiT, ez);
  const chiInPlane = sub(chiT, scale(ez, chiPar));
  const chiPerp = norm(chiInPlane);
  // The phase: from the in-plane part of Delta, or of chi~ when Delta has none.
  let cosTheta = 1;
  if (deltaPerp > 1e-12) cosTheta = dot(deltaInPlane, e1) / deltaPerp;
  else if (chiPerp > 1e-12) cosTheta = dot(chiInPlane, e1) / chiPerp;
  cosTheta = Math.min(1, Math.max(-1, cosTheta));

  const f = KICK_FIT;
  const eta2 = eta * eta;
  const vm = f.A * eta2 * ((1 - q) / (1 + q)) * (1 + f.B * eta) * KM_S;
  const vPerp = f.H * eta2 * deltaPar * KM_S;
  const vParPeak = 16 * eta2 * (deltaPerp * (f.V11 + 2 * f.VA * chiPar + 4 * f.VB * chiPar * chiPar + 8 * f.VC * chiPar * chiPar * chiPar) + 2 * chiPerp * deltaPar * (f.C2 + 2 * f.C3 * chiPar)) * KM_S;
  const vPar = vParPeak * cosTheta;
  const zeta = (f.zetaDegrees * Math.PI) / 180;
  const a1 = vm + vPerp * Math.cos(zeta);
  const a2 = vPerp * Math.sin(zeta);
  const kick: Vec3 = [a1 * e1[0] + a2 * e2[0] + vPar * ez[0], a1 * e1[1] + a2 * e2[1] + vPar * ez[1], a1 * e1[2] + a2 * e2[2] + vPar * ez[2]];
  const planar2 = a1 * a1 + a2 * a2;
  if (!Number.isFinite(planar2 + vPar)) return none;
  return {
    kick,
    speed: Math.sqrt(planar2 + vPar * vPar),
    speedPeak: Math.sqrt(planar2 + vParPeak * vParPeak),
    massTerm: vm,
    spinInPlaneTerm: vPerp,
    spinAxisTerm: vPar,
    cosTheta,
  };
}

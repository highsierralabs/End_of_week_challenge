// How loud the higher harmonics of a merging pair are beside the main (2,2) tone (plan T24 Rev 4):
// during the inspiral from post-Newtonian theory at leading order, in the ringdown from fits to
// numerical-relativity simulations. A pair of equal masses has no (3,3) or (2,1) mode at all;
// the more unequal the pair, the louder they are. GW190412 (mass ratio about 3.6) was the first
// detection in which the (3,3) mode was clearly seen.
//
// The one thing to know before changing anything: every ratio here is of the strain amplitudes
// |h_lm| / |h_22| of the spin-weighted spherical-harmonic modes (Blanchet's equation 185), the
// same quantity in both sources, so the two can be joined. The inspiral ratios are for circular
// orbits without spins; the ringdown ratios were fitted to pairs without spins, mass ratios 1 to
// 11. Spins, eccentricity and larger mass ratios are outside both; the notes say so.
//
// Sources:
// - Blanchet, "Post-Newtonian theory for gravitational waves" (arXiv:1310.1528v6, 2024),
//   equation 490 (h_lm = (2 mu x / R) sqrt(16 pi / 5) H_lm e^(-i m psi)) and the leading terms of
//   equations 492 (H_21 = (i / 3) Delta x^(1/2)), 493 (H_33 = -(3/4) i sqrt(15/14) Delta x^(1/2)),
//   497 (H_44 = -(8/9) sqrt(5/7) (1 - 3 nu) x), with Delta = (m1 - m2) / m and x = (m Omega)^(2/3);
//   H_22 = 1 at that order.
// - Kamaretsos, Hannam, Husa and Sathyaprakash 2012, "Black-hole hair loss" (arXiv:1107.0854v3),
//   equations 32 to 34: alpha_21 = 0.13 alpha_22 (q - 1)^(1/2),
//   alpha_33 = 0.18 alpha_22 (q - 1)^(1/3), alpha_44 = 0.024 alpha_22 q^(3/4), q = m1 / m2 >= 1,
//   amplitudes taken 10 M (initial total mass) after the peak luminosity of the (2,2) mode, fitted
//   to simulations of mass ratios 1, 2, 3, 4 and 11 without spins (their table II).

/** Strain mode amplitude r |h_lm| per unit amplitude of the tensor that carries it (derivations in waveform.ts). */
export const MODE_STRAIN = {
  /** (2,2): a rotating quadrupole second derivative of amplitude A gives r |h_22| = A sqrt(16 pi / 5). */
  k22: Math.sqrt((16 * Math.PI) / 5),
  /** (3,3): an octupole third derivative T Re[i u u u e^(i Phi)] gives r |h_33| = T (2/9) sqrt(16 pi / 5) sqrt(15 / 14). */
  k33: (2 / 9) * Math.sqrt((16 * Math.PI) / 5) * Math.sqrt(15 / 14),
  /** (2,1): a current quadrupole second derivative T Re[sym(e3 u) e^(i Phi)] gives r |h_21| = T (2/3) sqrt(16 pi / 5). */
  k21: (2 / 3) * Math.sqrt((16 * Math.PI) / 5),
} as const;

/** The modes besides (2,2) that the merger model carries. */
export const HIGHER_MODES = [
  { l: 3, m: 3 },
  { l: 2, m: 1 },
  { l: 4, m: 4 },
] as const;

/** Kamaretsos et al. take the ringdown's amplitudes this many total masses after the (2,2) mode's peak luminosity. */
export const RINGDOWN_RATIO_DELAY = 10;
/** The largest mass ratio Kamaretsos et al. simulated (their table II): beyond it their fits are extrapolated. */
export const RINGDOWN_RATIO_Q_MAX = 11;

export interface ModeRatios {
  /** |h_33| / |h_22|, |h_21| / |h_22| and |h_44| / |h_22|. */
  readonly r33: number;
  readonly r21: number;
  readonly r44: number;
}

const masses = (m1: number, m2: number): { total: number; delta: number; nu: number; q: number } => {
  const a = m1 > 0 && Number.isFinite(m1) ? m1 : 0;
  const b = m2 > 0 && Number.isFinite(m2) ? m2 : 0;
  const total = a + b;
  if (!(total > 0)) return { total: 0, delta: 0, nu: 0, q: 1 };
  const small = Math.min(a, b);
  return { total, delta: Math.abs(a - b) / total, nu: (a * b) / (total * total), q: small > 0 ? Math.max(a, b) / small : Infinity };
};

/**
 * The inspiral's ratios at post-Newtonian parameter `x` = (m Omega)^(2/3), Omega the orbital
 * frequency: Blanchet's equations 492, 493 and 497 at leading order, as magnitudes (the (3,3) and
 * (2,1) modes are a quarter turn out of step with the orbit's phase times m; waveform.ts keeps
 * that). Without spins and for a circular orbit.
 */
export function inspiralModeRatios(m1: number, m2: number, x: number): ModeRatios {
  const { delta, nu } = masses(m1, m2);
  const xx = x > 0 && Number.isFinite(x) ? x : 0;
  const root = Math.sqrt(xx);
  return {
    r33: 0.75 * Math.sqrt(15 / 14) * delta * root,
    r21: (delta * root) / 3,
    r44: (8 / 9) * Math.sqrt(5 / 7) * (1 - 3 * nu) * xx,
  };
}

/**
 * The ringdown's ratios for a pair of masses m1 and m2 (Kamaretsos et al. 2012, equations 32 to
 * 34), with `outsideCalibration` beyond the mass ratio of their largest simulation. The fits'
 * cube and square roots of (q - 1) rise steeply just above equal masses, where no simulation
 * between 1 and 2 constrained them.
 */
export function ringdownModeRatios(m1: number, m2: number): ModeRatios & { readonly outsideCalibration: boolean } {
  const { q } = masses(m1, m2);
  const qq = Number.isFinite(q) ? q : RINGDOWN_RATIO_Q_MAX * 1e3;
  const above = Math.max(qq - 1, 0);
  return {
    r21: 0.13 * Math.sqrt(above),
    r33: 0.18 * Math.cbrt(above),
    r44: 0.024 * Math.pow(qq, 0.75),
    outsideCalibration: qq > RINGDOWN_RATIO_Q_MAX,
  };
}

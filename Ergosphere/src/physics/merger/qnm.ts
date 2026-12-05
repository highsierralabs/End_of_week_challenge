// The ringing of a black hole that has just formed: the frequency and the quality factor of its
// quasinormal modes from the fits of Berti, Cardoso and Will (2006, Phys. Rev. D 73, 064030;
// arXiv:gr-qc/0512160), appendix E (architecture.md section 5.6). Sim units: a mass is also a
// time, so an angular frequency is in radians per sim time.
//
// The one thing to know before changing anything: these are fits, good to the few percent their
// tables state, not the exact mode frequencies. The coefficients below were copied from the
// paper's tables VIII, IX and X; tests/physics/merger/qnm.test.ts holds them against the exact
// frequencies the same paper tabulates (its tables II, III and IV).
import { SPIN_MAX } from '../../contracts/physics';
import { SIM_TIME_S } from '../../contracts/units';

interface ModeFit {
  readonly l: number;
  readonly m: number;
  readonly n: number;
  /** F = M omega = f1 + f2 (1 - j)^f3 (the paper's equation E1). */
  readonly f: readonly [number, number, number];
  /** Q = q1 + q2 (1 - j)^q3 (equation E2). */
  readonly q: readonly [number, number, number];
}

/**
 * Berti, Cardoso and Will 2006: table VIII, rows m = 2, n = 0 and n = 1 and row m = -2, n = 0
 * (l = 2), and table IX, row m = 3, n = 0 (l = 3). The paper states the fits hold for spins from
 * 0 to 0.99, with a largest error of 1.85 percent (frequency) and 0.88 percent (quality factor)
 * for the first row.
 */
const MODE_FITS: readonly ModeFit[] = [
  { l: 2, m: 2, n: 0, f: [1.5251, -1.1568, 0.1292], q: [0.7, 1.4187, -0.499] },
  { l: 2, m: 2, n: 1, f: [1.3673, -1.026, 0.1628], q: [0.1, 0.5436, -0.4731] },
  { l: 3, m: 3, n: 0, f: [1.8956, -1.3043, 0.1818], q: [0.9, 2.343, -0.481] },
  // Table VIII, row m = -2, n = 0: the tone of a wave turning against the hole's spin.
  { l: 2, m: -2, n: 0, f: [0.2938, 0.0782, 1.3546], q: [1.67, 0.4192, 1.47] },
  // T24 Rev 4 (2026-12-05), the higher modes of an unequal merger. Table VIII, row m = 1, n = 0
  // (stated largest errors 2.03 percent in frequency, 3.65 in Q) and row m = -1, n = 0 (0.07,
  // 2.82); table X (l = 4), rows m = 4, n = 0 (1.83, 0.37) and m = -4, n = 0 (0.62, 0.63);
  // table IX, row m = -3, n = 0 (0.61, 0.79). Kamaretsos et al. 2012 (arXiv:1107.0854) quote the
  // same (2,1,0) and (4,4,0) rows as their equations 28 and 30.
  { l: 2, m: 1, n: 0, f: [0.6, -0.2339, 0.4175], q: [-0.3, 2.3561, -0.2277] },
  { l: 2, m: -1, n: 0, f: [0.3441, 0.0293, 2.001], q: [2.0, 0.1078, 5.0069] },
  { l: 3, m: -3, n: 0, f: [0.4673, 0.1296, 1.3255], q: [2.55, 0.6576, 1.3378] },
  { l: 4, m: 4, n: 0, f: [2.3, -1.5056, 0.2244], q: [1.1929, 3.1191, -0.4825] },
  { l: 4, m: -4, n: 0, f: [0.6256, 0.18, 1.3218], q: [3.4, 0.8696, 1.4074] },
];

/** The largest spin the fits were made for (the paper: "the range j in [0, 0.99]"). */
export const QNM_SPIN_MAX = 0.99;

export interface Qnm {
  /** The fit's dimensionless frequency F = M omega. */
  readonly dimensionless: number;
  /** Angular frequency of the oscillation, radians per sim time. */
  readonly omega: number;
  /** Cycles per sim time: omega / (2 pi). */
  readonly frequency: number;
  /** Quality factor Q = omega tau / 2 (the paper's equation 2.1). */
  readonly quality: number;
  /** Time for the amplitude to fall by a factor e, sim time. */
  readonly tau: number;
}

/** True for the modes this file carries: (2,2,0), (2,2,1), (3,3,0), (2,-2,0) and, since Rev 4, (2,1,0), (2,-1,0), (3,-3,0), (4,4,0), (4,-4,0). */
export function hasQnm(l: number, m: number, n: number): boolean {
  return MODE_FITS.some((fit) => fit.l === l && fit.m === m && fit.n === n);
}

/**
 * The mode (l, m, n) of a hole of mass `mass` and dimensionless spin `chi`. A positive m is a
 * wave turning the way the hole spins, a negative m one turning against it. The default is the
 * fundamental l = m = 2 mode, the one a merger rings in unless the remnant ends up spinning
 * against the orbit that made it. The spin is taken as a magnitude and held inside the fits'
 * range. Throws for a mode that
 * is not carried: a mode is chosen in code, never typed by a visitor.
 */
export function qnm(mass: number, chi: number, l = 2, m = 2, n = 0): Qnm {
  const fit = MODE_FITS.find((x) => x.l === l && x.m === m && x.n === n);
  if (!fit) throw new Error(`no quasinormal-mode fit for l=${l}, m=${m}, n=${n}`);
  const j = Number.isFinite(chi) ? Math.min(Math.abs(chi), SPIN_MAX, QNM_SPIN_MAX) : 0;
  const dimensionless = fit.f[0] + fit.f[1] * Math.pow(1 - j, fit.f[2]);
  const quality = fit.q[0] + fit.q[1] * Math.pow(1 - j, fit.q[2]);
  const mm = mass > 0 && Number.isFinite(mass) ? mass : 0;
  if (!(mm > 0)) return { dimensionless, omega: 0, frequency: 0, quality, tau: 0 };
  const omega = dimensionless / mm;
  return { dimensionless, omega, frequency: omega / (2 * Math.PI), quality, tau: (2 * quality) / omega };
}

/**
 * The fundamental ringing frequency in hertz as a detector measures it, for a remnant of
 * `massSolar` solar masses at redshift `redshift`: the expansion of the universe stretches the
 * wave, so the measured frequency is the source's divided by 1 + z.
 */
export function ringdownFrequencyHertz(massSolar: number, chi: number, redshift = 0): number {
  const z = redshift > -1 && Number.isFinite(redshift) ? redshift : 0;
  return qnm(massSolar, chi).frequency / SIM_TIME_S / (1 + z);
}

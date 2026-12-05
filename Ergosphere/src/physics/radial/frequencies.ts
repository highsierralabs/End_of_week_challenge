// How fast an orbit about a Kerr hole goes round, in and out, and up and down, and how fast it
// precesses (plan T35): the circular-orbit epicyclic frequencies in closed form, and the
// fundamental frequencies of any bound geodesic as averages over Mino time.
//
// The one thing to know before changing anything: every frequency here is an angular frequency
// in the hole's coordinate time t, the time of a distant clock (sim time units), so 2 pi over it
// is a period a distant astronomer would time. The two routes are independent on purpose: the
// closed forms of Motta et al. (2014) and the quadratures of Fujita and Hikida (2009) share only
// the metric, and the test holds the quadrature of a nearly circular orbit to the closed forms.
import { type KerrHole } from '../kerr/field';
import { circularOmega, type Sense } from '../kerr/radii';
import { radialQuartic, type RadialConstants } from './potential';

export interface Epicyclic {
  /** Orbital angular frequency dphi/dt of the circular orbit, signed with the sense of the orbit. */
  readonly omegaPhi: number;
  /** kappa^2 / Omega^2 of radial oscillation: negative inside the innermost stable orbit, where the orbit is unstable. */
  readonly radialSquared: number;
  /** Radial epicyclic angular frequency kappa (0 where the circular orbit is unstable). */
  readonly omegaR: number;
  /** Vertical epicyclic angular frequency Omega_theta. */
  readonly omegaTheta: number;
  /** Periapsis advance rate Omega_phi - kappa (Motta et al. 2014, eq 4), magnitude. */
  readonly periapsisRate: number;
  /** Nodal precession rate Omega_phi - Omega_theta (Motta et al. 2014, eq 5), magnitude; zero without spin. */
  readonly nodalRate: number;
}

/**
 * The frequencies of a circular equatorial orbit of radius `r` and small oscillations about it
 * (Okazaki, Kato and Fukue 1987, PASJ 39, 457, in the form of the relativistic precession model:
 * Motta, Belloni, Stella, Munoz-Darias and Fender 2014, MNRAS 437, 2554, arXiv:1309.3652,
 * eqs 1 to 5, read in the paper). With chi = a/M, upper signs prograde:
 *   nu_phi   = +- (1/2 pi) (M/r^3)^(1/2) / [1 +- chi (M/r)^(3/2)]                       (eq 1)
 *   nu_r     = nu_phi [1 - 6M/r - 3 chi^2 (M/r)^2 +- 8 chi (M/r)^(3/2)]^(1/2)             (eq 2)
 *   nu_theta = nu_phi [1 + 3 chi^2 (M/r)^2 -+ 4 chi (M/r)^(3/2)]^(1/2)                    (eq 3)
 * Omega_phi is T02's `circularOmega` (Bardeen, Press and Teukolsky 1972, eq 2.16), the same eq 1.
 */
export function epicyclic(r: number, hole: KerrHole, sense: Sense): Epicyclic {
  const M = hole.mass;
  const chi = M > 0 ? (sense * hole.a) / M : 0;
  const u = M > 0 && r > 0 ? M / r : 0;
  const u32 = u * Math.sqrt(u);
  const omegaPhi = circularOmega(r, hole, sense);
  const w = Math.abs(omegaPhi);
  const radialSquared = 1 - 6 * u - 3 * chi * chi * u * u + 8 * chi * u32;
  const verticalSquared = 1 + 3 * chi * chi * u * u - 4 * chi * u32;
  const omegaR = w * Math.sqrt(Math.max(0, radialSquared));
  const omegaTheta = w * Math.sqrt(Math.max(0, verticalSquared));
  return { omegaPhi, radialSquared, omegaR, omegaTheta, periapsisRate: w - omegaR, nodalRate: w - omegaTheta };
}

export interface FundamentalFrequencies {
  /** Radial angular frequency: 2 pi over the time from periapsis to periapsis. */
  readonly omegaR: number;
  /** Polar angular frequency: 2 pi over the time between two crossings of the equator going the same way. */
  readonly omegaTheta: number;
  /** Mean azimuthal angular frequency about the spin axis, signed (positive anticlockwise seen from +z). */
  readonly omegaPhi: number;
  /** Mean dt/dlambda over the orbit (Gamma): the Mino-time to coordinate-time factor. */
  readonly gamma: number;
  /** True when doubling the number of points last changed every frequency by less than 1e-12. */
  readonly converged: boolean;
}

/** Points per quadrature to start with and at most. */
const N_START = 32;
const N_MAX = 8192;

/**
 * The three fundamental frequencies of the bound geodesic with these constants and turning
 * points r_p < r_a (Fujita and Hikida 2009, CQG 26, 135002, arXiv:0906.1420, eqs 1 to 9, read in
 * the paper; the Mino time of Mino 2003). In Mino time lambda (d tau = Sigma d lambda),
 *   (dr/dlambda)^2 = R(r),   (dz/dlambda)^2 = Theta(z) = Q - (Q + beta + L^2) z^2 + beta z^4,
 *   dt/dlambda   = T_r + T_z + a L,   T_r = (r^2 + a^2) P / Delta,  T_z = -a^2 E (1 - z^2),
 *   dphi/dlambda = Phi_r + Phi_z - a E, Phi_r = a P / Delta,       Phi_z = L / (1 - z^2),
 * with z = cos theta, P = E (r^2 + a^2) - a L, beta = a^2 (1 - E^2) (eqs 1 and 2). The periods
 * in lambda are Lambda_r = 2 int dr / sqrt(R) and Lambda_theta = 4 int dz / sqrt(Theta) (eq 3),
 * Upsilon = 2 pi / Lambda (eq 5); Gamma and Upsilon_phi are the lambda-averages of dt/dlambda
 * and dphi/dlambda (eq 7), and Omega = Upsilon / Gamma (eq 9).
 *
 * The quadratures are this build's own: r = c - h cos psi (c, h the mean and half-difference of
 * the turning points) and R divided exactly by (r - r_p)(r - r_a), so that dr / sqrt(R) =
 * dpsi / sqrt(-q(r)) with q the quotient, smooth; and z = z_- cos chi with Theta written
 * (z_-^2 - z^2)(Q / z_-^2 - beta z^2), so dz / sqrt(Theta) = dchi / sqrt(Q / z_-^2 - beta z^2).
 * Both integrands are smooth and periodic, so the trapezoid rule converges exponentially; the
 * number of points doubles until the answers settle. Near the separatrix (a periapsis close to the
 * unstable circular orbit) the radial integrand grows a logarithmic peak and convergence is slow:
 * `converged` then says so. Null for constants that are not a bound orbit outside the horizon.
 */
export function fundamentalFrequencies(c: RadialConstants, rp: number, ra: number, hole: KerrHole): FundamentalFrequencies | null {
  const M = hole.mass;
  const a = hole.a;
  const E = c.energy;
  const L = c.lz;
  const Q = Math.max(0, c.carter);
  if (!(M > 0) || !(rp > 0) || !(ra >= rp) || !(E < 1) || !Number.isFinite(ra)) return null;
  const rPlus = M + Math.sqrt(Math.max(0, M * M - a * a));
  if (!(rp > rPlus)) return null;

  // Radial part. Quotient of R by r^2 - s r + p.
  const [a4, a3, a2] = radialQuartic(c, hole);
  const s = ra + rp;
  const p = ra * rp;
  const q2 = a4;
  const q1 = a3 + s * q2;
  const q0 = a2 + s * q1 - p * q2;
  const mid = 0.5 * (ra + rp);
  const half = 0.5 * (ra - rp);
  const radial = (n: number): { lam: number; t: number; phi: number } | null => {
    let lam = 0;
    let t = 0;
    let phi = 0;
    for (let k = 0; k <= n; k++) {
      const w = k === 0 || k === n ? 0.5 : 1;
      const r = mid - half * Math.cos((Math.PI * k) / n);
      const mq = -((q2 * r + q1) * r + q0);
      if (!(mq > 0)) return null;
      const d = w / Math.sqrt(mq);
      const delta = r * r - 2 * M * r + a * a;
      const P = E * (r * r + a * a) - a * L;
      lam += d;
      t += d * ((r * r + a * a) * P) / delta;
      phi += d * (a * P) / delta;
    }
    // Lambda_r = 2 * (pi / n) * sum; the averages are the ratio of sums.
    return { lam: (2 * Math.PI * lam) / n, t: t / lam, phi: phi / lam };
  };

  // Polar part: roots in z^2 of Theta (Fujita and Hikida's z_- and z_+; eq 10).
  const beta = a * a * (1 - E) * (1 + E);
  const sz = Q + L * L + beta;
  const root = Math.sqrt(Math.max(0, sz * sz - 4 * beta * Q));
  const zm2 = Q > 0 ? (2 * Q) / (sz + root) : 0;
  const qOverZm2 = 0.5 * (sz + root);
  const polar = (n: number): { lam: number; t: number; phi: number } => {
    let lam = 0;
    let t = 0;
    let phi = 0;
    for (let k = 0; k <= n; k++) {
      const w = k === 0 || k === n ? 0.5 : 1;
      const cc = Math.cos((0.5 * Math.PI * k) / n);
      const z2 = zm2 * cc * cc;
      const d = w / Math.sqrt(Math.max(1e-300, qOverZm2 - beta * z2));
      const sin2 = 1 - z2;
      lam += d;
      t += d * (-a * a * E * sin2);
      phi += d * (L === 0 ? 0 : L / Math.max(sin2, 1e-300));
    }
    // Lambda_theta = 4 * (pi / 2n) * sum.
    return { lam: (2 * Math.PI * lam) / n, t: t / lam, phi: phi / lam };
  };

  let n = N_START;
  let prev: FundamentalFrequencies | null = null;
  for (;;) {
    const rr = radial(n);
    if (!rr) return null;
    const zz = polar(n);
    const gamma = rr.t + zz.t + a * L;
    const ups = rr.phi + zz.phi - a * E;
    const now = { omegaR: (2 * Math.PI) / rr.lam / gamma, omegaTheta: (2 * Math.PI) / zz.lam / gamma, omegaPhi: ups / gamma, gamma, converged: false };
    if (prev) {
      const rel = (x: number, y: number): number => Math.abs(x - y) / Math.max(Math.abs(x), Math.abs(y), 1e-300);
      const change = Math.max(rel(now.omegaR, prev.omegaR), rel(now.omegaTheta, prev.omegaTheta), rel(now.omegaPhi, prev.omegaPhi));
      if (change < 1e-12) return { ...now, converged: true };
      if (n >= N_MAX) return now;
    }
    prev = now;
    n *= 2;
  }
}

export interface Precession {
  /** Angle the periapsis moves forward per radial period, radians (Motta et al. 2014, eq 4: 2 pi (Omega_phi - Omega_r) / Omega_r). */
  readonly periapsisPerOrbit: number;
  /** Angle the orbit's line of nodes moves per vertical period, radians (eq 5: 2 pi (Omega_phi - Omega_theta) / Omega_theta). Zero without spin. */
  readonly nodalPerOrbit: number;
  /** The same as rates, radians per unit of sim time. */
  readonly periapsisRate: number;
  readonly nodalRate: number;
}

/**
 * Precession from three frequencies, in the convention of the relativistic precession model
 * (Stella and Vietri 1998; Motta et al. 2014, eqs 4 and 5): the periapsis advance is measured
 * about the spin axis, so for a tilted orbit it includes the nodal motion. Magnitudes of the
 * frequencies are used, so a retrograde orbit's advance is counted along its own motion.
 */
export function precessionOf(f: { readonly omegaR: number; readonly omegaTheta: number; readonly omegaPhi: number }): Precession {
  const phi = Math.abs(f.omegaPhi);
  const per = phi - Math.abs(f.omegaR);
  const nod = phi - Math.abs(f.omegaTheta);
  return {
    periapsisPerOrbit: f.omegaR > 0 ? (2 * Math.PI * per) / Math.abs(f.omegaR) : 0,
    nodalPerOrbit: f.omegaTheta > 0 ? (2 * Math.PI * nod) / Math.abs(f.omegaTheta) : 0,
    periapsisRate: per,
    nodalRate: nod,
  };
}

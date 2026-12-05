// The tidal tensor of a Kerr hole in an observer's frame (plan T19, architecture.md section
// 5.8): E_ab = R_{a mu b nu} u^mu u^nu projected on the observer's three spatial legs. Its
// eigenvalues are what a body feels: a negative one stretches along that axis, a positive one
// squeezes, each as an acceleration difference per unit of length.
//
// The one thing to know before changing anything: this is NOT Marck's closed form. Marck (1983)
// could not be opened while this was written, and a tidal tensor typed from memory would be a
// formula nobody had checked. So the Riemann tensor is computed from T02's metric itself: the
// first derivatives of g = eta + 2 H l l are exact (T02's analytic gradients of H and l), and the
// second derivatives are fourth-order central differences of those first derivatives, in
// Float64, with a step of a thousandth of the Kerr-Schild radius. That is good to about 1e-11 of
// the tensor's size. The tests hold it to the published numbers it must reproduce: 2M/r^3 and
// M/r^3 without spin, zero trace (the vacuum field equations, which nothing here assumes) at any
// spin, and the Kretschmann invariant of Kerr. Everything is in the hole's own frame.
//
// Sources: section and equation numbers of Misner, Thorne and Wheeler (1973) in this file are
// cited from memory; the book was not at hand. Each formula so cited is held by a test against
// T02's metric or a closed form, named beside it.
import { type Vec3, type Vec4 } from '../../contracts/math';
import { createKerrField, kerrField, type KerrHole } from '../kerr/field';

const F = createKerrField();
/** Metric g_{mu nu} and inverse g^{mu nu}, row-major 4 by 4, indices t, x, y, z. */
const G = new Float64Array(16);
const GI = new Float64Array(16);
/** dG[16 k + 4 mu + nu] = d_k g_{mu nu}, k = 0 (time, always zero) to 3. */
const DG = new Float64Array(64);
const DGS = new Float64Array(64);
/** D2[64 j + 16 k + 4 mu + nu] = d_j d_k g_{mu nu}. */
const D2 = new Float64Array(256);
/** Christoffel symbols with the first index down (CL) and up (CU): [16 lambda + 4 mu + nu]. */
const CL = new Float64Array(64);
const CU = new Float64Array(64);
const RIEMANN = new Float64Array(256);

/** The step of the differences, as a fraction of the Kerr-Schild radius: (machine epsilon)^(1/5), where a fourth-order difference is most accurate. */
const STEP = 1e-3;

/** Fill `g` (when given) and `dg` with the metric and its first derivatives at a point of the hole's own frame. */
function metricAndGradient(g: Float64Array | null, gi: Float64Array | null, dg: Float64Array, x: number, y: number, z: number, mass: number, a: number): void {
  kerrField(F, x, y, z, mass, a);
  const h = F.H;
  // l_mu = (1, l) and its derivative along axis k: d_k l_0 = 0, d_k l_i = gradL[3 (i-1) + (k-1)].
  const l = [1, F.l[0]!, F.l[1]!, F.l[2]!];
  for (let k = 1; k < 4; k++) {
    const hk = F.gradH[k - 1]!;
    for (let m = 0; m < 4; m++) {
      const dlm = m === 0 ? 0 : F.gradL[3 * (m - 1) + (k - 1)]!;
      for (let n = 0; n < 4; n++) {
        const dln = n === 0 ? 0 : F.gradL[3 * (n - 1) + (k - 1)]!;
        dg[16 * k + 4 * m + n] = 2 * hk * l[m]! * l[n]! + 2 * h * (dlm * l[n]! + l[m]! * dln);
      }
    }
  }
  if (g && gi) {
    // The inverse is eta - 2 H l^mu l^nu with l^mu = (-1, l) (Visser 2007, arXiv:0706.0622, eq 46).
    const lu = [-1, l[1]!, l[2]!, l[3]!];
    for (let m = 0; m < 4; m++) {
      for (let n = 0; n < 4; n++) {
        const eta = m === n ? (m === 0 ? -1 : 1) : 0;
        g[4 * m + n] = eta + 2 * h * l[m]! * l[n]!;
        gi[4 * m + n] = eta - 2 * h * lu[m]! * lu[n]!;
      }
    }
  }
}

/**
 * The Riemann tensor R_{alpha beta gamma delta} of a Kerr hole at `x`, all indices down, in the
 * hole's own Kerr-Schild frame, as 256 numbers indexed [64 alpha + 16 beta + 4 gamma + delta].
 * The array returned is this module's scratch: copy it to keep it.
 *
 * Sign convention: R^a_{bcd} = d_c Gamma^a_{bd} - d_d Gamma^a_{bc} + Gamma^a_{mc} Gamma^m_{bd}
 * - Gamma^a_{md} Gamma^m_{bc} (Misner, Thorne and Wheeler 1973, eq 8.44). Lowering the first
 * index and writing the derivative of the connection through second derivatives of the metric,
 *   R_{abcd} = (1/2)(g_{ad,bc} + g_{bc,ad} - g_{ac,bd} - g_{bd,ac})
 *              + g_{mn} (Gamma^m_{bc} Gamma^n_{ad} - Gamma^m_{bd} Gamma^n_{ac}),
 * which is derived in the plan's decision log and checked by the tests named at the head of
 * this file. The metric does not depend on t, so every time derivative is zero.
 */
export function riemann(x: Vec3, hole: KerrHole): Float64Array {
  const { mass, a } = hole;
  RIEMANN.fill(0);
  if (!(mass > 0)) return RIEMANN;
  metricAndGradient(G, GI, DG, x[0], x[1], x[2], mass, a);
  // The length the field varies over: the Kerr-Schild radius, never less than a twentieth of M.
  const step = STEP * Math.max(F.r, 0.05 * mass);
  D2.fill(0);
  const p = [x[0], x[1], x[2]];
  for (let j = 1; j < 4; j++) {
    // f'(x) = [-f(x + 2h) + 8 f(x + h) - 8 f(x - h) + f(x - 2h)] / (12 h), error h^4 f^(5) / 30
    // (Abramowitz and Stegun 1964, eq 25.3.6 with five points).
    for (let s = 0; s < 4; s++) {
      const offset = (s === 0 ? 2 : s === 1 ? 1 : s === 2 ? -1 : -2) * step;
      const weight = (s === 0 ? -1 : s === 1 ? 8 : s === 2 ? -8 : 1) / (12 * step);
      p[j - 1] = x[j - 1]! + offset;
      metricAndGradient(null, null, DGS, p[0]!, p[1]!, p[2]!, mass, a);
      for (let i = 16; i < 64; i++) D2[64 * j + i] = D2[64 * j + i]! + weight * DGS[i]!;
    }
    p[j - 1] = x[j - 1]!;
  }
  // Partial derivatives commute; the two differenced orders agree to the scheme's error. Average them.
  for (let j = 1; j < 4; j++) {
    for (let k = j + 1; k < 4; k++) {
      for (let i = 0; i < 16; i++) {
        const mean = 0.5 * (D2[64 * j + 16 * k + i]! + D2[64 * k + 16 * j + i]!);
        D2[64 * j + 16 * k + i] = mean;
        D2[64 * k + 16 * j + i] = mean;
      }
    }
  }
  // Gamma_{lambda, mu nu} = (1/2)(d_mu g_{lambda nu} + d_nu g_{lambda mu} - d_lambda g_{mu nu}).
  for (let lam = 0; lam < 4; lam++) {
    for (let m = 0; m < 4; m++) {
      for (let n = 0; n < 4; n++) {
        CL[16 * lam + 4 * m + n] = 0.5 * (DG[16 * m + 4 * lam + n]! + DG[16 * n + 4 * lam + m]! - DG[16 * lam + 4 * m + n]!);
      }
    }
  }
  for (let sig = 0; sig < 4; sig++) {
    for (let mn = 0; mn < 16; mn++) {
      let sum = 0;
      for (let lam = 0; lam < 4; lam++) sum += GI[4 * sig + lam]! * CL[16 * lam + mn]!;
      CU[16 * sig + mn] = sum;
    }
  }
  for (let al = 0; al < 4; al++) {
    for (let be = 0; be < 4; be++) {
      for (let ga = 0; ga < 4; ga++) {
        for (let de = 0; de < 4; de++) {
          let r = 0.5 * (D2[64 * be + 16 * ga + 4 * al + de]! + D2[64 * al + 16 * de + 4 * be + ga]! - D2[64 * al + 16 * ga + 4 * be + de]! - D2[64 * be + 16 * de + 4 * al + ga]!);
          for (let n = 0; n < 4; n++) r += CL[16 * n + 4 * be + ga]! * CU[16 * n + 4 * al + de]! - CL[16 * n + 4 * be + de]! * CU[16 * n + 4 * al + ga]!;
          RIEMANN[64 * al + 16 * be + 4 * ga + de] = r;
        }
      }
    }
  }
  return RIEMANN;
}

/**
 * The Kretschmann invariant R_{abcd} R^{abcd} at `x`, from `riemann`. For Kerr it is
 * 48 M^2 (r^6 - 15 a^2 r^4 c^2 + 15 a^4 r^2 c^4 - a^6 c^6) / (r^2 + a^2 c^2)^6 with
 * c = cos(theta) (Henry 2000, ApJ 535, 350, arXiv:astro-ph/9912320: the unnumbered equation of
 * its section "The Kretschmann Scalar", with no charge), which the test compares it with.
 */
export function kretschmann(x: Vec3, hole: KerrHole): number {
  const r = riemann(x, hole);
  // Raise all four indices of one factor: sum over R_{abcd} g^{ae} g^{bf} g^{cg} g^{dh} R_{efgh}, done one index at a time.
  let a1 = Float64Array.from(r);
  for (let slot = 0; slot < 4; slot++) {
    const stride = slot === 0 ? 64 : slot === 1 ? 16 : slot === 2 ? 4 : 1;
    const next = new Float64Array(256);
    for (let i = 0; i < 256; i++) {
      const digit = Math.floor(i / stride) % 4;
      const base = i - digit * stride;
      let sum = 0;
      for (let e = 0; e < 4; e++) sum += GI[4 * digit + e]! * a1[base + e * stride]!;
      next[i] = sum;
    }
    a1 = next;
  }
  let k = 0;
  for (let i = 0; i < 256; i++) k += r[i]! * a1[i]!;
  return k;
}

/**
 * The tidal tensor E_{mu nu} = R_{mu alpha nu beta} u^alpha u^beta of an observer with
 * four-velocity `u` (components t, x, y, z, normalised to u.u = -1) at `x`, as a symmetric
 * 4 by 4 matrix, indices down, in the hole's own frame. It is orthogonal to u.
 */
export function tidalTensor(x: Vec3, u: Vec4, hole: KerrHole): Float64Array {
  const r = riemann(x, hole);
  const out = new Float64Array(16);
  for (let m = 0; m < 4; m++) {
    for (let n = 0; n < 4; n++) {
      let sum = 0;
      for (let al = 0; al < 4; al++) for (let be = 0; be < 4; be++) sum += r[64 * m + 16 * al + 4 * n + be]! * u[al]! * u[be]!;
      out[4 * m + n] = sum;
    }
  }
  return out;
}

/**
 * The eigenvalues of a symmetric 3 by 3 matrix (row-major; only its symmetric part is used),
 * ascending, by Jacobi's method: plane rotations that zero one off-diagonal entry at a time
 * until none is left (Jacobi 1846; the cyclic form with the stable rotation formulas of
 * Rutishauser 1966, Numerische Mathematik 9, 1). Chosen over the closed form of the cubic
 * because that loses half the digits when two eigenvalues are equal, and here two always nearly
 * are: the squeeze across a tidal stretch is the same in both directions.
 */
export function symmetricEigenvalues(m: ArrayLike<number>): Vec3 {
  const a = [m[0]!, 0.5 * (m[1]! + m[3]!), 0.5 * (m[2]! + m[6]!), 0, m[4]!, 0.5 * (m[5]! + m[7]!), 0, 0, m[8]!];
  for (let sweep = 0; sweep < 30; sweep++) {
    const off = Math.abs(a[1]!) + Math.abs(a[2]!) + Math.abs(a[5]!);
    const diag = Math.abs(a[0]!) + Math.abs(a[4]!) + Math.abs(a[8]!);
    if (!(off > 1e-300) || !(off > 1e-18 * diag) || !Number.isFinite(off)) break;
    for (let p = 0; p < 2; p++) {
      for (let q = p + 1; q < 3; q++) {
        const apq = a[3 * p + q]!;
        if (apq === 0) continue;
        // The rotation angle with the smaller tangent: t = sign(theta) / (|theta| + sqrt(theta^2 + 1)).
        const theta = (a[4 * q]! - a[4 * p]!) / (2 * apq);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        a[4 * p] = a[4 * p]! - t * apq;
        a[4 * q] = a[4 * q]! + t * apq;
        a[3 * p + q] = 0;
        // The third index, and its two entries in the upper triangle.
        const r = 3 - p - q;
        const ip = r < p ? 3 * r + p : 3 * p + r;
        const iq = r < q ? 3 * r + q : 3 * q + r;
        const arp = a[ip]!;
        const arq = a[iq]!;
        a[ip] = c * arp - s * arq;
        a[iq] = s * arp + c * arq;
      }
    }
  }
  const e = [a[0]!, a[4]!, a[8]!].sort((x, y) => x - y);
  return [e[0]!, e[1]!, e[2]!];
}

/** What a body of some length feels, per unit of that length. Sim units: 1 / length^2 (with c = 1, also 1 / time^2). */
export interface Tides {
  /** E_ab on the frame's right, up and forward legs, row-major 3 by 3. */
  readonly tensor: readonly number[];
  /** Its eigenvalues, ascending. Their sum is zero in vacuum. */
  readonly eigen: Vec3;
  /** The greatest stretch: two points a length d apart along that axis are pulled apart with acceleration `stretch * d`. Never negative. */
  readonly stretch: number;
  /** The greatest squeeze, across the stretch. Never negative. */
  readonly squeeze: number;
}

/**
 * The tides an observer feels at `x`, on the three spatial legs of its orthonormal frame (T02's
 * `tetradFor`, legs in the order u, right, up, forward, components t, x, y, z in the hole's own
 * frame). Neighbouring free bodies separate as d^2 xi_a / dtau^2 = -E_ab xi_b (the equation of
 * geodesic deviation, Misner, Thorne and Wheeler 1973, eq 11.10), so the stretch is minus the
 * lowest eigenvalue. Falling straight into a hole without spin gives stretch 2M/r^3 along the
 * fall and squeeze M/r^3 across it (the same book, eq 31.6).
 */
export function tides(x: Vec3, tetrad: readonly [Vec4, Vec4, Vec4, Vec4], hole: KerrHole): Tides {
  const e = tidalTensor(x, tetrad[0], hole);
  const tensor: number[] = [];
  for (let a = 1; a < 4; a++) {
    for (let b = 1; b < 4; b++) {
      let sum = 0;
      for (let m = 0; m < 4; m++) for (let n = 0; n < 4; n++) sum += e[4 * m + n]! * tetrad[a]![m]! * tetrad[b]![n]!;
      tensor.push(Number.isFinite(sum) ? sum : 0);
    }
  }
  return tidesOf(tensor);
}

/** Stretch and squeeze of a tidal tensor already on a frame's legs (row-major 3 by 3). */
export function tidesOf(tensor: readonly number[]): Tides {
  const eigen = symmetricEigenvalues(tensor);
  return { tensor, eigen, stretch: Math.max(0, -eigen[0]), squeeze: Math.max(0, eigen[2]) };
}

/**
 * Add to `tensor` (row-major 3 by 3, on plain Cartesian axes) the Newtonian tidal tensor of a
 * point mass at displacement (dx, dy, dz) from the observer: the second derivatives of its
 * potential, E_ij = m (delta_ij - 3 n_i n_j) / d^3 (Misner, Thorne and Wheeler 1973, eq 1.5
 * with Phi = -m / d). Stretch 2 m / d^3 along the line to the mass, squeeze m / d^3 across.
 */
export function addNewtonTide(tensor: number[], dx: number, dy: number, dz: number, mass: number): void {
  const d2 = dx * dx + dy * dy + dz * dz;
  if (!(d2 > 0) || !(mass > 0)) return;
  const d = Math.sqrt(d2);
  const k = mass / (d2 * d);
  const n = [dx / d, dy / d, dz / d];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) tensor[3 * i + j] = (tensor[3 * i + j] ?? 0) + k * ((i === j ? 1 : 0) - 3 * n[i]! * n[j]!);
}

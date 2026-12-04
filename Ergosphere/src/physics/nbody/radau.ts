// The constants of the 15th-order Gauss-Radau scheme: the eight substep positions inside a step
// and the tables that convert between the two ways of writing the force polynomial (Rein and
// Spiegel 2015, MNRAS 446, 1424, section 2.1; after Everhart 1985).
//
// The one thing to know before changing anything: nothing here is typed in. The spacings are the
// roots of a polynomial and are found by Newton iteration when the module loads; every other
// table is derived from them by exact recurrences. A test compares the spacings with the four
// digits the paper prints (its footnote 4) and checks that the quadrature they give is exact for
// polynomials up to degree 14, which is what makes the scheme 15th order.

/** Substeps per step, counting the one at the start. */
export const SUBSTEPS = 8;
/** Coefficients of the force polynomial beyond the constant term. */
export const ORDER = 7;

/** Legendre polynomial P_n(x) and its derivative, by the three-term recurrence. */
function legendre(n: number, x: number): { p: number; dp: number } {
  let p0 = 1;
  let p1 = x;
  for (let k = 2; k <= n; k++) {
    const pk = ((2 * k - 1) * x * p1 - (k - 1) * p0) / k;
    p0 = p1;
    p1 = pk;
  }
  // P_n' = n (x P_n - P_{n-1}) / (x^2 - 1), valid away from the end points.
  return { p: p1, dp: (n * (x * p1 - p0)) / (x * x - 1) };
}

/**
 * The Gauss-Radau spacings on [0, 1] for eight points with the first fixed at 0. On [-1, 1] the
 * free points are the roots of (P_7(x) + P_8(x)) / (1 + x) (the Radau polynomial with its fixed
 * root at -1 divided out; Hildebrand 1974, Introduction to Numerical Analysis, section 8.11).
 */
function radauSpacings(): Float64Array {
  const n = SUBSTEPS;
  const h = new Float64Array(n);
  for (let k = 1; k < n; k++) {
    // A starting guess close enough that Newton's method lands on the k-th root.
    let x = -Math.cos((2 * Math.PI * k) / (2 * n - 1));
    for (let it = 0; it < 100; it++) {
      const a = legendre(n - 1, x);
      const b = legendre(n, x);
      const f = a.p + b.p;
      const df = a.dp + b.dp;
      // Newton on q = f / (1 + x), so the fixed root at -1 cannot attract the iteration.
      const q = f / (1 + x);
      const dq = (df * (1 + x) - f) / ((1 + x) * (1 + x));
      const next = x - q / dq;
      if (next === x) break;
      const done = Math.abs(next - x) < 4e-16;
      x = next;
      if (done) break;
    }
    h[k] = (x + 1) / 2;
  }
  for (let k = 1; k < n; k++) {
    if (!(h[k]! > h[k - 1]! && h[k]! < 1)) throw new Error('Gauss-Radau spacings did not come out distinct and ordered');
  }
  return h;
}

/** h_0 = 0 and the seven substeps h_1 .. h_7 inside a step, as fractions of the step. */
export const H: Float64Array = radauSpacings();

/**
 * The force over a step is written two ways (the paper's equations 3 and 4):
 *   F(h) = F_0 + b_0 h + b_1 h^2 + ... + b_6 h^7
 *        = F_0 + g_0 N_0(h) + ... + g_6 N_6(h),   N_j(h) = h (h - h_1) ... (h - h_j).
 * (The paper numbers its g from 1; here both families run from 0.) `C[j * 7 + k]` is the
 * coefficient of h^(k+1) in N_j, so b_k = sum over j >= k of C[j][k] g_j. From
 * N_j = (h - h_j) N_(j-1):  C[j][k] = C[j-1][k-1] - h_j C[j-1][k].
 */
export const C: Float64Array = new Float64Array(ORDER * ORDER);
/**
 * The inverse table: h^(j+1) = sum over k <= j of D[j][k] N_k(h), so
 * g_k = sum over j >= k of D[j][k] b_j. From h N_(k-1) = N_k + h_k N_(k-1):
 * D[j][k] = D[j-1][k-1] + h_(k+1) D[j-1][k].
 */
export const D: Float64Array = new Float64Array(ORDER * ORDER);
for (let j = 0; j < ORDER; j++) {
  for (let k = 0; k <= j; k++) {
    if (j === 0) { C[0] = 1; D[0] = 1; continue; }
    const up = (j - 1) * ORDER;
    const cDiag = k > 0 ? C[up + k - 1]! : 0;
    const cSame = k < j ? C[up + k]! : 0;
    C[j * ORDER + k] = cDiag - H[j]! * cSame;
    const dDiag = k > 0 ? D[up + k - 1]! : 0;
    const dSame = k < j ? D[up + k]! : 0;
    D[j * ORDER + k] = dDiag + H[k + 1]! * dSame;
  }
}

/** `R[n * 8 + m] = 1 / (h_n - h_m)` for m < n: the divided differences of the paper's equation 5. */
export const R: Float64Array = new Float64Array(SUBSTEPS * SUBSTEPS);
for (let n = 1; n < SUBSTEPS; n++) for (let m = 0; m < n; m++) R[n * SUBSTEPS + m] = 1 / (H[n]! - H[m]!);

/**
 * Integrals of the force polynomial up to each substep, and up to the end of the step in row 8.
 * Velocity (the paper's equation 6):  v(h) = v_0 + dt (h F_0 + sum_k b_k VC[n][k]),
 *   VC[n][k] = h_n^(k+2) / (k+2).
 * Position (equation 7):  x(h) = x_0 + dt h v_0 + dt^2 (h^2 F_0 / 2 + sum_k b_k XC[n][k]),
 *   XC[n][k] = h_n^(k+3) / ((k+2)(k+3)).
 */
export const VC: Float64Array = new Float64Array((SUBSTEPS + 1) * ORDER);
export const XC: Float64Array = new Float64Array((SUBSTEPS + 1) * ORDER);
for (let n = 0; n <= SUBSTEPS; n++) {
  const h = n < SUBSTEPS ? H[n]! : 1;
  for (let k = 0; k < ORDER; k++) {
    VC[n * ORDER + k] = Math.pow(h, k + 2) / (k + 2);
    XC[n * ORDER + k] = Math.pow(h, k + 3) / ((k + 2) * (k + 3));
  }
}

/**
 * `BIN[k * 7 + j]` is the binomial coefficient (k+1 choose j+1), for j <= k. Shifting the force
 * polynomial to start at the end of the step (h = 1 + Q h', Q the ratio of the new step to the
 * old) gives the predicted coefficients e_j = Q^(j+1) sum over k >= j of BIN[k][j] b_k.
 */
export const BIN: Float64Array = new Float64Array(ORDER * ORDER);
for (let k = 0; k < ORDER; k++) {
  let c = 1;
  // (k+1 choose j+1) built up from (k+1 choose 0) = 1.
  for (let j = 0; j <= k; j++) {
    c = (c * (k + 1 - j)) / (j + 1);
    BIN[k * ORDER + j] = c;
  }
}

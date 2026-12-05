// The exact sweep angle of a light ray round a mass without spin: how far round the hole (in
// the plane of the orbit) a photon travels between two radii. It is what the light-bending map
// (lensmap.ts) solves for the first image of a point, and what the reference tracer (trace.ts)
// adds for the last stretch of an escaping ray. Plan T02, Rev 2.
//
// The one thing to know before changing anything: everything here is in units of the mass
// (M = 1, u = M/r, impact parameter b/M), and the orbit equation of Schwarzschild,
//   (du/dphi)^2 = G(u) = 1/b^2 - u^2 + 2 u^3
// (Chandrasekhar 1983, The Mathematical Theory of Black Holes, section 20, eq 2 with u = 1/r
// and M = 1), is integrated in closed form with Carlson's symmetric elliptic integral R_F where
// G has three real roots, and by Gauss-Legendre quadrature where it has one (b below
// sqrt(27)): there the integrand is smooth on every interval these functions are given. The
// GLSL port of the same functions is in the `lensmap` chunk (kerr.glsl.ts).
//
// Kerr-Schild and Schwarzschild coordinates share r and the angles for a hole without spin, so
// the sweep is the same in both. A spinning hole is treated as if it had no spin: the error is
// of order a M / b^2 (frame dragging's share of the bend).

/** The critical impact parameter sqrt(27) M: rays below it have no turning point (Chandrasekhar 1983, section 20). */
export const SWEEP_CRITICAL_B = Math.sqrt(27);
/** u at the photon orbit, M / 3M. */
export const SWEEP_PHOTON_U = 1 / 3;

/**
 * Carlson's symmetric elliptic integral of the first kind,
 *   R_F(x, y, z) = (1/2) integral_0^inf dt / sqrt((t + x)(t + y)(t + z)),
 * for x, y, z >= 0 with at most one of them zero, by the duplication theorem and the fifth-order
 * series of Carlson (1995, Numerical Algorithms 10, 13, arXiv:math/9409227, section 2, eqs 2.2
 * to 2.4 and the series after them). Stops when every argument is within 2.5e-3 of their mean,
 * where the series' error is below 1e-15 relative.
 */
export function carlsonRF(x0: number, y0: number, z0: number): number {
  let x = Math.max(x0, 0);
  let y = Math.max(y0, 0);
  let z = Math.max(z0, 0);
  let A = (x + y + z) / 3;
  for (let i = 0; i < 40; i++) {
    if (!(A > 0)) return Infinity;
    const dev = Math.max(Math.abs(A - x), Math.abs(A - y), Math.abs(A - z));
    if (dev < 2.5e-3 * A) break;
    const sx = Math.sqrt(x);
    const sy = Math.sqrt(y);
    const sz = Math.sqrt(z);
    const lam = sx * sy + sy * sz + sz * sx;
    x = 0.25 * (x + lam);
    y = 0.25 * (y + lam);
    z = 0.25 * (z + lam);
    A = (x + y + z) / 3;
  }
  const X = 1 - x / A;
  const Y = 1 - y / A;
  const Z = -(X + Y);
  const E2 = X * Y - Z * Z;
  const E3 = X * Y * Z;
  return (1 - E2 / 10 + E3 / 14 + (E2 * E2) / 24 - (3 * E2 * E3) / 44) / Math.sqrt(A);
}

/** The positive nodes on [-1, 1] and their weights of n-point Gauss-Legendre quadrature (n even), by Newton's method on the Legendre polynomial P_n. */
function gaussLegendreHalf(n: number): { nodes: number[]; weights: number[] } {
  const nodes: number[] = [];
  const weights: number[] = [];
  for (let i = 0; i < n / 2; i++) {
    // Tricomi's first guess for the i-th largest root (Abramowitz and Stegun 1964, 22.16.6).
    let x = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5));
    let dp = 1;
    for (let k = 0; k < 100; k++) {
      let p0 = 1;
      let p1 = x;
      for (let j = 2; j <= n; j++) {
        const p2 = ((2 * j - 1) * x * p1 - (j - 1) * p0) / j;
        p0 = p1;
        p1 = p2;
      }
      dp = (n * (x * p1 - p0)) / (x * x - 1);
      const dx = p1 / dp;
      x -= dx;
      if (Math.abs(dx) < 1e-16) break;
    }
    nodes.push(x);
    weights.push(2 / ((1 - x * x) * dp * dp));
  }
  return { nodes, weights };
}

const GAUSS = gaussLegendreHalf(16);
/** The 8 positive nodes of 16-point Gauss-Legendre quadrature on [-1, 1] (each also used with its sign flipped), computed at load. */
export const SWEEP_GAUSS_NODES: readonly number[] = GAUSS.nodes;
/** Their weights. */
export const SWEEP_GAUSS_WEIGHTS: readonly number[] = GAUSS.weights;

/**
 * The two other roots of G for a ray whose turning point is at u2 (0 < u2 <= 1/3): G = 2 (u - u1)
 * (u - u2)(u - u3) with u1 < 0 < u2 <= u3. From 1/b^2 = u2^2 (1 - 2 u2), the cubic divided by
 * (u - u2) is u^2 + p u + p u2 with p = u2 - 1/2; u3 is taken from the formula without
 * cancellation and u1 from the product u1 u3 = p u2. Written into `rootsOut` as [u1, u3].
 */
export function sweepRoots(u2: number, rootsOut: number[] | Float64Array): void {
  const p = u2 - 0.5;
  const u3 = 0.5 * (-p + Math.sqrt(Math.max(p * p - 4 * p * u2, 0)));
  rootsOut[0] = u3 > 0 ? (p * u2) / u3 : 0;
  rootsOut[1] = u3;
}

const roots = [0, 0];

/**
 * integral_y^x du / sqrt(G(u)) for u1 < y <= x <= u2 <= u3 (all of G's roots real, the turning
 * point u2 at or beyond x): 2 R_F(2 U12^2, 2 U13^2, 2 U23^2) with
 * U_ij = (X_i X_j Y_k + Y_i Y_j X_k)/(x - y), X_1 = sqrt(x - u1), X_2 = sqrt(u2 - x),
 * X_3 = sqrt(u3 - x) and Y_i the same at y (Carlson 1988, Math. Comp. 51, 267, eq 2.1, for
 * three linear factors; the 2 is G's leading coefficient taken inside by R_F's homogeneity).
 */
export function sweepCarlson(y: number, x: number, u2: number): number {
  const d = x - y;
  if (!(d > 0)) return 0;
  sweepRoots(u2, roots);
  const u1 = roots[0]!;
  const u3 = roots[1]!;
  const X1 = Math.sqrt(Math.max(x - u1, 0));
  const X2 = Math.sqrt(Math.max(u2 - x, 0));
  const X3 = Math.sqrt(Math.max(u3 - x, 0));
  const Y1 = Math.sqrt(Math.max(y - u1, 0));
  const Y2 = Math.sqrt(Math.max(u2 - y, 0));
  const Y3 = Math.sqrt(Math.max(u3 - y, 0));
  const U12 = (X1 * X2 * Y3 + Y1 * Y2 * X3) / d;
  const U13 = (X1 * X3 * Y2 + Y1 * Y3 * X2) / d;
  const U23 = (X2 * X3 * Y1 + Y2 * Y3 * X1) / d;
  return 2 * carlsonRF(2 * U12 * U12, 2 * U13 * U13, 2 * U23 * U23);
}

/**
 * integral_y^x du / sqrt(G(u)) for a ray with no turning point, b <= sqrt(27), and
 * 0 <= y <= x <= 1/4 (both radii at 4 M or more), by 16-point Gauss-Legendre quadrature of
 * b / sqrt(1 - b^2 u^2 (1 - 2u)). On that interval the integrand is analytic and its nearest
 * singularity (u = 1/3 at b = sqrt 27) is far enough off that the error is below 1e-11.
 */
export function sweepQuadrature(y: number, x: number, b: number): number {
  const half = 0.5 * (x - y);
  if (!(half > 0)) return 0;
  const mid = 0.5 * (x + y);
  let sum = 0;
  for (let i = 0; i < SWEEP_GAUSS_NODES.length; i++) {
    const t = half * SWEEP_GAUSS_NODES[i]!;
    const w = SWEEP_GAUSS_WEIGHTS[i]!;
    const ua = mid + t;
    const ub = mid - t;
    sum += w / Math.sqrt(Math.max(1 - b * b * ua * ua * (1 - 2 * ua), 1e-300));
    sum += w / Math.sqrt(Math.max(1 - b * b * ub * ub * (1 - 2 * ub), 1e-300));
  }
  return b * half * sum;
}

/**
 * The turning point u2 = M/r0 of a ray with impact parameter b > sqrt(27) M (units of M):
 * the largest root of r^3 - b^2 r + 2 b^2 = 0, r0 = (2b/sqrt 3) cos((1/3) arccos(-3 sqrt(3)/b))
 * (the trigonometric solution of that cubic; e.g. Darwin 1959, Proc. R. Soc. A 249, 180).
 */
export function sweepTurningPoint(b: number): number {
  if (!(b > SWEEP_CRITICAL_B)) return SWEEP_PHOTON_U;
  const r0 = ((2 * b) / Math.sqrt(3)) * Math.cos(Math.acos(Math.max(-1, Math.min(1, (-3 * Math.sqrt(3)) / b))) / 3);
  return Math.min(1 / r0, SWEEP_PHOTON_U);
}

/**
 * The angle a photon sweeps round a mass `mass` (no spin) from radius `r`, moving outwards with
 * impact parameter `b` (both in length units), to infinity: integral_0^(M/r) du / sqrt(G(u)).
 * Exact. For a ray that has passed its turning point, or never had one. Radians.
 */
export function escapeSweep(r: number, b: number, mass: number): number {
  if (!(mass > 0) || !(r > 0)) return Math.asin(Math.min(1, Math.abs(b) / Math.max(r, 1e-300)));
  const u = Math.min(mass / r, 0.25);
  const bh = Math.abs(b) / mass;
  if (!(bh > SWEEP_CRITICAL_B)) return sweepQuadrature(0, u, bh);
  const u2 = sweepTurningPoint(bh);
  return sweepCarlson(0, Math.min(u, u2), u2);
}

/** The total bending angle of a ray with impact parameter `b` past a mass `mass` without spin: twice the sweep from the turning point to infinity, less pi. Exact; infinite at or below sqrt(27) M. */
export function exactDeflection(b: number, mass: number): number {
  if (!(mass > 0)) return 0;
  const bh = Math.abs(b) / mass;
  if (!(bh > SWEEP_CRITICAL_B)) return Infinity;
  const u2 = sweepTurningPoint(bh);
  return 2 * sweepCarlson(0, u2, u2) - Math.PI;
}

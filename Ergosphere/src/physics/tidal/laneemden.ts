// What a star is made of before anything happens to it: the Lane-Emden equation solved for a
// polytropic index n, and the profile of density, pressure, enclosed mass and internal energy
// that follows for a star of a given mass and radius (architecture.md section 5.7).
//
// The one thing to know before changing anything: everything here works in units where G = 1,
// and `polytrope(n)` without further arguments is the star in fluid units (mass 1, radius 1),
// the units the particle sets of sample.ts and the reference of sph.ts use. The pressure and the
// density come from the polytrope; the internal energy is that of an ideal gas with
// `GAMMA = 5/3` at that pressure, which is the gas the fluid evolves, whatever n is. So an
// n = 3 star is not isentropic here: it is stably stratified, as the radiative inside of a star
// like the Sun is (Guillochon and Ramirez-Ruiz 2013, arXiv:1206.2350, section 2.1, build their
// stars the same way).

/** The ratio of specific heats of the gas the fluid evolves: a monatomic ideal gas (architecture.md section 5.7). */
export const GAMMA = 5 / 3;

/** Indices this file accepts. At n = 5 the star has no surface, so the range stops short of it. */
export const POLYTROPE_INDEX_MIN = 0;
export const POLYTROPE_INDEX_MAX = 4.5;

/** A solution of the Lane-Emden equation from the centre to the first zero. */
export interface LaneEmdenSolution {
  readonly n: number;
  /** The grid in the dimensionless radius xi: evenly spaced from 0 to `xi1`, both included. */
  readonly xi: Float64Array;
  /** theta on the grid: 1 at the centre, 0 at the last point. */
  readonly theta: Float64Array;
  /** d theta / d xi on the grid: 0 at the centre, negative elsewhere. */
  readonly dtheta: Float64Array;
  /** The first zero of theta: the surface. */
  readonly xi1: number;
  /** d theta / d xi at the surface (negative). */
  readonly dtheta1: number;
  /** -xi^2 d theta / d xi at the surface: the dimensionless mass. */
  readonly massIntegral: number;
  /** Central density over mean density, xi1 / (3 |theta'(xi1)|). */
  readonly centralToMean: number;
}

const clampIndex = (n: number): number => (Number.isFinite(n) ? Math.min(POLYTROPE_INDEX_MAX, Math.max(POLYTROPE_INDEX_MIN, n)) : 1.5);

/** theta^n for the right-hand side, with theta held at zero below the surface so no NaN appears for a fractional n. */
const powTheta = (theta: number, n: number): number => (theta > 0 ? Math.pow(theta, n) : n === 0 ? 1 : 0);

/**
 * One classical Runge-Kutta step of the Lane-Emden equation written as two first-order
 * equations, theta' = phi and phi' = -theta^n - 2 phi / xi (the equation itself:
 * (1/xi^2) d/dxi (xi^2 d theta/d xi) = -theta^n; Chandrasekhar 1939, An Introduction to the
 * Study of Stellar Structure, chapter IV, eq. 11; that book was not opened for this build and
 * the equation is as every text states it). `out` receives theta and phi at xi + h.
 */
function rk4(n: number, xi: number, theta: number, phi: number, h: number, out: Float64Array): void {
  const f = (x: number, t: number, p: number): number => -powTheta(t, n) - (2 * p) / x;
  const k1t = phi;
  const k1p = f(xi, theta, phi);
  const k2t = phi + 0.5 * h * k1p;
  const k2p = f(xi + 0.5 * h, theta + 0.5 * h * k1t, phi + 0.5 * h * k1p);
  const k3t = phi + 0.5 * h * k2p;
  const k3p = f(xi + 0.5 * h, theta + 0.5 * h * k2t, phi + 0.5 * h * k2p);
  const k4t = phi + h * k3p;
  const k4p = f(xi + h, theta + h * k3t, phi + h * k3p);
  out[0] = theta + (h / 6) * (k1t + 2 * k2t + 2 * k3t + k4t);
  out[1] = phi + (h / 6) * (k1p + 2 * k2p + 2 * k3p + k4p);
}

/**
 * theta and its slope close to the centre, from the power series
 *   theta = 1 - xi^2/6 + n xi^4/120 - n (8n - 5) xi^6/15120 + ...
 * The coefficients follow by putting the series into the equation and matching powers of xi
 * (6 a2 = -1; 20 a4 = -n a2; 42 a6 = -(n a4 + n (n - 1) a2^2 / 2)). The equation divides by xi,
 * so the integration starts from this series a little way out and not from xi = 0.
 */
function seriesStart(n: number, xi: number, out: Float64Array): void {
  const x2 = xi * xi;
  const a4 = n / 120;
  const a6 = (-n * (8 * n - 5)) / 15120;
  out[0] = 1 - x2 / 6 + a4 * x2 * x2 + a6 * x2 * x2 * x2;
  out[1] = xi * (-1 / 3 + 4 * a4 * x2 + 6 * a6 * x2 * x2);
}

/** March from the series start with a fixed step until theta would go negative; return where theta is zero. */
function findSurface(n: number, h: number): { xi1: number; dtheta1: number } {
  const y = new Float64Array(2);
  let xi = h;
  seriesStart(n, xi, y);
  let theta = y[0]!;
  let phi = y[1]!;
  // xi1 is 31.84 at n = 4.5, the largest index accepted; 200 is a bound that cannot be reached.
  while (xi < 200) {
    rk4(n, xi, theta, phi, h, y);
    if (!(y[0]! > 0)) break;
    theta = y[0]!;
    phi = y[1]!;
    xi += h;
  }
  // The zero lies within one step of xi. Bisect on the length of a last, shorter step.
  let lo = 0;
  let hi = h;
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi);
    rk4(n, xi, theta, phi, mid, y);
    if (y[0]! > 0) lo = mid;
    else hi = mid;
  }
  rk4(n, xi, theta, phi, lo, y);
  return { xi1: xi + lo, dtheta1: y[1]! };
}

const cache = new Map<string, LaneEmdenSolution>();

/**
 * Solve the Lane-Emden equation for index `n` (held within 0 to 4.5) and return theta on
 * `points` evenly spaced radii from the centre to the surface.
 *
 * Fourth-order Runge-Kutta from the series start. The step is a 4,000th of a first estimate of
 * the radius or finer, which leaves the first zero right to about ten digits for whole n and
 * for n = 1.5 (the tests compare with the closed forms for n = 0 and 1 and with Chandrasekhar's
 * table). For a fractional n the right-hand side is not smooth at the surface, where theta^n
 * meets zero; the error that causes is far below the digits the table gives.
 *
 * Solutions are remembered by (n, points): the same star type is asked for many times.
 */
export function solveLaneEmden(n: number, points = 2001): LaneEmdenSolution {
  const index = clampIndex(n);
  const count = Math.max(3, Math.floor(Number.isFinite(points) ? points : 2001));
  const key = `${index}:${count}`;
  const known = cache.get(key);
  if (known) return known;

  // A coarse pass finds roughly where the surface is; the grid is then laid from 0 to the zero
  // found with the fine step, so that its last point is the surface itself.
  const rough = findSurface(index, 1e-3).xi1;
  const substeps = Math.max(1, Math.ceil(4000 / (count - 1)));
  const { xi1, dtheta1 } = findSurface(index, rough / ((count - 1) * substeps));

  const xi = new Float64Array(count);
  const theta = new Float64Array(count);
  const dtheta = new Float64Array(count);
  const y = new Float64Array(2);
  const dx = xi1 / (count - 1);
  const h = dx / substeps;
  theta[0] = 1;
  dtheta[0] = 0;
  let x = h;
  seriesStart(index, x, y);
  let t = y[0]!;
  let p = y[1]!;
  for (let i = 1; i < count; i++) {
    // The first interval begins at the series start, one fine step out from the centre.
    for (let s = i === 1 ? 1 : 0; s < substeps; s++) {
      rk4(index, x, t, p, h, y);
      t = y[0]!;
      p = y[1]!;
      x += h;
    }
    xi[i] = i * dx;
    theta[i] = Math.max(t, 0);
    dtheta[i] = p;
  }
  xi[count - 1] = xi1;
  theta[count - 1] = 0;
  dtheta[count - 1] = dtheta1;

  const solution: LaneEmdenSolution = {
    n: index,
    xi,
    theta,
    dtheta,
    xi1,
    dtheta1,
    massIntegral: -xi1 * xi1 * dtheta1,
    centralToMean: xi1 / (3 * Math.abs(dtheta1)),
  };
  cache.set(key, solution);
  return solution;
}

/**
 * theta and d theta / d xi at any xi between the centre and the surface, by cubic Hermite
 * interpolation on the grid (both the value and the slope are known at every grid point).
 * Outside the star theta is 0. `out` receives [theta, dtheta].
 */
export function laneEmdenAt(solution: LaneEmdenSolution, xiValue: number, out: Float64Array): void {
  const last = solution.xi.length - 1;
  const x = Number.isFinite(xiValue) ? Math.max(0, xiValue) : 0;
  if (x >= solution.xi1) {
    out[0] = 0;
    out[1] = solution.dtheta1 * (solution.xi1 / Math.max(x, solution.xi1)) ** 2;
    return;
  }
  const dx = solution.xi1 / last;
  const i = Math.min(last - 1, Math.floor(x / dx));
  const s = (x - i * dx) / dx;
  const t0 = solution.theta[i]!;
  const t1 = solution.theta[i + 1]!;
  const p0 = solution.dtheta[i]! * dx;
  const p1 = solution.dtheta[i + 1]! * dx;
  const s2 = s * s;
  const s3 = s2 * s;
  out[0] = Math.max(0, (2 * s3 - 3 * s2 + 1) * t0 + (s3 - 2 * s2 + s) * p0 + (-2 * s3 + 3 * s2) * t1 + (s3 - s2) * p1);
  out[1] = ((6 * s2 - 6 * s) * t0 + (3 * s2 - 4 * s + 1) * p0 + (-6 * s2 + 6 * s) * t1 + (3 * s2 - 2 * s) * p1) / dx;
}

/** A polytropic star of a given mass and radius, with G = 1. */
export interface Polytrope {
  readonly n: number;
  readonly mass: number;
  readonly radius: number;
  readonly solution: LaneEmdenSolution;
  /** The length scale alpha = radius / xi1. */
  readonly alpha: number;
  readonly centralDensity: number;
  readonly centralPressure: number;
  /** K of P = K rho^(1 + 1/n). For n = 0 the relation means nothing and this is the central pressure. */
  readonly polytropicConstant: number;
  /** The gravitational potential energy, -(3 / (5 - n)) G M^2 / R. Negative. */
  readonly potentialEnergy: number;
  /** The thermal energy of the gamma = 5/3 gas, the integral of u dm: minus half the potential energy. */
  readonly thermalEnergy: number;
}

/**
 * The polytrope of index `n` scaled to `mass` and `radius` (G = 1; defaults are fluid units).
 *
 * With rho = rho_c theta^n and P = K rho^(1 + 1/n), hydrostatic balance and Poisson's equation
 * become the Lane-Emden equation in xi = r / alpha, where alpha^2 = (n + 1) K rho_c^(1/n - 1) /
 * (4 pi G). From that, with primes for d/dxi at the surface xi1:
 *   M = 4 pi alpha^3 rho_c (-xi1^2 theta'),  so  rho_c = (M / (4 pi R^3 / 3)) xi1 / (3 |theta'|),
 *   P_c = 4 pi G alpha^2 rho_c^2 / (n + 1).
 * These are the textbook relations (Chandrasekhar 1939, chapter IV, sections 2 to 4; not opened
 * for this build); they follow from the two equations by direct substitution, and the test
 * checks them by integrating hydrostatic balance over the profile. The potential energy is
 * Chandrasekhar's -(3 / (5 - n)) G M^2 / R (his chapter IV, eq. 90, as usually cited; unverified
 * against the book): the test integrates -G m dm / r over the profile and finds the same.
 */
export function polytrope(n: number, mass = 1, radius = 1): Polytrope {
  const solution = solveLaneEmden(n);
  const m = mass > 0 && Number.isFinite(mass) ? mass : 1;
  const r = radius > 0 && Number.isFinite(radius) ? radius : 1;
  const alpha = r / solution.xi1;
  const centralDensity = (m / ((4 / 3) * Math.PI * r * r * r)) * solution.centralToMean;
  const centralPressure = (4 * Math.PI * alpha * alpha * centralDensity * centralDensity) / (solution.n + 1);
  const potentialEnergy = (-3 / (5 - solution.n)) * ((m * m) / r);
  return {
    n: solution.n,
    mass: m,
    radius: r,
    solution,
    alpha,
    centralDensity,
    centralPressure,
    polytropicConstant: solution.n > 0 ? centralPressure / Math.pow(centralDensity, 1 + 1 / solution.n) : centralPressure,
    potentialEnergy,
    // The virial theorem for a gas of gamma = 5/3: 2 U + W = 0.
    thermalEnergy: -0.5 * potentialEnergy,
  };
}

const scratch = new Float64Array(2);

/** Mass density at radius `r`. Zero outside the star. */
export function polytropeDensity(star: Polytrope, r: number): number {
  if (Math.abs(r) >= star.radius) return 0;
  laneEmdenAt(star.solution, Math.abs(r) / star.alpha, scratch);
  return star.centralDensity * powTheta(scratch[0]!, star.n);
}

/** Pressure at radius `r`: P_c theta^(n + 1). Zero outside the star. */
export function polytropePressure(star: Polytrope, r: number): number {
  if (Math.abs(r) >= star.radius) return 0;
  laneEmdenAt(star.solution, Math.abs(r) / star.alpha, scratch);
  return star.centralPressure * powTheta(scratch[0]!, star.n) * scratch[0]!;
}

/**
 * Mass inside radius `r`: M (xi^2 theta') / (xi1^2 theta'(xi1)), the first integral of the
 * Lane-Emden equation. The whole mass outside the star.
 */
export function polytropeEnclosedMass(star: Polytrope, r: number): number {
  if (Math.abs(r) >= star.radius) return star.mass;
  const x = Math.abs(r) / star.alpha;
  if (x >= star.solution.xi1) return star.mass;
  laneEmdenAt(star.solution, x, scratch);
  return star.mass * Math.min(1, Math.max(0, (-x * x * scratch[1]!) / star.solution.massIntegral));
}

/**
 * Specific internal energy at radius `r`, for the gamma = 5/3 gas: u = P / ((gamma - 1) rho) =
 * (3/2) (P_c / rho_c) theta. It falls to zero at the surface.
 */
export function polytropeInternalEnergy(star: Polytrope, r: number): number {
  if (Math.abs(r) >= star.radius) return 0;
  laneEmdenAt(star.solution, Math.abs(r) / star.alpha, scratch);
  return (star.centralPressure / ((GAMMA - 1) * star.centralDensity)) * scratch[0]!;
}

/** The radius that holds the mass `m` (0 to the star's mass): the inverse of `polytropeEnclosedMass`, by bisection. */
export function polytropeRadiusOfMass(star: Polytrope, m: number): number {
  const target = Math.min(star.mass, Math.max(0, Number.isFinite(m) ? m : 0));
  if (target >= star.mass) return star.radius;
  let lo = 0;
  let hi = star.radius;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (polytropeEnclosedMass(star, mid) < target) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** The time a star takes to answer a change in its own gravity: sqrt(R^3 / (G M)). One for a star in fluid units. */
export function dynamicalTime(mass: number, radius: number): number {
  return mass > 0 && radius > 0 ? Math.sqrt((radius * radius * radius) / mass) : 0;
}

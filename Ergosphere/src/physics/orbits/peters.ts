// How a two-body orbit shrinks as it radiates gravitational waves, to lowest order: the rates of
// change of the semi-major axis and the eccentricity of Peters (1964, Phys. Rev. 136, B1224),
// the time left before the two bodies meet, and the relativistic advance of periapsis. Used by
// the tests of the 2.5PN force, by scenarios that must start "N seconds before merger", and by
// the notes (architecture.md section 5.6). Sim units: G = c = 1, so masses are lengths and times.
//
// The one thing to know before changing anything: Peters' paper itself was not reached while
// this was written. The two rates below were taken from Weisberg and Huang (2016, ApJ 829, 55;
// arXiv:1606.02744), who quote them: their equation 22 is the Peters and Mathews period decay,
// which with Kepler's third law is da/dt, and their equation 19 is Peters' de/dt. The merger
// times are those two rates integrated here, and tests/physics/orbits/peters.test.ts checks the
// closed forms against a direct numerical integration of the rates. Peters' own equation
// numbers, where a comment gives one, are from memory and marked so.

/** beta = (64/5) m1 m2 (m1 + m2): the constant of the circular decay law da/dt = -beta / a^3. */
export function petersBeta(m1: number, m2: number): number {
  return 12.8 * m1 * m2 * (m1 + m2);
}

/** The factor by which eccentricity raises the energy loss: (1 + 73/24 e^2 + 37/96 e^4) / (1 - e^2)^(7/2). */
export function petersEnhancement(e: number): number {
  const e2 = e * e;
  return (1 + (73 / 24) * e2 + (37 / 96) * e2 * e2) / Math.pow(1 - e2, 3.5);
}

/**
 * Rate of change of the semi-major axis, averaged over an orbit:
 * da/dt = -(64/5) m1 m2 (m1 + m2) / a^3 * (1 + 73/24 e^2 + 37/96 e^4) / (1 - e^2)^(7/2).
 * (Weisberg and Huang 2016, eq. 22, with dP/P = (3/2) da/a; Peters 1964 eq. 5.6, number from
 * memory.)
 */
export function petersDaDt(a: number, e: number, m1: number, m2: number): number {
  return (-petersBeta(m1, m2) * petersEnhancement(e)) / (a * a * a);
}

/**
 * Rate of change of the eccentricity, averaged over an orbit:
 * de/dt = -(304/15) e m1 m2 (m1 + m2) / a^4 * (1 + 121/304 e^2) / (1 - e^2)^(5/2).
 * (Weisberg and Huang 2016, eq. 19; Peters 1964 eq. 5.7, number from memory.)
 */
export function petersDeDt(a: number, e: number, m1: number, m2: number): number {
  const e2 = e * e;
  const a2 = a * a;
  return ((-304 / 15) * e * m1 * m2 * (m1 + m2) * (1 + (121 / 304) * e2)) / (a2 * a2 * Math.pow(1 - e2, 2.5));
}

/**
 * Rate of change of the orbital period, dimensionless (seconds per second):
 * dP/dt = -(192 pi / 5) (2 pi / P)^(5/3) m1 m2 (m1 + m2)^(-1/3) times the enhancement factor
 * (Peters and Mathews 1963, as Weisberg and Huang 2016 give it in their eq. 22).
 */
export function periodDecayRate(period: number, e: number, m1: number, m2: number): number {
  return ((-192 * Math.PI) / 5) * Math.pow((2 * Math.PI) / period, 5 / 3) * petersEnhancement(e) * m1 * m2 * Math.pow(m1 + m2, -1 / 3);
}

/**
 * The shape of the path in the (a, e) plane, a(e) = c0 g(e): dividing the two rates gives
 * da/de = (12/19)(a/e)(1 + 73/24 e^2 + 37/96 e^4) / ((1 - e^2)(1 + 121/304 e^2)), whose solution
 * is g(e) = e^(12/19) (1 + 121/304 e^2)^(870/2299) / (1 - e^2). (Peters 1964 eq. 5.11, number
 * from memory; the test differentiates g and compares with the ratio of the rates.)
 */
export function petersShape(e: number): number {
  const e2 = e * e;
  return (Math.pow(e, 12 / 19) * Math.pow(1 + (121 / 304) * e2, 870 / 2299)) / (1 - e2);
}

/** The semi-major axis the orbit will have when its eccentricity has fallen to `e`, from where it is now. */
export function petersSemiMajorAxis(e: number, a0: number, e0: number): number {
  if (!(e0 > 0)) return a0;
  return (a0 * petersShape(e)) / petersShape(e0);
}

/** Time for a circular orbit of separation `a0` to shrink to nothing: a0^4 / (4 beta). */
export function mergerTimeCircular(a0: number, m1: number, m2: number): number {
  const a2 = a0 * a0;
  return (a2 * a2) / (4 * petersBeta(m1, m2));
}

// Gauss-Legendre points and weights on [-1, 1], found by Newton iteration on the Legendre
// polynomial when the module loads (nothing typed in).
const GL_N = 16;
const GL_X = new Float64Array(GL_N);
const GL_W = new Float64Array(GL_N);
for (let i = 0; i < GL_N; i++) {
  let x = Math.cos((Math.PI * (i + 0.75)) / (GL_N + 0.5));
  let dp = 1;
  for (let it = 0; it < 100; it++) {
    let p0 = 1;
    let p1 = x;
    for (let k = 2; k <= GL_N; k++) {
      const pk = ((2 * k - 1) * x * p1 - (k - 1) * p0) / k;
      p0 = p1;
      p1 = pk;
    }
    dp = (GL_N * (x * p1 - p0)) / (x * x - 1);
    const next = x - p1 / dp;
    const done = Math.abs(next - x) < 1e-16;
    x = next;
    if (done) break;
  }
  GL_X[i] = x;
  GL_W[i] = 2 / ((1 - x * x) * dp * dp);
}

function gauss(f: (x: number) => number, lo: number, hi: number): number {
  const mid = 0.5 * (lo + hi);
  const half = 0.5 * (hi - lo);
  let sum = 0;
  for (let i = 0; i < GL_N; i++) sum += GL_W[i]! * f(mid + half * GL_X[i]!);
  return sum * half;
}

/**
 * The integral of e^(29/19) (1 + 121/304 e^2)^(1181/2299) / (1 - e^2)^(3/2) from 0 to e0: what
 * the two rates leave to do once a(e) is put into dt = de / (de/dt). The integrand steepens
 * towards e = 1 and is a fractional power near e = 0, so the range is cut into panels that halve
 * towards whichever end is nearer, each done by Gauss-Legendre quadrature; below 2^-27 the
 * integrand is e^(29/19) to rounding and is integrated by hand.
 */
function petersIntegral(e0: number): number {
  const f = (e: number): number => (Math.pow(e, 29 / 19) * Math.pow(1 + (121 / 304) * e * e, 1181 / 2299)) / Math.pow(1 - e * e, 1.5);
  let total = 0;
  let hi = e0;
  // Panels [1 - 2d, 1 - d], d doubling from 1 - e0, down to the first edge at or below 0.5.
  let gapToOne = 1 - e0;
  while (hi > 0.5) {
    const lo = Math.max(0.5, 1 - 2 * gapToOne);
    total += gauss(f, lo, hi);
    hi = lo;
    gapToOne *= 2;
  }
  // Panels [e / 2, e] down to the floor.
  const floor = Math.pow(2, -27);
  while (hi > floor) {
    const lo = Math.max(floor, 0.5 * hi);
    total += gauss(f, lo, hi);
    hi = lo;
  }
  // The integral of e^(29/19) from 0 to `hi`.
  return total + (19 / 48) * Math.pow(hi, 48 / 19);
}

/**
 * Time for an orbit of semi-major axis `a0` and eccentricity `e0` to shrink to nothing:
 * T = (12/19) (c0^4 / beta) times the integral above, with c0 = a0 / g(e0). (Peters 1964
 * eq. 5.14, number from memory.) An eccentric orbit merges sooner than a circular one of the
 * same semi-major axis, by roughly (1 - e0^2)^(7/2).
 */
export function mergerTime(a0: number, e0: number, m1: number, m2: number): number {
  if (!(e0 > 1e-9)) return mergerTimeCircular(a0, m1, m2);
  const e = Math.min(e0, 1 - 1e-12);
  const c0 = a0 / petersShape(e);
  const c2 = c0 * c0;
  return ((12 / 19) * c2 * c2 * petersIntegral(e)) / petersBeta(m1, m2);
}

/** The semi-major axis from which an orbit of eccentricity `e0` merges in exactly `time`. */
export function separationForMergerIn(time: number, m1: number, m2: number, e0 = 0): number {
  // The merger time scales as the fourth power of the size at fixed eccentricity.
  return Math.pow(Math.max(time, 0) / mergerTime(1, e0, m1, m2), 0.25);
}

/**
 * The advance of periapsis in one orbit at first post-Newtonian order, in radians:
 * 6 pi M / (a (1 - e^2)), `M` the total mass. (Equivalent to eq. 16 of Weisberg and Huang 2016,
 * the mean rate, multiplied by one period.) Mercury: 42.98 arcseconds per century.
 */
export function periapsisAdvancePerOrbit(a: number, e: number, totalMass: number): number {
  return (6 * Math.PI * totalMass) / (a * (1 - e * e));
}

/** Frequency of the gravitational wave of a circular orbit, twice the orbital frequency: sqrt(M / a^3) / pi. */
export function gwFrequencyCircular(a: number, totalMass: number): number {
  return Math.sqrt(totalMass / (a * a * a)) / Math.PI;
}

/** The separation of the circular orbit whose gravitational wave has frequency `f` (per sim time). */
export function separationForGwFrequency(f: number, totalMass: number): number {
  return Math.cbrt(totalMass / (Math.PI * f * (Math.PI * f)));
}

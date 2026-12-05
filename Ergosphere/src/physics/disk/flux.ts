// What a thin accretion disk radiates from each ring: the closed-form flux of Page and Thorne
// (1974, ApJ 191, 499; "PT74" below), the accretion rate in Eddington units, and the surface
// temperature that follows (architecture.md section 5.3).
//
// The one thing to know before changing anything: everything here is the paper's equations
// 11b, 14 and 15, with radius written as x = sqrt(r / M), and the tests pin the closed form to
// the integral it came from (PT74 eq. 12) and to the numbers Thorne (1974, ApJ 191, 507)
// printed. The orbit quantities (innermost stable orbit, energy, angular velocity) are not
// ours: they come from src/physics/kerr through orbit.ts. Masses, radii and rates are in sim
// units (G = c = 1); kelvin and watts appear only in functions whose description says so.
import { norm } from '../../contracts/math';
import { SPIN_MAX, type DiskSpec, type HoleParams } from '../../contracts/physics';
import { C_M_S, GM_SUN_M3_S2, M_PROTON_KG, SIGMA_SB_W_M2_K4, SIGMA_THOMSON_M2, SIM_LENGTH_M, SIM_MASS_KG, SIM_TIME_S } from '../../contracts/units';
import { orbitEnergy, orbitIscoRadius } from './orbit';

/** One sim unit of power (c^5 / G) in watts. */
export const SIM_POWER_W = (SIM_MASS_KG * C_M_S * C_M_S) / SIM_TIME_S;

/**
 * The closed form is singular at spin exactly 1, where three of its radii coincide. The flux
 * functions therefore treat any spin beyond this as this; the app never asks (SPIN_MAX is 0.998).
 */
export const FLUX_SPIN_LIMIT = 1 - 1e-8;

function clampSpin(chi: number): number {
  if (!Number.isFinite(chi)) return 0;
  return Math.min(Math.max(chi, -FLUX_SPIN_LIMIT), FLUX_SPIN_LIMIT);
}

/**
 * The disk's spin parameter for a hole: the magnitude of its spin vector, at most SPIN_MAX.
 * The disk lies in the hole's equatorial plane and turns the way the hole does, so the value
 * is never negative here; the flux functions also accept a negative spin, which PT74 defines as
 * a disk orbiting against the hole's rotation.
 */
export function diskSpin(hole: HoleParams): number {
  const s = norm(hole.chi);
  return Number.isFinite(s) ? Math.min(s, SPIN_MAX) : 0;
}

export interface PageThorneRoots {
  /** sqrt(r_ms / M): the innermost stable orbit (PT74 eq. 15k). */
  readonly x0: number;
  /** The three roots of x^3 - 3x + 2 a* = 0 (PT74, the list after eq. 13). */
  readonly x1: number;
  readonly x2: number;
  readonly x3: number;
  /** The weights of the three logarithms in eq. 15n. */
  readonly c1: number;
  readonly c2: number;
  readonly c3: number;
}

/** The radii and weights the closed form needs for one spin. */
export function pageThorneRoots(chi: number): PageThorneRoots {
  const a = clampSpin(chi);
  const third = Math.acos(a) / 3;
  // PT74, after eq. 13: x1 = 2 cos(acos(a*)/3 - pi/3), x2 = 2 cos(acos(a*)/3 + pi/3),
  // x3 = -2 cos(acos(a*)/3).
  const x1 = 2 * Math.cos(third - Math.PI / 3);
  const x2 = 2 * Math.cos(third + Math.PI / 3);
  const x3 = -2 * Math.cos(third);
  // Eq. 15n writes each weight as 3 (xi - a*)^2 / (xi (xi - xj)(xi - xk)). Because xi is a root,
  // xi - a* = -(xi / 2)(1 - xi^2), so (xi - a*)^2 / xi = (xi / 4)(1 - xi^2)^2: the same number
  // without the division by x2, which is zero at a* = 0. The test checks the two forms agree.
  const weight = (xi: number, xj: number, xk: number): number => (0.75 * xi * (1 - xi * xi) ** 2) / ((xi - xj) * (xi - xk));
  return { x0: Math.sqrt(orbitIscoRadius(a)), x1, x2, x3, c1: weight(x1, x2, x3), c2: weight(x2, x1, x3), c3: weight(x3, x1, x2) };
}

/** The square bracket of PT74 eq. 15n at x = sqrt(r / M). Zero at the innermost stable orbit. */
function bracket(x: number, a: number, k: PageThorneRoots): number {
  return (
    x - k.x0 - 1.5 * a * Math.log(x / k.x0)
    - k.c1 * Math.log((x - k.x1) / (k.x0 - k.x1))
    - k.c2 * Math.log((x - k.x2) / (k.x0 - k.x2))
    - k.c3 * Math.log((x - k.x3) / (k.x0 - k.x3))
  );
}

/**
 * The radial shape of the flux, with the constants taken out: `F = (3 Mdot / 8 pi M^2) * shape`.
 * From PT74 eq. 11b, `F = (Mdot / 4 pi) e^-(nu+psi+mu) f`, with `e^(nu+psi+mu) = r = M x^2`
 * (eq. 15d) and `f` of eq. 15n, `f = (3 / 2M) [bracket] / (x^2 (x^3 - 3x + 2 a*))`. So
 * `shape = [bracket] / (x^4 (x^3 - 3x + 2 a*))`, which far out is `x^-6 = (M / r)^3`.
 * Zero at and inside the innermost stable orbit, where nothing shines.
 *
 * @param rOverM  radius in units of the hole's mass
 */
export function pageThorneShape(rOverM: number, chi: number, roots: PageThorneRoots = pageThorneRoots(chi)): number {
  const a = clampSpin(chi);
  if (!(rOverM > roots.x0 * roots.x0)) return 0;
  const x = Math.sqrt(rOverM);
  const q = bracket(x, a, roots);
  const shape = q / (x ** 4 * (x ** 3 - 3 * x + 2 * a));
  // Rounding can leave a tiny negative number in the first ulp outside the inner edge.
  return shape > 0 && Number.isFinite(shape) ? shape : 0;
}

/**
 * The energy a unit area of one face of the disk radiates per unit time, measured by someone
 * orbiting with the gas at radius `r` (PT74 eq. 10b, 11b, 15n). Sim units throughout: `r` and
 * `M` in sim lengths and masses, `mdot` the rest mass accreted per sim time (a pure number when
 * G = c = 1), and the result in sim power per sim area.
 */
export function pageThorneFlux(r: number, M: number, chi: number, mdot: number): number {
  if (!(M > 0) || !(r > 0) || !Number.isFinite(mdot)) return 0;
  return ((3 * mdot) / (8 * Math.PI * M * M)) * pageThorneShape(r / M, chi);
}

/**
 * The fraction of the accreted rest mass that leaves as light: `1 - E_ms`, the binding energy
 * of the innermost stable orbit (Thorne 1974 eq. 7). 0.0572 without spin, 0.4226 at spin 1.
 * It ignores the few percent of the light that the hole itself swallows (Thorne's Table 1).
 *
 * On that orbit `E^2 = 1 - 2M / (3 r_ms)`: the stability condition of Bardeen, Press and
 * Teukolsky (1972) eq. 2.20, as an equality. It is used here because the general expression for
 * E is 0 / 0 at spin exactly 1; the test checks the two agree at every other spin.
 */
export function efficiency(chi: number): number {
  const a = Number.isFinite(chi) ? Math.min(Math.max(chi, -1), 1) : 0;
  return 1 - Math.sqrt(1 - 2 / (3 * orbitIscoRadius(a)));
}

/**
 * The Eddington luminosity in watts: `4 pi G M m_p c / sigma_T`, the brightness at which
 * radiation pressure on the electrons of ionised hydrogen balances gravity on its protons. The
 * expression is the one the plan gives and is the standard definition; no textbook was re-read
 * for it. The constants are CODATA 2018, from contracts/units.ts. `M` in solar masses, which
 * is the sim mass unit. About 1.26e31 W per solar mass.
 */
export function eddingtonLuminosityWatts(M: number): number {
  return M > 0 ? (4 * Math.PI * GM_SUN_M3_S2 * M * M_PROTON_KG * C_M_S) / SIGMA_THOMSON_M2 : 0;
}

/** The Eddington luminosity in sim units of power. */
export function eddingtonLuminosity(M: number): number {
  return eddingtonLuminosityWatts(M) / SIM_POWER_W;
}

/**
 * The accretion rate whose light adds up to the Eddington luminosity: `L_Edd / eta` with
 * `eta = efficiency(chi)`, in sim units (rest mass per time; c = 1). A `DiskSpec.mdot` of 1
 * means this rate.
 */
export function eddingtonAccretionRate(M: number, chi: number): number {
  return eddingtonLuminosity(M) / efficiency(chi);
}

/** The rest mass a disk accretes per sim time: its Eddington fraction times the Eddington rate. */
export function diskAccretionRate(spec: DiskSpec, hole: HoleParams): number {
  const fraction = Number.isFinite(spec.mdot) ? Math.max(spec.mdot, 0) : 0;
  return fraction * eddingtonAccretionRate(hole.mass, diskSpin(hole));
}

/**
 * The fraction of the accreted rest mass radiated by the part of the disk outside radius
 * `rOverM`, as energy at infinity: `1 - E + [bracket] / (x^3 sqrt(C))` with
 * `C = 1 - 3 / x^2 + 2 a / x^3` (a the spin a/M). This is Thorne 1974 eq. A2'; the coefficient of its last term is
 * not legible in the scan we read, so it was derived again from PT74 eq. 32b and 33
 * (`integral of f E dr = [E - Omega w]`, `w = f (E - Omega L) / (-dOmega/dr)`) and the test
 * checks it against the integral of the flux. At the inner edge it is `efficiency(chi)`.
 */
export function radiatedOutside(rOverM: number, chi: number): number {
  const a = clampSpin(chi);
  const roots = pageThorneRoots(a);
  // Nothing is outside infinity; anything else that is not outside the inner edge counts as it.
  if (rOverM === Infinity) return 0;
  const x = rOverM > roots.x0 * roots.x0 ? Math.sqrt(rOverM) : roots.x0;
  const c = 1 - 3 / (x * x) + (2 * a) / x ** 3;
  return 1 - orbitEnergy(x * x, a) + bracket(x, a, roots) / (x ** 3 * Math.sqrt(Math.max(c, 1e-300)));
}

/**
 * The power the disk sends out from both faces, between its inner edge and `spec.outer`, as
 * energy at infinity in sim units. A disk that reached out for ever at `mdot = 1` would give
 * exactly the Eddington luminosity; one cut off at 20 M without spin gives about a third of
 * it, because most of a disk's light comes from far out. Light swallowed by the hole is not
 * subtracted.
 */
export function diskLuminosity(spec: DiskSpec, hole: HoleParams): number {
  const a = diskSpin(hole);
  const inner = orbitIscoRadius(a);
  const outer = Number.isFinite(spec.outer) ? Math.max(spec.outer, inner) : Infinity;
  const share = radiatedOutside(inner, a) - (Number.isFinite(outer) ? radiatedOutside(outer, a) : 0);
  return diskAccretionRate(spec, hole) * Math.max(share, 0);
}

export interface FluxPeak {
  /** Radius of the brightest ring, in units of M. */
  readonly radius: number;
  /** `pageThorneShape` there. */
  readonly shape: number;
}

const peakCache = new Map<number, FluxPeak>();

/**
 * Where the flux is greatest and how great, for one spin: about 9.55 M without spin, moving in
 * to just outside the inner edge as the spin rises. Found by golden-section search on the
 * logarithm of radius (the flux has a single maximum) and remembered per spin.
 */
export function fluxPeak(chi: number): FluxPeak {
  const a = clampSpin(chi);
  const known = peakCache.get(a);
  if (known) return known;
  const roots = pageThorneRoots(a);
  const f = (lnR: number): number => pageThorneShape(Math.exp(lnR), a, roots);
  const ratio = (Math.sqrt(5) - 1) / 2;
  let lo = Math.log(roots.x0 * roots.x0);
  let hi = lo + Math.log(30);
  let p = hi - ratio * (hi - lo);
  let q = lo + ratio * (hi - lo);
  let fp = f(p);
  let fq = f(q);
  for (let i = 0; i < 90; i++) {
    if (fp < fq) {
      lo = p; p = q; fp = fq;
      q = lo + ratio * (hi - lo); fq = f(q);
    } else {
      hi = q; q = p; fq = fp;
      p = hi - ratio * (hi - lo); fp = f(p);
    }
  }
  const radius = Math.exp((lo + hi) / 2);
  const peak = { radius, shape: pageThorneShape(radius, a, roots) };
  // A visitor dragging a spin slider would otherwise fill the map without bound.
  if (peakCache.size > 256) peakCache.clear();
  peakCache.set(a, peak);
  return peak;
}

/** The flux of one face at radius `r` (sim length) in watts per square metre. */
function fluxWattsPerM2(r: number, spec: DiskSpec, hole: HoleParams): number {
  const metresPerSim2 = SIM_LENGTH_M * SIM_LENGTH_M;
  return (pageThorneFlux(r, hole.mass, diskSpin(hole), diskAccretionRate(spec, hole)) * SIM_POWER_W) / metresPerSim2;
}

/**
 * The surface temperature of the disk at radius `r` (sim length), in kelvin:
 * `T = (F / sigma)^(1/4)`, a blackbody radiating the flux (Thorne 1974, caption of Fig. 3).
 * Zero inside the inner edge and beyond `spec.outer`.
 */
export function diskTemperature(r: number, spec: DiskSpec, hole: HoleParams): number {
  if (!(hole.mass > 0) || !(r <= spec.outer * hole.mass)) return 0;
  return Math.sqrt(Math.sqrt(fluxWattsPerM2(r, spec, hole) / SIGMA_SB_W_M2_K4));
}

/**
 * The temperature of the disk's hottest ring, in kelvin. About 7e6 K for ten solar masses at
 * the Eddington rate without spin, and proportional to `(mdot / M)^(1/4)`: big holes have cool
 * disks. If the disk is cut off inside its natural peak, the hottest ring is its outer edge.
 */
export function peakTemperature(spec: DiskSpec, hole: HoleParams): number {
  if (!(hole.mass > 0)) return 0;
  const peak = fluxPeak(diskSpin(hole));
  return diskTemperature(Math.min(peak.radius, spec.outer) * hole.mass, spec, hole);
}

/**
 * The accretion rate, in Eddington units, at which the display view draws a disk's hottest ring
 * at exactly `spec.displayKelvin` and at the display view's reference brightness (Rev 3). It is
 * the rate the scenarios give a disk where the data give none (plan T10's ILLUSTRATIVE_MDOT), so
 * those scenes look as they did. A disk fed faster or slower is drawn brighter or dimmer in
 * proportion (the flux is linear in the rate, Page and Thorne 1974 eq. 15n) and hotter or cooler
 * as the fourth root (T = (F / sigma)^(1/4)), so a flare after a star is torn apart shows.
 */
export const DISPLAY_REFERENCE_MDOT = 0.1;

/** Rate over the reference rate; 0 for a rate that is not a positive finite number. */
function displayRateRatio(spec: DiskSpec): number {
  return spec.mdot > 0 && Number.isFinite(spec.mdot) ? spec.mdot / DISPLAY_REFERENCE_MDOT : 0;
}

/**
 * The temperature the display view draws the disk's hottest ring at, in kelvin:
 * `displayKelvin * (mdot / DISPLAY_REFERENCE_MDOT)^(1/4)`. With `displayKelvin` null (true
 * colour) the true peak temperature.
 */
export function displayPeakKelvin(spec: DiskSpec, hole: HoleParams): number {
  if (spec.displayKelvin === null) return peakTemperature(spec, hole);
  const k = spec.displayKelvin * Math.sqrt(Math.sqrt(displayRateRatio(spec)));
  return Number.isFinite(k) && k > 0 ? k : 0;
}

/**
 * The display view's brightness relative to the same disk at the reference rate:
 * `mdot / DISPLAY_REFERENCE_MDOT`, the factor the disk's flux has over the reference disk's.
 */
export function displayBrightness(spec: DiskSpec): number {
  return displayRateRatio(spec);
}

/**
 * The temperature a part of the disk is drawn at (architecture.md section 5.3): `kelvin`
 * scaled so that the hottest ring is shown at `displayPeakKelvin` (the display temperature at
 * the reference rate, moving with the rate's fourth root). Every ratio of temperatures, the
 * redshift included, is kept. With `displayKelvin` null this is the identity: true colour.
 */
export function displayTemperature(kelvin: number, spec: DiskSpec, hole: HoleParams): number {
  // A temperature that is not a positive finite number is "nothing glowing": 0, never NaN.
  if (!(kelvin > 0) || !Number.isFinite(kelvin)) return 0;
  if (spec.displayKelvin === null) return kelvin;
  const peak = peakTemperature(spec, hole);
  const shown = displayPeakKelvin(spec, hole);
  return peak > 0 && shown > 0 ? (kelvin * shown) / peak : 0;
}

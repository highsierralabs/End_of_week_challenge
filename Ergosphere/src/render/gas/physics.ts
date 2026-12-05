// What a particle of gas looks like (plan T23, architecture.md section 5.7): its temperature from
// its internal energy, the shift of its light, how much it shines, and how the light of a whole
// star's particles is set so that a star turned into gas keeps the brightness it had as a sphere.
// Pure and Float64; the vertex shader in gas.glsl.ts mirrors the functions marked "twin".
//
// The one thing to know before changing anything: the brightness law here is a picture, not a
// radiative transfer. Each particle shines in proportion to its mass times an emissivity that
// rises with density and temperature (thin thermal emission is the model), and the sum over a
// star's particles is pinned, at the moment the star is turned into gas, to the light of the
// sphere the bodies layer drew (plan T16). Change the exponents and the pinning follows, because
// `poolReference` integrates the same law over the same polytrope.
import { STAR_DISC_MEAN, starRadiance } from '../bodies/appearance';
import { T_EFF_SUN_K } from '../../contracts/units';
import { internalEnergyFromKelvin, polytrope, polytropeDensity, polytropeInternalEnergy } from '../../physics/tidal/index';

/**
 * Mean mass per gas particle in proton masses: ionised gas of the Sun's composition. The same
 * assumption as T21's `internalEnergyFromKelvin` default, so a cloud thrown in at a temperature
 * shows that temperature.
 */
export const GAS_MEAN_MOLECULAR_WEIGHT = 0.6;

/** Kelvin per unit of specific internal energy in c^2, for that gas. */
export const KELVIN_PER_C2 = 1 / internalEnergyFromKelvin(1, GAS_MEAN_MOLECULAR_WEIGHT);

/**
 * Temperature in kelvin of an ideal monatomic gas with specific internal energy `u` (units of
 * c^2): T = (gamma - 1) u mu m_p / k, the inverse of T21's `internalEnergyFromKelvin` (Price et
 * al. 2018, arXiv:1702.03930, eq. 28). Twin of the shader's `gasKelvin`. 0 for no energy.
 */
export function gasKelvin(u: number): number {
  return u > 0 && Number.isFinite(u) ? u * KELVIN_PER_C2 : 0;
}

/**
 * The exponents of the emissivity per unit mass, (rho / rho_ref)^density (u / u_ref)^temperature.
 * ILLUSTRATIVE, and the notes say so. Thin thermal emission (bremsstrahlung, per mass about
 * rho T^(1/2)) was the first model and was tried on 2026-12-04: a day after a beta = 1 pass the
 * stream is about ten thousand times thinner and a few hundred times cooler than the star, and it
 * vanished from the picture entirely, although the published simulations it should resemble
 * (Price et al. 2024, arXiv:2404.09381, figs 1 and 6; Bonnerot et al. 2016, arXiv:1501.04635,
 * figs 5 and 10) show a thin bright stream, because they plot column density. So the picture
 * shows column density, as they do (density drops out per unit mass: overlapping gas adds up),
 * brightened where the gas is hot by the fourth root of its specific energy, so that the gas
 * heated where the stream strikes itself or squeezes past the hole glows. Both views use it;
 * "true colour" changes only the colour.
 */
export const EMISSIVITY = { density: 0, temperature: 0.125 } as const;

export interface EmissivityLaw {
  readonly density: number;
  readonly temperature: number;
}

/** The law in force for a view. One law for both views: see `EMISSIVITY`. */
export function emissivityLaw(_trueColour: boolean): EmissivityLaw {
  return EMISSIVITY;
}

/** x^p for x > 0, else 0; never NaN. Twin of the shader's `gasPow`. */
export function gasPow(x: number, p: number): number {
  if (!(x > 0) || !Number.isFinite(x)) return 0;
  const y = Math.pow(x, p);
  return Number.isFinite(y) ? y : 0;
}

/** Emissivity per unit mass, relative to the reference gas. Twin of the shader's `gasEmissivity`. */
export function gasEmissivity(rho: number, u: number, rhoRef: number, uRef: number, law: EmissivityLaw): number {
  return gasPow(rho / rhoRef, law.density) * gasPow(u / uRef, law.temperature);
}

/**
 * The special-relativistic Doppler factor of an emitter moving at `v` (units of c), for light
 * leaving it along the unit vector `n` towards the camera: E_seen / E_emitted = 1 / (gamma (1 -
 * n . v)) (Rybicki and Lightman 1979, eq. 4.12; the same as the factor `1 / (u^t (1 - q . v))`
 * the lens pass uses for a sphere, T04 lens.glsl.ts `lensSphere`, in flat space). Speeds are
 * capped at 0.999 c. Twin of the shader's `gasDoppler`.
 */
export function gasDoppler(vx: number, vy: number, vz: number, nx: number, ny: number, nz: number): number {
  let v2 = vx * vx + vy * vy + vz * vz;
  let s = 1;
  if (v2 > 0.998) {
    s = Math.sqrt(0.998 / v2);
    v2 = 0.998;
  }
  const gamma = 1 / Math.sqrt(1 - v2);
  const along = s * (vx * nx + vy * ny + vz * nz);
  return 1 / (gamma * Math.max(1 - along, 1e-3));
}

/**
 * The gravitational factor of light climbing from radius r to far away out of a hole of mass M
 * without spin: sqrt(1 - 2M/r) (Schwarzschild). Floored at 0.05 (r just outside the horizon),
 * because the factor is labelled approximate for spin and the gas there is about to be removed.
 * Twin of the shader's `gasGravityShift`.
 */
export function gasGravityShift(r: number, mass: number): number {
  if (!(mass > 0) || !(r > 0)) return 1;
  return Math.sqrt(Math.max(1 - (2 * mass) / r, 0.0025));
}

/** Luminance of linear sRGB (ITU-R BT.709 weights). */
export function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Scene radiance (luminance) at the centre of the disc of a star of this temperature, as the bodies layer draws it (T16's `starRadiance`). */
export function starSurfaceLuminance(kelvin: number): number {
  const rgb = [0, 0, 0];
  starRadiance(kelvin, rgb);
  return luminance(rgb[0]!, rgb[1]!, rgb[2]!);
}

/**
 * The flux of a sphere's light as the bodies layer draws it, per unit of solid angle that a
 * sphere of radius 1 at distance 1 would fill: centre radiance times the mean of the
 * limb-darkened disc times pi. A star of radius R at distance d sends `sphereFlux * (R/d)^2`
 * (radiance times steradians); the splats of the same star are scaled to send the same.
 */
export function sphereFlux(kelvin: number): number {
  return starSurfaceLuminance(kelvin) * STAR_DISC_MEAN * Math.PI;
}

/** Mass-weighted means of the gas of a star in its own units, from the polytrope. */
export interface PolytropeMeans {
  /** Mass-weighted mean density and specific internal energy, fluid units (G = 1, M = R = 1). */
  readonly rho: number;
  readonly u: number;
  /** Mass-weighted mean of the emissivity with those two as the reference. */
  readonly emissivity: number;
  /** Emissivity-weighted mean of u, over `u`: the temperature the star's light comes from, relative. */
  readonly lightU: number;
}

const meansCache = new Map<string, PolytropeMeans>();

/**
 * Integrate the emissivity over the polytrope of index `n` (T21's Lane-Emden solution) on a
 * fine grid in radius: dm = 4 pi r^2 rho dr. Cached by index and law.
 */
export function polytropeMeans(n: number, law: EmissivityLaw): PolytropeMeans {
  const key = `${n}|${law.density}|${law.temperature}`;
  const known = meansCache.get(key);
  if (known) return known;
  const star = polytrope(n);
  const steps = 4000;
  let mass = 0;
  let rhoSum = 0;
  let uSum = 0;
  const rho = new Float64Array(steps);
  const u = new Float64Array(steps);
  const dm = new Float64Array(steps);
  for (let i = 0; i < steps; i++) {
    const r = (i + 0.5) / steps;
    rho[i] = polytropeDensity(star, r);
    u[i] = polytropeInternalEnergy(star, r);
    dm[i] = 4 * Math.PI * r * r * rho[i]! / steps;
    mass += dm[i]!;
    rhoSum += rho[i]! * dm[i]!;
    uSum += u[i]! * dm[i]!;
  }
  const rhoMean = rhoSum / mass;
  const uMean = uSum / mass;
  let eps = 0;
  let epsU = 0;
  for (let i = 0; i < steps; i++) {
    const e = gasEmissivity(rho[i]!, u[i]!, rhoMean, uMean, law);
    eps += e * dm[i]!;
    epsU += e * u[i]! * dm[i]!;
  }
  const out: PolytropeMeans = { rho: rhoMean, u: uMean, emissivity: eps / mass, lightU: eps > 0 ? epsU / eps / uMean : 1 };
  meansCache.set(key, out);
  return out;
}

/** What a resolved body was, as the gas layer needs it. Sim units. */
export interface GasBody {
  readonly mass: number;
  readonly radius: number;
  /** Effective temperature of a star, or the temperature of a cloud. */
  readonly kelvin: number;
  /** Polytropic index of a star; null for a cloud (uniform, one temperature). */
  readonly polytrope: 1.5 | 3 | null;
}

/** A pool's numbers for the shader, independent of the camera. */
export interface PoolReference {
  /** Reference density in the textures' units (`massUnit / unit^3`) and specific energy in c^2. */
  readonly rhoRef: number;
  readonly uRef: number;
  /** Sum over the body of mass times emissivity when it was resolved, sim mass units. */
  readonly weight: number;
  /** The sphere's flux factor (`sphereFlux`) of the body. */
  readonly flux: number;
  /** The factor of `gasDisplayKelvin`: maps the temperature the star's light came from to its surface temperature. */
  readonly displayScale: number;
}

/**
 * The display view's temperature scale (architecture.md section 5.3 for the disk's): gas at the
 * temperature its star's light came from is shown at the star's surface temperature, and other
 * temperatures as the fourth root of their ratio to it. The disk keeps every ratio; gas cannot,
 * because a cooled stream (thousands of kelvin) and gas heated where it strikes itself (a
 * billion) differ ten-million-fold, and kept ratios would show one as black and the other as the
 * same blue-white. With the fourth root the stream shows orange-red, the star yellow-white and
 * the heated gas blue. Doppler and gravitational shifts are applied after, exactly. ILLUSTRATIVE.
 */
export const GAS_DISPLAY_POWER = 0.25;

/** Display temperature of gas at `kelvin` in a pool with this `displayScale`. Twin of the shader's arithmetic. */
export function gasDisplayKelvin(kelvin: number, displayScale: number): number {
  return kelvin > 0 && Number.isFinite(kelvin) ? displayScale * Math.pow(kelvin, GAS_DISPLAY_POWER) : 0;
}

/** Radiance a cloud's surface is shown at, as the bodies layer draws an unresolved cloud (T16 `CLOUD_RADIANCE`, mean 0.6 over its soft disc). */
const CLOUD_FLUX = 0.5 * 0.6 * Math.PI;

/**
 * The reference of a pool made from `body`, with the textures' units `unit` (sim lengths) and
 * `massUnit` (sim masses). A star's sum of mass times emissivity is the polytrope's, so the
 * splats of a fresh star send the sphere's light; its display temperature maps the gas
 * temperature its light comes from (the emissivity-weighted mean, a few million kelvin for the
 * Sun) to its surface temperature. A cloud is uniform and shown at its own temperature.
 */
export function poolReference(body: GasBody, unit: number, massUnit: number, law: EmissivityLaw): PoolReference {
  const mass = body.mass > 0 ? body.mass : 1;
  const radius = body.radius > 0 ? body.radius : 1;
  const kelvin = body.kelvin > 0 ? body.kelvin : T_EFF_SUN_K;
  // Fluid units of the body in the textures' units.
  const rhoScale = (mass / (massUnit > 0 ? massUnit : 1)) / Math.pow(radius / (unit > 0 ? unit : 1), 3);
  const energyScale = mass / radius;
  if (body.polytrope === null) {
    const rho = (3 / (4 * Math.PI)) * rhoScale;
    const u = internalEnergyFromKelvin(kelvin, GAS_MEAN_MOLECULAR_WEIGHT);
    // A cloud is shown at its own temperature: the scale that maps `kelvin` to itself.
    return { rhoRef: rho, uRef: u > 0 ? u : 1e-12, weight: mass, flux: CLOUD_FLUX, displayScale: Math.pow(kelvin, 1 - GAS_DISPLAY_POWER) };
  }
  const means = polytropeMeans(body.polytrope, law);
  const uRef = means.u * energyScale;
  const lightKelvin = gasKelvin(uRef * means.lightU);
  return {
    rhoRef: means.rho * rhoScale,
    uRef,
    weight: mass * means.emissivity,
    flux: sphereFlux(kelvin),
    displayScale: lightKelvin > 0 ? kelvin / Math.pow(lightKelvin, GAS_DISPLAY_POWER) : 1,
  };
}

/**
 * The flux a particle sends, radiance times steradians: its share of its star's light at the
 * moment the star was resolved, times g^4 (the bolometric law of the disk's display view, T04),
 * over the square of its distance. `radius` and `distance` in one length unit.
 */
export function particleFlux(ref: PoolReference, radius: number, mass: number, emissivity: number, g: number, distance: number): number {
  if (!(distance > 0) || !(ref.weight > 0)) return 0;
  const g2 = g * g;
  return (ref.flux * radius * radius * mass * emissivity * g2 * g2) / (ref.weight * distance * distance);
}

/**
 * A particle is drawn as the bump (1 - (r/R)^2)^SPLAT_PROFILE_POWER on the sky, R its kernel's
 * reach (SPLAT_SUPPORT_H smoothing lengths: the fluid's cubic spline reaches 2h). The bump goes
 * to zero with zero slope at R, so a large lone particle has no visible rim even under the log
 * stretch, which a cut Gaussian had (seen 2026-12-04). Its half-maximum half-width, 0.4 R =
 * 0.8 h, is close to the projected cubic spline's 0.70 h (tests/render/gas/physics.test.ts
 * measures both). A stand-in for the projected kernel, not the kernel itself.
 */
export const SPLAT_SUPPORT_H = 2;
export const SPLAT_PROFILE_POWER = 4;
/** No splat reaches less than this many pixels; a smaller one keeps its light and is spread to this. */
export const SPLAT_MIN_RADIUS_PX = 2;

/** The bump's integral over the plane in units of R^2: the integral of 2 pi x (1 - x^2)^p from 0 to 1 is pi / (p + 1). */
export const SPLAT_AREA = Math.PI / (SPLAT_PROFILE_POWER + 1);

/** The bump at x = r / R. Twin of the fragment shader's profile. */
export function splatProfile(x: number): number {
  const t = 1 - x * x;
  return t > 0 ? Math.pow(t, SPLAT_PROFILE_POWER) : 0;
}

/**
 * The gas is added up in a half-float target of its own, times this, so that a faint stream
 * (radiance 1e-8) stays clear of the half float's smallest numbers, where its steps would show
 * as rings under the stretch (seen at 256 on 2026-12-04), and a star's centre (about 8, beamed
 * up to 30) stays below its largest (65,504). Brighter gas is clipped there.
 */
export const GAS_ACCUM_SCALE = 2048;

/**
 * The display stretch of the debris's brightness V (the largest of its red, green and blue,
 * scene units): the larger of V itself and a tone curve of V over the key K (the brightest
 * debris over a grid of samples of the picture, taken each frame and eased over a few dozen
 * frames, like an exposure):
 *
 *   s = max((x^GAMMA - f^GAMMA) / (1 - f^GAMMA), 0),   x = V / K,   f = 10^-GAS_DECADES
 *   shown = GAS_TOP s / sqrt(1 + (s / GAS_SHOULDER)^2)
 *
 * The gas is an emitting, optically thin medium laid over the scene by adding: where its column
 * is low it adds a little light and the stars, the hole and its shadow show through. Up to the
 * key the curve stays close to a power of the column, so gas in front of the shadow (about half
 * the column round it, the rest is hidden behind the hole) shows the shadow as a darker disc;
 * only knots brighter than the key run into the shoulder, which approaches GAS_TOP times
 * GAS_SHOULDER instead of clipping. The power (not a logarithm) keeps each splat's soft
 * profile: under the logarithmic scale used until Rev 4 every splat became a flat disc with a
 * rim, and the large splats of thin gas far from the stream (smoothing lengths of hundreds of M)
 * piled up into an opaque salmon blob over the hole (visitor QA, 2026-12-05). The brightness is
 * the largest channel, not the luminance: scaling a deep red to a luminance near 1 asked for a
 * red channel of about 4, which the tone mapping clipped into flat, opaque-looking red (seen in
 * the real app the same day). GAS_DECADES of contrast are shown, as the published
 * column-density pictures show about three (Price et al. 2024, arXiv:2404.09381, fig. 1). The
 * light of stars still whole is kept as it is, so a star turned into gas looks as the sphere
 * did. ILLUSTRATIVE (the numbers chosen by eye on 2026-12-05): the notes say the gas is shown
 * far brighter than it would look.
 */
export const GAS_TOP = 0.85;
export const GAS_GAMMA = 0.55;
export const GAS_SHOULDER = 1.5;
export const GAS_DECADES = 3.5;
/** Debris fainter than this is left out of the key, and the key never falls below it or above GAS_KEY_MAX. */
export const GAS_KEY_MIN = 1e-12;
export const GAS_KEY_MAX = 64;
/** Samples of the key (columns, rows) and the share of a new frame's key in the eased one. */
export const GAS_KEY_GRID: readonly [number, number] = [64, 40];
export const GAS_KEY_BLEND = 0.08;

/** The tone curve of debris at `x` times the key (see GAS_TOP). Twin of the composite shader's arithmetic. */
export function gasTone(x: number): number {
  if (!(x > 0) || !Number.isFinite(x)) return 0;
  const f = Math.pow(10, -GAS_DECADES * GAS_GAMMA);
  const s = Math.max((Math.pow(x, GAS_GAMMA) - f) / (1 - f), 0);
  return (GAS_TOP * s) / Math.sqrt(1 + (s / GAS_SHOULDER) * (s / GAS_SHOULDER));
}

/**
 * The stretch applied to a pixel's gas brightness `lum` (its largest channel), of which `plain`
 * comes from stars still whole and is kept as it is, with the picture's key `key` (the same
 * measure). Twin of the composite shader's arithmetic.
 */
export function gasStretch(lum: number, plain: number, key: number): number {
  if (!(lum > 0) || !Number.isFinite(lum)) return 0;
  const kept = Math.min(Math.max(plain, 0), lum);
  const debris = lum - kept;
  const k = Math.min(Math.max(key > 0 ? key : GAS_KEY_MIN, GAS_KEY_MIN), GAS_KEY_MAX);
  return kept + Math.max(debris, gasTone(debris / k));
}

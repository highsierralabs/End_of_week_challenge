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
 * Rev 9: the scale the gas is added up at follows the picture's key (`gasAccumScale`), because a
 * fixed 2,048 left faint debris under the half float's smallest number. In "AT2018hyz" (a partial
 * disruption seen from far out round a hole of millions of suns) the key fell from 8e-8 at 2 s of
 * wall time to 3.4e-11 at 28 s, which is the half float's smallest subnormal (6e-8) over 2,048:
 * every splat's light then rounded to zero, the accumulation target was black and the gas was gone
 * while the fluid still held it. The scale holds the key at GAS_ACCUM_KEY_LEVEL in the target, so
 * the tone curve's floor (GAS_DECADES under the key, 7.9e-5) is a normal half float (from 6.1e-5)
 * and knots up to about 250,000 times the key fit under its largest (65,504). Never below GAS_ACCUM_SCALE, the scale
 * every frame had before, and exactly that while a star still whole adds its own unstretched light
 * (a star's centre is about 8, beamed up to 30, in scene units: it would not fit at a larger scale).
 */
export const GAS_ACCUM_KEY_LEVEL = 0.25;
export const GAS_ACCUM_MAX = 1e15;

/**
 * The scale to add the gas up at, from the key the last frames found (`key`, scene units, the
 * largest channel; 0 or not a number before one is known) and whether a star still whole is among
 * the splats (`plain`). See GAS_ACCUM_KEY_LEVEL.
 */
export function gasAccumScale(key: number, plain: boolean): number {
  if (plain || !(key > 0) || !Number.isFinite(key)) return GAS_ACCUM_SCALE;
  const k = Math.min(Math.max(key, GAS_KEY_MIN), GAS_KEY_MAX);
  return Math.min(Math.max(GAS_ACCUM_KEY_LEVEL / k, GAS_ACCUM_SCALE), GAS_ACCUM_MAX);
}

/**
 * Rev 10 (final review finding 3): the probe's factor up per read of the key pass that found no
 * lit cell while the fluid held gas, and its factor down per read that found some. The key is read
 * every few frames, so the probe climbs from GAS_ACCUM_SCALE to GAS_ACCUM_MAX in about 13 reads.
 * Down faster than up, so that gas met again at a scale too high for it (it overflows the half float
 * and its key reads low) comes back to the key's scale within a few reads; the key, eased at
 * GAS_KEY_BLEND a frame, catches up with a probe that found faint gas long before the floor is gone.
 */
export const GAS_PROBE_UP = 8;
export const GAS_PROBE_DOWN = 64;

/**
 * Rev 10: the floor the probe holds the accumulation scale at (0: none), from the last floor, a
 * read of the key pass (`lit`: it found a lit cell), the scale that frame was added up at, and
 * whether a star still whole was among the splats (then the scale is the fixed one and no probe
 * runs). Without it, debris that all rounds to zero in the half float leaves the key pass nothing
 * to measure, the key keeps its old value and the scale (from the key) is never raised: the gas
 * stayed invisible after a sudden fall in its brightness.
 */
export function gasProbeFloor(floor: number, lit: boolean, scale: number, plain: boolean): number {
  if (plain) return 0;
  if (!lit) return Math.min(Math.max(floor, scale, GAS_ACCUM_SCALE) * GAS_PROBE_UP, GAS_ACCUM_MAX);
  const down = floor / GAS_PROBE_DOWN;
  return down > GAS_ACCUM_SCALE ? down : 0;
}

/**
 * Rev 10: the scale one frame adds its gas up at, chosen once from the packed pools before the lens
 * pass's deposit and the splats, which both use it (final review finding 4: the deposit used the last
 * frame's scale and the splats a lower one when a star still whole came in, and the lensed gas dimmed
 * for a frame). `scale` is the one the last frame chose for this one (`gasAccumScale`, with the
 * probe's floor); `plain`: a star still whole adds its own light.
 */
export function gasFrameScale(scale: number, plain: boolean): number {
  return plain ? Math.min(scale, GAS_ACCUM_SCALE) : scale;
}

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
/**
 * Debris fainter than this is left out of the key, and the key never falls below it or above
 * GAS_KEY_MAX. Rev 9: 1e-16, from 1e-12, now that the accumulation scale follows the key: the
 * key of a partial disruption seen from far out round a hole of millions of suns fell to about
 * 2e-14 by 90 s of wall time (measured in "AT2018hyz", see GAS_ACCUM_KEY_LEVEL).
 */
export const GAS_KEY_MIN = 1e-16;
export const GAS_KEY_MAX = 64;
/**
 * Rev 8: the key is found from cells, not from points. The picture is cut into at most
 * GAS_KEY_CELLS columns and rows of square cells, and each cell keeps the brightest debris and the
 * mean debris of its pixels (`GAS_CELLS_FRAG`). Until Rev 8 the key was the brightest of 64 by 40
 * single-pixel samples: a stream two or three pixels wide fell between them, the key stayed where a
 * compact, bright cloud had put it a day earlier, and the stream, a thousandth as bright per pixel,
 * sank under the tone curve's floor (visitor QA, 2026-12-05: "a red streak for 1.5 s, then nothing").
 * The share of a new frame's key in the eased one is GAS_KEY_BLEND.
 */
export const GAS_KEY_CELLS: readonly [number, number] = [96, 60];
export const GAS_KEY_BLEND = 0.08;
/** Rev 8: the longest side of a key cell the cell pass reads texel by texel; larger cells are read with a stride. */
export const GAS_CELL_LOOP = 48;

/** Rev 8: the side of a key cell in pixels, the stride the cell pass reads it with, and the grid for a picture of w by h pixels. */
export function gasKeyGrid(w: number, h: number): { cell: number; stride: number; cols: number; rows: number } {
  const cell = Math.max(4, Math.ceil(w / GAS_KEY_CELLS[0]), Math.ceil(h / GAS_KEY_CELLS[1]));
  return { cell, stride: Math.max(1, Math.ceil(cell / GAS_CELL_LOOP)), cols: Math.ceil(w / cell), rows: Math.ceil(h / cell) };
}
/**
 * Rev 8: the key is not the brightest cell but exp(mean + GAS_KEY_SIGMA sd) of the natural
 * logarithms of the lit cells' brightest debris (about their 84th percentile if they are spread
 * log-normally), never more than GAS_KEY_SPAN decades under the brightest (a guard that a sane picture never meets: 4 decades was tried first and let a knot a million times brighter than the stream push the stream down to 0.06). So one bright knot (the
 * remnant core, a clump at the hole) runs into the shoulder instead of setting the exposure, and the
 * typical stream cell sits at a tenth to a third of the key, where the tone curve shows it at 0.2 to
 * 0.45. ILLUSTRATIVE, chosen by eye on 2026-12-05.
 */
export const GAS_KEY_SIGMA = 1;
export const GAS_KEY_SPAN = 8;
/**
 * Rev 8: a picture mostly covered by gas is dimmed, so that gas never lays an opaque sheet over
 * the screen: when the share of cells whose mean debris is at least GAS_COVER_LEVEL of the key is
 * c, the tone curve's top is scaled by min(1, sqrt(GAS_COVER_REF / c)), down to 0.32 at a screen
 * full of gas. The stretch shows gas relative to its own brightest, so without this a faint
 * diffuse cloud filling the view was shown as bright as a stream (QA: "Three stars" at 33 s).
 * ILLUSTRATIVE.
 */
export const GAS_COVER_LEVEL = 0.03;
export const GAS_COVER_REF = 0.1;

/** The tone curve's top for a picture whose lit share is `coverage` (0 to 1). Twin of the key shader's arithmetic. */
export function gasCoverTop(coverage: number): number {
  if (!(coverage > GAS_COVER_REF)) return 1;
  return Math.sqrt(GAS_COVER_REF / Math.min(coverage, 1));
}

/**
 * The key (natural log) from the lit cells' brightest debris, `logs` their natural logarithms
 * (GAS_KEY_SIGMA, GAS_KEY_SPAN). Twin of the key shader's arithmetic; NaN for no cells.
 */
export function gasKeyLog(logs: readonly number[]): number {
  if (logs.length === 0) return Number.NaN;
  let s1 = 0;
  let s2 = 0;
  let top = -Infinity;
  for (const l of logs) {
    s1 += l;
    s2 += l * l;
    top = Math.max(top, l);
  }
  const mean = s1 / logs.length;
  const sd = Math.sqrt(Math.max(s2 / logs.length - mean * mean, 0));
  return Math.min(top, Math.max(mean + GAS_KEY_SIGMA * sd, top - GAS_KEY_SPAN * Math.LN10));
}

/**
 * Rev 8: a splat as wide as a good part of the screen is a particle close to the camera, or one so
 * diffuse that its light belongs to the whole sky; drawn, it laid a disc over the picture (QA:
 * "Three stars" at 33 s, a red disc over the top of the screen). Its light fades out as its reach
 * grows from SPLAT_FADE_FROM to SPLAT_FADE_TO of the screen's half height. ILLUSTRATIVE: the light
 * of those particles is left out, and the notes say so.
 */
export const SPLAT_FADE_FROM = 0.2;
export const SPLAT_FADE_TO = 0.45;

/** The share of a splat's light kept when its reach is `screenShare` of the screen's half height. Twin of the vertex shader's. */
export function splatScreenFade(screenShare: number): number {
  if (!(screenShare > SPLAT_FADE_FROM)) return 1;
  const t = Math.min(1, (screenShare - SPLAT_FADE_FROM) / (SPLAT_FADE_TO - SPLAT_FADE_FROM));
  return 1 - t * t * (3 - 2 * t);
}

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
export function gasStretch(lum: number, plain: number, key: number, top = 1): number {
  if (!(lum > 0) || !Number.isFinite(lum)) return 0;
  const kept = Math.min(Math.max(plain, 0), lum);
  const debris = lum - kept;
  const k = Math.min(Math.max(key > 0 ? key : GAS_KEY_MIN, GAS_KEY_MIN), GAS_KEY_MAX);
  return kept + Math.max(debris, Math.min(Math.max(top, 0), 1) * gasTone(debris / k));
}

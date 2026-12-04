// From a catalogue's two numbers per star, V magnitude and B-V colour, to what is drawn: a flux
// and a linear sRGB colour (plan T05).
//
// The one thing to know before changing anything: a star's colour here is a blackbody's. B-V
// goes to a temperature by one published fit and the temperature to a colour through plan T03's
// table, the same table the disk uses, so a star and a patch of disk at the same temperature
// are the same colour on screen. Real stars are not blackbodies and dust reddens them; the
// notes say so.
import { type Vec3 } from '../../contracts/math';
import { blackbodyLookup } from '../../physics/disk/index';

/** The B-V range the fit is given. Hotter than -0.4 no star is; redder than 4 only a few carbon stars. */
export const BV_MIN = -0.4;
export const BV_MAX = 4;

/**
 * Temperature in kelvin of a blackbody with the given Johnson B-V colour index:
 * `T = 4600 K (1 / (0.92 (B-V) + 1.7) + 1 / (0.92 (B-V) + 0.62))`, Ballesteros 2012, "New
 * insights into black bodies", EPL 97, 34008, equation 14 (read in arXiv:1201.1809v2).
 * B-V is kept within `BV_MIN` and `BV_MAX`, where both denominators are positive.
 */
export function bvToKelvin(bv: number): number {
  const c = Number.isFinite(bv) ? Math.min(Math.max(bv, BV_MIN), BV_MAX) : 0.65;
  return 4600 * (1 / (0.92 * c + 1.7) + 1 / (0.92 * c + 0.62));
}

/**
 * Flux of a star of V magnitude `vmag` relative to one of magnitude 0: `10^(-0.4 V)`. This is
 * the definition of the magnitude scale: five magnitudes are a factor of 100 in flux.
 */
export function magnitudeToFlux(vmag: number): number {
  return Math.pow(10, -0.4 * Math.min(Math.max(vmag, -30), 30));
}

/**
 * The colour of a star of the given B-V as linear sRGB of luminance 1 (plan T03's blackbody
 * table at the temperature of `bvToKelvin`). Multiply by a flux to get what is deposited: the
 * V band is close to the eye's brightness response, so V flux stands in for luminance.
 */
export function starColour(bv: number): Vec3 {
  const [r, g, b] = blackbodyLookup(bvToKelvin(bv));
  return [r, g, b];
}

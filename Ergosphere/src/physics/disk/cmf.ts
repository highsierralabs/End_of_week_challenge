// The CIE 1931 2-degree colour-matching functions, as the analytic fit of Wyman, Sloan and
// Shirley (2013), "Simple Analytic Approximations to the CIE XYZ Color Matching Functions",
// Journal of Computer Graphics Techniques 2(2), 1-11.
//
// The one thing to know before changing anything: this is a fit, not the CIE's table, and that
// is deliberate. The table as the CIE distributes it carries no licence we could confirm for a
// public MIT repository (plans/T03-disk-and-colour.md, Decision log), so no tabulated CIE data
// is shipped. The fit moves the chromaticity of a blackbody by 0.0014 in x and 0.0012 in y at
// 2856 K against the CIE's illuminant A, and stays within 0.004 of a published approximation of
// the locus from 1,700 K to 25,000 K (tests/physics/disk/blackbody.test.ts prints both); the
// notes tell the visitor. Do not "improve" a coefficient: they are the paper's Table 1, digit
// for digit.

/**
 * One lobe of the fit: a Gaussian whose width differs on the two sides of its peak (the paper's
 * equation 4, with its selector function S choosing `below` for wavelengths under the peak).
 */
function lobe(nm: number, peak: number, below: number, above: number): number {
  const t = (nm - peak) * (nm < peak ? below : above);
  return Math.exp(-0.5 * t * t);
}

// Wyman, Sloan and Shirley 2013, Table 1 (alpha, beta, gamma, delta of each lobe), which their
// Listing 1 repeats as code.

/** The x-bar colour-matching function at a wavelength in nanometres. */
export function cieXBar(nm: number): number {
  return 0.362 * lobe(nm, 442.0, 0.0624, 0.0374) + 1.056 * lobe(nm, 599.8, 0.0264, 0.0323) - 0.065 * lobe(nm, 501.1, 0.0490, 0.0382);
}

/** The y-bar colour-matching function (the eye's brightness response) at a wavelength in nanometres. */
export function cieYBar(nm: number): number {
  return 0.821 * lobe(nm, 568.8, 0.0213, 0.0247) + 0.286 * lobe(nm, 530.9, 0.0613, 0.0322);
}

/** The z-bar colour-matching function at a wavelength in nanometres. */
export function cieZBar(nm: number): number {
  return 1.217 * lobe(nm, 437.0, 0.0845, 0.0278) + 0.681 * lobe(nm, 459.0, 0.0385, 0.0725);
}

/** The range the CIE tabulates the functions over, in nanometres; the fit is integrated over the same. */
export const CMF_MIN_NM = 360;
export const CMF_MAX_NM = 830;

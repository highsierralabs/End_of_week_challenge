// The muon sky (plan T01, architecture 3.1).
//
// Sea-level spectrum and zenith dependence: D. Reyna, "A Simple Parameterization of the Cosmic-Ray
// Muon Momentum Spectra at the Surface as a Function of Zenith Angle", hep-ph/0604145:
//   I(p, theta) = cos^3(theta) * Iv(p cos(theta)),
//   Iv(z) = c1 * z^-(c2 + c3 L + c4 L^2 + c5 L^3),  L = log10(z),
// stated valid for p > 1 GeV/c. Where p cos(theta) falls below 1 GeV/c (shallow directions) the
// formula is used as an extrapolation.
//
// Altitude: I(h) = I(0) * exp(h / L(p)), L = 4900 m + 750 m * p/GeV, from T. Hebbeker and
// C. Timmermans, hep-ph/0102042. They state it for p > 10 GeV and h < 1000 m; below 10 GeV and
// above 1000 m it is an extrapolation here.

/** Reyna's coefficients; c1 is per cm^2 s sr GeV/c. */
export const REYNA = { c1: 0.00253, c2: 0.2455, c3: 1.288, c4: -0.2555, c5: 0.0209 } as const;

/** Vertical differential intensity at sea level, m^-2 s^-1 sr^-1 (GeV/c)^-1. p in GeV/c. */
export function verticalSpectrum(p: number): number {
  if (!(p > 0)) return 0;
  const L = Math.log10(p);
  const exponent = REYNA.c2 + L * (REYNA.c3 + L * (REYNA.c4 + L * REYNA.c5));
  return REYNA.c1 * 1e4 * Math.pow(10, -exponent * L); // 1e4: per cm^2 to per m^2
}

/** Differential intensity at sea level at zenith angle theta, given cos(theta). Same units. */
export function spectrum(p: number, cosZenith: number): number {
  if (!(cosZenith > 0)) return 0;
  const c = Math.min(1, cosZenith);
  return c * c * c * verticalSpectrum(p * c);
}

/** The e-folding altitude L(p) of the intensity, m. */
export function altitudeLengthM(p: number): number {
  return 4900 + 750 * p;
}

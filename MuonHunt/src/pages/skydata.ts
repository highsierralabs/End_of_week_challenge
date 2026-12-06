// The curves of the Sky page (plan T08), computed from the same physics modules the game uses.
// Pure: no DOM. Every function returns plain arrays so tests and charts read the same numbers.
import { MIN_MOMENTUM_GEV } from '../contracts';
import {
  MAX_TABLE_OPACITY, MIN_DETECTABLE_OPACITY, altitudeLengthM, createFluxTable, integralIntensity, spectrum,
  verticalSpectrum, type FluxTable,
} from '../physics';

export type XY = [number, number];

/** Hebbeker and Timmermans, hep-ph/0102042, eq. 10 and the table after it: the vertical sea-level
 *  differential flux, m^-2 s^-1 sr^-1 (GeV/c)^-1, with one-sigma errors (7 % normalization and
 *  the shape error added in quadrature). */
export const HEBBEKER_TIMMERMANS: readonly { p: number; flux: number; error: number }[] = [
  { p: 10, flux: 1.19, error: 0.08 },
  { p: 100, flux: 2.59e-3, error: 0.19e-3 },
  { p: 1000, flux: 1.52e-6, error: 0.26e-6 },
];

/** Reyna's stated range (hep-ph/0604145): p above 1 GeV/c and below 2000 GeV/c divided by cos(zenith). */
export const REYNA_RANGE = { minGeV: 1, maxGeVTimesCos: 2000 } as const;

/** The momentum above which Reyna's fit is beyond its stated range at a zenith angle, GeV/c. */
export const reynaLimitGeV = (zenithDeg: number): number => REYNA_RANGE.maxGeVTimesCos / Math.cos((zenithDeg * Math.PI) / 180);

/** The zenith angles of the surface data the fit was made on (Reyna's table 1), degrees. */
export const REYNA_DATA_ANGLES_DEG = [0, 30, 60, 75, 80, 89] as const;

/** n values from a to b, evenly spaced in log10. */
export function logSpace(a: number, b: number, n: number): number[] {
  const la = Math.log10(a);
  const lb = Math.log10(b);
  return Array.from({ length: n }, (_, i) => 10 ** (la + ((lb - la) * i) / (n - 1)));
}

export function linSpace(a: number, b: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
}

const rad = (deg: number): number => (deg * Math.PI) / 180;

/** The sea-level differential spectrum at one zenith angle, over momentum in GeV/c. */
export function spectrumCurve(zenithDeg: number, pMin = 1, pMax = 1e4, n = 90): XY[] {
  const c = Math.cos(rad(zenithDeg));
  return logSpace(pMin, pMax, n).map((p) => [p, spectrum(p, c)]);
}

/** I(p, theta) / I(p, 0) against zenith angle (degrees), for one momentum. */
export function angularShape(p: number, maxDeg = 85, step = 1): XY[] {
  const out: XY[] = [];
  const top = verticalSpectrum(p);
  for (let t = 0; t <= maxDeg + 1e-9; t += step) out.push([t, spectrum(p, Math.cos(rad(t))) / top]);
  return out;
}

/** The same for every muon above 1 GeV/c, which is what a telescope counts. */
export function angularShapeAll(maxDeg = 85, step = 1): XY[] {
  const top = integralIntensity(MIN_MOMENTUM_GEV, 1, 0, 200);
  const out: XY[] = [];
  for (let t = 0; t <= maxDeg + 1e-9; t += step) out.push([t, integralIntensity(MIN_MOMENTUM_GEV, Math.cos(rad(t)), 0, 200) / top]);
  return out;
}

/**
 * The exponent n of I(p, theta) ~ cos^n(theta) at one momentum: a least-squares fit of
 * ln(I / I_vertical) against ln(cos theta) through the origin over 0 to maxDeg degrees.
 */
export function cosineExponent(p: number, maxDeg = 60): number {
  let num = 0;
  let den = 0;
  for (const [t, ratio] of angularShape(p, maxDeg, 1)) {
    if (t === 0) continue;
    const lc = Math.log(Math.cos(rad(t)));
    num += lc * Math.log(ratio);
    den += lc * lc;
  }
  return num / den;
}

const tables = new Map<number, FluxTable>();
function tableFor(altitudeM: number): FluxTable {
  let t = tables.get(altitudeM);
  if (!t) {
    t = createFluxTable(altitudeM);
    tables.set(altitudeM, t);
  }
  return t;
}

/** The fraction of muons above 1 GeV/c that get through this opacity (g/cm^2) along one direction. */
export function survivalAt(zenithDeg: number, opacity: number, altitudeM = 0): number {
  const table = tableFor(altitudeM);
  const c = Math.cos(rad(zenithDeg));
  const open = table.flux(c, 0);
  // at and below the horizon (cos 0.02 or less) the game counts no muons: nothing to survive
  return open > 0 ? table.flux(c, opacity) / open : 0;
}

/**
 * survivalAt over a log-spaced range of opacities, from half the threshold opacity up to the table's
 * end, with the threshold opacity itself among the samples (so the curve is exactly 1 there and a
 * straight join of two samples does not cut the corner).
 */
export function survivalCurve(zenithDeg: number, n = 100, altitudeM = 0, from = MIN_DETECTABLE_OPACITY / 2): XY[] {
  const xs = logSpace(from, MAX_TABLE_OPACITY, n);
  if (from < MIN_DETECTABLE_OPACITY && MIN_DETECTABLE_OPACITY < MAX_TABLE_OPACITY) xs.push(MIN_DETECTABLE_OPACITY);
  xs.sort((a, b) => a - b);
  return xs.map((x) => [x, survivalAt(zenithDeg, x, altitudeM)]);
}

/** The altitude factor for every muon above 1 GeV/c, straight up, at one height (the law applied to the vertical intensity). */
export function altitudeFactorAllAt(heightM: number): number {
  return integralIntensity(MIN_MOMENTUM_GEV, 1, heightM, 300) / integralIntensity(MIN_MOMENTUM_GEV, 1, 0, 300);
}

/** The sea-level intensity at one momentum and zenith angle, m^-2 s^-1 sr^-1 (GeV/c)^-1. */
export function spectrumAt(p: number, zenithDeg: number): number {
  return spectrum(p, Math.cos(rad(zenithDeg)));
}

/** The altitude factor exp(h / L(p)) for one momentum (Hebbeker and Timmermans, eq. 1). */
export function altitudeFactorCurve(p: number, maxM = 3000, n = 31): XY[] {
  return linSpace(0, maxM, n).map((h) => [h, Math.exp(h / altitudeLengthM(p))]);
}

/** The altitude factor for every muon above 1 GeV/c, straight up (the integral over the vertical spectrum). */
export function altitudeFactorAll(maxM = 3000, n = 16): XY[] {
  const sea = integralIntensity(MIN_MOMENTUM_GEV, 1, 0, 200);
  return linSpace(0, maxM, n).map((h) => [h, integralIntensity(MIN_MOMENTUM_GEV, 1, h, 200) / sea]);
}

/** Metres of limestone (2.2 g/cm^3) in a vertical column of this many g/cm^2. */
export const limestoneMetres = (opacity: number): number => opacity / 220;
export const opacityOfLimestone = (metres: number): number => metres * 220;

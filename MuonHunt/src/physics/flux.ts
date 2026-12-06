// The flux table F(cos zenith, opacity) (plan T01, architecture 3.4): the muon intensity above the
// momentum that survives the opacity (and at least the 1 GeV/c threshold), at a site's altitude.
// Tabulated once per site; ln F is interpolated bilinearly in sqrt(cos zenith) and ln opacity.
import { MIN_MOMENTUM_GEV } from '../contracts';
import { MIN_DETECTABLE_OPACITY, minMomentum } from './range';
import { altitudeLengthM, spectrum } from './spectrum';

/** At or below this cos(zenith) nothing is counted. */
export const HORIZON_COS = 0.02;
/** The thickest rock tabulated, g/cm^2 (about 2.3 km of rock); beyond it the value is held. */
export const MAX_TABLE_OPACITY = 6e5;
/** The integrals stop here, GeV/c; what lies above is negligible for any opacity tabulated. */
const TOP_MOMENTUM = 1e6;

const N_COS = 101;
const N_OPACITY = 161;

export interface FluxTable {
  readonly altitudeM: number;
  /**
   * muons m^-2 s^-1 sr^-1; zero at or below the horizon (cosZenith <= 0.02). The cutoff is a
   * choice, not the spectrum: Reyna's formula still gives about 0.035 m^-2 s^-1 sr^-1 at 1.15
   * degrees above the horizon, but there it is an extrapolation far outside its fit and the paths
   * are a thousand kilometers of air; nothing is counted there.
   */
  flux(cosZenith: number, opacity: number): number;
  /**
   * d ln F / d opacity, per g/cm^2 (zero or negative): how fast the flux falls as the rock gets
   * thicker. Zero at and below MIN_DETECTABLE_OPACITY, where the count does not depend on the
   * thickness, and zero beyond the last node of the table.
   */
  dLnFluxDOpacity(cosZenith: number, opacity: number): number;
  /** d ln F / d altitude, per m: how the intensity changes with height above the detector site */
  dLnFluxDh(cosZenith: number, opacity: number): number;
  /**
   * The opacity that gives this flux. Never below MIN_DETECTABLE_OPACITY (a flux at or above the
   * unshielded one returns it: "this thick or thinner"), never above MAX_TABLE_OPACITY (a flux
   * below the last node returns it: "at least this thick"); NaN at or below the horizon.
   */
  opacityFor(cosZenith: number, flux: number): number;
}

/** Integrals over [a, b] in ln p of I p and of I p / L(p), by Simpson's rule on `n` pairs. */
function simpson(a: number, b: number, n: number, cosZenith: number, altitudeM: number, out: [number, number]): void {
  const h = (b - a) / (2 * n);
  for (let i = 0; i <= 2 * n; i++) {
    const weight = ((i === 0 || i === 2 * n ? 1 : i % 2 ? 4 : 2) * h) / 3;
    const p = Math.exp(a + i * h);
    const L = altitudeLengthM(p);
    const g = spectrum(p, cosZenith) * Math.exp(altitudeM / L) * p;
    out[0] += weight * g;
    out[1] += (weight * g) / L;
  }
}

/**
 * The intensity above a momentum, integrated directly (no table), m^-2 s^-1 sr^-1. The slow
 * reference the table is tested against, and what the validation page can show.
 */
export function integralIntensity(minP: number, cosZenith: number, altitudeM = 0, steps = 600): number {
  // nothing above the top of the integral (negligible there) is counted
  if (!(cosZenith > 0) || !(minP < TOP_MOMENTUM)) return 0;
  const out: [number, number] = [0, 0];
  simpson(Math.log(minP), Math.log(TOP_MOMENTUM), steps, cosZenith, altitudeM, out);
  return out[0];
}

/**
 * Muons above the threshold crossing one horizontal square metre from the whole upper sky,
 * m^-2 s^-1: 2 pi * integral of F(c) c dc. Includes the shallow directions where Reyna's formula
 * is extrapolated.
 */
export function horizontalFlux(altitudeM = 0, minP: number = MIN_MOMENTUM_GEV): number {
  const n = 100;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const c = (i + 0.5) / n;
    sum += integralIntensity(minP, c, altitudeM, 200) * c;
  }
  return (2 * Math.PI * sum) / n;
}

export function createFluxTable(altitudeM: number): FluxTable {
  const x0 = Math.log(MIN_DETECTABLE_OPACITY);
  const dx = (Math.log(MAX_TABLE_OPACITY) - x0) / (N_OPACITY - 1);
  const t0 = Math.sqrt(HORIZON_COS);
  const dt = (1 - t0) / (N_COS - 1);

  const lnF = new Float64Array(N_COS * N_OPACITY);
  const slope = new Float64Array(N_COS * N_OPACITY);
  const lnP = new Float64Array(N_OPACITY);
  for (let j = 0; j < N_OPACITY; j++) {
    lnP[j] = Math.log(j === 0 ? MIN_MOMENTUM_GEV : minMomentum(Math.exp(x0 + j * dx)));
  }
  const acc: [number, number] = [0, 0];
  for (let i = 0; i < N_COS; i++) {
    const t = t0 + i * dt;
    const c = i === N_COS - 1 ? 1 : t * t;
    // from the top down, adding one slice of momentum per opacity node
    acc[0] = 0;
    acc[1] = 0;
    simpson(lnP[N_OPACITY - 1]!, Math.log(TOP_MOMENTUM), 60, c, altitudeM, acc);
    for (let j = N_OPACITY - 1; j >= 0; j--) {
      if (j < N_OPACITY - 1) simpson(lnP[j]!, lnP[j + 1]!, 1, c, altitudeM, acc);
      lnF[i * N_OPACITY + j] = Math.log(acc[0]);
      slope[i * N_OPACITY + j] = acc[1] / acc[0];
    }
  }

  // Position in the grid: node indices and weights, shared by the lookups.
  let ic = 0;
  let fc = 0;
  let ix = 0;
  let fx = 0;
  function locateCos(c: number): void {
    const s = (Math.sqrt(Math.min(1, c)) - t0) / dt;
    ic = Math.min(N_COS - 2, Math.max(0, Math.floor(s)));
    fc = Math.min(1, Math.max(0, s - ic));
  }
  function locateOpacity(x: number): void {
    const s = x > MIN_DETECTABLE_OPACITY ? (Math.log(x) - x0) / dx : 0;
    ix = Math.min(N_OPACITY - 2, Math.max(0, Math.floor(s)));
    fx = Math.min(1, Math.max(0, s - ix));
  }
  function bilinear(table: Float64Array): number {
    const a = ic * N_OPACITY + ix;
    const b = a + N_OPACITY;
    return (1 - fc) * ((1 - fx) * table[a]! + fx * table[a + 1]!)
      + fc * ((1 - fx) * table[b]! + fx * table[b + 1]!);
  }
  const rowAt = (j: number): number => (1 - fc) * lnF[ic * N_OPACITY + j]! + fc * lnF[(ic + 1) * N_OPACITY + j]!;

  return {
    altitudeM,
    flux(cosZenith, opacity) {
      if (!(cosZenith > HORIZON_COS)) return 0;
      locateCos(cosZenith);
      locateOpacity(opacity);
      return Math.exp(bilinear(lnF));
    },
    dLnFluxDh(cosZenith, opacity) {
      if (!(cosZenith > HORIZON_COS)) return 0;
      locateCos(cosZenith);
      locateOpacity(opacity);
      return bilinear(slope);
    },
    dLnFluxDOpacity(cosZenith, opacity) {
      if (!(cosZenith > HORIZON_COS) || !(opacity > MIN_DETECTABLE_OPACITY) || !(opacity < MAX_TABLE_OPACITY)) return 0;
      locateCos(cosZenith);
      locateOpacity(opacity);
      const a = ic * N_OPACITY + ix;
      const b = a + N_OPACITY;
      const perLog = ((1 - fc) * (lnF[a + 1]! - lnF[a]!) + fc * (lnF[b + 1]! - lnF[b]!)) / dx;
      return perLog / opacity;
    },
    opacityFor(cosZenith, flux) {
      if (!(cosZenith > HORIZON_COS)) return NaN;
      locateCos(cosZenith);
      const target = flux > 0 ? Math.log(flux) : -Infinity;
      if (target >= rowAt(0)) return MIN_DETECTABLE_OPACITY;
      if (target <= rowAt(N_OPACITY - 1)) return MAX_TABLE_OPACITY;
      let lo = 0;
      let hi = N_OPACITY - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (rowAt(mid) > target) lo = mid;
        else hi = mid;
      }
      const a = rowAt(lo);
      const b = rowAt(hi);
      const f = a === b ? 0 : (a - target) / (a - b);
      return Math.exp(x0 + (lo + f) * dx);
    },
  };
}

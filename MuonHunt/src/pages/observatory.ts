// The observatory record on the Sky page (plan T08): the daily overflow rate against the station
// pressure, and a weighted least-squares fit of one against the other.
//
// A reproduction of the observatory's published fit (Cascade snapshot, "barometric_regression"),
// with a different selection: weights 1 / sigma_Poisson^2, post-settling days (the settling flag
// excludes 20 to 29 May inclusive, which includes days before the 22 May accumulator reset), daily
// overflow accumulation coverage of at least 0.90, and the coefficient is 100 x slope / (rate at
// mean pressure) in percent per hPa. The published fit also requires at least 1200 pressure samples
// in the day, a count this file does not carry: this selection keeps 179 days, the published one 174.
// Removing the five days that the snapshot file gives with fewer than 1200 samples (CASCADE_EXCLUDED)
// reproduces the published -0.3634 +- 0.0315 (see `fitObservatory`). The published error is a delta
// method propagation of the slope and the rate at mean pressure, with their covariance, and a
// multiplier floored at one; here the rate at mean pressure is taken as fixed (its relative error is
// about 0.1 %, and the 174-day formal error agrees with the published one to the digits given).
import weather from '../data/weather.json';
import { lineAt, weightedLineFit, type LineFit } from './stats';

/** Credit line the observatory asks for. */
export const CREDIT = 'RHACO citizen observatory';

/** The observatory's own numbers for the same data, quoted; not recomputed here. */
export const PUBLISHED_FIT = {
  /** pressure-only weighted fit, percent per hPa, with the error scaled by sqrt(chi2/dof) */
  coefficient: -0.363,
  error: 0.032,
  /** the formal error (counting statistics alone) of the same fit, percent per hPa, before scaling by sqrt(chi2/dof) */
  errorFormal: 0.0279,
  days: 174,
  /** the observatory's earlier documented coefficient, percent per hPa */
  documented: -0.25,
} as const;

/** The observatory's own muon-only simulation of the barometric coefficient, percent per hPa, for the
 *  muons that clear the lead and cross the crystal (Cascade notes, docs/rhaco_findings.md in this
 *  repository): an independent estimate, quoted and not recomputed here. */
export const OBSERVATORY_MUON_SIMULATION = { coefficient: -0.188, error: 0.006 } as const;

export const MIN_COVERAGE = 0.9;

/**
 * The five days with 90 % coverage that the observatory's snapshot (published with the Cascade
 * build, pressure_daily.n_samples) gives with fewer than 1200 pressure samples: 685, 1009, 1079,
 * 1198 and 1066. Leaving them out of this selection gives the published 174 days.
 */
export const CASCADE_EXCLUDED = ['2026-07-31', '2026-08-27', '2026-08-28', '2026-08-29', '2026-08-31'] as const;

export interface ObservatoryDay {
  date: string;
  /** days since the first day of the record */
  day: number;
  pressureHpa: number;
  rateCps: number;
  errCps: number;
  coverage: number;
  settling: boolean;
  /** enters the fit */
  used: boolean;
}

const DAY_MS = 86_400_000;

export function observatoryDays(): ObservatoryDay[] {
  const first = Date.parse(`${weather.days[0]!.date}T00:00:00Z`);
  return weather.days.map((d) => ({
    date: d.date,
    day: Math.round((Date.parse(`${d.date}T00:00:00Z`) - first) / DAY_MS),
    pressureHpa: d.pressureHpa,
    rateCps: d.rateCps,
    errCps: d.errCps,
    coverage: d.coverage,
    settling: d.settling,
    used: !d.settling && d.coverage >= MIN_COVERAGE,
  }));
}

export interface ObservatoryFit {
  fit: LineFit;
  days: number;
  meanPressureHpa: number;
  rateAtMeanCps: number;
  /** percent per hPa */
  coefficient: number;
  /** formal error, percent per hPa */
  errorFormal: number;
  /** formal error times sqrt(chi2 / dof), percent per hPa */
  errorScaled: number;
  chi2PerDof: number;
  /** the difference from the observatory's published fit, percent per hPa (no significance is attached) */
  differenceFromPublished: number;
  /** the difference from the earlier documented -0.25, percent per hPa */
  differenceFromDocumented: number;
  /**
   * The correlation of the standardized residuals of one day with the next, over the pairs of
   * consecutive calendar days. The quoted error treats the days as independent; a value well away
   * from zero says they are not.
   */
  residualLagOne: number;
  residualPairs: number;
  pressureRangeHpa: [number, number];
}

export function fitObservatory(days: readonly ObservatoryDay[] = observatoryDays(), exclude: readonly string[] = []): ObservatoryFit {
  const used = days.filter((d) => d.used && !exclude.includes(d.date));
  const fit = weightedLineFit(used.map((d) => ({ x: d.pressureHpa, y: d.rateCps, sigma: d.errCps })));
  const meanPressureHpa = used.reduce((s, d) => s + d.pressureHpa, 0) / used.length;
  const rateAtMeanCps = lineAt(fit, meanPressureHpa).y;
  const perPercent = 100 / rateAtMeanCps;
  const chi2PerDof = fit.chi2 / fit.dof;
  const coefficient = fit.slope * perPercent;
  const errorFormal = fit.slopeError * perPercent;
  const errorScaled = errorFormal * Math.sqrt(chi2PerDof);
  const pressures = used.map((d) => d.pressureHpa);
  return {
    fit,
    days: used.length,
    meanPressureHpa,
    rateAtMeanCps,
    coefficient,
    errorFormal,
    errorScaled,
    chi2PerDof,
    differenceFromPublished: coefficient - PUBLISHED_FIT.coefficient,
    differenceFromDocumented: coefficient - PUBLISHED_FIT.documented,
    ...lagOne(used, fit),
    pressureRangeHpa: [Math.min(...pressures), Math.max(...pressures)],
  };
}

export function observatoryMeta(): { altitudeM: number; source: string; detector: string; first: string; last: string } {
  return {
    altitudeM: weather.altitudeM,
    source: weather.source,
    detector: weather.detector,
    first: weather.firstDay,
    last: weather.lastDay,
  };
}

export interface MeasuredRate {
  days: number;
  /** weighted mean (weights 1 / sigma^2), counts per second */
  meanCps: number;
  /** from the daily counting errors alone */
  errorFormal: number;
  /** the same times sqrt(chi2 / dof): the days scatter more than counting statistics say */
  errorScaled: number;
  chi2PerDof: number;
  /** plain mean of the daily rates and its standard error from their scatter, as a check */
  simpleMeanCps: number;
  simpleStandardError: number;
}

/** The mean overflow rate over the days after the settling week (the first-week transient is left out). */
export function measuredOverflowRate(days: readonly ObservatoryDay[] = observatoryDays()): MeasuredRate {
  const set = days.filter((d) => !d.settling);
  let sw = 0;
  let swy = 0;
  for (const d of set) {
    const w = 1 / (d.errCps * d.errCps);
    sw += w;
    swy += w * d.rateCps;
  }
  const mean = swy / sw;
  const chi2 = set.reduce((s, d) => s + ((d.rateCps - mean) / d.errCps) ** 2, 0);
  const dof = set.length - 1;
  const simple = set.reduce((s, d) => s + d.rateCps, 0) / set.length;
  const variance = set.reduce((s, d) => s + (d.rateCps - simple) ** 2, 0) / dof;
  const formal = Math.sqrt(1 / sw);
  return {
    days: set.length,
    meanCps: mean,
    errorFormal: formal,
    errorScaled: formal * Math.sqrt(chi2 / dof),
    chi2PerDof: chi2 / dof,
    simpleMeanCps: simple,
    simpleStandardError: Math.sqrt(variance / set.length),
  };
}

/** Correlation of the standardized residuals of consecutive calendar days. */
function lagOne(used: readonly ObservatoryDay[], fit: LineFit): { residualLagOne: number; residualPairs: number } {
  const residual = new Map<number, number>();
  for (const d of used) residual.set(d.day, (d.rateCps - (fit.intercept + fit.slope * d.pressureHpa)) / d.errCps);
  const a: number[] = [];
  const b: number[] = [];
  for (const [day, value] of residual) {
    const next = residual.get(day + 1);
    if (next !== undefined) {
      a.push(value);
      b.push(next);
    }
  }
  if (a.length < 3) return { residualLagOne: NaN, residualPairs: a.length };
  const mean = (v: number[]): number => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = mean(a);
  const mb = mean(b);
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let i = 0; i < a.length; i++) {
    sab += (a[i]! - ma) * (b[i]! - mb);
    saa += (a[i]! - ma) ** 2;
    sbb += (b[i]! - mb) ** 2;
  }
  return { residualLagOne: sab / Math.sqrt(saa * sbb), residualPairs: a.length };
}

/** The UTC dates between the first and last day of the record that have no record. */
export function missingDates(days: readonly ObservatoryDay[] = observatoryDays()): string[] {
  const have = new Set(days.map((d) => d.day));
  const first = Date.parse(`${days[0]!.date}T00:00:00Z`);
  const out: string[] = [];
  for (let day = 0; day <= days[days.length - 1]!.day; day++) {
    if (!have.has(day)) out.push(new Date(first + day * DAY_MS).toISOString().slice(0, 10));
  }
  return out;
}

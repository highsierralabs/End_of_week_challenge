// The observatory record on the Sky page (plan T08): the daily overflow rate against the station
// pressure, and a weighted least-squares fit of one against the other.
//
// The same method as the observatory's published fit (Cascade snapshot, "barometric_regression"):
// weights 1 / sigma_Poisson^2, post-settling days only, daily overflow coverage of at least 0.90,
// and the coefficient is 100 x slope / (rate at mean pressure) in percent per hPa. The published
// fit also requires at least 1200 pressure samples in the day, a count this file does not carry,
// so it uses 174 days where this selection finds a few more.
import weather from '../data/weather.json';
import { lineAt, weightedLineFit, type LineFit } from './stats';

/** Credit line the observatory asks for. */
export const CREDIT = 'RHACO citizen observatory';

/** The observatory's own numbers for the same data, quoted; not recomputed here. */
export const PUBLISHED_FIT = {
  /** pressure-only weighted fit, percent per hPa, with the error scaled by sqrt(chi2/dof) */
  coefficient: -0.363,
  error: 0.032,
  days: 174,
  /** the observatory's earlier documented coefficient, percent per hPa */
  documented: -0.25,
} as const;

/** The observatory's own muon-only simulation of the barometric coefficient, percent per hPa, for the
 *  muons that clear the lead and cross the crystal (Cascade notes, docs/rhaco_findings.md in this
 *  repository): an independent estimate, quoted and not recomputed here. */
export const OBSERVATORY_MUON_SIMULATION = { coefficient: -0.188, error: 0.006 } as const;

export const MIN_COVERAGE = 0.9;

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
  /** the difference from the observatory's published fit, in the larger of the two errors */
  sigmaFromPublished: number;
  /** the difference from the earlier documented -0.25, in our scaled error */
  sigmaFromDocumented: number;
  /** the difference from the observatory's muon-only simulation (-0.188 +- 0.006), in the combined error */
  sigmaFromSimulation: number;
  pressureRangeHpa: [number, number];
}

export function fitObservatory(days: readonly ObservatoryDay[] = observatoryDays()): ObservatoryFit {
  const used = days.filter((d) => d.used);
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
    sigmaFromPublished: (coefficient - PUBLISHED_FIT.coefficient) / Math.hypot(errorScaled, PUBLISHED_FIT.error),
    sigmaFromDocumented: (coefficient - PUBLISHED_FIT.documented) / errorScaled,
    sigmaFromSimulation: (coefficient - OBSERVATORY_MUON_SIMULATION.coefficient) / Math.hypot(errorScaled, OBSERVATORY_MUON_SIMULATION.error),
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

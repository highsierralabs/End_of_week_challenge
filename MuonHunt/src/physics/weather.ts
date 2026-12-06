// Weather (plan T01, architecture 3.6): daily mean station pressure from the RHACO citizen
// observatory's published daily aggregates, replayed as anomalies about their mean.
//
// A pressure change dP is treated as moving the site up or down by dh = -dP * H / P, with an
// atmospheric scale height H of 8400 m: higher pressure means more air overhead, a lower
// effective altitude, and fewer muons. This is an approximation, not an atmosphere model.
import weather from '../data/weather.json';

export const SCALE_HEIGHT_M = 8400;
/** Sea level pressure of the standard atmosphere, hPa. */
export const SEA_LEVEL_HPA = 1013.25;

export interface WeatherDay { date: string; pressureHpa: number }

/** The record replayed, oldest first. */
export function weatherDays(): WeatherDay[] {
  return weather.days.map((d) => ({ date: d.date, pressureHpa: d.pressureHpa }));
}

/** Mean station pressure of the record, hPa. */
export function meanPressureHpa(): number {
  return weather.days.reduce((sum, d) => sum + d.pressureHpa, 0) / weather.days.length;
}

/** Each day's pressure minus the mean of the record, hPa. */
export function pressureAnomalies(): number[] {
  const mean = meanPressureHpa();
  return weather.days.map((d) => d.pressureHpa - mean);
}

/** Typical pressure at an altitude, hPa (isothermal approximation with the scale height above). */
export function typicalPressureHpa(altitudeM: number): number {
  return SEA_LEVEL_HPA * Math.exp(-altitudeM / SCALE_HEIGHT_M);
}

/** The altitude change equivalent to a pressure anomaly at a site, m. */
export function equivalentAltitudeShiftM(anomalyHpa: number, altitudeM: number): number {
  return (-anomalyHpa * SCALE_HEIGHT_M) / typicalPressureHpa(altitudeM);
}

/** The factor on a count rate on a day with this pressure anomaly. */
export function weatherFactor(dLnFluxDh: number, anomalyHpa: number, altitudeM: number): number {
  return Math.exp(dLnFluxDh * equivalentAltitudeShiftM(anomalyHpa, altitudeM));
}

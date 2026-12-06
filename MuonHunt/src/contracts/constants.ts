// FROZEN contract (plan T00).
import type { MaterialId } from './geometry';
import type { DetectorSize, DetectorSpec } from './detector';

/** Densities in g/cm^3 (representative values, not measurements of any site). */
export const MATERIALS: Record<MaterialId, { density: number; label: string }> = {
  air: { density: 0.0012, label: 'air' },
  sand: { density: 1.7, label: 'sand' },
  limestone: { density: 2.2, label: 'limestone' },
  granite: { density: 2.75, label: 'granite' },
  scoria: { density: 1.9, label: 'cinder' },
  basalt: { density: 2.9, label: 'basalt' },
  rock: { density: 2.65, label: 'country rock' },
  concrete: { density: 2.3, label: 'concrete' },
  ore: { density: 4.2, label: 'sulphide ore' },
  lead: { density: 11.35, label: 'lead' },
  uranium: { density: 18.9, label: 'uranium' },
};

/** The three telescopes. A direction is accepted while |u|, |v| <= sizeM / gapM = 1.25. */
export const DETECTORS: Record<DetectorSize, DetectorSpec> = {
  small: { size: 'small', label: 'Small (0.5 m)', sizeM: 0.5, gapM: 0.4, bins: 24 },
  standard: { size: 'standard', label: 'Standard (1 m)', sizeM: 1, gapM: 0.8, bins: 32 },
  large: { size: 'large', label: 'Large (2 m)', sizeM: 2, gapM: 1.6, bins: 40 },
};

/** Muons below this momentum are not counted (bottom of the spectrum fit). GeV/c. */
export const MIN_MOMENTUM_GEV = 1;
/** Seconds in one day of exposure. */
export const DAY_S = 86400;

/** The one meaning of colour everywhere (architecture section 2). */
export const COLORS = {
  void: '#59e0ff', // more muons than expected: emptier
  dense: '#ff5fd2', // fewer muons than expected: denser
  brass: '#d9a45b',
  ivory: '#f3e6cc',
  ink: '#120f18',
  ember: '#e0814a',
  plum: '#4a2b52',
  indigo: '#171a36',
  sand: '#c9965b',
  stone: '#d8b27a',
} as const;

/** A smoothed excess or deficit at or beyond this many sigma is worth calling a signal. */
export const SIGNAL_SIGMA = 4;

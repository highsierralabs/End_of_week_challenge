// The frequency bands of three kinds of gravitational-wave detector, shaded and named on the
// spectrogram (plan T27): ground-based interferometers, a space interferometer, and pulsar
// timing arrays. So a visitor sees at a glance which instrument could hear the source on screen.
//
// The one thing to know before changing anything: band edges are soft. A detector's
// sensitivity falls off gradually, so each edge below is a round number where the sensitivity
// is already poor, and the source says how each was chosen. Change one only with a source; the
// notes (notes.ts) say the edges are approximate.

export interface DetectorBand {
  readonly id: 'ground' | 'space' | 'pta';
  /** Short name drawn on the plot. */
  readonly name: string;
  /** One line for the read-out ("could be heard by ..."). */
  readonly instrument: string;
  /** Edges in hertz. */
  readonly fMin: number;
  readonly fMax: number;
  /** Where each edge comes from. */
  readonly source: string;
}

export const DETECTOR_BANDS: readonly DetectorBand[] = [
  {
    id: 'ground',
    name: 'Ground detectors',
    instrument: 'ground-based detectors such as LIGO, Virgo and KAGRA',
    // Lower edge: Aasi et al. 2015 (Advanced LIGO, Classical and Quantum Gravity 32, 074001,
    // arXiv:1411.4547), abstract: "the low frequency end of the sensitivity band is moved from
    // 40 Hz down to 10 Hz". Upper edge: a round "few kilohertz" chosen for this build, where
    // shot noise has made the detectors deaf; not read from a paper.
    fMin: 10,
    fMax: 5e3,
    source: 'Aasi et al. 2015 (lower edge); upper edge approximate',
  },
  {
    id: 'space',
    name: 'Space detector',
    instrument: 'a space detector such as LISA',
    // Amaro-Seoane et al. 2017, the LISA mission proposal (arXiv:1702.00786), abstract: "in a
    // band from below 10^-4 Hz to above 10^-1 Hz".
    fMin: 1e-4,
    fMax: 1e-1,
    source: 'Amaro-Seoane et al. 2017',
  },
  {
    id: 'pta',
    name: 'Pulsar timing',
    instrument: 'pulsar timing arrays',
    // Derived, not quoted: a timing array is sensitive from about one over its span (NANOGrav's
    // 15-year data set, Agazie et al. 2023, arXiv:2306.16213, about 2 nHz) to about one over
    // twice its cadence of a few weeks (about 1e-7 Hz). Its reference frequency is 1/(1 yr),
    // about 32 nHz, inside this band.
    fMin: 1e-9,
    fMax: 1e-7,
    source: 'Agazie et al. 2023 (derived from the data span and cadence)',
  },
];

/** The bands a frequency falls in (none, or one: they do not overlap). */
export function bandsAt(f: number): DetectorBand[] {
  if (!(f > 0) || !Number.isFinite(f)) return [];
  return DETECTOR_BANDS.filter((b) => f >= b.fMin && f <= b.fMax);
}

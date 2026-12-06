// The comparisons of the Validation page (plan T08): published value, ours, ratio, verdict.
//
// Everything here is computed when it is called, by the modules the game runs on (physics,
// geometry, sites). Nothing is stored. A verdict is the result of the rule written in `band`, not
// a judgement made afterwards: 'ok' when ours falls inside the band, 'differs' when it does not,
// 'info' where no published value exists to compare with.
import { MIN_MOMENTUM_GEV } from '../contracts';
import { STANDARD_ROCK_RANGE } from '../data/range-table';
import { opacityAlong } from '../geometry';
import {
  MIN_DETECTABLE_OPACITY, altitudeLengthM, createFluxTable, horizontalFlux, integralIntensity, rangeOf,
  verticalSpectrum, weatherFactor,
} from '../physics';
import { SITES } from '../sites';
import { millions, minus, percentDifference, sci, sig, signed, withError } from './format';
import { MODEL_SCALE_HEIGHT_M, OBSERVATORY_ALTITUDE_M, skyBarometricCoefficient } from './crystal';
import { OBSERVATORY_MUON_SIMULATION } from './observatory';
import { PLAIN_FILM_AT, PLAIN_PYRAMID, PYRAMID_2017, expectedPyramidCount } from './pyramid';
import { HEBBEKER_TIMMERMANS, altitudeFactorAll, cosineExponent } from './skydata';

export type Verdict = 'ok' | 'differs' | 'info';

export interface CheckRow {
  id: string;
  /** what is compared, with its unit */
  what: string;
  /** a few words, for a link to the row */
  short: string;
  published: string;
  source: string;
  ours: string;
  /** the ratio or the difference, as shown */
  compare: string;
  /** ours / published; NaN where a ratio means nothing */
  ratio: number;
  verdict: Verdict;
  /** the rule that decided the verdict, in words */
  band: string;
  /** sentences: what the number means, and when it differs, why */
  why: string[];
}

const SRC = {
  pdg: 'PDG Review of Particle Physics, cosmic rays',
  bogdanova: 'Bogdanova et al., nucl-ex/0601019',
  ht: 'Hebbeker and Timmermans, hep-ph/0102042',
  reyna: 'Reyna, hep-ph/0604145',
  morishima: 'Morishima et al., arXiv:1711.01576',
  groom: 'Groom, Mokhov and Striganov, ADNDT 78 (2001) 183 (PDG table)',
} as const;

function row(r: Omit<CheckRow, 'compare' | 'ratio' | 'short'> & {
  short?: string; compare?: string; ratio?: number; ours_: number; published_: number }): CheckRow {
  const ratio = r.ratio ?? r.ours_ / r.published_;
  const { ours_: _o, published_: _p, short, ...rest } = r;
  return { ...rest, short: short ?? r.what, ratio, compare: r.compare ?? `ratio ${sig(ratio, 3)}` };
}

const within = (ratio: number, fraction: number): boolean => Math.abs(ratio - 1) <= fraction;

/* ------------------------------------------------------------------------------------------ */
/* The sky                                                                                      */
/* ------------------------------------------------------------------------------------------ */

/** The intensity at 60 degrees from the vertical, as a fraction of the vertical, above 1 GeV/c. */
function fractionAt60(): number {
  return integralIntensity(MIN_MOMENTUM_GEV, 0.5, 0, 300) / integralIntensity(MIN_MOMENTUM_GEV, 1, 0, 300);
}

export function skyRows(): CheckRow[] {
  const rows: CheckRow[] = [];

  const iv = integralIntensity(MIN_MOMENTUM_GEV, 1, 0, 600);
  const ivRatio = iv / 70;
  rows.push(row({
    id: 'vertical-intensity',
    what: 'Vertical intensity of muons above 1 GeV/c at sea level (m⁻² s⁻¹ sr⁻¹)',
    published: 'about 70',
    source: `${SRC.pdg}; quoted by ${SRC.bogdanova}`,
    ours: sig(iv, 4),
    ours_: iv,
    published_: 70,
    verdict: within(ivRatio, 0.05) ? 'ok' : 'differs',
    band: 'within 5 % (the published value is rounded)',
    why: ['Reyna’s fit, integrated numerically from 1 GeV/c up. Both sources give the figure only as “about 70”.'],
  }));

  const flux = horizontalFlux(0);
  const cosFlux = (Math.PI / 2) * 70;
  const fluxRatio = flux / cosFlux;
  rows.push(row({
    id: 'horizontal-flux-cos2',
    what: 'Flux through a horizontal square meter, muons above 1 GeV/c (m⁻² s⁻¹)',
    published: `${sig(cosFlux, 3)}  (π/2 × 70)`,
    source: `derived: the cos²θ law with the vertical intensity above (${SRC.pdg}; ${SRC.bogdanova})`,
    ours: sig(flux, 4),
    ours_: flux,
    published_: cosFlux,
    verdict: within(fluxRatio, 0.1) ? 'ok' : 'differs',
    band: 'within 10 %',
    why: [
      `Our angular law is Reyna’s, not exactly cos²θ: at 60° from the vertical our intensity above 1 GeV/c is ${sig(fractionAt60(), 3)} of the vertical, where cos²θ gives 0.250.`,
      'The flux integrates every direction, including shallow ones where Reyna’s formula is used outside the range it was fitted to (p cosθ below 1 GeV/c).',
    ],
  }));

  const rule = 10000 / 60;
  const ruleRatio = flux / rule;
  rows.push(row({
    id: 'horizontal-flux-round',
    short: 'horizontal flux against the round figure',
    what: 'The same flux against the round figure for all muons (m⁻² s⁻¹)',
    published: `about ${sig(rule, 3)}  (10 000 per m² per minute)`,
    source: `${SRC.pdg}, as quoted in ${SRC.morishima}`,
    ours: sig(flux, 4),
    ours_: flux,
    published_: rule,
    verdict: within(ruleRatio, 0.1) ? 'ok' : 'differs',
    band: 'within 10 %',
    why: [
      'Our telescope counts only muons above 1 GeV/c (MIN_MOMENTUM_GEV). The round figure is quoted without that cut, so the muons below 1 GeV/c that the model leaves out account for at least part of the gap.',
      'We found no published horizontal flux above exactly 1 GeV/c to compare with, which is why the row above uses the cos²θ law instead.',
    ],
  }));

  const labels = ['10', '100', '1000'];
  HEBBEKER_TIMMERMANS.forEach((pt, i) => {
    const ours = verticalSpectrum(pt.p);
    const dev = (ours - pt.flux) / pt.error;
    rows.push(row({
      id: `spectrum-${pt.p}`,
      what: `Vertical differential flux at ${labels[i]} GeV/c (m⁻² sr⁻¹ s⁻¹ (GeV/c)⁻¹)`,
      published: withError(pt.flux, pt.error),
      source: `${SRC.ht}, eq. 10 (world-data fit, 1σ)`,
      ours: sci(ours, 3),
      ours_: ours,
      published_: pt.flux,
      compare: `ratio ${sig(ours / pt.flux, 3)}  (${signed(dev, 1)}σ)`,
      verdict: Math.abs(dev) <= 2 ? 'ok' : 'differs',
      band: 'within 2σ of the quoted error',
      why: [
        i === 0
          ? 'All three of our points lie above the compilation. Reyna fitted six surface experiments at many angles, Hebbeker and Timmermans the vertical data above 10 GeV/c only.'
          : i === 1
            ? 'Hebbeker and Timmermans carry a 7 % normalization error because their spectrometers disagree (0.94 and 0.81 of the reference).'
            : 'The error grows to 17 % at 1 TeV/c, where few measurements exist. Reyna states his fit only up to 2000 GeV/c divided by cosθ.',
      ],
    }));
  });

  const n = cosineExponent(3, 60);
  rows.push(row({
    id: 'angular-shape',
    what: 'Angular shape at 3 GeV/c: exponent n in I(θ) ∝ cosⁿθ, fitted from 0° to 60°',
    published: 'n = 2',
    source: `PDG, as stated in ${SRC.reyna} (introduction)`,
    ours: `n = ${sig(n, 3)}`,
    ours_: n,
    published_: 2,
    ratio: n / 2,
    compare: `difference ${signed(n - 2, 2)}`,
    verdict: Math.abs(n - 2) <= 0.3 ? 'ok' : 'differs',
    band: 'n within 0.3 of 2 (the law is approximate)',
    why: ['The same formula gives a flatter distribution at higher momentum; the Sky page draws it. We did not check the approach to secθ above 100 GeV/c.'],
  }));

  const factor10 = Math.exp(1000 / altitudeLengthM(10));
  rows.push(row({
    id: 'altitude-example',
    what: 'Altitude factor at 1000 m for 10 GeV/c muons',
    published: '1.08  (±0.003)',
    source: `${SRC.ht}, eq. 1 and the example after it`,
    ours: sig(factor10, 4),
    ours_: factor10,
    published_: 1.08,
    compare: `ratio ${sig(factor10 / 1.08, 4)}`,
    verdict: Math.abs(factor10 - 1.08) <= 0.01 ? 'ok' : 'differs',
    band: 'within 0.01 (their example is rounded to two digits)',
    why: ['This is their formula, e^(h/L) with L = 4900 m + 750 m × p/GeV, so the row shows that we coded it as written, not that it is right.'],
  }));

  const all1000 = altitudeFactorAll(1000, 2)[1]![1];
  rows.push(row({
    id: 'altitude-all',
    what: 'The same factor for every muon above 1 GeV/c at 1000 m',
    published: 'not published',
    source: `${SRC.ht} give the formula for p above 10 GeV/c and h below 1000 m only`,
    ours: sig(all1000, 4),
    ours_: all1000,
    published_: NaN,
    ratio: NaN,
    compare: 'no reference',
    verdict: 'info',
    band: 'no value to compare with',
    why: ['Most counted muons are below 10 GeV/c, so the game uses the formula outside the range it was stated for. This is an extrapolation, and the pressure effect in the weather rows below rests on it.'],
  }));

  return rows;
}

/* ------------------------------------------------------------------------------------------ */
/* Rock                                                                                         */
/* ------------------------------------------------------------------------------------------ */

/** PDG standard-rock range at these kinetic energies (GeV), g/cm^2: four nodes of the table. */
const RANGE_NODES: readonly (readonly [number, number])[] = [[1, 553.4], [10, 4920], [100, 40840], [1000, 245300]];

/** Predict each interior node of the table from its two neighbors by log-log interpolation. */
export function leaveOneOut(): { worst: number; worstAt: number; median: number; nodes: number } {
  const t = STANDARD_ROCK_RANGE;
  const errors: { at: number; err: number }[] = [];
  for (let i = 1; i < t.length - 1; i++) {
    const [t0, r0] = t[i - 1]!;
    const [t1, r1] = t[i + 1]!;
    const [ti, ri] = t[i]!;
    const f = (Math.log(ti) - Math.log(t0)) / (Math.log(t1) - Math.log(t0));
    const predicted = Math.exp(Math.log(r0) + f * (Math.log(r1) - Math.log(r0)));
    errors.push({ at: ti, err: predicted / ri - 1 });
  }
  const sorted = errors.map((e) => Math.abs(e.err)).sort((a, b) => a - b);
  const worst = errors.reduce((a, b) => (Math.abs(b.err) > Math.abs(a.err) ? b : a));
  return { worst: worst.err, worstAt: worst.at, median: sorted[sorted.length >> 1]!, nodes: errors.length };
}

export function rockRows(): CheckRow[] {
  const rows: CheckRow[] = RANGE_NODES.map(([energy, published]) => {
    const ours = rangeOf(energy);
    return row({
      id: `range-${energy}`,
      what: `Muon range in standard rock at kinetic energy ${energy} GeV (g/cm²)`,
      published: sig(published, 4),
      source: SRC.groom,
      ours: sig(ours, 4),
      ours_: ours,
      published_: published,
      verdict: within(ours / published, 0.005) ? 'ok' : 'differs',
      band: 'within 0.5 %',
      why: ['The model’s table is the PDG table, so at a node this only shows it was transcribed and is read back correctly.'],
    });
  });

  const loo = leaveOneOut();
  rows.push(row({
    id: 'range-interpolation',
    what: `Between the nodes: each of ${loo.nodes} interior nodes predicted from its two neighbors by log-log interpolation`,
    published: 'the PDG node itself',
    source: SRC.groom,
    ours: `worst ${percentDifference(1 + loo.worst, 2)} at ${loo.worstAt} GeV; median ${sig(loo.median * 100, 2)} %`,
    ours_: 1 + loo.worst,
    published_: 1,
    compare: `worst ${percentDifference(1 + loo.worst, 2)}`,
    verdict: Math.abs(loo.worst) <= 0.01 ? 'ok' : 'differs',
    band: 'worst case within 1 %',
    why: ['The test skips a node, so its neighbors are twice as far apart as they are in use: the real interpolation error is smaller.'],
  }));

  rows.push(row({
    id: 'range-threshold',
    what: 'Rock a 1 GeV/c muon just crosses (g/cm², and meters of limestone at 2.2 g/cm³)',
    published: 'not published as such',
    source: `derived from the PDG table at T = 0.894 GeV (p = 1 GeV/c): the table gives 497.9 at 0.9 GeV and 553.4 at 1 GeV`,
    ours: `${sig(MIN_DETECTABLE_OPACITY, 3)}  (${sig(MIN_DETECTABLE_OPACITY / 220, 2)} m)`,
    ours_: MIN_DETECTABLE_OPACITY,
    published_: NaN,
    ratio: NaN,
    compare: 'no reference',
    verdict: 'info',
    band: 'no value to compare with',
    why: ['Thinner rock than this changes no count at all in the model, by design: every muon above the 1 GeV/c threshold gets through it.'],
  }));
  return rows;
}

/* ------------------------------------------------------------------------------------------ */
/* Weather                                                                                      */
/* ------------------------------------------------------------------------------------------ */

/** Percent change of the vertical rate per +1 hPa of station pressure, behind this opacity. */
export function barometricCoefficient(altitudeM: number, opacity: number, table = createFluxTable(altitudeM)): number {
  const dl = table.dLnFluxDh(1, opacity);
  return (weatherFactor(dl, 1, altitudeM) - 1) * 100;
}

export interface WeatherTable {
  altitudes: number[];
  /** each: vertical opacity in g/cm^2 and meters of limestone */
  depths: { opacity: number; label: string }[];
  /** [depth][altitude], percent per hPa */
  values: number[][];
}

export function weatherTable(): WeatherTable {
  const altitudes = [0, 60, 1539];
  const depths = [
    { opacity: 0, label: 'open sky' },
    { opacity: 2200, label: '10 m of limestone' },
    { opacity: 22000, label: '100 m of limestone' },
    { opacity: 66000, label: '300 m of limestone' },
  ];
  const tables = altitudes.map((h) => createFluxTable(h));
  return {
    altitudes,
    depths,
    values: depths.map((d) => altitudes.map((h, i) => barometricCoefficient(h, d.opacity, tables[i]))),
  };
}

export function weatherRows(): CheckRow[] {
  const ours = skyBarometricCoefficient(OBSERVATORY_ALTITUDE_M);
  const sim = OBSERVATORY_MUON_SIMULATION;
  const ratio = ours / sim.coefficient;
  return [row({
    id: 'barometric-open',
    short: 'barometric coefficient against the observatory’s simulation',
    what: 'Change of the muon rate per hPa of station pressure at the observatory’s 1539 m, muons above 1 GeV/c from the whole sky (% per hPa)',
    published: `${minus(sim.coefficient, 3)} ± ${sim.error}`,
    source: 'the RHACO observatory’s own muon-only simulation, in the notes of the Cascade build in this repository (docs/rhaco_findings.md): an independent estimate, not a measurement',
    ours: minus(ours, 3),
    ours_: ours,
    published_: sim.coefficient,
    verdict: Math.abs(ratio - 1) <= 0.2 ? 'ok' : 'differs',
    band: 'within 20 % (neither number has a stated systematic error)',
    why: [
      `Two model estimates, not measurements, and they differ by a factor of ${sig(1 / ratio, 2)}. Ours is the game’s: a pressure change is read as a change of altitude with an assumed scale height of ${MODEL_SCALE_HEIGHT_M} m (dh = −dP × H / P), and the Hebbeker and Timmermans altitude law sets how the rate follows. They state that law for p above 10 GeV/c and h below 1000 m, so it is an extrapolation for most of these muons.`,
      'The Cascade figure comes from a different model: its notes say it simulates air showers with a toy hadronic model, and takes the coefficient from muons recorded on planes at the site depth and at ±10 hPa. The two do not model the same thing in the same way.',
      'This page cannot say which is closer to the real muon coefficient. Hebbeker and Timmermans expect no significant correlation between ground pressure and the flux of muons above 10 GeV/c.',
    ],
  })];
}

/* ------------------------------------------------------------------------------------------ */
/* The 2017 pyramid                                                                             */
/* ------------------------------------------------------------------------------------------ */

export interface PyramidReport {
  rows: CheckRow[];
  /** shared reasons the count need not equal the published one */
  reasons: string[];
  plain13: number;
  plain10: number;
  cone13: number;
  model13: number;
}

export function pyramidReport(): PyramidReport {
  const plain13 = expectedPyramidCount(PLAIN_PYRAMID, PLAIN_FILM_AT, 1.3);
  const plain10 = expectedPyramidCount(PLAIN_PYRAMID, PLAIN_FILM_AT, 1.0);
  const cone13 = expectedPyramidCount(PLAIN_PYRAMID, PLAIN_FILM_AT, 1.3, true);
  const queen = SITES.pyramid.pads.find((p) => p.id === 'queen')!;
  const model13 = expectedPyramidCount(SITES.pyramid.known, queen.position, 1.3);

  const published = PYRAMID_2017.tracks;
  const source = `${SRC.morishima}: 4.4 million tracks, 98 days, 0.45 m², position NE1`;
  const make = (id: string, short: string, what: string, c: { muons: number }, band: number, why: string[]): CheckRow => row({
    id, short, what, published: millions(published, 1), source, ours: millions(c.muons, 2), ours_: c.muons, published_: published,
    verdict: within(c.muons / published, band) ? 'ok' : 'differs',
    band: `within ${band * 100} % (a count, so its own error is tiny)`,
    why,
  });

  const rows: CheckRow[] = [
    make('pyramid-13', 'pyramid count, 1.3 acceptance', 'Muons on the film: plain pyramid, film on the middle line, |tanθ| ≤ 1.3 in each axis (the scan’s acceptance)', plain13, 0.1, [
      `This is the number the project\u2019s own test (tests/physics/pyramid2017.test.ts) prints. A conical acceptance of tanθ ≤ 1.3 instead of a square gives ${millions(cone13.muons, 2)}.`,
    ]),
    make('pyramid-10', 'pyramid count, 1.0 acceptance', 'The same with |tanθ| ≤ 1.0 in each axis (the histograms’ acceptance)', plain10, 0.1, [
      'The paper uses 1.0 for its histograms and about 1.3 for the scan; which one the 4.4 million refers to is not stated, so both are shown.',
    ]),
    make('pyramid-model', 'pyramid count, the game\u2019s model', 'The game’s own pyramid, with its chambers and passages, film at the Queen’s Chamber pad, |tanθ| ≤ 1.3', model13, 0.1, [
      `Adds the known rooms and passages of the simplified model, and moves the film to the Queen’s Chamber pad. The count goes up by ${sig((model13.muons / plain13.muons - 1) * 100, 2)} %: the King’s Chamber and its relieving chambers stand right above that pad and take rock out of the way, and the count is steep in the rock thickness.`,
    ]),
  ];

  const open = plain13.open;
  rows.push(row({
    id: 'pyramid-fraction',
    what: 'Fraction of muons that reach the film through the pyramid (plain model, |tanθ| ≤ 1.3)',
    published: 'about 1 %',
    source: `${SRC.morishima}, introduction: “only about 1 % of muons reach the detectors”`,
    ours: `${sig(plain13.fraction * 100, 3)} %`,
    ours_: plain13.fraction,
    published_: PYRAMID_2017.fractionReaching,
    compare: `ratio ${sig(plain13.fraction / PYRAMID_2017.fractionReaching, 2)}`,
    verdict: plain13.fraction / PYRAMID_2017.fractionReaching <= 2 && plain13.fraction / PYRAMID_2017.fractionReaching >= 0.5 ? 'ok' : 'differs',
    band: 'within a factor of 2 (the published figure is an “about”)',
    why: [`With no pyramid overhead our film would count ${millions(open, 0)} muons in 98 days, against ${millions(plain13.muons, 1)} with it.`],
  }));

  const spectrum100 = verticalSpectrum(100) / 2.59e-3;
  const spectrum1000 = verticalSpectrum(1000) / 1.52e-6;
  const reasons = [
    `The paper used “a subset of the full data set”, chosen “to avoid decreasing the resolution because of imaging parallax”, so 4.4 million is not everything the films recorded. We cannot say how the subset was chosen.`,
    'Our model has no detection efficiency: it counts every muon that crosses the film in the accepted directions. Real films miss tracks, and a track must be found in two stacked films to count. The paper calls 0.45 m² the effective area; we use it as the area of a perfect film.',
    'The geometry is simplified: a plain 230 m by 139 m limestone pyramid at 2.2 g/cm³ (the density the paper’s own simulation used), and a film on the middle line 21 m up. The real film sits in a niche beside the chamber, not necessarily on the middle line, in a structure that is not a perfect pyramid. This is not a survey.',
    `Our spectrum is ${sig((spectrum100 - 1) * 100, 2)} % above the Hebbeker and Timmermans fit at 100 GeV/c and ${sig((spectrum1000 - 1) * 100, 2)} % at 1 TeV/c (first table). The muons that cross about 100 m of limestone are tens to hundreds of GeV/c, so this alone can account for a good part of the excess.`,
    'The count depends on the angular acceptance, which the paper gives as 1.0 in the histograms and 1.3 for the scan.',
    'Our model leaves out multiple scattering, range straggling, muon decay in rock and the electromagnetic background (see “What this does not model”).',
  ];

  return { rows, reasons, plain13: plain13.muons, plain10: plain10.muons, cone13: cone13.muons, model13: model13.muons };
}

/** The vertical rock above the Queen's Chamber pad of the game's pyramid, g/cm^2 (for the Sky page). */
export function queenOverhead(): number {
  const queen = SITES.pyramid.pads.find((p) => p.id === 'queen')!;
  return opacityAlong(queen.position, [0, 1, 0], SITES.pyramid.known);
}

/** Angular intensity of the full spectrum at a zenith, relative to the vertical (for tests). */
export const angularFraction = (zenithDeg: number): number => {
  const c = Math.cos((zenithDeg * Math.PI) / 180);
  return integralIntensity(MIN_MOMENTUM_GEV, c, 0, 300) / integralIntensity(MIN_MOMENTUM_GEV, 1, 0, 300);
};

/** Tally for the page header: how many rows agree, differ, or have no reference. */
export function tally(rows: readonly CheckRow[]): { ok: number; differs: number; info: number } {
  const out = { ok: 0, differs: 0, info: 0 };
  for (const r of rows) out[r.verdict]++;
  return out;
}

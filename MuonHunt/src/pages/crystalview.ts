// The Sky page section "What would muons alone give the observatory's crystal?" (plan T08): the
// Monte Carlo of crystal.ts next to the measured overflow rate, with what moves it and what the gap
// does and does not mean. The crystal is a 14 mm cube (2.744 cm^3), confirmed by the observatory's
// operator from the firmware's table name; the 1 cm cube that the observatory's earlier notes and the
// Cascade build assumed is kept as one plain row of the table, for the history.
import { MIN_MOMENTUM_GEV } from '../contracts';
import { OBSERVATORY_MUON_SIMULATION, measuredOverflowRate } from './observatory';
import {
  CASTLE_CM, CRYSTAL_SIDE_CM, CSI, EARLIER_SIDE_CM, LEAD, LOW_MOMENTUM_GEV, OBSERVATORY_ALTITUDE_M, STANDARD_ROCK_MIN_IONIZATION,
  THRESHOLD_MEV, crystalReport,
} from './crystal';
import { dataTable, h, mount, scrollRegion, stat } from './dom';
import { minus, sig } from './format';

/** The independent muon-only estimate of the Cascade build (docs/rhaco_findings.md): counts per second. It assumed a 1 cm^3 crystal. */
export const CASCADE_ESTIMATE = { rate: 0.0245, error: 0.0007 } as const;

const cps = (x: number, digits = 3): string => sig(x, digits);
const pct = (x: number, digits = 2): string => `${sig(x * 100, digits)} %`;
const signedPct = (x: number): string => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)} %`;

export function crystalSection(): void {
  const report = crystalReport();
  const measured = measuredOverflowRate();
  const { baseline, lead } = report;
  const predicted = baseline.ratePerS;
  const ratio = predicted / measured.meanCps;
  const lowRatio = report.low / measured.meanCps;
  const highRatio = report.high / measured.meanCps;
  const low = report.variants.find((v) => v.id === 'low')!;
  const earlier = report.variants.find((v) => v.id === 'cube1')!;
  const earlierRatio = earlier.result.ratePerS / measured.meanCps;
  const sideMm = CRYSTAL_SIDE_CM * 10;
  const volume = (CRYSTAL_SIDE_CM ** 3).toFixed(3);
  const cascadeShare = CASCADE_ESTIMATE.rate / measured.meanCps;
  const physics = report.variants.filter((v) => v.group === 'physics');

  const tiles = h('dl', { class: 'stats' },
    stat(`Muons alone, predicted (the ${sideMm} mm crystal, ${volume} cm³)`, `${cps(predicted)} counts/s`,
      `± ${baseline.errorPerS.toFixed(5)} from the Monte Carlo alone; ${cps(report.low, 3)} to ${cps(report.high, 3)} over the one-at-a-time variations below`),
    stat('Measured overflow rate', `${cps(measured.meanCps)} counts/s`,
      `± ${measured.errorScaled.toFixed(5)} (${measured.days} days after the settling week; counting errors alone give ± ${measured.errorFormal.toFixed(5)})`),
    stat('Predicted over measured', sig(ratio, 2),
      `${sig(lowRatio, 2)} to ${sig(highRatio, 2)} over the variations; the measured rate is ${sig(1 / ratio, 2)} times the muon-only estimate`),
  );

  const sizeNote = h('div', { class: 'callout' },
    h('p', null, h('strong', null, `The crystal is a ${sideMm} mm cube, ${volume} cm³. `),
      `The observatory’s operator confirmed the size: the firmware names its dose-rate table CsI_14x14x14 (section 3.7 of the observatory’s firmware record, RHACO-ANL-20260510-002), and this page uses it for everything below. The observatory’s earlier notes and the Cascade build assumed a ${EARLIER_SIDE_CM} cm cube (${EARLIER_SIDE_CM ** 3} cm³); that assumption is kept as one row of the table (${cps(earlier.result.ratePerS, 3)} counts/s, ${sig(earlierRatio, 2)} of the measured rate) so the history is plain, and it is not the crystal. The prediction scales with the size: the ${sideMm} mm cube gives ${sig(predicted / earlier.result.ratePerS, 2)} times the ${EARLIER_SIDE_CM} cm rate, because its shadow is ${sig(CRYSTAL_SIDE_CM ** 2, 3)} times as large and its chords are longer.`),
  );

  const method = h('ol', { class: 'method' },
    h('li', null,
      h('strong', null, 'The sky. '),
      `The game's own: D. Reyna's sea-level intensity of the muons above ${MIN_MOMENTUM_GEV} GeV/c at every angle (hep-ph/0604145), raised to the observatory's ${OBSERVATORY_ALTITUDE_M} m with the altitude law of Hebbeker and Timmermans (hep-ph/0102042). They give that law for the vertical flux of muons above about 10 GeV/c and below about 1000 m; the game applies it at every zenith angle, to all of these muons and at ${OBSERVATORY_ALTITUDE_M} m, so for most of them it is an extrapolation. Summed over the whole upper sky the intensity is ${sig(baseline.omniIntensity, 3)} muons per m² per second, counted on a surface facing each direction.`),
    h('li', null,
      h('strong', null, 'The geometry. '),
      `${report.samples.toLocaleString('en-US')} tracks from a seeded generator (seed ${report.seed}). Each gets a direction drawn in proportion to that intensity and a random impact point on a disc just big enough to hold the ${sideMm} mm cube; the chord through the cube comes from the game's own ray and box code. The rate is the sky integral times the area of the disc times the share of tracks that count: ${pct(baseline.hitFraction, 3)} of the tracks cross the cube and ${pct(baseline.passFraction, 3)} clear the threshold.`),
    h('li', null,
      h('strong', null, 'The deposit. '),
      `A track counts if its chord times ${CSI.mevPerCm} MeV/cm is above ${THRESHOLD_MEV} MeV, a chord of at least ${sig(baseline.chordMinCm, 3)} cm. ${CSI.mevPerCm} MeV/cm is the minimum-ionization loss of cesium iodide in the Particle Data Group's tables: ${CSI.minIonizationMeVCm2PerG} MeV cm²/g times ${CSI.densityGcm3} g/cm³. The crystal is CsI(Tl), here taken as CsI, and the loss is the mean loss, with no fluctuation. The cube has a face up; turning it changes the result very little (below).`),
    h('li', null,
      h('strong', null, 'The lead. '),
      `The arithmetic is for a muon crossing the castle at normal incidence, and assumes the stopping in the lead is negligible. ${CASTLE_CM.wall} cm of lead (30 mm walls, 40 mm lid, in the observatory's notes) × ${LEAD.densityGcm3} g/cm³ = ${sig(lead.wallGcm2, 2)} g/cm² (${sig(lead.lidGcm2, 2)} for the lid), which is ${pct(lead.wallShareOfRange, 2)} (${pct(lead.lidShareOfRange, 2)}) of the ${sig(lead.thresholdRangeGcm2, 3)} g/cm² of standard rock that a ${MIN_MOMENTUM_GEV} GeV/c muon crosses in the game's range table. At lead's minimum ionization of ${LEAD.minIonizationMeVCm2PerG} MeV cm²/g it costs about ${sig(lead.wallLossMeV, 2)} MeV (${sig(lead.lidLossMeV, 2)} MeV) of the ${sig(lead.kineticMeV, 4)} MeV of kinetic energy of a ${MIN_MOMENTUM_GEV} GeV/c muon. A slanting path can be longer; for a cubic castle with ${CASTLE_CM.lid} cm walls the longest, along a body diagonal, is ${sig(lead.longestPathGcm2, 3)} g/cm² and about ${sig(lead.longestLossMeV, 2)} MeV, still ${pct(lead.longestLossMeV / lead.kineticMeV, 2)} of that energy (an upper bound: the castle's real shape is not known here, and its notes call it graded-Z). Read as standard rock, which overstates the loss (rock's minimum ionization is ${STANDARD_ROCK_MIN_IONIZATION} MeV cm²/g), a muon crossing the wall at normal incidence leaves it with ${sig(lead.leftAfterWallMeV, 3)} MeV. The lead is modelled by its thickness alone: the cavity, the crystal's place in it and the graded-Z walls are not. So the lead is taken to stop none of the muons counted here.`),
  );

  const rows = [
    { label: `baseline: ${sideMm} mm cube, ${volume} cm³ (confirmed), face up, ${CSI.mevPerCm} MeV/cm, ${OBSERVATORY_ALTITUDE_M} m`, rate: predicted, change: null as number | null },
    ...physics.map((v) => ({ label: v.label, rate: v.result.ratePerS, change: v.change as number | null })),
    { label: `history: ${earlier.label}`, rate: earlier.result.ratePerS, change: earlier.change as number | null },
  ];
  const variations = scrollRegion('How the prediction moves', dataTable(
    'How far the prediction moves when one choice is changed (same random numbers in every row)',
    [
      { header: 'What is changed', cell: (r: (typeof rows)[number]) => r.label },
      { header: 'Predicted (counts/s)', numeric: true, cell: (r) => cps(r.rate, 3) },
      { header: 'Change', numeric: true, cell: (r) => (r.change === null ? '—' : signedPct(r.change)) },
    ],
    rows,
    0,
    true,
  ));

  const callout = h('div', { class: 'callout' },
    h('p', null, h('strong', null, 'What the gap means. '),
      `With the ${sideMm} mm crystal and these assumptions, muons alone supply ${sig(ratio * 100, 2)} % of the counts (${sig(lowRatio * 100, 2)} to ${sig(highRatio * 100, 2)} % over the variations): the measured rate is ${sig(1 / ratio, 2)} times the muon-only estimate. Taken at face value that leaves about ${sig((1 - ratio) * 100, 2)} % of the counts to something else, a substantial share but a smaller one than the ${EARLIER_SIDE_CM} cm assumption implied (${sig((1 - earlierRatio) * 100, 2)} %). No uncertainty is claimed for that figure. The overflow channel counts any deposit above ${THRESHOLD_MEV} MeV, so the rest would have to come from what this estimate leaves out and does not model: other cosmic-ray secondaries (the observatory's notes list neutrons captured in the lead, which give gamma rays above that threshold), local radioactivity, pulses that pile up on one another, the castle's graded-Z walls (only a thickness of lead is modelled), and muon effects it also leaves out (fluctuations of the deposit, slow muons, secondaries made in the lead). This page does not say how much of each there is.`),
    h('p', null, h('strong', null, 'What it does not mean. '),
      'It is not a measurement of the muon rate, and not a measurement of the share of muons in the channel. It is not a test of the game, which never uses the counts. It points the same way as the pressure slope above, which is steeper than both muon-only estimates, but neither number says what the other counts are.'),
  );

  const uncertainty = h('p', null,
    h('strong', null, 'How sure is the prediction? '),
    `The total uncertainty is not quantified, and no interval on this page is calibrated. The Monte Carlo alone is good to ${pct(baseline.errorPerS / predicted, 1)}. The one-at-a-time variations in the table move the result between ${signedPct(Math.min(...physics.map((v) => v.change)))} and ${signedPct(Math.max(...physics.map((v) => v.change)))}, from ${cps(report.low, 3)} to ${cps(report.high, 3)} counts/s; the energy loss is varied by 20 % only to show the sensitivity, because the real deposit fluctuates around the mean. Those variations are not an error bar: other choices are not varied, and the sky model itself is 7 to 25 % above the published muon spectrum between 10 and 1000 GeV/c (Validation page). The measured rate is ${sig(1 / ratio, 2)} times the prediction for the ${sideMm} mm crystal, and ${sig(measured.meanCps / report.high, 2)} times even the highest variation in the table.`);

  const cascade = h('p', null,
    h('strong', null, 'The Cascade build is not comparable now. '),
    `The Cascade build in this repository (README section "Cascade and the RHACO observatory") made its own muon-only estimate with a different sky: simulated air showers, scaled to the vertical intensity of 70 per m² per second per steradian at sea level, and every muon whose energy clears the lead. It gives ${CASCADE_ESTIMATE.rate} ± ${CASCADE_ESTIMATE.error} counts/s, ${sig(cascadeShare * 100, 3)} % of the ${cps(measured.meanCps)} measured, but it assumed a ${EARLIER_SIDE_CM} cm cube, which the crystal is not, so that number cannot be set against this page's ${cps(predicted)} for the ${sideMm} mm crystal. On the same ${EARLIER_SIDE_CM} cm cube the two skies give ${CASCADE_ESTIMATE.rate} (Cascade) and ${cps(earlier.result.ratePerS, 3)} (this page's history row): this page's is ${sig(earlier.result.ratePerS / CASCADE_ESTIMATE.rate * 100, 2)} % of Cascade's. Part of that difference is expected, since the game's sky has no muons below ${MIN_MOMENTUM_GEV} GeV/c and Cascade's does; letting muons down to ${LOW_MOMENTUM_GEV} GeV/c in here, with Reyna's fit stretched below its range, raises the ${sideMm} mm prediction to ${cps(low.result.ratePerS, 3)} (${signedPct(low.change)}). Cascade's estimate was not redone for the ${sideMm} mm crystal. The observatory's own muon-only barometric simulation gives ${minus(OBSERVATORY_MUON_SIMULATION.coefficient, 3)} % per hPa; like the rate, it is shallower than what the counter shows.`);

  mount('crystal-live').replaceChildren(
    tiles,
    sizeNote,
    h('h3', null, 'How it is computed'),
    method,
    h('h3', null, 'How far the answer moves'),
    variations,
    uncertainty,
    callout,
    cascade,
  );
}

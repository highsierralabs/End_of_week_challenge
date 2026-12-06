// The Sky page section "What would muons alone give the observatory's crystal?" (plan T08): the
// Monte Carlo of crystal.ts next to the measured overflow rate, with what moves it and what the gap
// does and does not mean.
import { MIN_MOMENTUM_GEV } from '../contracts';
import { OBSERVATORY_MUON_SIMULATION, measuredOverflowRate } from './observatory';
import {
  CASTLE_CM, CRYSTAL_SIDE_CM, CSI, LEAD, LOW_MOMENTUM_GEV, OBSERVATORY_ALTITUDE_M, STANDARD_ROCK_MIN_IONIZATION, THRESHOLD_MEV,
  crystalReport,
} from './crystal';
import { dataTable, h, mount, scrollRegion, stat } from './dom';
import { minus, sig } from './format';

/** The independent muon-only estimate of the Cascade build (docs/rhaco_findings.md): counts per second. */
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

  const tiles = h('dl', { class: 'stats' },
    stat('Muons alone, predicted', `${cps(predicted)} counts/s`,
      `± ${baseline.errorPerS.toFixed(5)} from the Monte Carlo alone; ${cps(report.low, 2)} to ${cps(report.high, 2)} over the variations below`),
    stat('Measured overflow rate', `${cps(measured.meanCps)} counts/s`,
      `± ${measured.errorScaled.toFixed(5)} (${measured.days} days after the settling week; counting errors alone give ± ${measured.errorFormal.toFixed(5)})`),
    stat('Predicted over measured', sig(ratio, 2),
      `${sig(lowRatio, 2)} to ${sig(highRatio, 2)} over the variations; the measured rate is ${sig(1 / ratio, 2)} times the prediction`),
  );

  const method = h('ol', { class: 'method' },
    h('li', null,
      h('strong', null, 'The sky. '),
      `The game's own: D. Reyna's sea-level intensity of the muons above ${MIN_MOMENTUM_GEV} GeV/c at every angle (hep-ph/0604145), raised to the observatory's ${OBSERVATORY_ALTITUDE_M} m with the altitude law (Hebbeker and Timmermans, hep-ph/0102042), which for most of these muons is an extrapolation. Summed over the whole upper sky the intensity is ${sig(baseline.omniIntensity, 3)} muons per m² per second, counted on a surface facing each direction.`),
    h('li', null,
      h('strong', null, 'The geometry. '),
      `${report.samples.toLocaleString('en-US')} tracks from a seeded generator (seed ${report.seed}). Each gets a direction drawn in proportion to that intensity and a random impact point on a disc just big enough to hold a ${CRYSTAL_SIDE_CM} cm cube; the chord through the cube comes from the game's own ray and box code. The rate is the sky integral times the area of the disc times the share of tracks that count: ${pct(baseline.hitFraction, 3)} of the tracks cross the cube and ${pct(baseline.passFraction, 3)} clear the threshold.`),
    h('li', null,
      h('strong', null, 'The deposit. '),
      `A track counts if its chord times ${CSI.mevPerCm} MeV/cm is above ${THRESHOLD_MEV} MeV, a chord of at least ${sig(baseline.chordMinCm, 3)} cm. ${CSI.mevPerCm} MeV/cm is the minimum-ionization loss of cesium iodide in the Particle Data Group's tables: ${CSI.minIonizationMeVCm2PerG} MeV cm²/g times ${CSI.densityGcm3} g/cm³. The crystal is CsI(Tl), here taken as CsI, and the loss is the mean loss, with no fluctuation. The cube has a face up; turning it changes nothing visible (below).`),
    h('li', null,
      h('strong', null, 'The lead. '),
      `${CASTLE_CM.wall} cm of lead (30 mm walls, 40 mm lid, in the observatory's notes) × ${LEAD.densityGcm3} g/cm³ = ${sig(lead.wallGcm2, 2)} g/cm² (${sig(lead.lidGcm2, 2)} for the lid), which is ${pct(lead.wallShareOfRange, 2)} (${pct(lead.lidShareOfRange, 2)}) of the ${sig(lead.thresholdRangeGcm2, 3)} g/cm² of standard rock that a ${MIN_MOMENTUM_GEV} GeV/c muon crosses in the game's range table. At lead's minimum ionization of ${LEAD.minIonizationMeVCm2PerG} MeV cm²/g it costs about ${sig(lead.wallLossMeV, 2)} MeV (${sig(lead.lidLossMeV, 2)} MeV) of the ${sig(lead.kineticMeV, 3)} MeV of kinetic energy of a ${MIN_MOMENTUM_GEV} GeV/c muon. Read as standard rock, which overstates the loss (rock's minimum ionization is ${STANDARD_ROCK_MIN_IONIZATION} MeV cm²/g), the muon leaves the wall with ${sig(lead.leftAfterWallMeV, 3)} MeV. So the lead stops none of the muons counted here.`),
  );

  const rows = [
    { label: `baseline: cube face up, ${CSI.mevPerCm} MeV/cm, ${OBSERVATORY_ALTITUDE_M} m`, rate: predicted, change: null as number | null },
    ...report.variants.map((v) => ({ label: v.label, rate: v.result.ratePerS, change: v.change as number | null })),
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
      `With these assumptions muons alone supply about ${sig(ratio * 100, 2)} % of the counts (${sig(lowRatio * 100, 2)} to ${sig(highRatio * 100, 2)} % over the variations). The overflow channel counts any deposit above ${THRESHOLD_MEV} MeV, so the rest would have to come from what this estimate leaves out: other cosmic-ray secondaries (the observatory's notes list neutrons captured in the lead, which give gamma rays above that threshold), local radioactivity and pulses that pile up on one another; or from muon effects it also leaves out (fluctuations of the deposit, slow muons, secondaries made in the lead).`),
    h('p', null, h('strong', null, 'What it does not mean. '),
      'It is not a measurement of the muon rate, and not a measurement of the share of muons in the channel: the model has no calibrated error and could be off by more than the table shows. It is not a test of the game, which never uses the counts. It points the same way as the pressure slope above, which is steeper than both muon-only estimates, but neither number says what the other counts are.'),
  );

  const uncertainty = h('p', null,
    h('strong', null, 'How sure is the prediction? '),
    `Not very, and no interval on this page is calibrated. The Monte Carlo alone is good to ${pct(baseline.errorPerS / predicted, 1)}. The choices in the table move it from ${signedPct(Math.min(...report.variants.map((v) => v.change)))} to ${signedPct(Math.max(...report.variants.map((v) => v.change)))}; the energy loss is varied by 20 % only to show the sensitivity, because the real deposit fluctuates around the mean. Behind those sit the sky model, which is 7 to 25 % above the published muon spectrum between 10 and 1000 GeV/c (Validation page), and an altitude law used outside its stated range. Call it uncertain by a few tens of percent. The measured rate is ${sig(1 / ratio, 2)} times the prediction, more than any one change in the table.`);

  const cascade = h('p', null,
    h('strong', null, 'An independent estimate. '),
    `The Cascade build in this repository (README section "Cascade and the RHACO observatory") made its own muon-only estimate with a different sky: simulated air showers, scaled to the vertical intensity of 70 per m² per second per steradian at sea level, and every muon whose energy clears the lead. It gives ${CASCADE_ESTIMATE.rate} ± ${CASCADE_ESTIMATE.error} counts/s against 0.0698 measured, with the same crystal rule (a chord of at least 0.50 cm at 5.6 MeV/cm). `,
    `Ours is ${sig(predicted / CASCADE_ESTIMATE.rate * 100, 2)} % of theirs: the same range, and the same conclusion, that muons alone give a quarter to a third of the counts. The difference of a factor ${sig(CASCADE_ESTIMATE.rate / predicted, 2)} is partly expected, since the game's sky has no muons below ${MIN_MOMENTUM_GEV} GeV/c and Cascade's does: letting muons down to ${LOW_MOMENTUM_GEV} GeV/c in here, with Reyna's fit stretched below its range, gives ${cps(low.result.ratePerS, 3)}. The observatory's own muon-only barometric simulation gives ${minus(OBSERVATORY_MUON_SIMULATION.coefficient, 3)} % per hPa; like the rate, it is shallower than what the counter shows.`);

  mount('crystal-live').replaceChildren(
    tiles,
    h('h3', null, 'How it is computed'),
    method,
    h('h3', null, 'How far the answer moves'),
    variations,
    uncertainty,
    callout,
    cascade,
  );
}

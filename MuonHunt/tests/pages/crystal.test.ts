// The crystal estimate of the Sky page (plan T08): the geometry of the Monte Carlo against shapes
// whose answers are known, the lead arithmetic, and the numbers the page states.
import { describe, expect, it } from 'vitest';
import {
  CRYSTAL_SIDE_CM, CSI, EARLIER_SIDE_CM, LEAD, THRESHOLD_MEV, angularTable, crystalRate, crystalReport, leadCheck, shadowAreaCm2, type AngularTable,
} from '../../src/pages/crystal';
import { CASCADE_ESTIMATE } from '../../src/pages/crystalview';
import { measuredOverflowRate } from '../../src/pages/observatory';
import { MIN_DETECTABLE_OPACITY } from '../../src/physics';

/** A sky that is straight down only: every track is vertical. */
const vertical: AngularTable = { cos: [0.9999, 1], intensity: [1, 1], cdf: [0, 1], total: 1 };

describe('the cube and its shadow', () => {
  it('is the 14 mm cube of the observatory\'s firmware table, and the earlier 1 cm cube is kept apart from it', () => {
    expect(CRYSTAL_SIDE_CM).toBe(1.4);
    expect(CRYSTAL_SIDE_CM ** 3).toBeCloseTo(2.744, 12);
    expect(EARLIER_SIDE_CM).toBe(1);
  });

  it('has the shadow area of the cube along a face, an edge and a body diagonal', () => {
    const a = CRYSTAL_SIDE_CM ** 2; // 1.96 cm^2
    expect(shadowAreaCm2('face', [0, -1, 0])).toBeCloseTo(a, 1);
    expect(shadowAreaCm2('edge', [0, -1, 0])).toBeCloseTo(a * Math.SQRT2, 1);
    expect(shadowAreaCm2('corner', [0, -1, 0])).toBeCloseTo(a * Math.sqrt(3), 1);
    // and of the earlier 1 cm cube, when asked for it
    expect(shadowAreaCm2('face', [0, -1, 0], 40000, 1, EARLIER_SIDE_CM)).toBeCloseTo(1, 1);
  });

  it('counts every vertical track through a face-up cube, since each has a chord of 1.4 cm, above the 0.50 cm needed', () => {
    const r = crystalRate({ seed: 3, samples: 60000, altitudeM: 0, mevPerCm: CSI.mevPerCm, thresholdMeV: THRESHOLD_MEV, orientation: 'face', table: vertical });
    expect(r.chordMinCm).toBeCloseTo(THRESHOLD_MEV / CSI.mevPerCm, 12);
    expect(r.chordMinCm).toBeCloseTo(0.496, 3);
    // area of the disc times the share that passes is the area of the cube's face: 1.96 cm^2
    const area = r.passFraction * Math.PI * (Math.sqrt(3) * CRYSTAL_SIDE_CM / 2) ** 2;
    expect(area).toBeCloseTo(CRYSTAL_SIDE_CM ** 2, 1);
    expect(r.hitFraction - r.passFraction).toBeLessThan(0.02); // only a few grazing tracks, tilted by under a degree, have a short chord
  });

  it('loses the tracks near the edge of a turned cube, whose chord is too short', () => {
    const face = crystalRate({ seed: 3, samples: 60000, altitudeM: 0, mevPerCm: CSI.mevPerCm, thresholdMeV: THRESHOLD_MEV, orientation: 'face', table: vertical });
    const corner = crystalRate({ seed: 3, samples: 60000, altitudeM: 0, mevPerCm: CSI.mevPerCm, thresholdMeV: THRESHOLD_MEV, orientation: 'corner', table: vertical });
    expect(corner.hitFraction).toBeGreaterThan(face.hitFraction);
    expect(corner.passFraction).toBeLessThan(corner.hitFraction);
  });
});

describe('the sky table', () => {
  it('is a distribution: cumulative from 0 to 1, with more muons overhead and more at altitude', () => {
    const sea = angularTable(0, 60);
    const high = angularTable(1539, 60);
    expect(sea.cdf[0]).toBe(0);
    expect(sea.cdf[sea.cdf.length - 1]).toBeCloseTo(1, 12);
    for (let i = 1; i < sea.cdf.length; i++) expect(sea.cdf[i]!).toBeGreaterThanOrEqual(sea.cdf[i - 1]!);
    expect(sea.intensity[sea.intensity.length - 1]!).toBeGreaterThan(sea.intensity[0]!);
    expect(sea.intensity[sea.intensity.length - 1]!).toBeCloseTo(70.2, 0); // the vertical intensity above 1 GeV/c
    expect(high.total).toBeGreaterThan(sea.total);
    // pi times the vertical intensity would be the flux of a perfectly flat sky; ours is in between
    expect(sea.total).toBeGreaterThan(Math.PI * 70.2 * 0.5);
  });
});

describe('the shadow helper', () => {
  it('measures vertical shadows only, and refuses a slanting direction (its disc is horizontal)', () => {
    expect(() => shadowAreaCm2('face', [1, 0, 0])).toThrow(/vertical/);
    expect(() => shadowAreaCm2('face', [0.6, -0.8, 0])).toThrow(/vertical/);
    expect(shadowAreaCm2('face', [0, 1, 0])).toBeCloseTo(CRYSTAL_SIDE_CM ** 2, 1); // looking up works as well as down
  });
});

describe('the size of the crystal', () => {
  it('uses the confirmed 14 mm cube as the baseline and keeps the 1 cm cube as a plain history row outside the span', () => {
    const report = crystalReport(2026, 40_000);
    const earlier = report.variants.find((v) => v.id === 'cube1')!;
    expect(report.baseline.sideCm).toBe(CRYSTAL_SIDE_CM);
    expect(earlier.group).toBe('history');
    expect(earlier.result.sideCm).toBe(EARLIER_SIDE_CM);
    expect(earlier.label).toContain('earlier notes');
    expect(earlier.label).toContain('Cascade');
    expect(earlier.label).toContain('earlier 1 cm cube');
    expect(earlier.label).not.toContain('unresolved');
    // the 14 mm cube gives about 2.3 times the 1 cm rate: the shadow grows 1.96 times and the chords are longer
    const growth = report.baseline.ratePerS / earlier.result.ratePerS;
    expect(growth).toBeGreaterThan(2);
    expect(growth).toBeLessThan(2.6);
    expect(earlier.result.ratePerS).toBeGreaterThan(0.014);
    expect(earlier.result.ratePerS).toBeLessThan(0.022);
    // the span used on the page covers the choices of the model, not the earlier size
    expect(report.low).toBeGreaterThan(earlier.result.ratePerS);
    for (const v of report.variants.filter((x) => x.group === 'physics')) {
      expect(v.result.sideCm).toBe(CRYSTAL_SIDE_CM);
      expect(v.result.ratePerS).toBeGreaterThanOrEqual(report.low);
      expect(v.result.ratePerS).toBeLessThanOrEqual(report.high);
    }
  });

  it("keeps Cascade's 0.0245, made for a 1 cm cube, out of the comparison with the 14 mm baseline, and at 35 % of the measured rate", () => {
    const report = crystalReport(2026, 120_000);
    const earlier = report.variants.find((v) => v.id === 'cube1')!;
    // 0.0245 lies below the 14 mm span, and above this page's own 1 cm row (a different sky)
    expect(CASCADE_ESTIMATE.rate).toBeLessThan(report.low);
    expect(CASCADE_ESTIMATE.rate).toBeGreaterThan(earlier.result.ratePerS);
    const measured = measuredOverflowRate();
    expect(CASCADE_ESTIMATE.rate / measured.meanCps).toBeCloseTo(0.351, 2);
    expect(measured.meanCps / CASCADE_ESTIMATE.rate).toBeCloseTo(2.85, 1);
    expect(measured.meanCps / report.baseline.ratePerS).toBeCloseTo(1.71, 1);
    expect(measured.meanCps / earlier.result.ratePerS).toBeCloseTo(3.92, 1);
  });
});

describe('the lead castle', () => {
  it('is 34 g/cm^2 in the walls and 45 in the lid, a small part of a 1 GeV/c muon\'s range and energy', () => {
    const lead = leadCheck();
    expect(lead.wallGcm2).toBeCloseTo(3 * LEAD.densityGcm3, 12);
    expect(lead.lidGcm2).toBeCloseTo(4 * LEAD.densityGcm3, 12);
    expect(lead.thresholdRangeGcm2).toBe(MIN_DETECTABLE_OPACITY);
    expect(lead.wallShareOfRange).toBeCloseTo(0.068, 2);
    expect(lead.lidShareOfRange).toBeCloseTo(0.091, 2);
    // a 1 GeV/c muon has 0.899908 GeV of kinetic energy
    expect(lead.kineticMeV).toBeCloseTo(899.908, 2);
    expect(lead.wallLossMeV).toBeCloseTo(34.05 * 1.122, 6);
    expect(lead.wallLossMeV).toBeLessThan(0.05 * lead.kineticMeV);
    expect(lead.leftAfterWallMeV).toBeLessThan(lead.kineticMeV);
    expect(lead.leftAfterWallMeV).toBeGreaterThan(0.9 * lead.kineticMeV);
    // the slanting-path bound: a body diagonal through a cubic castle with 4 cm walls, 4 x sqrt 3 cm, 78.6 g/cm^2
    expect(lead.longestPathGcm2).toBeCloseTo(4 * Math.sqrt(3) * 11.35, 6);
    expect(lead.longestPathGcm2).toBeCloseTo(78.6, 1);
    expect(lead.longestLossMeV).toBeCloseTo(lead.longestPathGcm2 * 1.122, 6);
    expect(lead.longestLossMeV).toBeGreaterThan(lead.lidLossMeV);
    expect(lead.longestLossMeV).toBeLessThan(0.12 * lead.kineticMeV); // still about a tenth of the energy
  });
});

describe('the report the page shows', () => {
  const report = crystalReport(2026, 120_000);
  const measured = measuredOverflowRate();

  it('is the same twice, since the generator is seeded', () => {
    const again = crystalReport(2026, 20_000);
    const first = crystalReport(2026, 20_000);
    expect(again.baseline.ratePerS).toBe(first.baseline.ratePerS);
  });

  it('predicts a few hundredths of a count per second, with a small Monte Carlo error', () => {
    console.log(`crystal, muons alone: ${report.baseline.ratePerS.toFixed(5)} +- ${report.baseline.errorPerS.toFixed(5)} counts/s; variations ${report.low.toFixed(4)} to ${report.high.toFixed(4)}; measured ${measured.meanCps.toFixed(5)} +- ${measured.errorScaled.toFixed(5)}`);
    expect(report.baseline.ratePerS).toBeGreaterThan(0.036);
    expect(report.baseline.ratePerS).toBeLessThan(0.046);
    expect(report.baseline.errorPerS / report.baseline.ratePerS).toBeLessThan(0.01);
    expect(report.baseline.hitFraction).toBeGreaterThan(report.baseline.passFraction);
  });

  it('moves the right way when one thing is changed, and not at all when the cube is turned', () => {
    const by = (id: string) => report.variants.find((v) => v.id === id)!;
    expect(by('sea').change).toBeLessThan(-0.1); // less air overhead means more muons: removing the altitude factor lowers it
    expect(by('dedx-low').change).toBeLessThan(0);
    expect(by('dedx-high').change).toBeGreaterThan(0);
    expect(by('low').change).toBeGreaterThan(0);
    // a broad sky: the orientation of the cube hardly matters
    expect(Math.abs(by('edge').change)).toBeLessThan(0.02);
    expect(Math.abs(by('corner').change)).toBeLessThan(0.02);
    expect(report.low).toBeLessThanOrEqual(report.baseline.ratePerS);
    expect(report.high).toBeGreaterThanOrEqual(report.baseline.ratePerS);
  });

  it('is short of the measured overflow rate, whichever variation is taken, by about a factor of 1.7', () => {
    expect(measured.days).toBe(180);
    // the Cascade notes give 0.0698 +- 0.0001 for the same days
    expect(measured.meanCps).toBeCloseTo(0.0698, 3);
    expect(Math.abs(measured.meanCps - 0.0698)).toBeLessThan(0.0002);
    expect(measured.errorScaled).toBeGreaterThan(measured.errorFormal);
    expect(Math.abs(measured.simpleMeanCps - measured.meanCps)).toBeLessThan(0.0002);
    expect(measured.errorScaled).toBeLessThan(0.0003);
    expect(measured.meanCps / report.high).toBeGreaterThan(1.3);
    expect(report.baseline.ratePerS / measured.meanCps).toBeGreaterThan(0.55);
    expect(report.baseline.ratePerS / measured.meanCps).toBeLessThan(0.62);
    expect(report.low / measured.meanCps).toBeGreaterThan(0.45);
    expect(report.high / measured.meanCps).toBeLessThan(0.7);
  });

  it('has its 1 cm row below the Cascade build, which also assumed 1 cm, and slower muons raise the 14 mm rate', () => {
    const earlier = report.variants.find((v) => v.id === 'cube1')!;
    const r = earlier.result.ratePerS / CASCADE_ESTIMATE.rate;
    expect(r).toBeGreaterThan(0.6);
    expect(r).toBeLessThan(1);
    expect(report.variants.find((v) => v.id === 'low')!.change).toBeGreaterThan(0);
  });
});

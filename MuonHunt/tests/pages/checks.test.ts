// The Validation page's comparisons and the Sky page's curves, as numbers (plan T08). These are the
// same functions the pages call; the tests pin what they are allowed to say.
import { describe, expect, it } from 'vitest';
import {
  angularFraction, barometricCoefficient, leaveOneOut, pyramidReport, queenOverhead, rockRows, skyRows, tally, weatherRows,
  weatherTable, type CheckRow,
} from '../../src/pages/checks';
import { MODEL_SCALE_HEIGHT_M, skyBarometricCoefficient } from '../../src/pages/crystal';
import { OBSERVATORY_MUON_SIMULATION } from '../../src/pages/observatory';
import { PYRAMID_2017 } from '../../src/pages/pyramid';
import {
  HEBBEKER_TIMMERMANS, altitudeFactorAll, altitudeFactorAllAt, angularShape, angularShapeAll, cosineExponent, linSpace,
  REYNA_DATA_ANGLES_DEG, REYNA_RANGE, logSpace, limestoneMetres, opacityOfLimestone, reynaLimitGeV, spectrumAt, survivalAt, survivalCurve,
} from '../../src/pages/skydata';
import { MIN_DETECTABLE_OPACITY } from '../../src/physics';

const byId = (rows: readonly CheckRow[], id: string): CheckRow => {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error(`no row ${id}`);
  return row;
};

function wellFormed(rows: readonly CheckRow[]): void {
  const ids = new Set<string>();
  for (const r of rows) {
    expect(ids.has(r.id)).toBe(false);
    ids.add(r.id);
    for (const text of [r.what, r.short, r.published, r.source, r.ours, r.compare, r.band]) expect(text.length).toBeGreaterThan(0);
    expect(r.why.length).toBeGreaterThan(0);
    // a verdict is a decision with a reason; only rows without a reference are 'info'
    expect(['ok', 'differs', 'order', 'info']).toContain(r.verdict);
    expect(['external', 'implementation', 'reference-free']).toContain(r.kind);
    if (r.kind === 'reference-free') expect(r.verdict).toBe('info');
    if (r.verdict === 'info') expect(Number.isNaN(r.ratio)).toBe(true);
    // a row that compares with a range has no ratio, and does not claim one
    else if (Number.isNaN(r.ratio)) expect(r.compare).not.toContain('ratio');
    else expect(Number.isFinite(r.ratio)).toBe(true);
  }
}

describe('the sky rows', () => {
  const rows = skyRows();

  it('are well formed', () => wellFormed(rows));

  it('give the vertical intensity within 2 % of 70.2 and agree with "about 70"', () => {
    const row = byId(rows, 'vertical-intensity');
    expect(Number(row.ours)).toBeGreaterThan(70.2 * 0.98);
    expect(Number(row.ours)).toBeLessThan(70.2 * 1.02);
    expect(row.verdict).toBe('ok');
  });

  it('say that the horizontal flux differs from the round all-momenta figure, because of the 1 GeV/c cut', () => {
    const round = byId(rows, 'horizontal-flux-round');
    expect(round.verdict).toBe('differs');
    expect(round.ratio).toBeGreaterThan(0.6);
    expect(round.ratio).toBeLessThan(0.8);
    expect(round.why.join(' ')).toContain('1 GeV/c');
    expect(byId(rows, 'horizontal-flux-cos2').verdict).toBe('ok');
  });

  it('compare the spectrum with Hebbeker and Timmermans in units of their error', () => {
    for (const pt of HEBBEKER_TIMMERMANS) {
      const row = byId(rows, `spectrum-${pt.p}`);
      const dev = (spectrumAt(pt.p, 0) - pt.flux) / pt.error;
      expect(Math.abs(dev)).toBeLessThanOrEqual(2);
      expect(row.verdict).toBe('ok');
      expect(row.compare).toContain('σ');
      // ours is above the compilation at all three momenta, as the page says
      expect(row.ratio).toBeGreaterThan(1);
      expect(row.ratio).toBeLessThan(1.3);
    }
  });

  it('check the 1.08 altitude example and flag the rest as an extrapolation without a reference', () => {
    expect(byId(rows, 'altitude-example').verdict).toBe('ok');
    expect(Number(byId(rows, 'altitude-example').ours)).toBeCloseTo(1.0839, 3);
    expect(byId(rows, 'altitude-all').verdict).toBe('info');
  });

  it('find the cos^2 shape at 3 GeV/c', () => {
    const n = cosineExponent(3, 60);
    expect(n).toBeGreaterThan(1.7);
    expect(n).toBeLessThan(2.1);
    expect(byId(rows, 'angular-shape').verdict).toBe('ok');
  });
});

describe('the rock rows', () => {
  const rows = rockRows();

  it('are well formed and agree at the PDG nodes', () => {
    wellFormed(rows);
    for (const e of [1, 10, 100, 1000]) {
      expect(byId(rows, `range-${e}`).verdict).toBe('ok');
      expect(byId(rows, `range-${e}`).kind).toBe('implementation');
    }
    // a 1 GeV/c muon has 0.8999 GeV of kinetic energy
    expect(byId(rows, 'range-threshold').source).toContain('0.8999');
    expect(byId(rows, 'range-threshold').kind).toBe('reference-free');
  });

  it('interpolate between nodes to within 1 %', () => {
    const loo = leaveOneOut();
    expect(loo.nodes).toBeGreaterThan(50);
    expect(Math.abs(loo.worst)).toBeLessThan(0.01);
    expect(byId(rows, 'range-interpolation').verdict).toBe('ok');
    // what the test measures is said, and no bound on the supplied nodes is claimed
    const why = byId(rows, 'range-interpolation').why.join(' ');
    expect(why).toContain('omitted nodes');
    expect(why).toContain('not a bound');
    expect(why).not.toContain('the real interpolation error is smaller');
  });
});

describe('the weather rows', () => {
  it("are well formed and compare the game's model with the observatory's muon-only simulation", () => {
    const rows = weatherRows();
    wellFormed(rows);
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    const ours = skyBarometricCoefficient(1539);
    console.log(`barometric coefficient, game's model ${ours.toFixed(4)} %/hPa against the observatory's simulation ${OBSERVATORY_MUON_SIMULATION.coefficient}: ratio ${row.ratio.toFixed(3)}`);
    expect(row.published).toContain('0.188');
    expect(row.ours).toContain(ours.toFixed(3).replace('-', '−'));
    expect(row.ratio).toBeCloseTo(ours / OBSERVATORY_MUON_SIMULATION.coefficient, 12);
    // the verdict follows the rule written in the row: ours is a third shallower, outside 20 %
    expect(row.ratio).toBeGreaterThan(0.5);
    expect(row.ratio).toBeLessThan(0.8);
    expect(row.verdict).toBe('differs');
    expect(row.band).toContain('20 %');
    const why = row.why.join(' ');
    expect(why).toContain('8400'); // the assumed scale height is stated
    expect(why).toContain('not measurements');
    expect(why).toContain('different observables');
    expect(why).toContain('Monte Carlo error');
    // no untraceable range is quoted anywhere in the row
    expect(JSON.stringify(row)).not.toMatch(/muon theory|rule-of-thumb|0\.10/i);
  });

  it("puts the game's whole-sky coefficient near the vertical one, and larger at altitude", () => {
    const sky = skyBarometricCoefficient(1539);
    expect(sky).toBeLessThan(0);
    expect(sky).toBeGreaterThan(-0.2);
    expect(Math.abs(sky - barometricCoefficient(1539, 0))).toBeLessThan(0.02);
    expect(Math.abs(skyBarometricCoefficient(1539))).toBeGreaterThan(Math.abs(skyBarometricCoefficient(0)));
    expect(MODEL_SCALE_HEIGHT_M).toBe(8400);
  });

  it('shrink in magnitude with depth and grow with altitude', () => {
    const t = weatherTable();
    for (let a = 0; a < t.altitudes.length; a++) {
      for (let d = 1; d < t.depths.length; d++) expect(Math.abs(t.values[d]![a]!)).toBeLessThan(Math.abs(t.values[d - 1]![a]!));
    }
    for (let d = 0; d < t.depths.length; d++) expect(Math.abs(t.values[d]![2]!)).toBeGreaterThan(Math.abs(t.values[d]![0]!));
    // every coefficient is negative: more pressure, fewer muons
    for (const row of t.values) for (const v of row) expect(v).toBeLessThan(0);
  });
});

describe('the 2017 pyramid', () => {
  const report = pyramidReport();

  it('is well formed, and every variant lies within a factor of 2 of the 4.4 million tracks', () => {
    wellFormed(report.rows);
    console.log(`2017 pyramid: cone tan <= 1.3 ${(report.cone13 / 1e6).toFixed(2)} M, square ${(report.square13 / 1e6).toFixed(2)} M, cone tan <= 1.0 ${(report.cone10 / 1e6).toFixed(2)} M, plain pyramid at the Queen's pad ${(report.plainAtPad / 1e6).toFixed(2)} M, game model ${(report.model13 / 1e6).toFixed(2)} M (published ${PYRAMID_2017.tracks / 1e6} M)`);
    for (const m of [report.cone13, report.square13, report.cone10, report.plainAtPad, report.model13]) {
      expect(m).toBeGreaterThan(PYRAMID_2017.tracks / 2);
      expect(m).toBeLessThan(PYRAMID_2017.tracks * 2);
    }
  });

  it('takes the cone as the literal scan cut and the square as a sensitivity case (6.23 and 5.81 million, as the physics test prints)', () => {
    expect(report.cone13 / 1e6).toBeGreaterThan(5.7);
    expect(report.cone13 / 1e6).toBeLessThan(5.9);
    expect(report.square13 / 1e6).toBeGreaterThan(6.15);
    expect(report.square13 / 1e6).toBeLessThan(6.3);
    // the square reaches tan(theta) = 1.3 x sqrt(2) = 1.84 at its corners, so it counts more
    expect(report.square13).toBeGreaterThan(report.cone13);
    expect(report.cone10).toBeLessThan(report.cone13);
    expect(byId(report.rows, 'pyramid-cone13').what).toContain('cone');
    expect(byId(report.rows, 'pyramid-square13').what).toContain('Sensitivity');
    expect(byId(report.rows, 'pyramid-cone10').what).toContain('Sensitivity');
  });

  it('says "same order of magnitude", not "agrees", for a count within a factor of 2', () => {
    for (const id of ['pyramid-cone13', 'pyramid-square13', 'pyramid-cone10', 'pyramid-model', 'pyramid-fraction']) {
      const row = byId(report.rows, id);
      expect(row.verdict).toBe('order');
      expect(row.band).toContain('factor of 2');
    }
    const plain = byId(report.rows, 'pyramid-cone13');
    expect(plain.ratio).toBeCloseTo(report.cone13 / PYRAMID_2017.tracks, 6);
    expect(plain.published).toContain('4.4 million');
    expect(plain.source).toContain('selected coincident tracks');
    expect(report.reasons.length).toBeGreaterThanOrEqual(5);
    const fraction = byId(report.rows, 'pyramid-fraction');
    expect(fraction.ratio).toBeGreaterThan(0.5);
    expect(fraction.ratio).toBeLessThan(2);
    expect(fraction.source).toContain('no film-specific denominator');
  });

  it('attributes the rise in the game\'s pyramid to the placement and the modeled rooms and passages together, not to the King\'s Chamber', () => {
    // moving the film to the pad changes the plain count a little; the rooms and passages, collectively, more
    expect(report.plainAtPad / report.cone13).toBeGreaterThan(0.98);
    expect(report.plainAtPad / report.cone13).toBeLessThan(1.05);
    expect(report.model13 / report.plainAtPad).toBeGreaterThan(1.08);
    expect(report.model13 / report.plainAtPad).toBeLessThan(1.25);
    const why = byId(report.rows, 'pyramid-model').why.join(' ');
    expect(why).toContain('collectively');
    expect(why).toContain('do not lie on the vertical above the pad');
  });

  it('puts the Queen\'s Chamber under about 23,000 g/cm^2 of rock', () => {
    expect(queenOverhead()).toBeGreaterThan(20000);
    expect(queenOverhead()).toBeLessThan(26000);
  });
});

describe('the tally', () => {
  it('says what the rows are evidence of: published data, implementation checks, reference-free values', () => {
    const rows = [...skyRows(), ...rockRows(), ...weatherRows(), ...pyramidReport().rows];
    const t = tally(rows);
    expect(t.rows).toBe(rows.length);
    // four lookups of the PDG table and one recomputation of the altitude formula
    expect(t.implementation).toEqual({ ok: 5, differs: 0 });
    expect(rows.filter((r) => r.kind === 'implementation').map((r) => r.id).sort()).toEqual(['altitude-example', 'range-1', 'range-10', 'range-100', 'range-1000']);
    expect(t.referenceFree).toBe(2);
    const e = t.external;
    expect(e.ok + e.differs + e.order).toBe(rows.length - 7);
    expect(e.differs).toBeGreaterThan(0); // the page is not a list of passes
    expect(e.order).toBeGreaterThan(0);
  });
});

describe('the Sky page curves', () => {
  it('draw the spectrum falling with momentum and lower at slant at low momentum', () => {
    expect(spectrumAt(1, 0)).toBeGreaterThan(spectrumAt(10, 0));
    expect(spectrumAt(10, 0)).toBeGreaterThan(spectrumAt(100, 0));
    expect(spectrumAt(2, 60)).toBeLessThan(spectrumAt(2, 0));
  });

  it('draw the angular shape from 1 at the vertical down toward the horizon', () => {
    expect(angularShape(3)[0]![1]).toBeCloseTo(1, 12);
    expect(angularShapeAll()[0]![1]).toBeCloseTo(1, 12);
    expect(angularFraction(60)).toBeGreaterThan(0.25);
    expect(angularFraction(60)).toBeLessThan(0.35);
    // fast muons are flatter in angle than slow ones
    expect(cosineExponent(100, 60)).toBeLessThan(cosineExponent(10, 60));
    expect(cosineExponent(10, 60)).toBeLessThan(cosineExponent(3, 60));
  });

  it('draw the fraction that survives falling from 1 at the threshold opacity, faster for steeper paths', () => {
    expect(survivalAt(0, 100)).toBe(1);
    expect(survivalAt(0, MIN_DETECTABLE_OPACITY)).toBeCloseTo(1, 6);
    const v = survivalCurve(0, 40);
    for (let i = 1; i < v.length; i++) expect(v[i]![1]).toBeLessThanOrEqual(v[i - 1]![1] + 1e-12);
    // slanting muons are more energetic, so more of them cross the same opacity
    expect(survivalAt(60, 22000)).toBeGreaterThan(survivalAt(0, 22000));
    // at and below the horizon nothing is counted: zero, not 0/0
    expect(survivalAt(89, 1000)).toBe(0);
    expect(Number.isNaN(survivalAt(89.9, 1000))).toBe(false);
    // the threshold opacity is one of the plotted samples, so the curve is exactly 1 there
    const withThreshold = survivalCurve(0, 40, 0, 250).find(([x]) => x === MIN_DETECTABLE_OPACITY);
    expect(withThreshold).toBeDefined();
    expect(withThreshold![1]).toBeCloseTo(1, 12);
    // about 100 m of limestone: well under a few percent survive
    expect(survivalAt(0, opacityOfLimestone(100))).toBeLessThan(0.03);
    expect(survivalAt(0, opacityOfLimestone(100))).toBeGreaterThan(0.001);
    expect(limestoneMetres(opacityOfLimestone(37))).toBeCloseTo(37, 9);
  });

  it("state Reyna's range per curve: 1 GeV/c up to 2000/cos(zenith), with data at six angles only", () => {
    expect(REYNA_RANGE).toEqual({ minGeV: 1, maxGeVTimesCos: 2000 });
    expect(reynaLimitGeV(0)).toBeCloseTo(2000, 9);
    expect(reynaLimitGeV(45)).toBeCloseTo(2828.4, 1);
    expect(reynaLimitGeV(60)).toBeCloseTo(4000, 6);
    expect([...REYNA_DATA_ANGLES_DEG]).toEqual([0, 30, 60, 75, 80, 89]);
  });

  it('draw more muons higher up, with the example factor of 1.08 at 10 GeV/c and 1000 m', () => {
    expect(altitudeFactorAllAt(0)).toBeCloseTo(1, 12);
    expect(altitudeFactorAllAt(1000)).toBeGreaterThan(1.08);
    expect(altitudeFactorAllAt(1000)).toBeLessThan(1.2);
    const all = altitudeFactorAll(3000, 7);
    for (let i = 1; i < all.length; i++) expect(all[i]![1]).toBeGreaterThan(all[i - 1]![1]);
  });

  it('space samples evenly in the right measure', () => {
    expect(logSpace(1, 1000, 4).map((x) => Math.round(x))).toEqual([1, 10, 100, 1000]);
    expect(linSpace(0, 10, 3)).toEqual([0, 5, 10]);
  });
});

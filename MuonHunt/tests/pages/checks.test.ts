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
  logSpace, limestoneMetres, opacityOfLimestone, spectrumAt, survivalAt, survivalCurve,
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
    expect(['ok', 'differs', 'info']).toContain(r.verdict);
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
    for (const e of [1, 10, 100, 1000]) expect(byId(rows, `range-${e}`).verdict).toBe('ok');
  });

  it('interpolate between nodes to within 1 %', () => {
    const loo = leaveOneOut();
    expect(loo.nodes).toBeGreaterThan(50);
    expect(Math.abs(loo.worst)).toBeLessThan(0.01);
    expect(byId(rows, 'range-interpolation').verdict).toBe('ok');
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
    console.log(`2017 pyramid: |tan| <= 1.3 square ${(report.plain13 / 1e6).toFixed(2)} M, cone ${(report.cone13 / 1e6).toFixed(2)} M, |tan| <= 1.0 square ${(report.plain10 / 1e6).toFixed(2)} M, game model ${(report.model13 / 1e6).toFixed(2)} M (measured ${PYRAMID_2017.tracks / 1e6} M)`);
    for (const m of [report.plain13, report.plain10, report.cone13, report.model13]) {
      expect(m).toBeGreaterThan(PYRAMID_2017.tracks / 2);
      expect(m).toBeLessThan(PYRAMID_2017.tracks * 2);
    }
  });

  it('reproduces the number the physics test prints (6.23 million for the square, 5.81 for the cone)', () => {
    expect(report.plain13 / 1e6).toBeGreaterThan(6.15);
    expect(report.plain13 / 1e6).toBeLessThan(6.3);
    expect(report.cone13 / 1e6).toBeGreaterThan(5.7);
    expect(report.cone13 / 1e6).toBeLessThan(5.9);
  });

  it('counts fewer muons for a narrower acceptance, and reports a ratio and reasons, not a pass', () => {
    expect(report.plain10).toBeLessThan(report.cone13);
    expect(report.reasons.length).toBeGreaterThanOrEqual(5);
    const plain = byId(report.rows, 'pyramid-13');
    expect(plain.ratio).toBeCloseTo(report.plain13 / PYRAMID_2017.tracks, 6);
    expect(plain.verdict).toBe('differs');
    const fraction = byId(report.rows, 'pyramid-fraction');
    expect(fraction.ratio).toBeGreaterThan(0.5);
    expect(fraction.ratio).toBeLessThan(2);
  });

  it('puts the Queen\'s Chamber under about 23,000 g/cm^2 of rock', () => {
    expect(queenOverhead()).toBeGreaterThan(20000);
    expect(queenOverhead()).toBeLessThan(26000);
  });
});

describe('the tally', () => {
  it('counts every verdict once', () => {
    const rows = [...skyRows(), ...rockRows(), ...weatherRows(), ...pyramidReport().rows];
    const t = tally(rows);
    expect(t.ok + t.differs + t.info).toBe(rows.length);
    expect(t.differs).toBeGreaterThan(0); // the page is not a list of passes
    expect(t.ok).toBeGreaterThan(t.differs);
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
    // about 100 m of limestone: well under a few percent survive
    expect(survivalAt(0, opacityOfLimestone(100))).toBeLessThan(0.03);
    expect(survivalAt(0, opacityOfLimestone(100))).toBeGreaterThan(0.001);
    expect(limestoneMetres(opacityOfLimestone(37))).toBeCloseTo(37, 9);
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

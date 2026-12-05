// Checks of the embedding diagram's physics (plan T36) against the published forms: Flamm's
// paraboloid, the circumferential radius and its inverse, the slope of eq 31, and where the
// slice embeds.
import { describe, expect, it } from 'vitest';
import {
  EMBED_TABLE_LENGTH,
  circumferentialRadius,
  embeddingMargin,
  embeddingSlopeCirc,
  embeddingSlopeR,
  embeddingTable,
  flammZ,
  radiusFromCircumferential,
  tableX,
  wellDepth,
  zetaAt,
} from '../../../src/physics/embed/embedding';

const SPINS = [0, 0.3, 0.7, 0.9, 0.99, 0.998];
const horizon = (a: number): number => 1 + Math.sqrt(1 - a * a);

describe('embedding diagram of the equatorial slice', () => {
  it('reproduces Flamm\'s paraboloid without spin', () => {
    // Sadegh, Kiani and Nouri-Zonoz 2023 (arXiv:2308.03104) eq 11: Z^2 = 8 m (r - 2m).
    const t = embeddingTable(0);
    let worst = 0;
    for (let j = 0; j < EMBED_TABLE_LENGTH; j += 7) {
      const x = tableX(j);
      const want = flammZ(x, 1);
      worst = Math.max(worst, Math.abs(t.zeta[j]! - want) / Math.max(want, 1));
    }
    expect(worst).toBeLessThan(1e-9);
    // Between samples and past the table's end the read-out stays on the paraboloid.
    expect(Math.abs(zetaAt(t, 1e3) - flammZ(1e3, 1)) / flammZ(1e3, 1)).toBeLessThan(1e-3);
    expect(Math.abs(zetaAt(t, 1e15) - flammZ(1e15, 1)) / flammZ(1e15, 1)).toBeLessThan(1e-9);
  });

  it('puts the horizon at circumferential radius 2M for every spin', () => {
    // R^2 = r^2 + a^2 + 2 M a^2 / r with r+^2 + a^2 = 2 M r+ gives R(r+) = 2M (Sadegh et al. 2023,
    // the line after eq 29: "the outer horizon will be at R_H = 2m").
    for (const a of SPINS) {
      expect(circumferentialRadius(horizon(a), 1, a)).toBeCloseTo(2, 12);
      expect(radiusFromCircumferential(2, 1, a)).toBeCloseTo(horizon(a), 6);
    }
  });

  it('inverts R(r) with eq 30', () => {
    let worst = 0;
    for (const a of SPINS) {
      for (const r of [horizon(a) * 1.0001, horizon(a) + 0.01, 3, 6, 10, 100, 1e4, 1e8]) {
        const back = radiusFromCircumferential(circumferentialRadius(r, 1, a), 1, a);
        worst = Math.max(worst, Math.abs(back - r) / r);
      }
    }
    expect(worst).toBeLessThan(1e-12);
  });

  it('agrees with the direct slope where that does not cancel', () => {
    // (dZ/dr)^2 = g_rr - (dR/dr)^2, g_rr = r^2/Delta (eq 29); eq 31 times dR/dr must equal it.
    for (const a of SPINS) {
      for (const r of [horizon(a) + 0.05, 2.5, 4, 8, 20, 60]) {
        const direct = Math.sqrt(embeddingMargin(r, 1, a));
        expect(Math.abs(embeddingSlopeR(r, 1, a) - direct) / direct).toBeLessThan(1e-10);
        const dRdr = (r * r * r - a * a) / (r * r * circumferentialRadius(r, 1, a));
        expect(Math.abs(embeddingSlopeCirc(r, 1, a) * dRdr - direct) / direct).toBeLessThan(1e-10);
      }
    }
    // Without spin, dZ/dr = sqrt(2M / (r - 2M)), the derivative of Flamm's form.
    expect(embeddingSlopeR(5, 1, 0)).toBeCloseTo(Math.sqrt(2 / 3), 12);
  });

  it('embeds everywhere outside the horizon up to the build\'s largest spin', () => {
    // Checked, not assumed: g_rr - (dR/dr)^2 > 0 from just outside r+ to 1e6 M.
    for (const a of SPINS) {
      let least = Infinity;
      for (let k = 0; k <= 4000; k++) {
        const r = horizon(a) * Math.pow(1e6 / horizon(a), k / 4000) * (k === 0 ? 1.000001 : 1);
        least = Math.min(least, embeddingMargin(r, 1, a) * (r / 2));
      }
      // Scaled by r / 2M the margin tends to 1 far away (it is about 2M/r there).
      expect(least).toBeGreaterThan(0.9);
    }
  });

  it('deepens the throat with spin, finitely below spin 1', () => {
    // The proper distance from the horizon grows as the spin approaches 1 (Bardeen, Press and
    // Teukolsky 1972, on the long throat of a near-extreme hole); at R = 6M the depth below it rises.
    const at6 = SPINS.map((a) => zetaAt(embeddingTable(a), 6));
    for (let i = 1; i < at6.length; i++) expect(at6[i]!).toBeGreaterThan(at6[i - 1]!);
    // 6M falls between samples: linear interpolation in log R is good to a few parts in 1e5 there.
    expect(Math.abs(at6[0]! - flammZ(6, 1)) / flammZ(6, 1)).toBeLessThan(1e-4);
    expect(Number.isFinite(at6[at6.length - 1]!)).toBe(true);
    // Far away the spin hardly matters: the difference falls off.
    const far = Math.abs(zetaAt(embeddingTable(0.998), 1e6) - zetaAt(embeddingTable(0), 1e6));
    const near = Math.abs(at6[at6.length - 1]! - at6[0]!);
    expect(far).toBeLessThan(near * 1.5);
  });

  it('measures depth from the rim, never negative, zero beyond it', () => {
    const t = embeddingTable(0.5);
    expect(wellDepth(t, 10, 300, 400)).toBe(0);
    expect(wellDepth(t, 10, 300, 300)).toBeCloseTo(0, 9);
    const atHorizon = wellDepth(t, 10, 300, 20);
    expect(atHorizon).toBeCloseTo(10 * zetaAt(t, 30), 9);
    expect(wellDepth(t, 10, 300, 5)).toBeCloseTo(atHorizon, 9);
    expect(wellDepth(t, 0, 300, 5)).toBe(0);
  });

  it('never returns NaN', () => {
    const t = embeddingTable(Number.NaN);
    for (const x of [-1, 0, 1, 2, Number.NaN, Infinity]) expect(Number.isNaN(zetaAt(t, x))).toBe(false);
    expect(Number.isNaN(radiusFromCircumferential(0, 1, 0.9))).toBe(false);
  });
});

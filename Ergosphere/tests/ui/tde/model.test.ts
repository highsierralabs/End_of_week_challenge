// The disruption panel's reducers (src/ui/tde/model.ts): the mass budget adds up to the star's
// mass, and the return-rate plot built from synthetic orbital energies follows the t^(-5/3) law
// that T21's fallbackRate gives for a flat spread of energies.
import { describe, expect, it } from 'vitest';
import { R_SUN_M, SIM_LENGTH_M } from '../../../src/contracts/units';
import { energySpread, fallbackFromParticles, fallbackSlope, mostBoundReturnTime } from '../../../src/physics/tidal/index';
import { type PoolView } from '../../../src/sph/index';
import { BUDGET_PARTS, betaText, fateText, logPlace, massBudget, ratePlot, SIM_TO_DAYS } from '../../../src/ui/tde/model';

const SUN_RADIUS = R_SUN_M / SIM_LENGTH_M;

function pool(over: Partial<PoolView>): PoolView {
  return {
    id: 'star', bodyId: 'star', slot: 0, first: 0, count: 1000, particleMass: 1e-3, initialMass: 1, mass: 1, bound: 0.5, unbound: 0.5, coreMass: 0,
    coreSettled: false, accreted: 0, absorbed: 0, escaped: 0, lost: 0, condensed: 0, holeId: 'hole', holeMass: 1e6, tidalRadius: 4.7e7,
    com: [0, 0, 0], comVel: [0, 0, 0], kinetic: 0, thermal: 0, potential: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], angMomBound: [0, 0, 0], t: 1, ...over,
  };
}

describe('mass budget', () => {
  it('adds up to the star\'s mass at every stage', () => {
    const stages: Partial<PoolView>[] = [
      { mass: 1, coreMass: 1, bound: 0.5, unbound: 0.5 },
      { mass: 0.9, coreMass: 0.4, bound: 0.5, unbound: 0.4, accreted: 0.05, escaped: 0.05 },
      { mass: 0.6, coreMass: 0, bound: 0.25, unbound: 0.35, accreted: 0.2, absorbed: 0.01, escaped: 0.18, lost: 0.01 },
      { mass: 0.3, coreMass: 0.1, bound: 0.1, unbound: 0.2, condensed: 0.5, accreted: 0.1, escaped: 0.1 },
    ];
    for (const s of stages) {
      const p = pool(s);
      const energies = { energy: Float64Array.from([-1, -1, 1, 1, 1]), mass: Float64Array.from([0.1, 0.1, 0.1, 0.1, 0.1]) };
      for (const e of [energies, null]) {
        const b = massBudget(p, e);
        let sum = 0;
        let shares = 0;
        for (const k of BUDGET_PARTS) {
          expect(b.parts[k]).toBeGreaterThanOrEqual(0);
          sum += b.parts[k];
          shares += b.shares[k];
        }
        expect(sum).toBeCloseTo(b.total, 12);
        expect(shares).toBeCloseTo(1, 12);
        // The parts account for every gram the pool's totals do.
        expect(sum).toBeCloseTo(p.mass + p.accreted + p.absorbed + p.escaped + p.lost + p.condensed, 12);
        expect(b.total).toBeCloseTo(1, 12);
      }
    }
  });

  it('splits the gas outside the core by the sign of its orbital energy', () => {
    const b = massBudget(pool({ mass: 1, coreMass: 0.2 }), { energy: Float64Array.from([-1, 1, 1, 1]), mass: Float64Array.from([1, 1, 1, 1]) });
    expect(b.parts.core).toBeCloseTo(0.2, 12);
    expect(b.parts.bound).toBeCloseTo(0.2, 12);
    expect(b.parts.unbound).toBeCloseTo(0.6, 12);
  });
});

describe('return-rate plot', () => {
  it('measured from a flat spread of energies, it falls as t^(-5/3) and meets the law', () => {
    // A flat dM/dE between -Delta E and +Delta E: the assumption behind the law (Lodato, King and
    // Pringle 2009, arXiv:0810.1288, eq. 2).
    const M = 1e6;
    const dE = energySpread(M, 1, SUN_RADIUS);
    const n = 200000;
    const energy = new Float64Array(n);
    const mass = new Float64Array(n).fill(1 / n);
    for (let i = 0; i < n; i++) energy[i] = -dE + (2 * dE * (i + 0.5)) / n;
    const tMin = mostBoundReturnTime(M, 1, SUN_RADIUS);
    const curve = fallbackFromParticles(energy, mass, M, { bins: 40, tMin, tMax: 100 * tMin });
    const slope = fallbackSlope(curve, 2 * tMin, 50 * tMin);
    expect(slope).toBeCloseTo(-5 / 3, 1);
    const plot = ratePlot(curve, M, 0, 1, SUN_RADIUS, 3 * tMin);
    expect(plot.firstReturnDays).toBeCloseTo(tMin * SIM_TO_DAYS, 9);
    // About 41 days for the Sun and a million solar masses (T21's note).
    expect(plot.firstReturnDays).toBeGreaterThan(35);
    expect(plot.firstReturnDays).toBeLessThan(47);
    expect(plot.nowDays).toBeCloseTo(3 * tMin * SIM_TO_DAYS, 6);
    // Measured and law agree bin by bin past the first few bins (within 15 percent).
    for (const p of plot.measured) {
      if (p.days < 2 * plot.firstReturnDays || p.days > 50 * plot.firstReturnDays) continue;
      const law = plot.law.reduce((best, q) => (Math.abs(Math.log(q.days / p.days)) < Math.abs(Math.log(best.days / p.days)) ? q : best));
      // Compare at the same time along the law's -5/3 slope.
      const lawAt = law.rate * Math.pow(p.days / law.days, -5 / 3);
      expect(Math.abs(p.rate / lawAt - 1)).toBeLessThan(0.15);
    }
    // The Eddington rate is inside the plot's range.
    expect(logPlace(plot.eddington, plot.rates[0], plot.rates[1])).toBeGreaterThan(0);
    expect(logPlace(plot.eddington, plot.rates[0], plot.rates[1])).toBeLessThan(1);
  });

  it('copes with no measurement', () => {
    const plot = ratePlot(null, 1e6, 0, 1, SUN_RADIUS, null);
    expect(plot.measured.length).toBe(0);
    expect(plot.law.length).toBeGreaterThan(10);
    expect(plot.nowDays).toBeNull();
  });
});

describe('words', () => {
  it('says what happens', () => {
    expect(fateText({ fate: 'swallowed-whole', beta: 0.1, state: 'swallowed' })).toMatch(/horizon/);
    expect(fateText({ fate: 'partial', beta: 0.8, state: 'resolved' })).toMatch(/core/);
    expect(betaText(Infinity)).toBe('straight in');
    expect(betaText(1.04)).toBe('about 1.0');
  });
});

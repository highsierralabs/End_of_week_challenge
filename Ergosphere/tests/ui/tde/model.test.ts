// The disruption panel's reducers (src/ui/tde/model.ts): the mass budget adds up to the star's
// mass, and the return-rate plot built from synthetic orbital energies follows the t^(-5/3) law
// that T21's fallbackRate gives for a flat spread of energies.
import { describe, expect, it } from 'vitest';
import { R_SUN_M, SIM_LENGTH_M } from '../../../src/contracts/units';
import { energySpread, fallbackFromParticles, fallbackSlope, mostBoundReturnTime } from '../../../src/physics/tidal/index';
import { type PoolView } from '../../../src/sph/index';
import { BUDGET_PARTS, betaText, fateText, lightCurve, logPlace, massBudget, ratePlot, sinceClosestPass, SIM_TO_DAYS } from '../../../src/ui/tde/model';
import { eddingtonAccretionRate } from '../../../src/physics/disk/flux';

const SUN_RADIUS = R_SUN_M / SIM_LENGTH_M;

function pool(over: Partial<PoolView>): PoolView {
  return {
    id: 'star', bodyId: 'star', slot: 0, first: 0, count: 1000, particleMass: 1e-3, initialMass: 1, mass: 1, bound: 0.5, unbound: 0.5, coreMass: 0,
    coreSettled: false, accreted: 0, absorbed: 0, escaped: 0, lost: 0, condensed: 0, holeId: 'hole', holeMass: 1e6, tidalRadius: 4.7e7,
    com: [0, 0, 0], comVel: [0, 0, 0], kinetic: 0, thermal: 0, potential: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], angMomBound: [0, 0, 0], t: 1, closest: Infinity, closestAt: NaN, ...over,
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
  });

  it('follows the measured fractions, and predicts only before the pass (orchestrator finding, 2026-12-05)', () => {
    const torn = { fate: 'disrupted', beta: 1, state: 'resolved' } as const;
    // Before the closest pass: the prediction, with what is measured now.
    expect(fateText({ ...torn, state: 'approaching' })).toMatch(/^It will come apart/);
    expect(fateText(torn, { whole: 0.96, passed: false })).toMatch(/^It will come apart.*about 96% of it is still a star/);
    // After it: the fractions, not the verdict.
    expect(fateText(torn, { whole: 0.96, passed: true })).toMatch(/^Still a star: about 96%/);
    expect(fateText(torn, { whole: 0.4, passed: true })).toMatch(/^Partly torn: about 60% .* about 40% is still a star/);
    expect(fateText(torn, { whole: 0.02, passed: true })).toMatch(/^Torn apart: about 98%/);
    expect(fateText(torn)).not.toMatch(/^Torn apart completely/);
    expect(fateText({ fate: 'swallowed-whole', beta: 0.1, state: 'resolved' }, { whole: 1, passed: true })).toMatch(/horizon/);
    expect(betaText(Infinity)).toBe('straight in');
    expect(betaText(1.04)).toBe('about 1.0');
  });
});

describe('time since the closest pass (Rev 2, review finding 7)', () => {
  it('comes from the fluid\'s own measurement about the pool\'s hole when there is one', () => {
    // The layer's history was taken about the heaviest hole; the pool's own hole may be another.
    const history = { bodyId: 'star', resolvedAt: 0, closest: 5, closestAt: 50, holeId: 'big', lastSeen: 90 };
    expect(sinceClosestPass(pool({ closest: 1e7, closestAt: 30, t: 80 }), history, 100)).toBe(70);
    // Not yet measured by the fluid: the history, if it is past its closest point.
    expect(sinceClosestPass(pool({}), history, 100)).toBe(50);
    expect(sinceClosestPass(null, { ...history, closestAt: 90 }, 100)).toBeNull();
    expect(sinceClosestPass(null, null, 100)).toBeNull();
  });
});

describe('the light curve (Rev 2)', () => {
  it('turns cumulative swallowed mass into a rate in Eddington units that follows a t^-5/3 fall', () => {
    // Synthetic history: mass swallowed at the rate A (t - t0)^(-5/3) after t0 = 10 time units past
    // the closest pass at 0, so the cumulative mass is (3 A / 2) [t0'^(-2/3) - (t - 0)^(-2/3)] with
    // t0' = 10 (Rees 1988; Phinney 1989: the fallback law the plot is drawn against).
    const holeMass = 1e6;
    const edd = eddingtonAccretionRate(holeMass, 0);
    const A = 50 * edd * Math.pow(10, 5 / 3);
    const t: number[] = [];
    const mass: number[] = [];
    for (let k = 0; k <= 400; k++) {
      const tt = 10 * Math.pow(100, k / 400);
      t.push(tt);
      mass.push(1.5 * A * (Math.pow(10, -2 / 3) - Math.pow(tt, -2 / 3)));
    }
    const curve = lightCurve({ holeId: 'hole', holeMass, t, mass }, holeMass, 0, 0, 1000)!;
    expect(curve.measured.length).toBeGreaterThan(10);
    // First bin near 50 Eddington, and the measured slope between the first and last bins -5/3 within 0.1.
    expect(curve.measured[0]!.rate).toBeGreaterThan(20);
    expect(curve.measured[0]!.rate).toBeLessThan(60);
    const a = curve.measured[2]!;
    const b = curve.measured[curve.measured.length - 2]!;
    const slope = Math.log(b.rate / a.rate) / Math.log(b.days / a.days);
    expect(Math.abs(slope + 5 / 3)).toBeLessThan(0.1);
    // The Eddington line is 1 in these units; the law line runs through the peak at slope -5/3.
    expect(curve.eddington).toBe(1);
    const l0 = curve.law[0]!;
    const l1 = curve.law[curve.law.length - 1]!;
    expect(Math.log(l1.rate / l0.rate) / Math.log(l1.days / l0.days)).toBeCloseTo(-5 / 3, 6);
    expect(curve.totalSim).toBeCloseTo(mass[mass.length - 1]!, 12);
  });

  it('counts time from the first swallowing when that came before the measured closest pass', () => {
    // Seen in the real app (tde-tight-orbit): the head of the stream plunged before the centre of
    // the gas reached its closest point, and the axis ran from 1e-9 days with one flat line.
    const t = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const mass = [0, 0, 1e-4, 3e-4, 5e-4, 6e-4, 6.5e-4, 6.8e-4, 7e-4];
    const curve = lightCurve({ holeId: 'hole', holeMass: 1e6, t, mass }, 1e6, 0, 5, 8)!;
    expect(curve.days[0]).toBeGreaterThan(0.1 * SIM_TO_DAYS);
    expect(curve.measured.length).toBeGreaterThan(3);
  });

  it('is null before anything has been swallowed', () => {
    expect(lightCurve({ holeId: 'hole', holeMass: 1e6, t: [1, 2, 3], mass: [0, 0, 0] }, 1e6, 0, 0, 3)).toBeNull();
    expect(lightCurve(null, 1e6, 0, 0, 3)).toBeNull();
  });
});
describe('the fate in words for a plunge and for comparable masses (Rev 8)', () => {
  it('says a plunging star leaves no stream, and a star too heavy for the hole is no tidal disruption', () => {
    expect(fateText({ fate: 'disrupted', beta: Infinity, state: 'approaching' })).toMatch(/falls straight in.*before a stream/i);
    expect(fateText({ fate: 'disrupted', beta: Infinity, state: 'resolved' })).toMatch(/before a stream/);
    expect(fateText({ fate: 'disrupted', beta: 1, state: 'approaching' })).toMatch(/come apart/);
    expect(fateText({ fate: 'untouched', beta: 2, state: 'passed', comparable: true })).toMatch(/Not a tidal disruption.*tenth of the hole/);
  });
});
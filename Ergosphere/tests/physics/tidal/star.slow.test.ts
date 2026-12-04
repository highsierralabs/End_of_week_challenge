// A star left to itself under the fluid reference: does it hold, and is energy conserved?
// A long integration (about 770 steps of an all-pairs sum over 2,000 particles, a minute or two),
// so it runs with `npm run test:slow`, not in the ordinary suite.
import { describe, expect, it } from 'vitest';
import { createSphState, polytrope, referenceStep, sampleStar, sphAccelerations, sphEnergy, sphMassRadius, sphMoments, sphTimeStep } from '../../../src/physics/tidal/index';

describe('a 2,000-particle n = 1.5 star under the reference step', () => {
  it('keeps its size for 20 dynamical times and conserves energy, with damping off', () => {
    const state = createSphState(sampleStar(1.5, 2000, 1));
    sphAccelerations(state);
    const start = sphEnergy(state);
    const star = polytrope(1.5);
    // The particle star begins with the polytrope's energies: W = -(3 / (5 - n)) G M^2 / R
    // = -0.857 and U = -W / 2 = 0.429 in fluid units (laneemden.ts), each within one percent.
    expect(start.potential / star.potentialEnergy).toBeCloseTo(1, 1);
    expect(Math.abs(start.potential / star.potentialEnergy - 1)).toBeLessThan(0.01);
    expect(Math.abs(start.thermal / star.thermalEnergy - 1)).toBeLessThan(0.01);
    const half0 = sphMassRadius(state, 0.5);
    const ninety0 = sphMassRadius(state, 0.9);
    let steps = 0;
    let halfMin = 1;
    let halfMax = 1;
    let ninetyMin = 1;
    let ninetyMax = 1;
    let drift = 0;
    let kinetic = 0;
    // One dynamical time is sqrt(R^3 / (G M)) = 1 in fluid units.
    const end = 20;
    while (state.time < end) {
      referenceStep(state, Math.min(sphTimeStep(state).dt, end - state.time));
      steps++;
      if (steps % 10 === 0 || state.time >= end) {
        const e = sphEnergy(state);
        drift = Math.max(drift, Math.abs(e.total - start.total) / Math.abs(start.total));
        kinetic = Math.max(kinetic, e.kinetic);
        const half = sphMassRadius(state, 0.5) / half0;
        const ninety = sphMassRadius(state, 0.9) / ninety0;
        halfMin = Math.min(halfMin, half);
        halfMax = Math.max(halfMax, half);
        ninetyMin = Math.min(ninetyMin, ninety);
        ninetyMax = Math.max(ninetyMax, ninety);
      }
    }
    const final = sphEnergy(state);
    const moments = sphMoments(state);
    console.log(
      `T21 star: ${steps} steps to t = ${state.time.toFixed(2)}; half-mass radius ${half0.toFixed(4)}, ratio ${halfMin.toFixed(4)} to ${halfMax.toFixed(4)}; ` +
        `90%-mass radius ${ninety0.toFixed(4)}, ratio ${ninetyMin.toFixed(4)} to ${ninetyMax.toFixed(4)}; largest energy drift ${drift.toExponential(2)}; ` +
        `largest kinetic energy ${kinetic.toExponential(2)} of |E| = ${Math.abs(start.total).toFixed(4)}; final energies K ${final.kinetic.toExponential(2)} U ${final.thermal.toFixed(4)} W ${final.potential.toFixed(4)}; ` +
        `|p| ${Math.hypot(...moments.momentum).toExponential(1)}, |L| ${Math.hypot(...moments.angular).toExponential(1)}`,
    );
    // Within 5 percent of its radius (plan T21, Checks): the radius that holds half the mass.
    // Measured 0.979 to 1.022.
    expect(halfMin).toBeGreaterThan(0.95);
    expect(halfMax).toBeLessThan(1.05);
    // The outer layers, which a few thousand particles resolve poorly, settle about 4 percent
    // out after a first swing of 6.5 percent: held to 8 percent here and reported.
    expect(ninetyMin).toBeGreaterThan(0.92);
    expect(ninetyMax).toBeLessThan(1.08);
    // Energy to 1 percent (plan T21, Checks). Measured 2e-5.
    expect(drift).toBeLessThan(0.01);
    // The star stays quiet: the motion never holds more than a percent of the energy.
    expect(kinetic).toBeLessThan(0.01 * Math.abs(start.total));
    expect(Math.hypot(...moments.momentum)).toBeLessThan(1e-12);
    expect(Math.hypot(...moments.angular)).toBeLessThan(1e-12);
  });
});
